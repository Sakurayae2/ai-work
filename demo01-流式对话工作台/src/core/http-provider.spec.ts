// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  HttpProviderError,
  adaptOpenAiStream,
  createHttpProvider,
  readHttpConfig,
  selectProvider,
} from './http-provider'
import { basicReply } from '../mock/reply-basic'
import type { ChatRequest } from '../types/chat'

const encoder = new TextEncoder()

/** 造一个「服务端」：把若干段字符串按 SSE 文本吐出来 */
function sseStream(chunks: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
}

function okResponse(chunks: string[]): Response {
  return new Response(sseStream(chunks), { status: 200 })
}

/** OpenAI 兼容格式的一帧 */
function frame(content: string | null): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`
}

async function readAll(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    text += decoder.decode(value, { stream: true })
  }
  return text
}

const request: ChatRequest = { messages: [{ role: 'user', content: '你好' }] }

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('readHttpConfig', () => {
  it('缺地址或缺 key 时返回 null（这是「零配置也能玩」的守门人）', () => {
    expect(readHttpConfig({ VITE_CHAT_API_KEY: 'k' } as ImportMetaEnv)).toBeNull()
    expect(readHttpConfig({ VITE_CHAT_API_URL: 'https://x/v1/chat' } as ImportMetaEnv)).toBeNull()
    expect(readHttpConfig({} as ImportMetaEnv)).toBeNull()
  })

  it('两个都有时给出配置，模型有默认值', () => {
    const config = readHttpConfig({
      VITE_CHAT_API_URL: ' https://x/v1/chat ',
      VITE_CHAT_API_KEY: ' sk-1 ',
    } as ImportMetaEnv)
    expect(config).toEqual({
      endpoint: 'https://x/v1/chat',
      apiKey: 'sk-1',
      model: 'deepseek-chat',
    })
  })

  it('允许用 VITE_CHAT_MODEL 覆盖模型', () => {
    const config = readHttpConfig({
      VITE_CHAT_API_URL: 'https://x/v1/chat',
      VITE_CHAT_API_KEY: 'sk-1',
      VITE_CHAT_MODEL: 'qwen-plus',
    } as ImportMetaEnv)
    expect(config?.model).toBe('qwen-plus')
  })
})

describe('adaptOpenAiStream：把 OpenAI 格式翻译成引擎认识的格式', () => {
  it('逐帧取出 content，最后补 [DONE]', async () => {
    const out = await readAll(
      adaptOpenAiStream(
        sseStream([frame('武'), frame('汉'), 'data: [DONE]\n\n']),
      ),
    )
    expect(out).toBe('data: {"delta":"武"}\n\ndata: {"delta":"汉"}\n\ndata: [DONE]\n\n')
  })

  it('跳过只有 role 的空帧（content 为 null）', async () => {
    const out = await readAll(
      adaptOpenAiStream(sseStream([frame(null), frame('好'), 'data: [DONE]\n\n'])),
    )
    expect(out).toBe('data: {"delta":"好"}\n\ndata: [DONE]\n\n')
  })

  it('推理型模型的 reasoning_content 透传成独立帧，不混进正文', async () => {
    const reasoningFrame = `data: ${JSON.stringify({
      choices: [{ delta: { content: null, reasoning_content: '先想' } }],
    })}\n\n`
    const out = await readAll(
      adaptOpenAiStream(sseStream([reasoningFrame, frame('答案是'), 'data: [DONE]\n\n'])),
    )
    // 两个帧类型要能区分开：前端只会把 delta 写进消息，reasoning 只用来显示思考进度
    expect(out).toBe(
      'data: {"reasoning":"先想"}\n\ndata: {"delta":"答案是"}\n\ndata: [DONE]\n\n',
    )
  })

  it('半包 + CRLF + 一个汉字被劈成两半时也不乱码', async () => {
    const full = `data: ${JSON.stringify({ choices: [{ delta: { content: '武汉' } }] })}\r\n\r\n`
    const bytes = encoder.encode(full)
    const cut = full.indexOf('武') + 1 // 切在「武」的三个字节中间
    const upstream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, cut))
        controller.enqueue(bytes.slice(cut))
        controller.close()
      },
    })
    const out = await readAll(adaptOpenAiStream(upstream))
    expect(out).toBe('data: {"delta":"武汉"}\n\ndata: [DONE]\n\n')
  })

  it('上游没发 [DONE] 就断了：补一个，别让界面永远转圈', async () => {
    const out = await readAll(adaptOpenAiStream(sseStream([frame('半'), frame('截')])))
    expect(out).toBe('data: {"delta":"半"}\n\ndata: {"delta":"截"}\n\ndata: [DONE]\n\n')
  })

  it('上游发过 [DONE] 就不再补第二个', async () => {
    const out = await readAll(adaptOpenAiStream(sseStream([frame('完'), 'data: [DONE]\n\n'])))
    expect(out.match(/\[DONE\]/g)).toHaveLength(1)
  })

  it('上游返回 error 对象时整条流报错', async () => {
    const upstream = sseStream([
      `data: ${JSON.stringify({ error: { message: '额度用完了' } })}\n\n`,
    ])
    await expect(readAll(adaptOpenAiStream(upstream))).rejects.toThrow('额度用完了')
  })

  it('看不懂的帧（心跳、半截 JSON）直接丢掉，不影响后面的帧', async () => {
    const out = await readAll(
      adaptOpenAiStream(sseStream([': ping\n\n', 'data: {"半截\n\n', frame('在'), 'data: [DONE]\n\n'])),
    )
    expect(out).toBe('data: {"delta":"在"}\n\ndata: [DONE]\n\n')
  })
})

describe('createHttpProvider：请求与错误', () => {
  it('带上 Bearer、模型名、stream: true', async () => {
    const fetchMock = vi.fn(async () => okResponse(['data: [DONE]\n\n']))
    vi.stubGlobal('fetch', fetchMock)

    const provider = createHttpProvider({
      endpoint: 'https://api.example.com/chat',
      apiKey: 'sk-abc',
      model: 'deepseek-chat',
    })
    await readAll(await provider(request, new AbortController().signal))

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.example.com/chat')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-abc')
    const body = JSON.parse(String(init.body)) as { model: string; stream: boolean; messages: unknown[] }
    expect(body.model).toBe('deepseek-chat')
    expect(body.stream).toBe(true)
    expect(body.messages).toEqual([{ role: 'user', content: '你好' }])
  })

  it('HTTP 401 抛 HttpProviderError，并带上状态码和服务端的原话', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: { message: 'invalid api key' } }), { status: 401 })),
    )
    const provider = createHttpProvider({ endpoint: 'https://x', apiKey: 'k', model: 'm' })

    const error = await provider(request, new AbortController().signal).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(HttpProviderError)
    expect((error as HttpProviderError).code).toBe('http')
    expect((error as HttpProviderError).status).toBe(401)
    expect((error as HttpProviderError).message).toContain('401')
    expect((error as HttpProviderError).message).toContain('invalid api key')
  })

  it('网络不通抛 code=network', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    const provider = createHttpProvider({ endpoint: 'https://x', apiKey: 'k', model: 'm' })

    const error = await provider(request, new AbortController().signal).catch((err: unknown) => err)
    expect((error as HttpProviderError).code).toBe('network')
  })

  it('响应没有 body 时抛 code=empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 200 })))
    const provider = createHttpProvider({ endpoint: 'https://x', apiKey: 'k', model: 'm' })

    const error = await provider(request, new AbortController().signal).catch((err: unknown) => err)
    expect((error as HttpProviderError).code).toBe('empty')
  })

  it('首字超时抛 code=timeout（而不是一个看不懂的 AbortError）', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError')),
            )
          }),
      ),
    )
    const provider = createHttpProvider({
      endpoint: 'https://x',
      apiKey: 'k',
      model: 'm',
      timeoutMs: 20,
    })

    const error = await provider(request, new AbortController().signal).catch((err: unknown) => err)
    expect((error as HttpProviderError).code).toBe('timeout')
  })

  it('用户主动取消时原样抛 AbortError（上层靠 name 识别，不能弹红字）', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        if (init.signal?.aborted) {
          return Promise.reject(new DOMException('aborted', 'AbortError'))
        }
        return Promise.resolve(okResponse(['data: [DONE]\n\n']))
      }),
    )
    const provider = createHttpProvider({ endpoint: 'https://x', apiKey: 'k', model: 'm' })
    const controller = new AbortController()
    controller.abort()

    const error = await provider(request, controller.signal).catch((err: unknown) => err)
    expect((error as Error).name).toBe('AbortError')
    expect(error).not.toBeInstanceOf(HttpProviderError)
  })
})

describe('selectProvider：默认 mock，配了 key 才走真接口', () => {
  it('没有环境变量时用 mock，理由写清楚', () => {
    const selection = selectProvider(basicReply, '')
    expect(selection.mode).toBe('mock')
    expect(selection.reason).toContain('VITE_CHAT_API_KEY')
  })

  it('URL 带 ?mock=1 时即使配了 key 也用 mock（面试现场保险）', () => {
    vi.stubEnv('VITE_CHAT_API_URL', 'https://x/v1/chat')
    vi.stubEnv('VITE_CHAT_API_KEY', 'sk-1')

    expect(selectProvider(basicReply, '?mock=1').mode).toBe('mock')
    expect(selectProvider(basicReply, '?mock=long').mode).toBe('mock')
  })

  it('配了 key 且没强制 mock 时走真实接口', () => {
    vi.stubEnv('VITE_CHAT_API_URL', 'https://x/v1/chat')
    vi.stubEnv('VITE_CHAT_API_KEY', 'sk-1')

    const selection = selectProvider(basicReply, '')
    expect(selection.mode).toBe('http')
    expect(selection.reason).toContain('https://x/v1/chat')
  })
})
