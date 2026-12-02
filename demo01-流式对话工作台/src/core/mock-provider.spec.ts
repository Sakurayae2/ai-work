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
