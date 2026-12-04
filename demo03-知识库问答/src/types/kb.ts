/**
 * D3 的全部数据结构，只此一份。
 *
 * 读这个文件的顺序：Doc → Chunk → Hit → Citation → KbEvent → KbState。
 * 前面四个是「数据长什么样」，KbEvent 是「运行时会发生什么」，KbState 是「界面画什么」。
 */

/** 一篇被加进知识库的文档 */
export interface Doc {
  id: string
  /** 标题，检索结果里要显示「来自哪一篇」 */
  title: string
  /** 原始文本（md 或纯文本），切片是从它切出来的 */
  raw: string
  /** 字数，界面上显示「612 字」用 */
  chars: number
  addedAt: number
}

/** 文档解析到哪一步了（界面上的小圆点靠它） */
export interface DocState {
  id: string
  title: string
  chars: number
  /** pending 还没开始 / indexing 正在切 / ready 已索引 / failed 失败 */
  status: 'pending' | 'indexing' | 'ready' | 'failed'
  /** 切成了几片 */
  chunks: number
  /** 建索引花了多久（毫秒） */
  ms: number
  /** 失败原因 */
  error?: string
}

/**
 * 切片：检索的最小单位。
 *
 * 为什么不拿整篇文档去检索？因为一篇 600 字的文档里可能只有一句是答案，
 * 整篇丢给模型既浪费上下文又容易答偏。切成 200 字左右的碎片，命中哪片就引用哪片。
 */
export interface Chunk {
  id: string
  docId: string
  docTitle: string
  /** 在文档里的第几片，从 0 开始，用来做「上一片/下一片」 */
  order: number
  text: string
  /** 切出来的分词结果，检索时直接比这个，不用每次重切 */
  tokens: string[]
  /** 分词数量，BM25 的长度归一化要用 */
  length: number
}

/** 一条检索命中 */
export interface Hit {
  chunk: Chunk
  /** BM25 分数，越大越相关 */
  score: number
  /** 命中了查询里的哪些词，界面上要高亮 */
  matched: string[]
}

/** 答案里引用的出处，点一下就跳到原文 */
export interface Citation {
  /** 答案里的角标序号，从 1 开始 */
  index: number
  chunkId: string
  docTitle: string
  /** 被引用的那一句原文 */
  quote: string
}

/** 统计条：这次问答花了多少 */
export interface KbStats {
  docs: number
  chunks: number
  /** 索引里有多少个不同的词 */
  terms: number
  /** 这次检索命中的片数 */
  hits: number
  /** 检索耗时（毫秒） */
  retrieveMs: number
  /** 答案 token 估算 */
  answerTokens: number
}

/** 右侧日志的一行 */
export interface LogEntry {
  id: string
  at: number
  level: 'info' | 'warn' | 'error'
  kind: 'index' | 'query' | 'retrieve' | 'answer' | 'error'
  text: string
}

/**
 * 运行时能发出的事件全集。
 *
 * 规则：界面上的任何变化，都必须能在这里找到出处。找不到，说明那个变化不该出现。
 */
export type KbEvent =
  | { type: 'docs:ready'; docs: DocState[] }
  | { type: 'doc:indexing'; docId: string }
  | { type: 'doc:indexed'; docId: string; chunks: number; ms: number }
  | { type: 'doc:failed'; docId: string; error: string }
  | { type: 'library:indexed'; docs: number; chunks: number; terms: number; ms: number }
  | { type: 'query:start'; query: string }
  | { type: 'query:retrieve'; hits: Hit[]; ms: number; refused: boolean }
  | { type: 'answer:delta'; text: string }
  | { type: 'answer:citation'; citation: Citation }
  | { type: 'answer:done'; refused: boolean; answer: string; tokens: number }
  | { type: 'log'; entry: LogEntry }
  | { type: 'error'; message: string }

/** 界面画的状态。由 KbEvent 累加而来，不直接改 */
export interface KbState {
  /** idle 还没问 / indexing 建索引 / retrieving 检索中 / answering 答 / done 答完 / refused 拒答 */
  phase: 'idle' | 'indexing' | 'retrieving' | 'answering' | 'done' | 'refused'
  docs: DocState[]
  /** 当前问题的检索结果（右侧面板画它） */
  hits: Hit[]
  /** 已经流出来的答案文本 */
  answer: string
  /** 已经确认的引用 */
  citations: Citation[]
  stats: KbStats
  logs: LogEntry[]
}
