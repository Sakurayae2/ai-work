import { describe, expect, it } from 'vitest'
import { createRagRuntime } from './rag-runtime'
import { SEED_DOCS } from '../mock/documents'
import { REFUSAL } from './answer'
import type { KbEvent } from '../types/kb'

/** 收集事件，返回「跑完之后拿到的全部事件」 */
function collector() {
  const events: KbEvent[] = []
  return { events, push: (event: KbEvent) => events.push(event) }
}

/** 等待某个条件成立（默认 1 秒超时），比死等 sleep 稳定 */
async function until(check: () => boolean, timeout = 2000): Promise<void> {
  const started = Date.now()
  while (!check()) {
    if (Date.now() - started > timeout) throw new Error('等待超时')
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

function fastRuntime() {
  return createRagRuntime({ speed: 8, indexDelay: 1, retrieveDelay: 1, tickDelay: 0 })
}

describe('建索引', () => {
  it('依次发出 docs:ready → 每篇 doc:indexed → library:indexed', async () => {
    const runtime = fastRuntime()
    const { events, push } = collector()
    runtime.subscribe(push)

    await runtime.buildLibrary(SEED_DOCS)

    expect(events[0].type).toBe('docs:ready')
    const indexed = events.filter((e) => e.type === 'doc:indexed')
    expect(indexed).toHaveLength(SEED_DOCS.length)
    const last = events[events.length - 1]
    expect(last.type).toBe('library:indexed')
    if (last.type === 'library:indexed') {
      expect(last.docs).toBe(SEED_DOCS.length)
      expect(last.chunks).toBeGreaterThan(0)
      expect(last.terms).toBeGreaterThan(0)
    }
  })

  it('建完之后能拿到索引和片数', async () => {
    const runtime = fastRuntime()
    await runtime.buildLibrary(SEED_DOCS)
    expect(runtime.getIndex()).not.toBeNull()
    expect(runtime.getChunkCount()).toBe(runtime.getIndex()!.chunks.length)
  })
})

describe('问答', () => {
  it('有依据时：检索 → 流式答案 → 带引用 → done', async () => {
    const runtime = fastRuntime()
    const { events, push } = collector()
    runtime.subscribe(push)
    await runtime.buildLibrary(SEED_DOCS)

    runtime.ask('429 是什么错误，要不要重试？')
    await until(() => events.some((e) => e.type === 'answer:done'))

    const types = events.map((e) => e.type)
    expect(types).toContain('query:start')
    expect(types).toContain('query:retrieve')
    expect(types).toContain('answer:delta')
    expect(types).toContain('answer:citation')

    const done = events.find((e) => e.type === 'answer:done')
    if (done?.type === 'answer:done') {
      expect(done.refused).toBe(false)
      expect(done.answer).toContain('429')
      expect(done.tokens).toBeGreaterThan(0)
    }
  })

  it('引用在角标流出之后才发（不会提前）', async () => {
    const runtime = fastRuntime()
    const { events, push } = collector()
    runtime.subscribe(push)
    await runtime.buildLibrary(SEED_DOCS)

    runtime.ask('429 要不要重试')
    await until(() => events.some((e) => e.type === 'answer:done'))

    // 把每一帧 delta 拼起来，看第一条引用出现时文本里是否已经有 [1]
    let text = ''
    let sawCitation = false
    for (const event of events) {
      if (event.type === 'answer:delta') text += event.text
      if (event.type === 'answer:citation') {
        sawCitation = true
        expect(text).toContain('[')
        break
      }
    }
    expect(sawCitation).toBe(true)
  })

  it('没有依据时拒答，且不发任何引用', async () => {
    const runtime = fastRuntime()
    const { events, push } = collector()
    runtime.subscribe(push)
    await runtime.buildLibrary(SEED_DOCS)

    runtime.ask('退款流程一般要走几天？')
    await until(() => events.some((e) => e.type === 'answer:done'))

    const done = events.find((e) => e.type === 'answer:done')
    if (done?.type === 'answer:done') {
      expect(done.refused).toBe(true)
      expect(done.answer).toBe(REFUSAL)
    }
    expect(events.some((e) => e.type === 'answer:citation')).toBe(false)
  })

  it('索引没建好就提问，报错而不是白屏', async () => {
    const runtime = fastRuntime()
    const { events, push } = collector()
    runtime.subscribe(push)

    runtime.ask('随便问')
    await until(() => events.some((e) => e.type === 'error'))
    expect(events.some((e) => e.type === 'error')).toBe(true)
  })

  it('点停止之后不再有新事件', async () => {
    const runtime = fastRuntime()
    const { events, push } = collector()
    runtime.subscribe(push)
    await runtime.buildLibrary(SEED_DOCS)

    const handle = runtime.ask('429 要不要重试')
    await until(() => events.some((e) => e.type === 'answer:delta'))
    handle.abort()
    const snapshot = events.length
    await new Promise((resolve) => setTimeout(resolve, 60))

    expect(events.length).toBe(snapshot)
  })

  it('订阅的退订函数生效', async () => {
    const runtime = fastRuntime()
    const { events, push } = collector()
    const off = runtime.subscribe(push)
    off()
    await runtime.buildLibrary(SEED_DOCS)
    expect(events).toHaveLength(0)
  })
})
