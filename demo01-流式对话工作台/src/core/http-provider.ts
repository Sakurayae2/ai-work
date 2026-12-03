import type { ChatRequest } from '../types/chat'
import type { ChatProvider } from './provider'
import type { MockScriptSource } from './mock-provider'
import { createMockProvider } from './mock-provider'

/**
 * 真实接口的 provider。
 *
 * 为什么它比 mock 麻烦三倍：
 * 1. 各家的流式格式不一样 —— OpenAI 兼容接口吐的是
 *    `data: {"choices":[{"delta":{"content":"字"}}]}`，
 *    而我们的引擎只认 `data: {"delta":"字"}`。
 *    **协议转换放在 provider 里**，引擎一行都不用改（这是分层红利）。
 * 2. 错误有四种完全不同的形态：配置错、网络断、HTTP 4xx/5xx、返回体为空。
 *    不区分就只能给用户一句「出错了」，面试官一问就露馅。
 * 3. 超时、取消、连接释放都要自己管，漏一个就是内存泄漏或者永远转圈。
 */

export interface HttpProviderConfig {
  /** 完整地址，例如 https://api.deepseek.com/chat/completions */
  endpoint: string
  apiKey: string
  model: string
  /** 额外请求头（有的代理要求自定义鉴权头） */
  headers?: Record<string, string>
  /** 首字超时（毫秒）：只覆盖「等到响应头」，不限制整段流的长短 */
  timeoutMs?: number
  /**
   * 鉴权方式。`none` 用于「本地代理」模式：
   * 浏览器里根本没有厂商 Key，鉴权在代理那一侧用环境变量完成。
   * 别小看这一个字段 —— 它正是「Key 不进浏览器」的开关。
   */
  authorization?: 'bearer' | 'none'
}

export type HttpErrorCode = 'config' | 'network' | 'http' | 'empty' | 'timeout'

export class HttpProviderError extends Error {
  readonly code: HttpErrorCode
  readonly status?: number

  constructor(code: HttpErrorCode, message: string, status?: number) {
    super(message)
    this.name = 'HttpProviderError'
    this.code = code
    this.status = status
  }
}

const DEFAULT_TIMEOUT_MS = 60_000
/** 错误响应体最多回显多少字，免得把一整页 HTML 塞进气泡 */
const MAX_ERROR_BODY = 300

declare global {
  interface ImportMetaEnv {
    readonly VITE_CHAT_API_URL?: string
    readonly VITE_CHAT_API_KEY?: string
    readonly VITE_CHAT_MODEL?: string
  }
}

/**
 * 从环境变量读配置。没有 key 或没有地址就返回 null ——
 * 调用方据此决定「用 mock」，这是「面试官零配置可玩」的守门人。
 */
export function readHttpConfig(env: ImportMetaEnv = import.meta.env): HttpProviderConfig | null {
  const endpoint = (env.VITE_CHAT_API_URL ?? '').trim()
  const apiKey = (env.VITE_CHAT_API_KEY ?? '').trim()
  if (!endpoint || !apiKey) return null

  return {
    endpoint,
    apiKey,
    model: (env.VITE_CHAT_MODEL ?? '').trim() || 'deepseek-chat',
  }
}

