/**
 * 状态机：吃一条事件，吐一个新状态。**纯函数**，不碰时间、不碰随机、不碰 DOM。
 *
 * 为什么要单独拿出来：
 * - 能穷举测试（同一串事件永远得到同一个状态）；
 * - 界面只是「把 state 画出来」，不会出现「两个地方各改一半」的乱账；
 * - 将来要做「事件回放」（把一次问答的事件存下来重放），直接喂给这个函数就行。
 */

import type { Citation, KbEvent, KbState, LogEntry } from '../types/kb'

/** 日志最多留多少条，防止长会话把内存吃满 */
export const MAX_LOGS = 200

/** 初始状态：知识库还是空的，什么都没问 */
export function createKbState(): KbState {
  return {
    phase: 'idle',
    docs: [],
    hits: [],
    answer: '',
    citations: [],
    stats: {
      docs: 0,
      chunks: 0,
      terms: 0,
      hits: 0,
      retrieveMs: 0,
      answerTokens: 0,
    },
    logs: [],
  }
}

/** 追加一条日志，超出上限就从最老的开始丢 */
function pushLog(logs: LogEntry[], entry: LogEntry): LogEntry[] {
  const next = [...logs, entry]
  return next.length > MAX_LOGS ? next.slice(next.length - MAX_LOGS) : next
}

/** 按 index 找一条引用，界面点角标时用 */
export function findCitation(state: KbState, index: number): Citation | undefined {
  return state.citations.find((item) => item.index === index)
}

/** 正在忙（建索引 / 检索 / 回答）的时候，输入框应该禁用 */
export function isBusy(state: KbState): boolean {
  return state.phase === 'indexing' || state.phase === 'retrieving' || state.phase === 'answering'
}

/**
 * 核心：状态迁移。
 *
 * 三种「迟到事件」的处理方式，是这里最容易写错的地方：
 * 1. 未知文档的 doc:indexed —— 忽略（文档可能已经被删了）；
 * 2. 没在检索却收到 query:retrieve —— 忽略（上一轮被取消了）；
 * 3. 没在回答却收到 answer:delta —— 忽略（停止之后异步还在吐）。
 */
export function reduceEvent(state: KbState, event: KbEvent): KbState {
  switch (event.type) {
    case 'docs:ready':
      return { ...state, docs: event.docs, phase: 'idle' }

    case 'doc:indexing':
      return {
        ...state,
        phase: 'indexing',
        docs: state.docs.map((doc) =>
          doc.id === event.docId ? { ...doc, status: 'indexing' } : doc,
        ),
      }

    case 'doc:indexed':
      return {
        ...state,
        docs: state.docs.map((doc) =>
          doc.id === event.docId
            ? { ...doc, status: 'ready', chunks: event.chunks, ms: event.ms }
            : doc,
        ),
      }

    case 'doc:failed':
      return {
        ...state,
        docs: state.docs.map((doc) =>
          doc.id === event.docId ? { ...doc, status: 'failed', error: event.error } : doc,
        ),
      }

    case 'library:indexed':
      return {
        ...state,
        phase: 'idle',
        stats: {
          ...state.stats,
          docs: event.docs,
          chunks: event.chunks,
          terms: event.terms,
        },
      }

    case 'query:start':
      return {
        ...state,
        phase: 'retrieving',
        answer: '',
        citations: [],
        hits: [],
        stats: { ...state.stats, hits: 0, retrieveMs: 0, answerTokens: 0 },
      }

    case 'query:retrieve':
      return {
        ...state,
        // 检索完就知道要不要拒答：没命中就不进入「回答中」
        phase: event.refused ? 'refused' : 'answering',
        hits: event.hits,
        stats: { ...state.stats, hits: event.hits.length, retrieveMs: event.ms },
      }

    case 'answer:delta':
      // 已经结束了还来 delta：说明是上一轮的残包，丢掉。
      // refused 也算「在往外吐字」——拒答那句话也是逐字流出来的，只是不引用任何文档。
      if (state.phase !== 'answering' && state.phase !== 'refused') return state
      return { ...state, answer: state.answer + event.text }

    case 'answer:citation':
      if (state.citations.some((item) => item.index === event.citation.index)) return state
      return { ...state, citations: [...state.citations, event.citation] }

    case 'answer:done':
      return {
        ...state,
        phase: event.refused ? 'refused' : 'done',
        answer: event.answer,
        stats: { ...state.stats, answerTokens: event.tokens },
      }

    case 'log':
      return { ...state, logs: pushLog(state.logs, event.entry) }

    case 'error':
      return {
        ...state,
        phase: 'idle',
        logs: pushLog(state.logs, {
          id: `err-${Date.now()}`,
          at: Date.now(),
          level: 'error',
          kind: 'error',
          text: event.message,
        }),
      }

    default:
      return state
  }
}
