/**
 * 检索：给一个问题，从切片里挑出最相关的几片。
 *
 * 用的是 **BM25**——搜索引擎里的经典打分公式，比「数一数有几个词重合」强在两个地方：
 * 1. 词越稀有越值钱（idf）：`429` 这种词出现一次就很关键，`接口` 出现十次也不稀奇；
 * 2. 文档越长越吃亏（长度归一化）：否则长文档天然占便宜。
 *
 * 公式（每个词单独算，加起来）：
 *   idf = ln(1 + (N - df + 0.5) / (df + 0.5))
 *   score = idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * len / avgLen))
 * 其中 k1 = 1.2（词频饱和速度）、b = 0.75（长度惩罚强度）。
 *
 * 倒排索引：`词 → 出现在哪些片、各几次`。查询时只遍历查询词对应的那几行，
 * 不用把整个库扫一遍。
 */

import { termFreq, tokenize, uniqueTerms } from './tokenizer'
import type { Chunk, Hit } from '../types/kb'

/** 词频饱和系数：一个词出现越多分越高，但增长会放缓 */
const K1 = 1.2
/** 长度惩罚强度：0 完全不惩罚，1 惩罚最狠 */
const B = 0.75

/**
 * 低于这个分数就当作「知识库里没有」——宁可不答，也别编。
 *
 * 这个数是拿本 demo 的 4 篇语料实测出来的，不是拍脑袋：
 * 负例最高 1.83（「退款流程一般要走几天」只撞上一个「流程」，属于巧合命中），
 * 正例最低 2.06（「按钮怎么用」），所以阈值取中间 2.0。
 * 换语料就要重新量一遍——阈值永远跟语料绑定。
 */
export const MIN_SCORE = 2

/** 倒排索引 */
export interface Index {
  chunks: Chunk[]
  /** 词 → [{ 片下标, 该词在这一片出现几次 }] */
  postings: Map<string, Array<{ idx: number; tf: number }>>
  /** 词 → 出现在几片里（算 idf 用） */
  df: Map<string, number>
  /** 平均片长（词数），算长度归一化用 */
  avgLen: number
  /** 词条总数 */
  terms: number
}

/** 建索引：一遍扫完，O(总词数) */
export function buildIndex(chunks: Chunk[]): Index {
  const postings = new Map<string, Array<{ idx: number; tf: number }>>()
  const df = new Map<string, number>()
  let totalLen = 0

  chunks.forEach((chunk, idx) => {
    totalLen += chunk.length
    const tf = termFreq(chunk.tokens)
    for (const [term, count] of tf) {
      const list = postings.get(term)
      if (list) list.push({ idx, tf: count })
      else postings.set(term, [{ idx, tf: count }])
      df.set(term, (df.get(term) ?? 0) + 1)
    }
  })

  return {
    chunks,
    postings,
    df,
    avgLen: chunks.length ? totalLen / chunks.length : 0,
    terms: postings.size,
  }
}

/** 单个词的 idf */
export function idf(df: number, total: number): number {
  return Math.log(1 + (total - df + 0.5) / (df + 0.5))
}

/**
 * 词的权重：数字 / 英文标识符（429、ETag、BM25）在技术问题里通常才是「主语」，
 * 中文 bigram 一大半是噪声（「什么」「要不」「要重」）。
 *
 * 不加权的时候，「429 是什么错误」会被「500 表示…错误，可以重试」这片抢走——
 * 因为它同时撞上「错误」「重试」两个词，分加起来更高。加权重后 429 才排第一。
 * 系数 2.2 是拿本 demo 的问答对量的，不是理论值。
 */
export function termWeight(term: string): number {
  return /[\dA-Za-z]/.test(term) ? 2.2 : 1
}

/**
 * 检索：返回分数最高的 k 片。
 *
 * @param query 用户问的那句话
 * @param k 最多返回几片（默认 4）
 * @param minScore 低于它就不算命中
 */
export function search(
  index: Index,
  query: string,
  k = 4,
  minScore = MIN_SCORE,
): Hit[] {
  const total = index.chunks.length
  if (!total) return []

  const terms = uniqueTerms(tokenize(query))
  if (!terms.length) return []

  // 累加每个候选片的分数
  const scores = new Map<number, number>()
  const matched = new Map<number, Set<string>>()

  for (const term of terms) {
    const list = index.postings.get(term)
    if (!list) continue
    const score = idf(index.df.get(term) ?? 0, total) * termWeight(term)

    for (const { idx, tf } of list) {
      const len = index.chunks[idx].length
      const norm = K1 * (1 - B + (B * len) / (index.avgLen || 1))
      const value = (score * (tf * (K1 + 1))) / (tf + norm)
      scores.set(idx, (scores.get(idx) ?? 0) + value)
      const set = matched.get(idx) ?? new Set<string>()
      set.add(term)
      matched.set(idx, set)
    }
  }

  const hits: Hit[] = []
  for (const [idx, score] of scores) {
    if (score < minScore) continue
    hits.push({
      chunk: index.chunks[idx],
      score: Number(score.toFixed(3)),
      matched: [...(matched.get(idx) ?? [])],
    })
  }

  hits.sort((a, b) => b.score - a.score)
  return hits.slice(0, k)
}

/** 把文本按「命中词」切成片段，界面用来高亮 */
export interface Segment {
  text: string
  hit: boolean
}

/**
 * 高亮切分：把原句拆成「命中 / 没命中」交替的小段。
 *
 * 因为分词是 bigram，这里直接按字符串找子串，不做词边界判断——
 * 中文本来也没有词边界，够用。
 */
export function highlight(text: string, terms: string[]): Segment[] {
  const keys = terms.filter((t) => t.length >= 2).sort((a, b) => b.length - a.length)
  if (!keys.length) return [{ text, hit: false }]

  const segments: Segment[] = []
  let cursor = 0
  const lower = text.toLowerCase()

  while (cursor < text.length) {
    let best = -1
    let bestKey = ''
    for (const key of keys) {
      const at = lower.indexOf(key, cursor)
      if (at !== -1 && (best === -1 || at < best)) {
        best = at
        bestKey = key
      }
    }
    if (best === -1) {
      segments.push({ text: text.slice(cursor), hit: false })
      break
    }
    if (best > cursor) segments.push({ text: text.slice(cursor, best), hit: false })
    segments.push({ text: text.slice(best, best + bestKey.length), hit: true })
    cursor = best + bestKey.length
  }
  return segments
}
