/**
 * store 单测：M2 重点是「重试」和「多会话不串台」。
 *
 * 这里直接用 createChatStore(剧本) 而不是 useChatStore()：
 *  - 不用装 Pinia、不用挂载组件，纯逻辑测起来快；
 *  - 每个测试能塞自己的剧本，把 ttft/delay 调到毫秒级（否则十个测试跑半分钟）。
 * 代价是读值要写 .value（工厂返回的是真 ref，不是 Pinia 帮你拆好的 props）。
 */
import { describe, expect, it } from 'vitest'
import { createChatStore } from './chat'
import type { ChatStore } from './chat'
import { basicReply } from '../mock/reply-basic'
import type { MockScript } from '../core/mock-provider'

/** 一下就吐完的剧本：验证最终状态用 */
const fastScript: MockScript = { ...basicReply, ttft: 5, delay: 1, chunkSize: 1000 }
/** 慢慢吐的剧本：验证「流到一半」用 */
const slowScript: MockScript = { ...basicReply, ttft: 5, delay: 30, chunkSize: 2 }
/** 吐一块就挂、且只挂第一次：验证重试用 */
const flakyScript: MockScript = { ...fastScript, chunkSize: 30, failAfter: 1, failOnCall: 1 }

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function lastAi(store: ChatStore) {
  const list = store.messages.value
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i].role === 'assistant') return list[i]
  }
  return undefined
}

describe('chat store：基本收发', () => {
  it('send() 之后：一条 user + 一条 assistant，文本最终等于完整回复', async () => {
    const store = createChatStore(fastScript)
    expect(store.isEmpty.value).toBe(true)

    await store.send('你好')

    const list = store.messages.value
    expect(list).toHaveLength(2)
    expect(list[0].role).toBe('user')
    expect(list[0].content).toBe('你好')

    const ai = list[1]
    expect(ai.role).toBe('assistant')
    expect(ai.content).toBe(fastScript.text) // 一个字都没丢
    expect(ai.status).toBe('done')
    expect(ai.meta?.ttft).toBeTypeOf('number')
    expect(store.isEmpty.value).toBe(false)
    expect(store.isStreaming.value).toBe(false)
  })

  it('流式过程中就能读到半截内容，status 是 streaming', async () => {
    const store = createChatStore(slowScript)
    const running = store.send('你好')

    await sleep(150)

    const ai = lastAi(store)!
    expect(ai.status).toBe('streaming')
    expect(ai.content.length).toBeGreaterThan(0)
    expect(ai.content.length).toBeLessThan(slowScript.text.length)
    expect(store.isStreaming.value).toBe(true)

    store.stop()
    await running
  })

  it('stop() 之后 status 变 aborted，已经生成的内容保留', async () => {
    const store = createChatStore(slowScript)
    const running = store.send('你好')

    await sleep(120)
    store.stop()
    await running

    const ai = lastAi(store)!
    expect(ai.status).toBe('aborted')
    expect(ai.content.length).toBeGreaterThan(0)
    expect(slowScript.text.startsWith(ai.content)).toBe(true)
    expect(store.isStreaming.value).toBe(false)
  })

  it('空消息 / 空白消息不发出任何请求', async () => {
    const store = createChatStore(fastScript)
    await store.send('   ')
    expect(store.messages.value).toHaveLength(0)
  })
})

