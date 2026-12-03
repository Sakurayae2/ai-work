/**
 * 持久化的测试：全用内存适配器，不碰真的 IndexedDB。
 *
 * 真 IndexedDB 的行为（事务、索引、结构化克隆）由浏览器 E2E 覆盖：
 * 刷新页面后消息还在，那条路径才算真的验证过。
 * 这里保证的是「逻辑」：什么时候写、写哪些、读回来怎么合并。
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { createChatStore } from './chat'
import { createMemoryAdapter } from '../core/storage'
import type { PersistSnapshot } from '../core/storage'
import { basicReply } from '../mock/reply-basic'
import type { MockScript } from '../core/mock-provider'

/** 把剧本调快：测试不需要看逐字效果，只关心状态和落库 */
const fastReply: MockScript = { ...basicReply, ttft: 0, delay: 0 }

function snapshotWithStreaming(): PersistSnapshot {
  return {
    currentId: 's_old',
    sessions: [
      {
        id: 's_old',
        title: '上次没写完的对话',
        createdAt: 1,
        updatedAt: 2,
        messages: [
          {
            id: 'u_old',
            sessionId: 's_old',
            role: 'user',
            content: '你好',
            status: 'done',
            createdAt: 1,
          },
          {
            id: 'a_old',
            sessionId: 's_old',
            role: 'assistant',
            content: '说到一半',
            status: 'streaming',
            createdAt: 2,
          },
        ],
      },
    ],
  }
}

describe('会话持久化', () => {
  let memory: ReturnType<typeof createMemoryAdapter>

  beforeEach(() => {
    memory = createMemoryAdapter()
  })

  it('发完一轮后，新实例能把会话和两条消息读回来', async () => {
    const first = createChatStore(fastReply, { persist: memory })
    await first.ready
    await first.send('你好')
    await first.flush()

    const second = createChatStore(fastReply, { persist: memory })
    await second.ready

    expect(second.sessions.value).toHaveLength(1)
    expect(second.messages.value).toHaveLength(2)
    expect(second.messages.value[0].role).toBe('user')
    expect(second.messages.value[1].role).toBe('assistant')
    expect(second.messages.value[1].status).toBe('done')
    expect(second.messages.value[1].content.length).toBeGreaterThan(0)
  })

  it('首访（库里没数据）时保留新建的空会话', async () => {
    const store = createChatStore(fastReply, { persist: memory })
    await store.ready
    expect(store.sessions.value).toHaveLength(1)
    expect(store.isEmpty.value).toBe(true)
  })

  it('刷新前流到一半的消息，读回来后标记为已停止', async () => {
    const seeded = createMemoryAdapter(snapshotWithStreaming())
    const store = createChatStore(fastReply, { persist: seeded })
    await store.ready

    expect(store.sessions.value).toHaveLength(1)
    const restored = store.messages.value[1]
    expect(restored.content).toBe('说到一半') // 半截内容要留着，不能丢
    expect(restored.status).toBe('aborted') // 但状态不能永远停在 streaming
  })

  it('用户先动手了，晚到的快照不许覆盖界面', async () => {
    const seeded = createMemoryAdapter(snapshotWithStreaming())
    const store = createChatStore(fastReply, { persist: seeded })

    // 故意不 await ready：模拟「首屏刚出来，用户立刻发消息」
    const sending = store.send('新问题')
    await sending

    expect(store.messages.value).toHaveLength(2)
    expect(store.messages.value[0].content).toBe('新问题')
    expect(store.sessions.value.some((s) => s.id === 's_old')).toBe(false)
  })

  it('新建对话：发过言的会话落库，空会话不落库', async () => {
    const store = createChatStore(fastReply, { persist: memory })
    await store.ready
    await store.send('第一条')
    store.newChat() // 这个新会话一条消息都没有
    await store.flush()

    const reloaded = createChatStore(fastReply, { persist: memory })
    await reloaded.ready
    expect(reloaded.sessions.value).toHaveLength(1)
    expect(reloaded.sessions.value[0].title).toBe('第一条')
    expect(reloaded.messages.value).toHaveLength(2)
  })

  it('没有 adapter 时 flush/ready 是安全的空操作', async () => {
    const store = createChatStore(fastReply)
    await store.ready
    await store.flush()
    expect(store.sessions.value).toHaveLength(1)
  })

  it('同一毫秒的提问和回答：库按主键返回乱序时，读回来仍按插入顺序排', async () => {
    // 真实翻车现场：IndexedDB 的 getAll 按主键（字符串）返回，
    // "a_…_000003" 排在 "u_…_000002" 前面，而两条消息的 createdAt 完全相同，
    // 结果刷新后 AI 的回答跑到了提问上面（docs/shots 里有截图记录）。
    // 内存适配器与 IndexedDB 适配器共用同一套排序函数，所以这里能用它回归。
    const sameMs = 1796276335336
    const shuffled = createMemoryAdapter()
    await shuffled.putSessions([
      { id: 's_1', title: '乱序会话', createdAt: sameMs, updatedAt: sameMs },
    ])
    await shuffled.putMessages([
      {
        id: 'a_mx74juug_000003',
        sessionId: 's_1',
        role: 'assistant',
        content: '回答',
        status: 'done',
        createdAt: sameMs,
      },
      {
        id: 'u_mx74juug_000002',
        sessionId: 's_1',
        role: 'user',
        content: '提问',
        status: 'done',
        createdAt: sameMs,
      },
    ])

    const store = createChatStore(fastReply, { persist: shuffled })
    await store.ready
    expect(store.messages.value.map((m) => m.role)).toEqual(['user', 'assistant'])
  })

  it('编辑重发后：被丢弃的旧回答从库里删掉，刷新不会复活', async () => {
    const first = createChatStore(fastReply, { persist: memory })
    await first.ready
    await first.send('第一问')
    await first.send('第二问')
    await first.flush()
    expect(first.messages.value).toHaveLength(4)

    // 改第一问：后面三条（旧回答 + 第二问 + 第二问的回答）都该被丢掉
    await first.editAndResend(first.messages.value[0].id, '第一问（改）')
    await first.flush()

    const reloaded = createChatStore(fastReply, { persist: memory })
    await reloaded.ready

    expect(reloaded.messages.value).toHaveLength(2)
    expect(reloaded.messages.value[0].content).toBe('第一问（改）')
    expect(reloaded.messages.value[1].role).toBe('assistant')
  })

  it('删除会话后：库里的会话和它的消息一起没了', async () => {
    const first = createChatStore(fastReply, { persist: memory })
    await first.ready
    await first.send('要删的会话')
    await first.flush()
    const doomed = first.currentId.value

    first.removeSession(doomed)
    // deleteSession 是立刻执行的（不攒批），这里等一个微任务让 promise 落地
    await first.flush()
    await new Promise((resolve) => setTimeout(resolve, 0))

    const reloaded = createChatStore(fastReply, { persist: memory })
    await reloaded.ready

    // 只剩「刷新后自动补的空会话」，且没有任何消息复活
    expect(reloaded.sessions.value).toHaveLength(1)
    expect(reloaded.isEmpty.value).toBe(true)
    expect(reloaded.sessions.value.some((s) => s.id === doomed)).toBe(false)
  })
})
