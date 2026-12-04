import { describe, expect, it } from 'vitest'
import { buildIndex, highlight, idf, MIN_SCORE, search } from './retriever'
import { chunkAll } from './chunker'
import { SEED_DOCS } from '../mock/documents'

const index = buildIndex(chunkAll(SEED_DOCS))

describe('buildIndex 倒排索引', () => {
  it('词条数与 postings 一致', () => {
    expect(index.terms).toBe(index.postings.size)
  })

  it('平均长度大于 0', () => {
    expect(index.avgLen).toBeGreaterThan(0)
  })

  it('同一个词能索引到多片', () => {
    // 「重试」在多篇文档里都出现过
    const list = index.postings.get('重试')
    expect(list && list.length).toBeGreaterThan(1)
  })

  it('df 不超过总片数', () => {
    for (const count of index.df.values()) {
      expect(count).toBeLessThanOrEqual(index.chunks.length)
    }
  })
})

describe('idf', () => {
  it('越稀有分数越高', () => {
    expect(idf(1, 100)).toBeGreaterThan(idf(50, 100))
  })

  it('永远为正（不会出现负分把结果压没）', () => {
    expect(idf(100, 100)).toBeGreaterThan(0)
  })
})

describe('search 检索', () => {
  it('问 429 能命中错误码那篇', () => {
    const hits = search(index, '429 是什么错误，要不要重试？')
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0].chunk.docTitle).toContain('错误码')
    expect(hits[0].score).toBeGreaterThan(MIN_SCORE)
  })

  it('问子路径白屏能命中部署手册', () => {
    const hits = search(index, '为什么部署到子路径会白屏')
    expect(hits[0].chunk.docTitle).toContain('部署')
  })

  it('问 button variant 能命中组件库', () => {
    const hits = search(index, 'button 的 variant 有哪些值')
    expect(hits[0].chunk.docTitle).toContain('Button')
  })

  it('问排查顺序能命中值班 FAQ', () => {
    const hits = search(index, '线上故障应该按什么顺序排查')
    expect(hits[0].chunk.docTitle).toContain('值班')
  })

  it('知识库外的文档查不到（拒答的基础）', () => {
    const hits = search(index, '退款流程一般要走几天')
    expect(hits).toHaveLength(0)
  })

  it('空问题返回空结果，不抛错', () => {
    expect(search(index, '')).toEqual([])
    expect(search(index, '   ？？')).toEqual([])
  })

  it('结果按分数从高到低', () => {
    const hits = search(index, '重试 限流 错误码')
    for (let i = 1; i < hits.length; i += 1) {
      expect(hits[i - 1].score).toBeGreaterThanOrEqual(hits[i].score)
    }
  })

  it('k 生效，最多返回 k 片', () => {
    const hits = search(index, '重试 限流 错误码 部署 缓存 按钮', 2)
    expect(hits.length).toBeLessThanOrEqual(2)
  })

  it('每条命中都带上命中的词', () => {
    const hits = search(index, '429 要不要重试')
    expect(hits[0].matched.length).toBeGreaterThan(0)
  })

  it('空索引不炸', () => {
    expect(search(buildIndex([]), '随便问点什么')).toEqual([])
  })
})

describe('highlight 高亮切分', () => {
  it('把命中词标出来，拼回去等于原文', () => {
    const segments = highlight('429 表示被限流，响应头有 Retry-After', ['限流', '429'])
    expect(segments.filter((s) => s.hit).length).toBe(2)
    expect(segments.map((s) => s.text).join('')).toBe('429 表示被限流，响应头有 Retry-After')
  })

  it('没有命中词时整段原样返回', () => {
    expect(highlight('一段普通文本', [])).toEqual([{ text: '一段普通文本', hit: false }])
  })

  it('忽略单字，避免把整句切碎', () => {
    const segments = highlight('锁和锁', ['锁'])
    expect(segments).toHaveLength(1)
  })
})
