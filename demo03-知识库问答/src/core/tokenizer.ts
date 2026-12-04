/**
 * 中文没有空格，检索之前必须先切成「词」。
 *
 * 这里**不引第三方分词库**，用的是最简单的二元切分（bigram）：
 * 「错误码」→「错误」「误码」。效果不如 jieba，但零依赖、够用，而且行为可预测——
 * 这一点在做演示时比准确率更重要：面试官问「为什么这么切」你能答上来。
 *
 * 规则：
 * 1. 英文/数字整词保留（`cache-control`、`429`），别切碎；
 * 2. 中文按两个字一组滑窗；
 * 3. 只剩一个字的时候保留那个字（否则「锁」这种单字查询永远搜不到）；
 * 4. 去掉一批没信息量的停用词（「的了」「我们」这类），BM25 的分数会干净很多。
 */

/** 切词时先干掉的标点与空白 */
const SPLITTER = /[\s，。！？；：、""''（）()《》〈〉【】\[\]{}<>/\\|+=*_~`@#$%^&!?,.;:'"-]+/

/** 没有信息量的词，命中它们不加分 */
const STOP = new Set([
  '的了', '了的', '我们', '你们', '他们', '这个', '那个', '什么', '怎么', '可以',
  '一下', '一个', '就是', '还是', '如果', '因为', '所以', '但是', '然后', '现在',
  '的', '了', '是', '在', '和', '与', '也', '就', '都', '有', '没', '不', '这', '那',
])

/** 英文词：字母数字开头，允许中间出现 . _ - */
const ASCII_WORD = /[a-z0-9][a-z0-9._-]*/g

/**
 * 把一段文本切成词。
 *
 * @example
 * tokenize('错误码 429 表示限流')  // ['错误', '误码', '429', '表示', '示限', '限流']
 */
export function tokenize(text: string): string[] {
  const out: string[] = []
  for (const piece of text.toLowerCase().split(SPLITTER)) {
    if (!piece) continue

    // 纯英文/数字：整词保留
    if (/^[a-z0-9][a-z0-9._-]*$/.test(piece)) {
      if (!STOP.has(piece)) out.push(piece)
      continue
    }

    // 混排：先抽英文词，再把剩下的中文按两字滑窗
    const ascii = piece.match(ASCII_WORD) ?? []
    for (const word of ascii) {
      if (!STOP.has(word)) out.push(word)
    }

    const cjk = piece.replace(ASCII_WORD, '').replace(/[^a-z0-9\u4e00-\u9fa5]/g, '')
    if (!cjk) continue
    if (cjk.length === 1) {
      if (!STOP.has(cjk)) out.push(cjk)
      continue
    }
    for (let i = 0; i + 1 < cjk.length; i += 1) {
      const bi = cjk.slice(i, i + 2)
      if (!STOP.has(bi)) out.push(bi)
    }
  }
  return out
}

/** 词频表：某个词在这片里出现了几次。BM25 要用 */
export function termFreq(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>()
  for (const token of tokens) tf.set(token, (tf.get(token) ?? 0) + 1)
  return tf
}

/** 去重后的词集合，用来算「查询命中了哪些词」 */
export function uniqueTerms(tokens: string[]): string[] {
  return [...new Set(tokens)]
}
