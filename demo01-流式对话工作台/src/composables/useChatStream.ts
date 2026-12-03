/**
 * 流式引擎：provider 的字节流 → SSE 事件 → JSON.delta → 按帧批量交给 UI。
 *
 * 这一层故意**不 import store**，只通过 handlers 回调往外吐。好处有两个：
 *   1. 可以先只 console.log 调试（实施手册 §2.3：先只打日志，不接 store）
 *   2. 将来接 D2 写作台时，同一个引擎换个 store 就能用
 */
import { ref, type Ref } from 'vue'
import { SSEParser } from '../core/sse-parser'
import type { ChatProvider } from '../core/provider'
import type { ChatRequest } from '../types/chat'

/** 三态。用联合类型而不是三个 boolean，否则会出现 idle && streaming 同时为 true */
export type StreamPhase = 'idle' | 'connecting' | 'streaming'

export interface StreamHandlers {
  onDelta: (text: string) => void
  onDone: () => void
  onError: (err: unknown) => void
  /**
   * 可选：推理型模型的思考增量。
   * 不是正文，只用来让界面在「还没吐第一个字」的那段时间保持活着的感觉。
   */
  onReasoning?: (text: string) => void
}

export interface StreamOptions {
  /** 默认 requestAnimationFrame；Node / 测试环境没有 rAF，自动降级成 setTimeout(16) */
  schedule?: (cb: () => void) => number
  cancelSchedule?: (id: number) => void
}

function defaultSchedule(cb: () => void): number {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(cb)
  return setTimeout(cb, 16) as unknown as number
}

function defaultCancelSchedule(id: number): void {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id)
  else clearTimeout(id as unknown as ReturnType<typeof setTimeout>)
}

function isAbortError(err: unknown): boolean {
  // 浏览器里 abort 抛的是 DOMException，不是 Error 子类，所以只能看 name
  return typeof err === 'object' && err !== null && (err as { name?: string }).name === 'AbortError'
}

/**
 * data 可能是 {"delta":"..."}，也可能是 keep-alive、空包、半截 JSON。
 * 解析失败就当这包不存在——这里一抛异常，整个流就断了。
 */
function readDelta(data: string): string {
  try {
    const parsed: unknown = JSON.parse(data)
    if (parsed && typeof parsed === 'object') {
      const delta = (parsed as { delta?: unknown }).delta
      if (typeof delta === 'string') return delta
    }
  } catch {
    /* 忽略非 JSON 包 */
  }
  return ''
}

/** 推理型模型的思考增量：只用来表示「还活着」，不写进正文 */
function readReasoning(data: string): string {
  try {
    const parsed: unknown = JSON.parse(data)
    if (parsed && typeof parsed === 'object') {
      const reasoning = (parsed as { reasoning?: unknown }).reasoning
      if (typeof reasoning === 'string') return reasoning
    }
  } catch {
    /* 忽略 */
  }
  return ''
}

export interface ChatStream {
  phase: Ref<StreamPhase>
  start: (req: ChatRequest, handlers: StreamHandlers) => Promise<void>
  stop: () => void
  /**
   * 换数据源（mock ⇄ 真实接口）。
   *
   * 为什么不是「重建一个 useChatStream」：那样 phase、当前流、排队中的帧全都要搬家，
   * 换模型这一下很容易把正在生成的那条消息打断成半截。
   * 这里只换一个变量，引擎的其余部分完全不知道发生了什么 —— 分层红利。
   * 调用方负责在**切换前**先 stop()，因为换 provider 不该自动掐断用户正在看的回答。
   */
  setProvider: (next: ChatProvider) => void
}

export function useChatStream(initialProvider: ChatProvider, options: StreamOptions = {}): ChatStream {
  const phase = ref<StreamPhase>('idle')
  const schedule = options.schedule ?? defaultSchedule
  const cancelSchedule = options.cancelSchedule ?? defaultCancelSchedule

  /** 当前数据源；setProvider 会替换它 */
  let provider: ChatProvider = initialProvider

  let controller: AbortController | null = null
  /** 每开一轮新流 +1；旧流的回调靠它失效，这是防串台的关键 */
  let runId = 0
  let frameId: number | null = null
  /** 攒着还没交出去的字。刻意是普通变量，不进响应式——每秒写 30 次不能都过 Proxy */
  let buffer = ''
  let activeHandlers: StreamHandlers | null = null

  /** 立刻把攒着的字一次性交出去（一帧最多一次 onDelta） */
  function flush(): void {
    if (frameId !== null) {
      cancelSchedule(frameId)
      frameId = null
    }
    if (!buffer) return
    const delta = buffer
    buffer = ''
    activeHandlers?.onDelta(delta)
  }

  /** 收到一段增量：先攒着，本帧还没排过 rAF 就排一个 */
  function push(text: string): void {
    buffer += text
    if (frameId !== null) return
    frameId = schedule(() => {
      frameId = null
      const delta = buffer
      buffer = ''
      if (delta) activeHandlers?.onDelta(delta)
    })
  }

  async function start(req: ChatRequest, handlers: StreamHandlers): Promise<void> {
    stop() // 上一轮还在流就直接掐掉，避免两条流同时往一个消息里写
    const myRun = ++runId
    activeHandlers = handlers

    const ac = new AbortController()
    controller = ac
    phase.value = 'connecting'

    try {
      const stream = await provider(req, ac.signal)
      const reader = stream.getReader()
      const parser = new SSEParser()

      for (;;) {
        const { done, value } = await reader.read()
        // 已经被新的一轮流替换掉了：旧流的字绝不能写进新消息里（串台）
        if (myRun !== runId) return
        if (done) break
        if (!value) continue

        for (const evt of parser.feed(value)) {
          if (evt.data === '[DONE]') {
            // 收尾三个分支（done / error / abort）都必须 flush，否则最后几个字会丢
            flush()
            phase.value = 'idle'
            handlers.onDone()
            return
          }
          const delta = readDelta(evt.data)
          if (!delta) {
            // 不是正文，可能是推理增量：交给 UI 做「正在思考」的进度提示
            const reasoning = readReasoning(evt.data)
            if (reasoning) handlers.onReasoning?.(reasoning)
            continue
          }
          if (phase.value === 'connecting') phase.value = 'streaming'
          push(delta)
        }
      }

      // 流结束了但没收到 [DONE]：可能是服务端不发，也可能是用户点了停止
      if (myRun !== runId) return
      flush()
      phase.value = 'idle'
      if (!ac.signal.aborted) handlers.onDone()
    } catch (err) {
      if (myRun !== runId) return
      flush() // 已经吐出来的字不能因为报错就丢掉
      phase.value = 'idle'
      if (isAbortError(err)) return // 主动取消不是错误，别在界面上弹红条
      handlers.onError(err)
    }
  }

  function stop(): void {
    controller?.abort()
    if (frameId !== null) {
      cancelSchedule(frameId)
      frameId = null
    }
    // buffer 不清空：交给 start() 的收尾分支 flush，最后几个字才不会丢
  }

  function setProvider(next: ChatProvider): void {
    if (next === provider) return
    provider = next
  }

  return { phase, start, stop, setProvider }
}
