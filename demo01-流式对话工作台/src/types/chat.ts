export type Role = 'user' | 'assistant' | 'system'

export type MessageStatus =
  | 'pending'    // 已创建，还没收到第一个字
  | 'streaming'  // 正在流
  | 'done'
  | 'error'
  | 'aborted'

export interface Message {
  id: string
  sessionId: string
  role: Role
  content: string
  status: MessageStatus
  createdAt: number
  error?: string
  /** 性能与埋点：首字延迟、总耗时、估算 token 数 */
  meta?: {
    ttft?: number
    duration?: number
    chars?: number
    /**
     * 推理型模型的「思考字数」。
     *
     * 有些模型（比如不带 v3 后缀的推理版）先吐 `delta.reasoning_content`、
     * 最后才吐正文。这段时间界面必须还在动，否则用户以为卡死了。
     * 字数只用来做「正在思考 · 已思考 128 字」这种进度提示，不参与内容。
     */
    thinkingChars?: number
  }
}

export interface Session {
  id: string
  title: string
  createdAt: number
  updatedAt: number
}

/**
 * 真正存在内存（以后存 IndexedDB）里的会话：消息跟着会话走。
 * 为什么不把消息单独放一个全局数组：切会话时就得「先存回去、再读出来」同步两处，
 * 漏一处就是串台。消息挂在会话里，只有一个真源头。
 */
export interface SessionRecord extends Session {
  messages: Message[]
}

/** 发给 provider 的最小请求体，和各家的接口解耦 */
export interface ChatRequest {
  messages: Array<{ role: Role; content: string }>
}
