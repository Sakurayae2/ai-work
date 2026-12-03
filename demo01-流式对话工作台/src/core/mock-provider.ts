/**
 * Mock provider —— 假服务端。
 *
 * 关键点：它吐的是**和真实服务端一模一样的 SSE 字节**，
 * 而不是直接回调一个字符串。因为「你要测的就是解析器」：
 * 如果 mock 直连上层，解析器等于从没被跑过，接真接口那天全是 bug。
 *
 * 换真实接口时只改一行：createHttpProvider(cfg)。
 */
import type { ChatProvider } from './provider'
import type { ChatRequest } from '../types/chat'

export interface MockScript {
  /** 首字延迟(ms)：模拟模型「思考」的时间 */
  ttft: number
  /** 每块之间间隔(ms) */
  delay: number
  /** 每块几个字 */
  chunkSize: number
  /** 完整回复文本 */
  text: string
  /**
   * 吐完第 failAfter 块之后抛错（模拟服务端 500 / 网络断在半路）。
   * 不填 = 永不抛错。注意是「抛在流里」，不是直接 reject 掉整个请求——
   * 真实世界最常见的故障就是「已经吐了一半然后断」，这样测出来的错误路径才是真的。
   */
  failAfter?: number
  /** 只在第几次调用时抛错（默认 1）。这样点「重试」第二次就能成功，方便当场演示 */
  failOnCall?: number
  /**
   * 只挂**第一次**，不管它是第几次调用。
   * `failOnCall` 是按「这个 provider 的第几次请求」算的，而 provider 是全局复用的：
   * 演示报错时如果先聊过一轮，`failOnCall: 1` 就再也触发不了了。
   * `once: true` 改成按「失败过几次」算，一个会话里第一次报错、重试必成功。
   */
  once?: boolean
}

/**
 * 剧本来源：一个固定剧本，或者「每次请求现挑一个」的函数。
 * 函数会拿到这次的请求（用户刚问的那句话），所以能做到「你问诗就回诗、问代码就回代码」，
 * 真随机只留给认不出题材的输入——否则点「写首诗」却收到一段防抖代码，一眼假。
 */
export type MockScriptSource = MockScript | ((req: ChatRequest) => MockScript)

/**
 * 按「码点」切，不是按「UTF-16 下标」切。
 * 用 text.slice() 切 emoji 会把代理对劈成两半，拼出来就是 `�`。
 */
function splitIntoChunks(text: string, size: number): string[] {
  const chars = Array.from(text)
  const pieces: string[] = []
  for (let i = 0; i < chars.length; i += size) {
    pieces.push(chars.slice(i, i + size).join(''))
  }
  return pieces
}

const encoder = new TextEncoder()
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function createMockProvider(source: MockScriptSource): ChatProvider {
  // 这个 provider 被调用了几次：一次「发送」= 一次调用。
  // 用它实现「第一次挂、重试成功」，否则重试永远挂，演示不出来效果。
  let calls = 0
  /** 已经失败过几次（`once` 剧本靠它判断要不要挂） */
  let failures = 0

  return async (req, signal) => {
    // 每次请求现取剧本：传函数时，这里就是「按题材挑回复」发生的地方
    const script = typeof source === 'function' ? source(req) : source
    calls += 1
    const callIndex = calls
    let cancelled = false

    return new ReadableStream<Uint8Array>({
      async start(controller) {
        // 流可能已经被上层 cancel()（用户点了停止），再 close/enqueue 会抛 TypeError
        const closeSafely = () => {
          try {
            controller.close()
          } catch {
            /* 已关闭，忽略 */
          }
        }

        // 「这次要不要挂」在开头就定下来：
        //  - once：这辈子只挂第一次（重试必成功，面试能当场演完）
        //  - failOnCall：按第几次调用挂（默认第 1 次）
        const shouldFail = script.once
          ? failures === 0
          : callIndex === (script.failOnCall ?? 1)
        const failAfter = shouldFail ? script.failAfter : undefined

        try {
          await sleep(script.ttft)
          if (cancelled || signal.aborted) return closeSafely()

          let sent = 0
          for (const piece of splitIntoChunks(script.text, script.chunkSize)) {
            // ← 这一句必须有：用户点停止后，别再继续吐字
            if (cancelled || signal.aborted) return closeSafely()

            // 模拟「吐了一半，连接被服务端掐了」：抛在流里 → 上层 reader.read() reject
            if (failAfter !== undefined && sent >= failAfter) {
              failures += 1
              throw new Error('mock: 上游服务异常（模拟 500），已生成的部分内容保留')
            }

            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ delta: piece })}\n\n`)
            )
            sent += 1
            await sleep(script.delay)
          }

          if (cancelled || signal.aborted) return closeSafely()
          controller.enqueue(encoder.encode('data: [DONE]\n\n'))
          closeSafely()
        } catch (err) {
          try {
            controller.error(err)
          } catch {
            /* 已关闭，忽略 */
          }
        }
      },

      // 上层调用 reader.cancel() 会走到这里
      cancel() {
        cancelled = true
      },
    })
  }
}
