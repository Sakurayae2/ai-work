import { describe, expect, it } from 'vitest'
import { createMockProvider, type MockScript } from './mock-provider'
import { SSEParser } from './sse-parser'

const script: MockScript = { ttft: 0, delay: 0, chunkSize: 3, text: '武汉是湖北省省会。' }

describe('createMockProvider', () => {
  it('吐的是标准 SSE 文本，结尾一定有 [DONE]', async () => {
    const stream = await createMockProvider(script)({ messages: [] }, new AbortController().signal)
    const text = await new Response(stream).text()

    expect(text).toContain('data: {"delta":"武汉是"}\n\n')
    expect(text.endsWith('data: [DONE]\n\n')).toBe(true)
  })

  it('mock 自己吐的字节，自己的解析器能完整拼回原文（握手测试）', async () => {
    const stream = await createMockProvider(script)({ messages: [] }, new AbortController().signal)
    const reader = stream.getReader()
    const parser = new SSEParser()

    let out = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      for (const evt of parser.feed(value)) {
        if (evt.data === '[DONE]') continue
        out += (JSON.parse(evt.data) as { delta: string }).delta
      }
    }

    expect(out).toBe(script.text)
  })

  it('中途 abort：提前收尾，不再吐 [DONE]', async () => {
    const ac = new AbortController()
    const stream = await createMockProvider({ ...script, delay: 10 })({ messages: [] }, ac.signal)
    const reader = stream.getReader()

    const first = await reader.read()
    expect(first.done).toBe(false)

    ac.abort()

    let rest = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) rest += new TextDecoder().decode(value)
    }

    expect(rest).not.toContain('[DONE]')
  })
})

/** 把一整段 SSE 读成纯文本，省得每个用例都写一遍循环 */
async function readAll(provider: ReturnType<typeof createMockProvider>): Promise<string> {
  const stream = await provider({ messages: [] }, new AbortController().signal)
  const reader = stream.getReader()
  const parser = new SSEParser()
  let out = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    for (const evt of parser.feed(value)) {
      if (evt.data === '[DONE]') continue
      out += (JSON.parse(evt.data) as { delta: string }).delta
    }
  }
  return out
}

describe('createMockProvider：剧本可以是工厂函数（随机回复）', () => {
  it('每次请求都重新问工厂要剧本，所以两次的文本不一样', async () => {
    let index = 0
    const provider = createMockProvider(() => ({
      ttft: 0,
      delay: 0,
      chunkSize: 1000,
      text: `第 ${(index += 1)} 条回复`,
    }))

    expect(await readAll(provider)).toBe('第 1 条回复')
    expect(await readAll(provider)).toBe('第 2 条回复')
  })

  it('工厂返回的剧本里带 failAfter，照样能在流中间抛错', async () => {
    const provider = createMockProvider(() => ({
      ttft: 0,
      delay: 0,
      chunkSize: 2,
      text: '一二三四五六七八',
      failAfter: 1,
    }))

    await expect(readAll(provider)).rejects.toThrow('上游服务异常')
  })
})

describe('createMockProvider：once 剧本只挂第一次', () => {
  /** 只挂第一次的剧本：不管前面已经调用过几次，第一次必挂、之后必成功 */
  const onceScript: MockScript = {
    ttft: 0,
    delay: 0,
    chunkSize: 2,
    text: '一二三四五六',
    failAfter: 2,
    once: true,
  }

  it('第一次抛错，第二次就成功（点重试能演示出来）', async () => {
    const provider = createMockProvider(onceScript)

    await expect(readAll(provider)).rejects.toThrow('上游服务异常')
    await expect(readAll(provider)).resolves.toBe('一二三四五六')
  })

  it('先在别的剧本上调用过，也不会让 once 剧本哑火', async () => {
    let useBroken = false
    // 前两次用正常剧本（模拟「演示前先聊过两轮」），第三次切到 once 剧本
    const provider = createMockProvider(() =>
      useBroken ? onceScript : { ttft: 0, delay: 0, chunkSize: 1000, text: '正常回复' },
    )

    expect(await readAll(provider)).toBe('正常回复')
    expect(await readAll(provider)).toBe('正常回复')

    useBroken = true
    await expect(readAll(provider)).rejects.toThrow('上游服务异常')
    await expect(readAll(provider)).resolves.toBe('一二三四五六')
  })
})
