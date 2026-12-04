import { describe, expect, it } from 'vitest'
import { createKbState, findCitation, isBusy, MAX_LOGS, reduceEvent } from './kb-machine'
import type { Citation, DocState, Hit, KbEvent, KbState } from '../types/kb'
import type { Chunk } from '../types/kb'

const docState = (id: string): DocState => ({
  id,
  title: `文档 ${id}`,
  chars: 100,
  status: 'pending',
  chunks: 0,
  ms: 0,
})

const hit = (id: string): Hit => {
  const chunk: Chunk = {
    id,
    docId: id.split('#')[0],
    docTitle: '接口规范',
    order: 0,
    text: '429 表示被限流。',
    tokens: ['429', '限流'],
    length: 2,
  }
  return { chunk, score: 3, matched: ['限流'] }
}

const citation = (index: number): Citation => ({
  index,
  chunkId: `a#${index}`,
  docTitle: '接口规范',
  quote: '429 表示被限流。',
})

/** 连续跑一串事件，省得每个 case 都写一遍 reduceEvent */
function run(events: KbEvent[], from: KbState = createKbState()): KbState {
  return events.reduce((state, event) => reduceEvent(state, event), from)
}

describe('createKbState', () => {
  it('初始是 idle，什么都没问', () => {
    const state = createKbState()
    expect(state.phase).toBe('idle')
    expect(state.answer).toBe('')
    expect(state.hits).toEqual([])
    expect(state.logs).toEqual([])
  })
})

describe('建索引阶段', () => {
  it('docs:ready 直接接管文档列表', () => {
    const state = reduceEvent(createKbState(), { type: 'docs:ready', docs: [docState('a')] })
    expect(state.docs).toHaveLength(1)
    expect(state.docs[0].status).toBe('pending')
  })

  it('doc:indexing 把那一篇标成解析中', () => {
    const state = run([
      { type: 'docs:ready', docs: [docState('a')] },
      { type: 'doc:indexing', docId: 'a' },
    ])
    expect(state.docs[0].status).toBe('indexing')
    expect(state.phase).toBe('indexing')
  })

  it('doc:indexed 带上片数与耗时', () => {
    const state = run([
      { type: 'docs:ready', docs: [docState('a')] },
      { type: 'doc:indexing', docId: 'a' },
      { type: 'doc:indexed', docId: 'a', chunks: 3, ms: 42 },
    ])
    expect(state.docs[0]).toMatchObject({ status: 'ready', chunks: 3, ms: 42 })
  })

  it('doc:failed 记录原因，不影响别的文档', () => {
    const state = run([
      { type: 'docs:ready', docs: [docState('a'), docState('b')] },
      { type: 'doc:failed', docId: 'a', error: '编码错误' },
    ])
    expect(state.docs[0].status).toBe('failed')
    expect(state.docs[0].error).toBe('编码错误')
    expect(state.docs[1].status).toBe('pending')
  })

  it('未知文档的事件被忽略（文档可能已被删）', () => {
    const before = run([{ type: 'docs:ready', docs: [docState('a')] }])
    const after = reduceEvent(before, { type: 'doc:indexed', docId: 'zzz', chunks: 1, ms: 1 })
    expect(after.docs).toEqual(before.docs)
  })

  it('library:indexed 回填总量并回到 idle', () => {
    const state = run([
      { type: 'docs:ready', docs: [docState('a')] },
      { type: 'library:indexed', docs: 1, chunks: 5, terms: 88, ms: 300 },
    ])
    expect(state.phase).toBe('idle')
    expect(state.stats).toMatchObject({ docs: 1, chunks: 5, terms: 88 })
  })
})