describe('chat store：重试', () => {
  it('第一次失败 → status=error 且保留半截内容，error 有具体原因', async () => {
    const store = createChatStore(flakyScript)
    await store.send('你好')

    const ai = lastAi(store)!
    expect(ai.status).toBe('error')
    expect(ai.error).toContain('上游服务异常')
    expect(ai.content.length).toBe(30) // 第一块 30 个字吐出去了
    expect(store.retryId.value).toBe(ai.id) // 界面上此时应该出现「重试」按钮
  })

  it('retry() 复用同一条消息：消息数量不变、位置不变、最终成功', async () => {
    const store = createChatStore(flakyScript)
    await store.send('你好')

    const failedId = lastAi(store)!.id
    const countBefore = store.messages.value.length

    await store.retry()

    expect(store.messages.value).toHaveLength(countBefore) // 没有多出一条气泡
    const ai = lastAi(store)!
    expect(ai.id).toBe(failedId) // 还是原来那条
    expect(ai.status).toBe('done')
    expect(ai.content).toBe(flakyScript.text) // 半截内容被清掉，重新吐完整
    expect(ai.error).toBeUndefined() // 旧错误被清掉
    expect(store.retryId.value).toBe('') // 成功之后按钮消失
  })

  it('重试不动 user 那条消息', async () => {
    const store = createChatStore(flakyScript)
    await store.send('你好')
    const userBefore = { ...store.messages.value[0] }

    await store.retry()

    expect(store.messages.value[0]).toEqual(userBefore)
  })

  it('done 的消息不能重试（retry() 直接返回，不动任何东西）', async () => {
    const store = createChatStore(fastScript)
    await store.send('你好')

    const ai = lastAi(store)!
    const snapshot = { ...ai }

    await store.retry()

    expect(ai.content).toBe(snapshot.content)
    expect(ai.status).toBe('done')
    expect(store.messages.value).toHaveLength(2)
  })
})

describe('chat store：多会话', () => {
  it('新建对话 → 消息清空，旧会话还在列表里', async () => {
    const store = createChatStore(fastScript)
    await store.send('第一句')
    const firstId = store.currentId.value

    store.newChat()

    expect(store.currentId.value).not.toBe(firstId)
    expect(store.messages.value).toHaveLength(0)
    expect(store.isEmpty.value).toBe(true)
    expect(store.sessions.value).toHaveLength(2)
  })

  it('切换会话能把各自的对话恢复出来，互不污染', async () => {
    const store = createChatStore(fastScript)

    await store.send('A 的问题')
    const aId = store.currentId.value

    store.newChat()
    await store.send('B 的问题')
    const bId = store.currentId.value

    // 切回 A
    store.switchSession(aId)
    expect(store.messages.value).toHaveLength(2)
    expect(store.messages.value[0].content).toBe('A 的问题')

    // 再切到 B
    store.switchSession(bId)
    expect(store.messages.value).toHaveLength(2)
    expect(store.messages.value[0].content).toBe('B 的问题')
  })

  it('会话标题自动取第一句，超过 20 字截断', async () => {
    const store = createChatStore(fastScript)
    const long = '这是一句非常非常长的问题，长到二十个字肯定装不下'
    await store.send(long)

    const title = store.sessionList.value[0].title
    expect(title.endsWith('…')).toBe(true)
    expect(title.length).toBe(21) // 20 个字 + 省略号
  })

  it('切换会话会掐断正在生成的回答，字不会跑到新会话里', async () => {
    const store = createChatStore(slowScript)

    await store.send('A 的问题')
    const aId = store.currentId.value

    store.newChat()
    const bId = store.currentId.value

    store.switchSession(aId)
    const running = store.send('再说一次')
    await sleep(100) // 先让它流一会儿
    store.switchSession(bId)
    await running

    // A 那条被标成 aborted
    const aSession = store.sessions.value.find((s) => s.id === aId)!
    const aAi = aSession.messages[aSession.messages.length - 1]
    expect(aAi.status).toBe('aborted')

    // B 里干干净净
    expect(store.messages.value).toHaveLength(0)
    expect(store.isStreaming.value).toBe(false)
  })

  it('新建对话会作废旧请求：老请求迟到的字不会灌进新会话', async () => {
    const store = createChatStore(slowScript)

    const running = store.send('老会话的问题')
    await sleep(60)
    store.newChat() // 此时老请求还在吐
    await running

    expect(store.messages.value).toHaveLength(0) // 新会话没被污染
    const oldSession = store.sessions.value[1] // 老会话被挤到后面
    const oldAi = oldSession.messages[oldSession.messages.length - 1]
    expect(oldAi.status).toBe('aborted')
  })
})

