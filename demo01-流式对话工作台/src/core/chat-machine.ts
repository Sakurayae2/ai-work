/**
 * 消息状态机（纯函数版）
 *
 * 为什么要单独抽出来：
 *  1) 状态原来散在五六个地方手写赋值（onDelta 里改、catch 里改、stop 里改），
 *     改一处忘一处，就会出现「已经 done 了光标还在闪」这种鬼状态；
 *  2) 纯函数不碰 ref、不碰 DOM，测试一行一个，不用开浏览器；
 *  3) 面试时能直接画这张迁移表——这是整个 Demo 里「工程味」最浓的一小块。
 *
 * 注意：这里只管**一条消息自己的状态**。
 * 「整个界面是不是正在流」是另一个东西（useChatStream 里的 phase），别混在一起。
 */
import type { MessageStatus } from '../types/chat'

/** 状态机眼里的消息：只有状态和错误信息，不关心内容 */
export interface MessageState {
  status: MessageStatus
  error?: string
}

/** 所有能作用在一条消息上的事件 */
export type MessageEvent =
  | { type: 'FIRST_DELTA' } // 收到第一个字
  | { type: 'DELTA' } // 收到后续的字
  | { type: 'DONE' } // 服务端说完了（收到 [DONE]）
  | { type: 'ABORT' } // 用户点了停止
  | { type: 'FAIL'; message: string } // 网络断了 / 服务端 500
  | { type: 'RETRY' } // 用户点了重试

export type MessageEventType = MessageEvent['type']

/**
 * 迁移表：TRANSITIONS[当前状态][事件] = 下一个状态。
 * 表里没有这一格，就表示「这个事件在这个状态下不允许」。
 */
const TRANSITIONS: Record<MessageStatus, Partial<Record<MessageEventType, MessageStatus>>> = {
  pending: {
    FIRST_DELTA: 'streaming',
    DONE: 'done', // 一个字都没吐就 [DONE]（空回复）也算正常结束，不能一直卡在 pending
    ABORT: 'aborted',
    FAIL: 'error',
  },
  streaming: {
    DELTA: 'streaming', // 自己到自己：保持 streaming（内容由调用方往上加）
    DONE: 'done',
    ABORT: 'aborted',
    FAIL: 'error',
  },
  // 终态：不允许再变。想「重新生成」就再发一条，而不是把这条改回 pending
  done: {},
  error: { RETRY: 'pending' },
  aborted: { RETRY: 'pending' },
}

/**
 * 纯函数：给一个状态 + 一个事件，算出下一个状态。
 *
 * 约定：不允许的迁移、以及「状态其实没变」的迁移，都返回**原对象**（引用相等）。
 * 调用方用 `next !== state` 就能判断「要不要通知视图更新」。
 */
export function transition(state: MessageState, event: MessageEvent): MessageState {
  const next = TRANSITIONS[state.status][event.type]
  if (!next) return state // 表里没这格 → 非法事件，原样返回

  // 失败要带上原因，否则界面上只能显示一个干巴巴的「出错了」
  if (event.type === 'FAIL') return { status: next, error: event.message }

  if (next === state.status) return state // 状态没变就别造新对象，省一次渲染
  return { status: next } // RETRY 回到 pending 时顺手把 error 清掉（新对象没有 error 字段）
}

/** 这条消息还能不能重试（界面用它决定要不要显示「重试」按钮） */
export function canRetry(status: MessageStatus): boolean {
  return TRANSITIONS[status].RETRY !== undefined
}

/** 终态：已经到了「不会再变」的状态 */
export function isTerminal(status: MessageStatus): boolean {
  return status === 'done' || status === 'error' || status === 'aborted'
}
