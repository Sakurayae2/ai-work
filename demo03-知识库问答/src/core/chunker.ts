/**
 * 切片（chunking）：把一篇文档切成检索的最小单位。
 *
 * 两个坑：
 * 1. 固定长度硬切会把一句话拦腰截断，引用出来是半句——所以这里**只在句末下刀**；
 * 2. 片太大（比如整篇）会导致「命中一片就引用一大段」，片太小又丢上下文——
 *    200 字左右是中文技术文档的经验值。
 *
 * 注意：这里**不做滑动窗口重叠**。重叠会让同一句话同时出现在两片里，
 * 界面上就会出现「引用 1 和引用 2 内容一样」。宁可偶尔丢一点上下文，也不要重复引用。
 */

import { tokenize } from './tokenizer'
import type { Chunk, Doc } from '../types/kb'

/** 一片的目标字数 */
export const CHUNK_SIZE = 200

/** 句子结束符：中英文句号、问号、感叹号、分号、换行 */
const SENTENCE_END = /(?<=[。！？!?；;\n])/

/**
 * 按句末切句。保留标点，这样引用出来是完整的一句话。
 *
 * @example splitSentences('第一句。第二句！') // ['第一句。', '第二句！']
 */
export function splitSentences(text: string): string[] {
  return text
    .split(SENTENCE_END)
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * 把整篇文本切成若干片。
 *
 * 做法：一句一句往当前片里塞，塞不下（超过 size）就收片、另起一片。
 * 单独一句就超过 size 的（比如一个超长代码块），只能硬切。
 */
export function chunkText(text: string, size: number = CHUNK_SIZE): string[] {
  const sentences = splitSentences(text)
  const chunks: string[] = []
  let buffer = ''

  const flush = () => {
    if (buffer.trim()) chunks.push(buffer.trim())
    buffer = ''
  }

  for (const sentence of sentences) {
    // 单句超长：先收掉手上的，再把这一句按 size 硬切
    if (sentence.length > size) {
      flush()
      for (let i = 0; i < sentence.length; i += size) {
        chunks.push(sentence.slice(i, i + size).trim())
      }
      continue
    }
    if (buffer.length + sentence.length > size) flush()
    buffer += sentence
  }
  flush()
  return chunks.filter(Boolean)
}

/**
 * 把一篇文档切成分片对象（带 docId、序号、分词结果）。
 *
 * 分词在**建索引时**做一次就存起来，检索时直接复用——这是性能上最省的一刀。
 */
export function chunkDocument(doc: Doc, size: number = CHUNK_SIZE): Chunk[] {
  return chunkText(doc.raw, size).map((text, order) => {
    const tokens = tokenize(text)
    return {
      id: `${doc.id}#${order}`,
      docId: doc.id,
      docTitle: doc.title,
      order,
      text,
      tokens,
      length: tokens.length,
    }
  })
}

/** 一次把所有文档都切了 */
export function chunkAll(docs: Doc[], size: number = CHUNK_SIZE): Chunk[] {
  return docs.flatMap((doc) => chunkDocument(doc, size))
}
