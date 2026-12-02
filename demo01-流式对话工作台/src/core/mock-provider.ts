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

export interface MockScript {
  /** 首字延迟(ms)：模拟模型「思考」的时间 */
  ttft: number
  /** 每块之间间隔(ms) */
  delay: number
  /** 每块几个字 */
  chunkSize: number
  /** 完整回复文本 */
  text: string
}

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

export function createMockProvider(script: MockScript): ChatProvider {
  return async (_req, signal) => {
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

        try {
          await sleep(script.ttft)
          if (cancelled || signal.aborted) return closeSafely()

          for (const piece of splitIntoChunks(script.text, script.chunkSize)) {
            // ← 这一句必须有：用户点停止后，别再继续吐字
            if (cancelled || signal.aborted) return closeSafely()

            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ delta: piece })}\n\n`)
            )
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
