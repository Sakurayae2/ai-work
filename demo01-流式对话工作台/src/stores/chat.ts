/**
 * 会话仓库（Pinia setup store）
 *
 * M2 之后它管三件事：
 *  1) 会话列表 + 当前会话：sessions / currentId，切会话不刷新页面；
 *  2) 发消息 + 流式接收：send() 起流，delta 往上累加，状态迁移交给纯函数状态机；
 *  3) 重试：retry() **不新增消息**，把那条失败的 assistant 消息原地重跑。
 *
 * 为什么 messages 是 computed 而不是自己存一份数组：
 *  消息属于「某个会话」。如果额外存一份当前消息数组，切会话时就得在
 *  「存回去」和「读出来」两处同步，漏一处就是串台（发到 A 会话的字出现在 B 里）。
 *  改成从 sessions 里算出来，只有一个真源头，切会话只需改 currentId 一个值。
 */
import { computed, ref, shallowRef, triggerRef } from 'vue'
import { defineStore } from 'pinia'
import type { MockScriptSource } from '../core/mock-provider'
import {
  DEFAULT_CONFIG,
  loadRuntimeConfig,
  normalizeConfig,
  resolveProvider,
  saveRuntimeConfig,
} from '../core/provider-config'
import type { ProviderMode, ProviderRuntimeConfig } from '../core/provider-config'
import { pickScript } from '../mock/reply-basic'
import { readSeedCount, seedMessages } from '../mock/seed'
import { useChatStream } from '../composables/useChatStream'
import { canRetry, transition } from '../core/chat-machine'
import type { MessageEvent } from '../core/chat-machine'
import type { Message, Session, SessionRecord } from '../types/chat'
import {
  createIndexedDbAdapter,
  createMemoryAdapter,
  isIndexedDbAvailable,
} from '../core/storage'
import type { PersistAdapter } from '../core/storage'

/** 新会话的默认标题；第一条用户消息会把它替换掉 */
export const DEFAULT_SESSION_TITLE = '新对话'
/** 标题最多留几个字，多了用省略号 */
export const TITLE_MAX = 20

let seq = 0
/** 生成 id：加时间戳是为了以后存 IndexedDB 再读回来时不会撞车（seq 会从 0 重来） */
function nextId(prefix: string): string {
  seq += 1
  // seq 必须补零：IndexedDB 的 getAll 是按主键（字符串）拿的，
  // "…_10" 字典序小于 "…_09"，同一毫秒内的两条消息（user / assistant 常常同毫秒）
  // 读回来就会顺序颠倒 —— 实测过：刷新后 AI 的回答跑到了提问前面。
  return `${prefix}_${Date.now().toString(36)}_${String(seq).padStart(6, '0')}`
}

/** 读 URL 上的 ?mock= 参数（node 环境跑测试时没有 window） */
function readMockParam(): string | null {
  if (typeof window === 'undefined') return null
  return new URLSearchParams(window.location.search).get('mock')
}

/** 把时间戳变成「2026-12-03」这种分组标题 */
function dayLabel(ts: number): string {
  const d = new Date(ts)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 左侧列表用的一行 */
export interface SessionSummary {
  id: string
  title: string
  updatedAt: number
  isCurrent: boolean
}

/** 左侧列表按天分组 */
export interface SessionGroup {
  date: string
  items: SessionSummary[]
}

/** 错误对象 → 能显示给人看的一句话 */
function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  return String(err)
}

/**
 * 创建 store 时可以注入的东西。
 * 默认「不持久化」：单测里 createChatStore(剧本) 就能跑，不用装 IndexedDB。
 */
export interface ChatStoreOptions {
  /** 持久化适配器；null / 不传 = 只存内存（刷新就没了） */
  persist?: PersistAdapter | null
}

/**
 * 真正的会话逻辑，全部装在这个工厂里（不依赖 Pinia）。
 * 好处：单测里直接 createChatStore(剧本) 就能跑，不用装 Pinia、不用挂载组件。
 */
