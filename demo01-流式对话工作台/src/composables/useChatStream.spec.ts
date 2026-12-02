import { describe, expect, it } from 'vitest'
import { useChatStream } from './useChatStream'
import { createMockProvider, type MockScript } from '../core/mock-provider'

const script: MockScript = { ttft: 0, delay: 0, chunkSize: 2, text: '一二三四五六七八九十' }

describe('useChatStream', () => {
  it('把流拼成完整文本，onDone 只回调一次，结束后 phase 回到 idle', async () => {
    const stream = useChatStream(createMockProvider(script))

    let out = ''
    let doneCount = 0
    await stream.start(
      { messages: [] },
      {
        onDelta: (t) => {
          out += t
        },
        onDone: () => {
          doneCount += 1
        },
        onError: (e) => {
          throw e
        },
      }
    )

    expect(out).toBe(script.text)
    expect(doneCount).toBe(1)
    expect(stream.phase.value).toBe('idle')
  })

  it('中途 stop()：不报错也不当完成，phase 回 idle，已经吐出来的字不丢', async () => {
    const stream = useChatStream(createMockProvider({ ...script, delay: 10 }))

    let out = ''
    let doneCount = 0
    let errorCount = 0

    const running = stream.start(
      { messages: [] },
      {
        onDelta: (t) => {
          out += t
        },
        onDone: () => {
          doneCount += 1
        },
        onError: () => {
          errorCount += 1
        },
      }
    )

    await new Promise((resolve) => setTimeout(resolve, 30))
    stream.stop()
    await running

    expect(errorCount).toBe(0) // 主动取消不是错误
    expect(doneCount).toBe(0) // 也不能算「生成完成」
    expect(stream.phase.value).toBe('idle')
    expect(out.length).toBeGreaterThan(0)
    expect(script.text.startsWith(out)).toBe(true) // 出的字是原文前缀，没乱序没丢字
  })
})
