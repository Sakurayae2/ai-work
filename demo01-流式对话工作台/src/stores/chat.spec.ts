import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useChatStore } from './chat'
import { basicReply } from '../mock/reply-basic'

describe('chat store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('send() 之后：一条 user + 一条 assistant，文本最终等于完整回复', async () => {
    const store = useChatStore()
    expect(store.isEmpty).toBe(true)

    await store.send('你好')

    expect(store.messages).toHaveLength(2)
    expect(store.messages[0].role).toBe('user')
    expect(store.messages[0].content).toBe('你好')

    const ai = store.messages[1]
    expect(ai.role).toBe('assistant')
    expect(ai.content).toBe(basicReply.text) // 一个字都没丢
    expect(ai.status).toBe('done')
    expect(ai.meta?.ttft).toBeTypeOf('number')
    expect(store.isEmpty).toBe(false)
    expect(store.isStreaming).toBe(false)
  })

  it('流式过程中就能读到半截内容，status 是 streaming（不是最后一次性给）', async () => {
    const store = useChatStore()
    const running = store.send('你好')

    await new Promise((resolve) => setTimeout(resolve, 1400))

    const ai = store.messages[1]
    expect(ai.status).toBe('streaming')
    expect(ai.content.length).toBeGreaterThan(0)
    expect(ai.content.length).toBeLessThan(basicReply.text.length)
    expect(store.isStreaming).toBe(true)

    await running
  })

  it('stop() 之后 status 变 aborted，已经生成的内容保留', async () => {
    const store = useChatStore()
    const running = store.send('你好')

    await new Promise((resolve) => setTimeout(resolve, 1200))
    store.stop()
    await running

    const ai = store.messages[1]
    expect(ai.status).toBe('aborted')
    expect(ai.content.length).toBeGreaterThan(0)
    expect(basicReply.text.startsWith(ai.content)).toBe(true)
    expect(store.isStreaming).toBe(false)
  })
})