export function createChatStore(script: MockScriptSource, options: ChatStoreOptions = {}) {
  // ---------- 状态 ----------
  const sessions = shallowRef<SessionRecord[]>([])
  const currentId = ref('')

  /**
   * 数据源配置：可以是 mock、直连厂商（浏览器里带 Key）、本地代理（浏览器里没有 Key）。
   *
   * 起手读一次（内存 → sessionStorage → 默认）。之后由 `applyProviderConfig()` 改。
   * **注意它不在 `options` 里**：这是运行时可变的用户选择，不是构造期依赖，
   * 单测想换数据源直接调 applyProviderConfig 就行。
   */
  const providerConfig = ref<ProviderRuntimeConfig>(loadRuntimeConfig())
  const initial = resolveProvider(providerConfig.value, script)
  const stream = useChatStream(initial.provider)

  /** 给界面显示现在是哪个模式：mock / 直连 / 本地代理 */
  const providerMode = ref<ProviderMode>(initial.mode)
  /** 为什么是这个模式（悬停提示用） */
  const providerReason = ref(initial.reason)
  /** 配置有问题时的说明（例如「没有填 API Key」），界面上给一句人话 */
  const providerProblem = ref(initial.problem ?? '')
  const phase = stream.phase
  const isStreaming = computed(() => phase.value !== 'idle')

  // ---------- 派生 ----------
  /** 当前会话。只给命令式代码用（ensureSession / runStream），不要拿它当派生数据的上游，原因见下面 */
  const currentSession = computed(() => sessions.value.find((s) => s.id === currentId.value))

  /**
   * 当前会话的消息。
   *
   * 这里有两个真实踩出来的坑（都在 Vue 3.5.46 上实测过）：
   * 1) 必须**直接读 sessions**，不能写成 `currentSession.value?.messages`。
   *    sessions 是 shallowRef，只有直接读它的 computed 才会被 triggerRef 通知到；
   *    隔着 currentSession 这一层，inner 返回的还是同一个 session 对象，
   *    下游就收不到更新（消息明明进来了，界面还显示空状态）。
   * 2) 必须返回**新数组**（[...]）。computed 重算出来如果和上次是同一个引用，
   *    依赖它的 computed 不会再被通知，isEmpty / retryId 就永远停在旧值。
   *    复制的代价只是 N 个指针，换来整条链条可靠，很值。
   */
  const messages = computed<Message[]>(() => {
    const session = sessions.value.find((s) => s.id === currentId.value)
    return session ? [...session.messages] : []
  })

  const isEmpty = computed(() => messages.value.length === 0)

  const sessionList = computed<SessionSummary[]>(() =>
    sessions.value.map((s) => ({
      id: s.id,
      title: s.title,
      updatedAt: s.updatedAt,
      isCurrent: s.id === currentId.value,
    }))
  )

  // 按「最后更新时间」的日期分组，和界面上那个日期标题对应
  const groupedSessions = computed<SessionGroup[]>(() => {
    const groups: SessionGroup[] = []
    for (const item of sessionList.value) {
      const date = dayLabel(item.updatedAt)
      const last = groups[groups.length - 1]
      if (last && last.date === date) last.items.push(item)
      else groups.push({ date, items: [item] })
    }
    return groups
  })

  // 「能点重试的那条消息」：只认最后一条 assistant，历史里的旧错误不该再点
  const retryId = computed(() => {
    const ai = lastAssistant()
    return ai && canRetry(ai.status) ? ai.id : ''
  })

  // ---------- 内部工具 ----------
  let requestId = 0

  /**
   * 通知视图：sessions 是 shallowRef，往里面的数组 push 消息不会自动触发更新，
   * 得手动 triggerRef 一下（这是 shallowRef 的代价，也是它比 ref 快的原因）。
   */
  function touch(): void {
    triggerRef(sessions)
  }

  function lastAssistant(): Message | undefined {
    const list = messages.value
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (list[i].role === 'assistant') return list[i]
    }
    return undefined
  }

  /** 把事件喂给状态机；状态真变了才返回 true（调用方据此决定要不要 touch） */
  function applyEvent(msg: Message, event: MessageEvent): boolean {
    const next = transition({ status: msg.status, error: msg.error }, event)
    if (next.status === msg.status && next.error === msg.error) return false
    msg.status = next.status
    msg.error = next.error
    return true
  }

  function createSession(): SessionRecord {
    const now = Date.now()
    const rec: SessionRecord = {
      id: nextId('s'),
      title: DEFAULT_SESSION_TITLE,
      createdAt: now,
      updatedAt: now,
      messages: [],
    }
    sessions.value = [rec, ...sessions.value] // 新会话排最上面
    currentId.value = rec.id
    return rec
  }

  function ensureSession(): SessionRecord {
    return currentSession.value ?? createSession()
  }

  /**
   * 真正开流的地方。send() 和 retry() 都走这里，差别只在「要不要新建消息」。
   *
   * myRun 是本次请求的编号：用户重试/切会话/新建对话时 requestId 会 +1，
   * 老请求的回调发现编号对不上就直接 return —— 这就是「防串台」。
   */
  async function runStream(target: Message, myRun: number): Promise<void> {
    const session = currentSession.value
    // 历史里剔除：这条自己、出错的气泡、以及还没拿到字的空占位
    const history = (session?.messages ?? [])
      .filter((m) => m.id !== target.id && m.status !== 'error' && m.status !== 'pending')
      .map((m) => ({ role: m.role, content: m.content }))

    const startedAt = performance.now()

    await stream.start(
      { messages: history },
      {
        onDelta(delta) {
          if (myRun !== requestId) return
          // 第一个字到达：pending → streaming，顺便记下首字延迟
          if (target.status === 'pending') {
            applyEvent(target, { type: 'FIRST_DELTA' })
            target.meta = { ...target.meta, ttft: Math.round(performance.now() - startedAt) }
          }
          target.content += delta
          touch()
        },
        /**
         * 推理型模型先吐一段 reasoning_content，正文要等它想完。
         * 这里只累计字数并 touch，让界面显示「正在思考 · 已思考 N 字」——
         * 不写进 content，因为那不是回答，是草稿纸。
         */
        onReasoning(reasoning) {
          if (myRun !== requestId) return
          const chars = (target.meta?.thinkingChars ?? 0) + reasoning.length
          target.meta = { ...target.meta, thinkingChars: chars }
          touch()
        },
        onDone() {
          if (myRun !== requestId) return
          applyEvent(target, { type: 'DONE' })
          target.meta = {
            ...target.meta,
            duration: Math.round(performance.now() - startedAt),
            chars: target.content.length,
          }
          touch()
          markMessage(target.id) // 收尾这一刻才写最终内容：流式中间态没必要每帧落库
        },
        onError(err) {
          if (myRun !== requestId) return
          // 已经吐出来的内容保留（用户能看到一半），状态标错并给出原因
          applyEvent(target, { type: 'FAIL', message: toErrorMessage(err) })
          touch()
          markMessage(target.id)
        },
      }
    )
  }

  // ---------- 对外动作 ----------
  async function send(raw: string): Promise<void> {
    const text = raw.trim()
    if (!text || isStreaming.value) return

    const session = ensureSession()
    const myRun = ++requestId
    const isFirstMessage = session.messages.length === 0

    const userMsg: Message = {
      id: nextId('u'),
      sessionId: session.id,
      role: 'user',
      content: text,
      status: 'done',
      createdAt: Date.now(),
    }
    const aiMsg: Message = {
      id: nextId('a'),
      sessionId: session.id,
      role: 'assistant',
      content: '',
      status: 'pending',
      createdAt: Date.now(),
    }

    session.messages.push(userMsg, aiMsg)
    session.updatedAt = Date.now()
    // 第一条用户消息当标题：列表里全是「新对话」就没法认了
    if (isFirstMessage) {
      session.title = text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX)}…` : text
    }
    touch()

    // 用户消息 + 占位气泡立刻落库：哪怕这一秒就关掉页面，刷新后也能看到「我问过什么」
    userActed = true
    markSession(session.id)
    markMessage(userMsg.id)
    markMessage(aiMsg.id)

    await runStream(aiMsg, myRun)
  }

  function stop(): void {
    if (!isStreaming.value) return
    stream.stop()
    const ai = lastAssistant()
    if (ai && applyEvent(ai, { type: 'ABORT' })) {
      touch()
      markMessage(ai.id) // 停止也要落库，不然刷新后这条会变回「思考中」再被判成中断
    }
  }

  /**
   * 重试：复用**同一条** assistant 消息，位置不变、不新增气泡。
   * 为什么不新建一条：如果每次重试都新加一条，聊十次重试就十条空气泡，
   * 而且用户会觉得「我明明只问了一句」。
   */
  async function retry(): Promise<void> {
    if (isStreaming.value) return

    const list = messages.value
    const ai = lastAssistant()
    if (!ai || !canRetry(ai.status)) return

    // 必须有一条 user 消息在它前面，否则重试不知道该问什么
    const idx = list.indexOf(ai)
    let hasUserBefore = false
    for (let i = idx - 1; i >= 0; i -= 1) {
      if (list[i].role === 'user') {
        hasUserBefore = true
        break
      }
    }
    if (!hasUserBefore) return

    const myRun = ++requestId
    ai.content = '' // 上次吐了一半的内容清掉，重新来
    ai.meta = undefined
    applyEvent(ai, { type: 'RETRY' }) // error/aborted → pending，error 字段顺带清空
    touch()
    markMessage(ai.id)

    await runStream(ai, myRun)
  }

  /**
   * 编辑重发：把这条用户消息的内容改掉，从它开始重新生成回答。
   *
   * 为什么把后面的消息全丢掉：聊天是线性的，改了第 3 句却留着第 4、5 句的旧回答，
   * 历史里就会出现「上下文对不上」的断层。这跟 ChatGPT 的「编辑消息」行为一致。
   *
   * 注意 `removed`：内存里 splice 掉之后，库里也必须删，否则刷新页面旧的回答会复活。
   */
  async function editAndResend(messageId: string, raw: string): Promise<void> {
    const text = raw.trim()
    if (!text || isStreaming.value) return

    const session = currentSession.value
    if (!session) return
    const index = session.messages.findIndex((m) => m.id === messageId && m.role === 'user')
    if (index < 0) return

    // 内容没变就当「取消」处理，别白跑一次请求
    if (session.messages[index].content.trim() === text) return

    const myRun = ++requestId
    const target = session.messages[index]
    const removed = session.messages.splice(index + 1)
    target.content = text
    target.meta = undefined

    const aiMsg: Message = {
      id: nextId('a'),
      sessionId: session.id,
      role: 'assistant',
      content: '',
      status: 'pending',
      createdAt: Date.now(),
    }
    session.messages.push(aiMsg)
    session.updatedAt = Date.now()

    // 改的是第一句，标题也得跟着变，否则列表里还是旧问题
    if (index === 0) {
      session.title = text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX)}…` : text
    }
    touch()

    if (persist && !persistSuspended) {
      userActed = true
      markSession(session.id)
      markMessage(target.id)
      markMessage(aiMsg.id)
      if (removed.length > 0) {
        void persist.deleteMessages(removed.map((m) => m.id)).catch((error: unknown) => {
          console.warn('[persist] 删除被丢弃的消息失败', error)
        })
      }
    }

    await runStream(aiMsg, myRun)
  }

  function newChat(): void {
    userActed = true
    if (isStreaming.value) stop()
    requestId += 1 // 让还在飞的老请求作废

    // 已经有一个空白会话就直接切过去。
    // 连点五次「新建对话」不该生成五个空壳（库里也不留空会话，见 flush 的过滤）。
    const blank = sessions.value.find((s) => s.messages.length === 0)
    if (blank) {
      currentId.value = blank.id
      touch()
    } else {
      createSession()
    }
    // 新建会把旧会话从「当前」挤下去，趁它还在内存里赶紧写一次
    void flush()
  }

  /**
   * 删除一个会话（左侧列表上的 ×）。
   *
   * 三件事必须一起做，少一件就是 bug：
   *  1) 删的正在流式输出 → 先停，否则回调还会往已删除的对象里塞字；
   *  2) 删完一个不剩 → 立刻补一个空会话，输入框不能失效；
   *  3) 库里的会话和它的消息一起删（PersistAdapter.deleteSession 里做了）。
   */
  function removeSession(id: string): void {
    const index = sessions.value.findIndex((s) => s.id === id)
    if (index < 0) return

    const removingCurrent = id === currentId.value
    if (removingCurrent && isStreaming.value) stop()
    requestId += 1
    userActed = true

    // 删之前先把这条会话的脏标记摘掉，否则 flush 时它还会被查一遍（结果是空写）
    for (const message of sessions.value[index].messages) dirtyMessages.delete(message.id)
    dirtySessions.delete(id)

    sessions.value = sessions.value.filter((s) => s.id !== id)
    if (sessions.value.length === 0) {
      createSession()
    } else if (removingCurrent) {
      // 接到原来的「下一条」上；删的是最后一条就落到新的最后一条
      const next = sessions.value[Math.min(index, sessions.value.length - 1)]
      currentId.value = next.id
    }
    touch()

    if (persist && !persistSuspended) {
      void persist.deleteSession(id).catch((error: unknown) => {
        console.warn('[persist] 删除会话失败', error)
      })
    }
    void flush()
  }

  // ---------- 数据源切换 ----------
  /**
   * 换数据源：mock / 直连（浏览器带 Key）/ 本地代理（Key 在代理那一侧）。
   *
   * 三个细节都是有原因的：
   * 1. **先 stop 再换**。正在生成的那条流属于旧 provider，换完再停就晚了 ——
   *    旧流还会把字吐到同一条消息上，看起来像「换了模型还在用旧的」。
   * 2. **不重建 store**。messages / sessions / 持久化全都不动，只换一个 provider 变量，
   *    所以换模型不会丢会话，也不会触发一次 IndexedDB 重写。
   * 3. **配置不全不报错，退回 mock 并给出原因**。用户只是 Key 没填完，
   *    不该看到白屏或红色报错；角标上写清楚「已回退」比什么都强。
   */
  function applyProviderConfig(next: ProviderRuntimeConfig): void {
    const config = normalizeConfig(next)
    if (isStreaming.value) stop()

    const resolved = resolveProvider(config, script)
    providerConfig.value = config
    providerMode.value = resolved.mode
    providerReason.value = resolved.reason
    providerProblem.value = resolved.problem ?? ''
    stream.setProvider(resolved.provider)

    // 只有真正生效的配置才落盘：否则「填了一半就点保存」会把半截配置记住
    if (resolved.mode === config.mode) saveRuntimeConfig(config)
  }

  /** 把用户选的东西恢复成默认（退出真实接口时用，顺便清掉 sessionStorage） */
  function resetProviderConfig(): void {
    applyProviderConfig({ ...DEFAULT_CONFIG })
  }

  function switchSession(id: string): void {
    if (id === currentId.value) return
    if (!sessions.value.some((s) => s.id === id)) return
    userActed = true
    // 先掐断正在流的那个：否则它会把字继续吐到「已经切走」的会话上
    if (isStreaming.value) stop()
    requestId += 1
    currentId.value = id
    touch()
    void flush()
  }

  // ---------- 持久化（M4） ----------
  /**
   * 写入策略：**只写脏的**。
   * 每次都把整个 sessions 写一遍，在 5000 条的压测会话里就是每次几十毫秒的
   * 结构化克隆 + 事务开销，直接吃掉主线程。这里用两个 Set 记录「哪些会话/消息变了」，
   * 攒 250ms 一起写，流式时也只写当前那条。
   */
  const persist = options.persist ?? null
  /** 用户动过之后，晚到的快照不许再覆盖界面（否则第一句话刚发出去就被旧数据冲掉） */
  let userActed = false
  /** 压测模式不写库：5000 条写进 IndexedDB 只会拖慢演示，还会污染真实数据 */
  let persistSuspended = false
  const dirtySessions = new Set<string>()
  const dirtyMessages = new Set<string>()
  let flushTimer: ReturnType<typeof setTimeout> | null = null

  function markSession(id: string): void {
    if (!persist || persistSuspended) return
    dirtySessions.add(id)
    scheduleFlush()
  }

  function markMessage(id: string): void {
    if (!persist || persistSuspended) return
    dirtyMessages.add(id)
    scheduleFlush()
  }

  function scheduleFlush(): void {
    if (flushTimer !== null) return
    flushTimer = setTimeout(() => {
      flushTimer = null
      void flush()
    }, 250)
  }

  /** 立刻把攒着的改动写下去（切会话/新建对话前调用，防止把 A 会话的半截内容写进 B） */
  async function flush(): Promise<void> {
    if (!persist || persistSuspended) return
    if (flushTimer !== null) {
      clearTimeout(flushTimer)
      flushTimer = null
    }
    if (dirtySessions.size === 0 && dirtyMessages.size === 0) return

    const sessionIds = [...dirtySessions]
    const messageIds = [...dirtyMessages]
    dirtySessions.clear()
    dirtyMessages.clear()

    const metas: Session[] = sessions.value
      // 一条消息都没有的会话不落库：用户连点五次「新建对话」不该在库里留五个空壳。
      // 刷新后会重新给一个空会话，体验上没有区别。
      .filter((s) => sessionIds.includes(s.id) && s.messages.length > 0)
      .map((s) => ({ id: s.id, title: s.title, createdAt: s.createdAt, updatedAt: s.updatedAt }))
    const changed = sessions.value
      .flatMap((s) => s.messages)
      .filter((m) => messageIds.includes(m.id))

    try {
      await persist.putSessions(metas)
      await persist.putMessages(changed)
    } catch (error) {
      // 隐私模式、配额超限都会走到这里。持久化失败不该让「发消息」这件事挂掉
      console.warn('[persist] 写入失败，本次改动只留在内存里', error)
    }
  }

  /**
   * 刷新时如果正好有一条流到一半的消息，库里存的是 pending/streaming。
   * 重新打开页面后这条流已经不可能恢复，标成「已停止」比让它永远转圈诚实。
   */
  function normalizeOnLoad(message: Message): void {
    if (message.status === 'pending' || message.status === 'streaming') {
      message.status = 'aborted'
    }
  }

  /**
   * 起手从库里捞一次。**故意不 await**：界面先渲染出空会话，捞回来再整体替换，
   * 不让 IndexedDB 的打开延迟（首次可能几十毫秒）挡住首屏。
   */
  const ready: Promise<void> = (async () => {
    if (!persist) return
    try {
      const snapshot = await persist.load()
      if (!snapshot || snapshot.sessions.length === 0) return
      if (userActed || persistSuspended) return
      for (const record of snapshot.sessions) {
        for (const message of record.messages) normalizeOnLoad(message)
      }
      sessions.value = snapshot.sessions
      currentId.value = snapshot.sessions.some((s) => s.id === snapshot.currentId)
        ? snapshot.currentId
        : snapshot.sessions[0].id
      touch()
    } catch (error) {
      console.warn('[persist] 读取失败，按首次访问处理', error)
    }
  })()

  // 起手先给一个空会话，左侧列表不会是空的，输入框立刻可用
  const first = createSession()

  // 压测入口：?seed=1000 直接灌一批「假但真实」的历史消息（长短混排），
  // 用来做 M3 的性能对比。正常运行（没有 seed 参数）完全不受影响。
  const seedCount = readSeedCount(typeof window === 'undefined' ? '' : window.location.search)
  if (seedCount > 0) {
    // 压测会话只在内存里，不落库：否则下次正常打开页面会看到 5000 条假消息
    persistSuspended = true
    first.messages = seedMessages({ count: seedCount })
    first.title = `压测会话（${first.messages.length} 条）`
    touch()
  }

  return {
    // 状态
    sessions,
    currentId,
    phase,
    isStreaming,
    isEmpty,
    // 派生
    messages,
    sessionList,
    groupedSessions,
    retryId,
    // 动作
    send,
    stop,
    retry,
    newChat,
    switchSession,
    removeSession,
    editAndResend,
    // 持久化
    ready,
    flush,
    // 数据源（mock / 直连 / 本地代理）
    providerConfig,
    providerMode,
    providerReason,
    providerProblem,
    applyProviderConfig,
    resetProviderConfig,
  }
}

/** 工厂产物的类型：测试里拿它做参数类型 */
export type ChatStore = ReturnType<typeof createChatStore>

/**
 * 给界面用的 Pinia store。
 * 注意剧本（?mock=long / ?mock=error）只在**创建时**读一次，之后不跟着 URL 变。
 *
 * 持久化适配器也在这里注入：
 *  - 正常浏览器 → IndexedDB；
 *  - 隐私模式/被策略禁用（indexedDB 不存在）→ 内存实现，功能不残，只是刷新会丢。
 */
export const useChatStore = defineStore('chat', () =>
  createChatStore(pickScript(readMockParam()), {
    persist: isIndexedDbAvailable() ? createIndexedDbAdapter() : createMemoryAdapter(),
  })
)