export function createHttpProvider(config: HttpProviderConfig): ChatProvider {
  return async (req: ChatRequest, signal: AbortSignal) => {
    const body = JSON.stringify({
      model: config.model,
      messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
      stream: true,
    })

    // 三个「谁来取消」的来源要合并：用户点停止（signal）、超时（timer）、页面卸载（signal 也会触发）
    const controller = new AbortController()
    const forwardAbort = () => controller.abort()
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', forwardAbort, { once: true })

    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, config.timeoutMs ?? DEFAULT_TIMEOUT_MS)

    let upstream: Response
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...config.headers,
      }
      // 代理模式下浏览器不该带厂商 Key；这里显式判断，避免「空 Bearer 」被某些网关当成鉴权失败
      if ((config.authorization ?? 'bearer') === 'bearer') {
        headers.Authorization = `Bearer ${config.apiKey}`
      }

      upstream = await fetch(config.endpoint, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal,
      })
    } catch (err) {
      clearTimeout(timer)
      signal.removeEventListener('abort', forwardAbort)
      if (timedOut) {
        throw new HttpProviderError('timeout', `等了 ${(config.timeoutMs ?? DEFAULT_TIMEOUT_MS) / 1000} 秒还没等到响应，先停一下`)
      }
      // 用户主动取消：原样抛出 AbortError，上层靠 err.name 识别，不能当成「失败」弹红字
      if (signal.aborted) throw err
      /*
       * fetch 被 CORS 拦下时只会抛一个 TypeError（状态码读不到、响应头也读不到），
       * 而「浏览器直连第三方 API」最常见的失败原因就是 CORS 或地址写错。
       * 所以把排查线索直接写进文案 —— 让人对着 Failed to fetch 发呆是最差的体验。
       */
      const hint = err instanceof TypeError ? '；若是刚换数据源，先点「测试连接」排查 CORS / 地址' : ''
      throw new HttpProviderError('network', `连不上接口（网络断了或地址写错了）${hint}`)
    }

    // 响应头到了就可以撤掉首字超时；后面的流有多长由用户决定
    clearTimeout(timer)

    if (!upstream.ok) {
      signal.removeEventListener('abort', forwardAbort)
      const detail = await readErrorBody(upstream)
      throw new HttpProviderError(
        'http',
        `接口返回 ${upstream.status}${detail ? `：${detail}` : ''}`,
        upstream.status,
      )
    }

    if (!upstream.body) {
      signal.removeEventListener('abort', forwardAbort)
      throw new HttpProviderError('empty', '接口没有返回流式响应体（是不是没带 stream: true？）')
    }

    return adaptOpenAiStream(upstream.body, () => signal.removeEventListener('abort', forwardAbort))
  }
}

/** HTTP 错误体可能是 JSON 也可能是 HTML，统一压成一行短文本 */
async function readErrorBody(res: Response): Promise<string> {
  try {
    const text = (await res.text()).trim()
    if (!text) return ''
    try {
      const json = JSON.parse(text) as { error?: { message?: string } | string; message?: string }
      const message =
        typeof json.error === 'string' ? json.error : (json.error?.message ?? json.message ?? '')
      if (message) return message.slice(0, MAX_ERROR_BODY)
    } catch {
      // 不是 JSON，按纯文本处理
    }
    return text.slice(0, MAX_ERROR_BODY)
  } catch {
    return ''
  }
}

/**
 * 把 OpenAI 兼容的 SSE 流翻译成我们引擎认识的格式。
 *
 * 输入：`data: {"choices":[{"delta":{"content":"武"}}]}\n\n`
 * 输出：`data: {"delta":"武"}\n\n`
 *
 * 只做三件事：切事件、取 content、遇到 [DONE] 收尾。
 * 解析细节（半包、CRLF、多行 data）全在 sse-parser 里，这里不重复实现 ——
 * 那是设计文档 §7 明确点名「别复制粘贴解析逻辑」的地方。
 */
export function adaptOpenAiStream(
  upstream: ReadableStream<Uint8Array>,
  onClose?: () => void,
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  let buffer = ''
  /** 上游有没有自己发过 [DONE]：发过就别重复补，免得引擎收到两个结束信号 */
  let sawDone = false

  const reader = upstream.getReader()

  const cleanup = () => {
    onClose?.()
    reader.cancel().catch(() => {
      /* 上游已经关了，取消失败无所谓 */
    })
  }

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        // 可能读到一堆「不产出字」的块（心跳、role 帧、空事件），
        // 所以这里要一直读到**真的产出一条 data** 才收手，否则消费者会永远等下去
        for (;;) {
          const { done, value } = await reader.read()
          if (done) {
            // 上游没吐 [DONE] 就断了：补一个，让引擎走正常的收尾分支
            if (!sawDone) {
              flushTail(buffer, controller, encoder)
              controller.enqueue(encoder.encode('data: [DONE]\n\n'))
            }
            controller.close()
            cleanup()
            return
          }

          buffer += decoder.decode(value, { stream: true })
          buffer = buffer.replace(/\r\n/g, '\n')

          let produced = false
          let index = buffer.indexOf('\n\n')
          while (index >= 0) {
            const raw = buffer.slice(0, index)
            buffer = buffer.slice(index + 2)
            const kind = emitEvent(raw, controller, encoder)
            if (kind === 'done') sawDone = true
            if (kind !== 'none') produced = true
            index = buffer.indexOf('\n\n')
          }
          if (produced) return
        }
      } catch (err) {
        cleanup()
        controller.error(err)
      }
    },
    cancel() {
      cleanup()
    },
  })
}

