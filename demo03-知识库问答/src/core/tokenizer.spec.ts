import { describe, expect, it } from 'vitest'
import { termFreq, tokenize, uniqueTerms } from './tokenizer'

describe('tokenize 中文切分', () => {
  it('中文按两字滑窗', () => {
    expect(tokenize('错误码')).toEqual(['错误', '误码'])
  })

  it('英文和数字整词保留，不切碎', () => {
    const tokens = tokenize('HTTP 429 限流')
    expect(tokens).toContain('http')
    expect(tokens).toContain('429')
    expect(tokens).toContain('限流')
  })

  it('大小写归一（同一个词不该因为大小写被当成两个）', () => {
    expect(tokenize('Cache-Control')).toEqual(tokenize('cache-control'))
  })

  it('单字保留（「锁」这种词也要能搜到）', () => {
    expect(tokenize('锁')).toEqual(['锁'])
  })

  it('标点不产生词', () => {
    expect(tokenize('，。！？（)【】')).toEqual([])
  })

  it('停用词被过滤', () => {
    const tokens = tokenize('我们的是这个')
    expect(tokens).not.toContain('我们')
    expect(tokens).not.toContain('这个')
  })

  it('混排：英文词与中文二元组都能切出来', () => {
    const tokens = tokenize('用 Vite 构建')
    expect(tokens).toContain('vite')
    expect(tokens).toContain('构建')
  })
})

describe('termFreq / uniqueTerms', () => {
  it('数词频', () => {
    const tf = termFreq(['错误', '错误', '限流'])
    expect(tf.get('错误')).toBe(2)
    expect(tf.get('限流')).toBe(1)
    expect(tf.get('没有')).toBeUndefined()
  })

  it('去重保序', () => {
    expect(uniqueTerms(['a', 'b', 'a'])).toEqual(['a', 'b'])
  })
})
