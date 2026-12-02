/**
 * 会话 store —— 唯一持有「消息列表」的地方。
 *
 * 响应式策略（设计文档 §10.4）：
 *   - messages 用 shallowRef：1000 条消息不做深代理，省掉每次改 content 的 Proxy 开销
 *   - 流式中的文字先在 useChatStream 里用普通变量攒，按帧才写进来
 *   - 写进来之后必须 triggerRef()：shallowRef 内部属性变了不会自己通知视图
 */
import { defineStore } from 'pinia'
import { computed, shallowRef, triggerRef } from 'vue'
import type { Message } from '../types/chat'
import { useChatStream } from '../composables/useChatStream'
import { createMockProvider } from '../core/mock-provider'
import { basicReply } from '../mock/reply-basic'

/** M1 先只有「一个本地会话」，多会话/持久化是 M2/M4 的事 */
const SESSION_ID = 'local'

let seq = 0
function nextId(prefix: string): string {
  seq += 1
  return `${prefix}_${seq}`
}

export const useChatStore = defineStore('chat', () => {
  const messages = shallowRef<Message[]>([])
  const stream = useChatStream(createMockProvider(basicReply))

  const phase = stream.phase
  const isStreaming = computed(() => phase.value !== 'idle')
  const isEmpty = computed(() => messages.value.length === 0)

  /**
   * 防串台：每次 send 自增。
   * 用户正在生成时又发一条 / 切了会话，旧流的回调比对不上这个号，直接丢。
   */
  let requestId = 0

  function touch(): void {
    triggerRef(messages)
  }

  function lastAssistant(): Message | undefined {
    const last = messages.value[messages.value.length - 1]
    return last?.role === 'assistant' ? last : undefined
  }

  async function send(raw: string): Promise<void> {
    const text = raw.trim()
    if (!text || isStreaming.value) return

    const myId = ++requestId
    const createdAt = Date.now()

    // 先插入 user 消息 + 一条空的 assistant 占位（pending），界面上立刻能看到「用户说了什么」
    const ai: Message = {
      id: nextId('a'),
      sessionId: SESSION_ID,
      role: 'assistant',
      content: '',
      status: 'pending',
      createdAt,
    }
    messages.value.push(
      {
        id: nextId('u'),
        sessionId: SESSION_ID,
        role: 'user',
        content: text,
        status: 'done',
        createdAt,
      },
      ai
    )
    touch()

    const t0 = performance.now()
    const history = messages.value
      .filter((m) => m.id !== ai.id && m.status !== 'error')
      .map((m) => ({ role: m.role, content: m.content }))

    await stream.start({ messages: history }, {
      onDelta(delta) {
        if (myId !== requestId) return
        if (ai.status === 'pending') {
          ai.status = 'streaming'
          ai.meta = { ...ai.meta, ttft: Math.round(performance.now() - t0) }
        }
        ai.content += delta
        touch()
      },

      onDone() {
        if (myId !== requestId) return
        ai.status = 'done'
        ai.meta = {
          ...ai.meta,
          duration: Math.round(performance.now() - t0),
          chars: ai.content.length,
        }
        touch()
      },

      onError(err) {
        if (myId !== requestId) return
        ai.status = 'error'
        ai.error = err instanceof Error ? err.message : String(err)
        touch()
      },
    })
  }

  function stop(): void {
    if (!isStreaming.value) return
    stream.stop()
    const ai = lastAssistant()
    if (ai && (ai.status === 'pending' || ai.status === 'streaming')) {
      ai.status = 'aborted'
      touch()
    }
  }

  function newChat(): void {
    if (isStreaming.value) stream.stop()
    requestId += 1 // 让上一轮的迟到回调全部失效
    messages.value = []
    touch()
  }

  return { messages, phase, isStreaming, isEmpty, send, stop, newChat }
})
