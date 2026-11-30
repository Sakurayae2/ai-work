import type { ChatRequest } from '../types/chat'

/**
 * 统一协议：给定请求，返回一个 SSE 格式的字节流。
 * mock 和真实接口都返回 ReadableStream，上层完全无感。
 */
export type ChatProvider = (
  req: ChatRequest,
  signal: AbortSignal
) => Promise<ReadableStream<Uint8Array>>