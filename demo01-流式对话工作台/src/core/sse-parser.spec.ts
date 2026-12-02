import { describe, it, expect } from 'vitest'
import { SSEParser } from './sse-parser'

const enc = new TextEncoder()
const bytes = (s: string) => enc.encode(s)

describe('SSEParser', () => {
  it('① 一个事件被拆成两块到达', () => {
    const p = new SSEParser()
    expect(p.feed(bytes('data: {"del'))).toEqual([])
    expect(p.feed(bytes('ta":"好"}\n\n'))).toEqual([{ data: '{"delta":"好"}' }])
  })

  it('② 一个 chunk 里含 3 个完整事件', () => {
    const p = new SSEParser()
    const chunk = 'data: {"delta":"a"}\n\ndata: {"delta":"b"}\n\ndata: {"delta":"c"}\n\n'
    expect(p.feed(bytes(chunk))).toEqual([
      { data: '{"delta":"a"}' },
      { data: '{"delta":"b"}' },
      { data: '{"delta":"c"}' },
    ])
  })

  it('③ \\r\\n\\r\\n 等价于 \\n\\n', () => {
    const p = new SSEParser()
    expect(p.feed(bytes('data: hi\r\n\r\n'))).toEqual([{ data: 'hi' }])
  })

  it('③b \\r\\n 被拆在两块之间', () => {
    const p = new SSEParser()
    expect(p.feed(bytes('data: hi\r'))).toEqual([])
    expect(p.feed(bytes('\n\r'))).toEqual([])
    expect(p.feed(bytes('\n'))).toEqual([{ data: 'hi' }])
  })

  it('④ 心跳注释行被跳过', () => {
    const p = new SSEParser()
    expect(p.feed(bytes(': ping\n\n'))).toEqual([])
    expect(p.feed(bytes(': keep-alive\n\ndata: hi\n\n'))).toEqual([{ data: 'hi' }])
  })

  it('⑤ data: 后没有空格也能解析', () => {
    const p = new SSEParser()
    expect(p.feed(bytes('data:hi\n\n'))).toEqual([{ data: 'hi' }])
  })

  it('⑥ 多行 data 用 \\n 连接', () => {
    const p = new SSEParser()
    expect(p.feed(bytes('data: line1\ndata: line2\n\n'))).toEqual([{ data: 'line1\nline2' }])
  })

  it('⑥b event 字段被带上', () => {
    const p = new SSEParser()
    expect(p.feed(bytes('event: delta\ndata: hi\n\n'))).toEqual([{ event: 'delta', data: 'hi' }])
  })

  it('⑦ data: [DONE] 原样返回，语义交上层', () => {
    const p = new SSEParser()
    expect(p.feed(bytes('data: [DONE]\n\n'))).toEqual([{ data: '[DONE]' }])
  })

  it('⑧ end() 丢弃半截、不抛异常；之后 feed() 返回空', () => {
    const p = new SSEParser()
    p.feed(bytes('data: {"del'))
    expect(() => p.end()).not.toThrow()
    expect(p.feed(bytes('ta":"好"}\n\n'))).toEqual([])
  })
})
