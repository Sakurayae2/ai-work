import { describe, expect, it } from 'vitest'
import { composeAnswer, pickSentences, REFUSAL } from './answer'
import type { Chunk, Hit } from '../types/kb'
import { tokenize } from './tokenizer'

function chunk(id: string, title: string, text: string): Chunk {
  const tokens = tokenize(text)
  return { id, docId: id.split('#')[0], docTitle: title, order: 0, text, tokens, length: tokens.length }
}

function hit(id: string, title: string, text: string, score: number, matched: string[]): Hit {
  return { chunk: chunk(id, title, text), score, matched }
}

describe('pickSentences 挑句子', () => {
  it('优先挑含命中词的那句', () => {
    const text = '开头一句废话。429 表示被限流，响应头里带 Retry-After。结尾还有一句。'
    const picked = pickSentences(text, ['限流', '429'])
    expect(picked).toContain('429')
    expect(picked).not.toContain('开头一句废话')
  })

  it('整句引用，不截断', () => {
    const text = '第一句。429 表示被限流。第三句。'
    const picked = pickSentences(text, ['限流'])
    expect(picked.endsWith('。')).toBe(true)
  })

  it('一个命中都没有时退回第一句，不返回空', () => {
    const picked = pickSentences('第一句。第二句。', ['完全不存在的词'])
    expect(picked.length).toBeGreaterThan(0)
  })

  it('max 生效', () => {
    const text = '关于重试的第一句。关于重试的第二句。关于重试的第三句。'
    const picked = pickSentences(text, ['重试'], 1)
    expect(picked.split('。').filter(Boolean)).toHaveLength(1)
  })
})

describe('composeAnswer 拼答案', () => {
  it('带 [1] 角标和引用', () => {
    const draft = composeAnswer([hit('a#0', '接口规范', '429 表示被限流。', 3, ['限流'])])
    expect(draft.text).toContain('[1]')
    expect(draft.text).toContain('接口规范')
    expect(draft.citations).toHaveLength(1)
    expect(draft.citations[0].index).toBe(1)
    expect(draft.citations[0].chunkId).toBe('a#0')
  })

  it('两片分数接近时引两条', () => {
    const draft = composeAnswer([
      hit('a#0', '接口规范', '429 表示被限流。', 3, ['限流']),
      hit('b#0', '值班 FAQ', '大面积 429 先看限流。', 2.5, ['限流']),
    ])
    expect(draft.citations).toHaveLength(2)
    expect(draft.text).toContain('[2]')
  })

  it('第二片分数太弱就不硬凑', () => {
    const draft = composeAnswer([
      hit('a#0', '接口规范', '429 表示被限流。', 3, ['限流']),
      hit('b#0', '值班 FAQ', '无关的一句。', 0.5, ['限流']),
    ])
    expect(draft.citations).toHaveLength(1)
    expect(draft.text).not.toContain('[2]')
  })

  it('一片都没有时拒答，且不带任何引用', () => {
    const draft = composeAnswer([])
    expect(draft.text).toBe(REFUSAL)
    expect(draft.citations).toHaveLength(0)
  })

  it('拒答文案明确说「没有依据」，不编内容', () => {
    expect(REFUSAL).toContain('没有找到')
  })
})
