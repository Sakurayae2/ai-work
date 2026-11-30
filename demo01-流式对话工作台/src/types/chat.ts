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
  }
}

export interface Session {
  id: string
  title: string
  createdAt: number
  updatedAt: number
}

/** 发给 provider 的最小请求体，和各家的接口解耦 */
export interface ChatRequest {
  messages: Array<{ role: Role; content: string }>
}
