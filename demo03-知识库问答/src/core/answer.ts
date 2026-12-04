/**
 * 答案怎么来的：**没有模型参与**，是从检索结果里摘句子拼出来的。
 *
 * 为什么不接模型也要写这一段：因为「引用 + 拼接」是这个 demo 最该讲清楚的部分——
 * 真正的 RAG 里，模型也只是拿到这几片原文再组织语言；把拼接逻辑写明白，
 * 换成模型时你就知道该喂什么、该校验什么。
 *
 * 规则：
 * 1. 一个问题的答案最多引 2 片，第 3 片起不引——引太多读者不知道看哪句；
 * 2. 每片里挑「命中词最多」的一到两句，整句引用，不掐头去尾；
 * 3. 每句后面跟一个 [n] 角标，角标跟右侧检索面板一一对应。
 */

import type { Citation, Hit } from '../types/kb'
import { termWeight } from './retriever'

/** 拼出来的答案草稿 */
export interface Draft {
  text: string
  citations: Citation[]
}

/** 兜底话术：检索不到就说检索不到，绝不编 */
export const REFUSAL =
  '知识库里没有找到能支撑这个问题的依据。换个说法再问一次，或者先把相关文档加进来。\n\n' +
  '（宁可说不知道，也不要编一个看起来像真的答案。）'

/**
 * 一句话有多相关——用来挑「最相关的那句」。
 *
 * 同样按 termWeight 加权：问「429 是什么错误」，命中 429 的那句应该排第一，
 * 而不是「500 表示…错误，可以重试」这种顺手撞上两个中文词的句子。
 */
function scoreSentence(sentence: string, matched: string[]): number {
  const lower = sentence.toLowerCase()
  let score = 0
  for (const term of matched) {
    if (term.length >= 2 && lower.includes(term)) score += termWeight(term)
  }
  return score
}

/**
 * 从一片里挑出最有用的句子。
 *
 * @param text 切片原文
 * @param matched 查询命中的词
 * @param max 最多挑几句（默认 2）
 */
export function pickSentences(text: string, matched: string[], max = 2): string {
  const sentences = text
    .split(/(?<=[。！？!?\n])/)
    // 先把 markdown 标题记号去掉：切片可能把「。 ## 重试策略」粘成一句，留着很难看
    .map((s) => s.replace(/#{1,6}\s*/g, '').trim())
    // 标题本身没有信息量，不算句子
    .filter((s) => s.length > 4 && !s.startsWith('#'))

  if (!sentences.length) return text.trim()

  const ranked = sentences
    .map((sentence, index) => ({ sentence, index, score: scoreSentence(sentence, matched) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)

  const picked = (ranked.length ? ranked : sentences.map((sentence, index) => ({ sentence, index, score: 0 })))
    .slice(0, max)
    .sort((a, b) => a.index - b.index)

  return picked.map((item) => item.sentence).join('')
}

/**
 * 把检索结果拼成一段带角标的答案。
 *
 * 返回的 text 里带着 `[1]` `[2]` 这样的角标，界面渲染时会把它们变成可点的引用。
 */
export function composeAnswer(hits: Hit[]): Draft {
  if (!hits.length) return { text: REFUSAL, citations: [] }

  // 最多引 2 片；第 2 片的分数至少要到第 1 片的一半，太弱就不硬凑。
  // 为什么是 50% 而不是更严：实测里「429 是什么错误，要不要重试」的第二片正好是
  // 0.546 倍——它讲的是重试策略，不引反而答不全。宁可多引一条，也别漏掉关键信息。
  const top = hits.slice(0, 2).filter((hit, i) => i === 0 || hit.score >= hits[0].score * 0.5)
  const citations: Citation[] = []
  const parts: string[] = []

  top.forEach((hit, i) => {
    const no = i + 1
    const quote = pickSentences(hit.chunk.text, hit.matched)
    citations.push({
      index: no,
      chunkId: hit.chunk.id,
      docTitle: hit.chunk.docTitle,
      quote,
    })
    const lead = i === 0 ? `根据《${hit.chunk.docTitle}》：` : `另外，《${hit.chunk.docTitle}》里也提到：`
    parts.push(`${lead}${quote} [${no}]`)
  })

  return { text: parts.join('\n\n'), citations }
}