describe('chat store：新建对话只留一个空会话', () => {
  it('连点五次「新建对话」也不会堆出五个空壳', () => {
    const store = createChatStore(fastScript)
    expect(store.sessions.value).toHaveLength(1) // 起手自带一个空会话

    store.newChat()
    store.newChat()
    store.newChat()
    store.newChat()
    store.newChat()

    expect(store.sessions.value).toHaveLength(1)
    expect(store.isEmpty.value).toBe(true)
  })

  it('有内容的会话旁边补出空会话后，再点新建就切回那个空的', async () => {
    const store = createChatStore(fastScript)
    await store.send('第一句')
    expect(store.sessions.value).toHaveLength(1)

    store.newChat()
    expect(store.sessions.value).toHaveLength(2)
    const blankId = store.currentId.value

    // 此时已经切到一个新会话，再点两次不该继续加
    store.newChat()
    store.newChat()
    expect(store.sessions.value).toHaveLength(2)
    expect(store.currentId.value).toBe(blankId)
  })
})

describe('chat store：删除会话', () => {
  it('删掉当前会话后接到下一条，消息跟着一起没了', async () => {
    const store = createChatStore(fastScript)
    await store.send('A 的问题')
    const aId = store.currentId.value

    store.newChat()
    await store.send('B 的问题')
    const bId = store.currentId.value
    expect(store.sessions.value).toHaveLength(2)

    store.removeSession(bId)

    expect(store.sessions.value.map((s) => s.id)).toEqual([aId])
    expect(store.currentId.value).toBe(aId)
    expect(store.messages.value[0].content).toBe('A 的问题')
  })

  it('删到一条不剩时立刻补一个空会话，输入框不会失效', async () => {
    const store = createChatStore(fastScript)
    store.removeSession(store.currentId.value)

    expect(store.sessions.value).toHaveLength(1)
    expect(store.currentId.value).not.toBe('')
    expect(store.isEmpty.value).toBe(true)
  })

  it('删别的会话不影响当前会话的内容', async () => {
    const store = createChatStore(fastScript)
    await store.send('要留下的')
    const keepId = store.currentId.value
    store.newChat()
    const otherId = store.currentId.value

    store.switchSession(keepId)
    store.removeSession(otherId)

    expect(store.currentId.value).toBe(keepId)
    expect(store.messages.value[0].content).toBe('要留下的')
    expect(store.sessions.value).toHaveLength(1)
  })

  it('删掉正在流式输出的当前会话：先停流，不会把字写进已经删除的对象', async () => {
    const store = createChatStore(slowScript)
    const running = store.send('正在生成')
    await sleep(80)

    store.removeSession(store.currentId.value)
    await running

    expect(store.sessions.value).toHaveLength(1) // 删完补的空会话
    expect(store.isEmpty.value).toBe(true)
    expect(store.isStreaming.value).toBe(false)
  })
})

describe('chat store：编辑重发', () => {
  it('改掉提问后重新生成，气泡还是两条，标题跟着改', async () => {
    const store = createChatStore(fastScript)
    await store.send('原来的问题')
    const questionId = store.messages.value[0].id

    await store.editAndResend(questionId, '改过的问题')

    const list = store.messages.value
    expect(list).toHaveLength(2)
    expect(list[0].content).toBe('改过的问题')
    expect(list[1].role).toBe('assistant')
    expect(list[1].content).toBe(fastScript.text)
    expect(store.sessionList.value[0].title).toBe('改过的问题')
  })

  it('多轮对话里编辑第一问：后面的问答全被丢弃，不会留下断层', async () => {
    const store = createChatStore(fastScript)
    await store.send('第一问')
    const firstId = store.messages.value[0].id
    await store.send('第二问')
    expect(store.messages.value).toHaveLength(4)

    await store.editAndResend(firstId, '第一问（改）')

    expect(store.messages.value).toHaveLength(2)
    expect(store.messages.value[0].content).toBe('第一问（改）')
  })

  it('内容没改就当取消：不白跑一次请求，原回答还在', async () => {
    const store = createChatStore(fastScript)
    await store.send('原话')
    const questionId = store.messages.value[0].id
    const answerId = store.messages.value[1].id

    await store.editAndResend(questionId, '  原话  ')

    expect(store.messages.value).toHaveLength(2)
    expect(store.messages.value[1].id).toBe(answerId)
  })

  it('流式过程中不允许编辑重发', async () => {
    const store = createChatStore(slowScript)
    const running = store.send('第一问')
    await sleep(60)
    const questionId = store.messages.value[0].id

    await store.editAndResend(questionId, '趁乱改一句')

    expect(store.messages.value[0].content).toBe('第一问') // 没被改
    store.stop()
    await running
  })
})