describe('问答阶段', () => {
  it('query:start 清空上一轮的答案与引用', () => {
    const dirty = run([
      { type: 'docs:ready', docs: [docState('a')] },
      { type: 'query:start', query: 'q1' },
      { type: 'query:retrieve', hits: [hit('a#0')], ms: 3, refused: false },
      { type: 'answer:delta', text: '答案' },
      { type: 'answer:citation', citation: citation(1) },
    ])
    const clean = reduceEvent(dirty, { type: 'query:start', query: 'q2' })
    expect(clean.answer).toBe('')
    expect(clean.citations).toEqual([])
    expect(clean.hits).toEqual([])
    expect(clean.phase).toBe('retrieving')
  })

  it('有命中 → answering；无命中 → refused', () => {
    const ok = run([
      { type: 'query:start', query: 'q' },
      { type: 'query:retrieve', hits: [hit('a#0')], ms: 2, refused: false },
    ])
    expect(ok.phase).toBe('answering')

    const no = run([
      { type: 'query:start', query: 'q' },
      { type: 'query:retrieve', hits: [], ms: 2, refused: true },
    ])
    expect(no.phase).toBe('refused')
  })

  it('answer:delta 累加文本', () => {
    const state = run([
      { type: 'query:start', query: 'q' },
      { type: 'query:retrieve', hits: [hit('a#0')], ms: 2, refused: false },
      { type: 'answer:delta', text: '根据' },
      { type: 'answer:delta', text: '《接口规范》' },
    ])
    expect(state.answer).toBe('根据《接口规范》')
  })

  it('没在回答时收到 delta 会被丢掉（停止后的残包）', () => {
    const state = run([
      { type: 'query:start', query: 'q' },
      { type: 'query:retrieve', hits: [hit('a#0')], ms: 2, refused: false },
      { type: 'answer:done', refused: false, answer: '完整答案', tokens: 10 },
      { type: 'answer:delta', text: '迟到的一帧' },
    ])
    expect(state.answer).toBe('完整答案')
  })

  it('引用按序号去重（角标不会重复出现）', () => {
    const state = run([
      { type: 'query:start', query: 'q' },
      { type: 'query:retrieve', hits: [hit('a#0')], ms: 2, refused: false },
      { type: 'answer:citation', citation: citation(1) },
      { type: 'answer:citation', citation: citation(1) },
    ])
    expect(state.citations).toHaveLength(1)
  })

  it('answer:done 写入 token 与收尾状态', () => {
    const state = run([
      { type: 'query:start', query: 'q' },
      { type: 'query:retrieve', hits: [hit('a#0')], ms: 5, refused: false },
      { type: 'answer:done', refused: false, answer: '答案', tokens: 42 },
    ])
    expect(state.phase).toBe('done')
    expect(state.stats.answerTokens).toBe(42)
    expect(state.stats.hits).toBe(1)
    expect(state.stats.retrieveMs).toBe(5)
  })

  it('拒答也走 done 收尾，只是 phase 是 refused', () => {
    const state = run([
      { type: 'query:start', query: 'q' },
      { type: 'query:retrieve', hits: [], ms: 1, refused: true },
      { type: 'answer:done', refused: true, answer: '没有依据', tokens: 8 },
    ])
    expect(state.phase).toBe('refused')
  })
})

describe('日志与错误', () => {
  it('日志超过 MAX_LOGS 从最老的开始丢', () => {
    let state = createKbState()
    for (let i = 0; i < MAX_LOGS + 10; i += 1) {
      state = reduceEvent(state, {
        type: 'log',
        entry: { id: `l${i}`, at: i, level: 'info', kind: 'query', text: `第 ${i} 条` },
      })
    }
    expect(state.logs).toHaveLength(MAX_LOGS)
    expect(state.logs[0].text).toBe('第 10 条')
  })

  it('error 事件回到 idle 并记一条红色日志', () => {
    const state = reduceEvent(createKbState(), { type: 'error', message: '索引还没建好' })
    expect(state.phase).toBe('idle')
    expect(state.logs[0].level).toBe('error')
    expect(state.logs[0].text).toContain('索引')
  })
})

describe('派生查询', () => {
  it('isBusy 只在三个进行中状态为 true', () => {
    expect(isBusy({ ...createKbState(), phase: 'retrieving' })).toBe(true)
    expect(isBusy({ ...createKbState(), phase: 'answering' })).toBe(true)
    expect(isBusy({ ...createKbState(), phase: 'indexing' })).toBe(true)
    expect(isBusy({ ...createKbState(), phase: 'done' })).toBe(false)
    expect(isBusy({ ...createKbState(), phase: 'refused' })).toBe(false)
  })

  it('findCitation 按序号取', () => {
    const state = run([{ type: 'answer:citation', citation: citation(2) }])
    expect(findCitation(state, 2)?.chunkId).toBe('a#2')
    expect(findCitation(state, 9)).toBeUndefined()
  })
})
