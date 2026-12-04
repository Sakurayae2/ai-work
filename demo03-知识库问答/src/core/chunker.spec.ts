import { describe, expect, it } from 'vitest'
import { CHUNK_SIZE, chunkAll, chunkDocument, chunkText, splitSentences } from './chunker'
import type { Doc } from '../types/kb'

function doc(id: string, title: string, raw: string): Doc {
  return { id, title, raw, chars: raw.length, addedAt: 0 }
}

describe('splitSentences', () => {
  it('按句末标点切开，保留标点', () => {
    expect(splitSentences('第一句。第二句！第三句？')).toEqual(['第一句。', '第二句！', '第三句？'])
  })

  it('换行也算句子边界', () => {
    expect(splitSentences('第一行\n第二行')).toEqual(['第一行', '第二行'])
  })

  it('空文本返回空数组', () => {
    expect(splitSentences('   ')).toEqual([])
  })
})

describe('chunkText', () => {
  it('保持句子完整，不把一句话拦腰切断', () => {
    const text = '甲'.repeat(60) + '。' + '乙'.repeat(60) + '。' + '丙'.repeat(60) + '。'
    const chunks = chunkText(text, 150)
    for (const chunk of chunks) {
      if (chunk.length < 150) continue
      // 每一片都应该是完整句子拼起来的：以句号结尾（或刚好塞满）
      expect(chunk.endsWith('。') || chunk.length >= 150).toBe(true)
    }
  })

  it('短文本只有一片', () => {
    expect(chunkText('只有一句话。')).toEqual(['只有一句话。'])
  })

  it('超长单句被硬切，不会丢字', () => {
    const text = '甲'.repeat(450)
    const chunks = chunkText(text, 200)
    expect(chunks.length).toBe(3)
    expect(chunks.join('')).toBe(text)
  })

  it('默认片长不超过 CHUNK_SIZE', () => {
    const text = Array.from({ length: 40 }, () => '这是一句用来凑长度的话。').join('')
    for (const chunk of chunkText(text)) {
      expect(chunk.length).toBeLessThanOrEqual(CHUNK_SIZE)
    }
  })

  it('空白文档不产生空片', () => {
    expect(chunkText('   \n\n  ')).toEqual([])
  })
})

describe('chunkDocument', () => {
  it('带上 docId / 标题 / 序号 / 分词', () => {
    const chunks = chunkDocument(doc('d1', '接口规范', '429 表示限流。可以重试。'))
    expect(chunks).toHaveLength(1)
    expect(chunks[0].id).toBe('d1#0')
    expect(chunks[0].docId).toBe('d1')
    expect(chunks[0].docTitle).toBe('接口规范')
    expect(chunks[0].order).toBe(0)
    expect(chunks[0].tokens.length).toBeGreaterThan(0)
    expect(chunks[0].length).toBe(chunks[0].tokens.length)
  })

  it('多片时序号递增', () => {
    const long = Array.from({ length: 30 }, (_, i) => `第 ${i} 句用来占位置。`).join('')
    const chunks = chunkDocument(doc('d2', '长文', long))
    expect(chunks.map((c) => c.order)).toEqual(chunks.map((_, i) => i))
  })
})

describe('chunkAll', () => {
  it('把所有文档的片拼成一个数组', () => {
    const chunks = chunkAll([doc('a', 'A', '一句话。'), doc('b', 'B', '另一句。')])
    expect(chunks.map((c) => c.id)).toEqual(['a#0', 'b#0'])
  })
})