function emitEvent(
  raw: string,
  controller: ReadableStreamDefaultController<Uint8Array>,
  encoder: TextEncoder,
): 'done' | 'data' | 'reasoning' | 'none' {
  const payloads: string[] = []
  for (const line of raw.split('\n')) {
    if (!line.startsWith('data:')) continue
    payloads.push(line.slice(5).replace(/^ /, ''))
  }
  // 一个事件块里有多行 data 时，SSE 规范要求用换行拼起来
  const payload = payloads.join('\n').trim()
  if (!payload) return 'none'

  if (payload === '[DONE]') {
    controller.enqueue(encoder.encode('data: [DONE]\n\n'))
    return 'done'
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(payload)
  } catch {
    // 半截 JSON（网络切断）或厂商心跳，丢掉即可，不要整条流报错
    return 'none'
  }

  const chunk = parsed as {
    choices?: Array<{ delta?: { content?: string | null; reasoning_content?: string | null } }>
    error?: { message?: string } | string
  }

  if (chunk.error) {
    const message = typeof chunk.error === 'string' ? chunk.error : (chunk.error.message ?? '接口返回了错误')
    throw new HttpProviderError('http', message)
  }

  const delta = chunk.choices?.[0]?.delta?.content
  if (typeof delta === 'string' && delta.length > 0) {
    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta })}\n\n`))
    return 'data'
  }

  /**
   * 推理型模型（实测 deepseek-flash / deepseek-v4-pro 就是这样）会先吐一大段
   * `reasoning_content`，最后才吐 `content`。如果不透传，前端在思考的十几秒里
   * 一个字都收不到，用户会以为死机了。这里单独打一个 `{"reasoning":"..."}` 帧，
   * 由引擎拿去做「正在思考 · 已思考 N 字」的进度提示，绝不混进正文。
   */
  const reasoning = chunk.choices?.[0]?.delta?.reasoning_content
  if (typeof reasoning === 'string' && reasoning.length > 0) {
    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ reasoning })}\n\n`))
    return 'reasoning'
  }

  return 'none'
}

/** 上游断在半截时，尽量把缓冲区里最后一个完整事件吐出去，别丢字 */
function flushTail(
  buffer: string,
  controller: ReadableStreamDefaultController<Uint8Array>,
  encoder: TextEncoder,
): void {
  const tail = buffer.trim()
  if (!tail) return
  try {
    emitEvent(tail, controller, encoder)
  } catch {
    // 尾巴不完整就算了
  }
}

export interface ProviderSelection {
  provider: ChatProvider
  mode: 'mock' | 'http'
  /** 给 UI 显示的说明（鼠标悬停能看到为什么是这个模式） */
  reason: string
}

/**
 * 选 provider：默认 mock，配了 key 才走真实接口。
 *
 * 优先级：URL 参数 > 环境变量 > mock。
 * - `?mock=1` / `?mock=long` / `?mock=error`：强制 mock（演示和面试现场都用它）
 * - `?mock=0`：强制真实接口（配了 key 却想切回来时用）
 */
export function selectProvider(
  script: MockScriptSource,
  search: string = typeof window === 'undefined' ? '' : window.location.search,
): ProviderSelection {
  const params = new URLSearchParams(search)
  const explicit = params.get('mock')
  const config = readHttpConfig()

  if (explicit !== null && explicit !== '0') {
    return { provider: createMockProvider(script), mode: 'mock', reason: 'URL 指定了 mock 模式' }
  }
  if (!config) {
    return {
      provider: createMockProvider(script),
      mode: 'mock',
      reason: '没有配置 VITE_CHAT_API_KEY，自动使用 mock',
    }
  }
  return {
    provider: createHttpProvider(config),
    mode: 'http',
    reason: `${config.endpoint} · ${config.model}`,
  }
}
