/**
 * 持久化：把会话和消息写进 IndexedDB，刷新页面不丢。
 *
 * 设计要点：
 *  1) **接口与实现分开**（`PersistAdapter`）。store 只认这个接口，
 *     单测里塞一个内存实现就能跑，不需要 fake-indexeddb，也不需要在 node 里模拟浏览器。
 *  2) **两个 store**：`sessions`（元数据）+ `messages`（消息体，`sessionId` 建索引）。
 *     消息量最大，单独放一张表，加载时按 session 分组，别把 5000 条塞进一个对象里。
 *  3) **写之前转成纯对象**。Vue 的响应式对象是 Proxy，IndexedDB 的结构化克隆
 *     遇到 Proxy 会抛 `DataCloneError`；`JSON.parse(JSON.stringify(x))` 或 `toRaw()`
 *     都行，这里用前者（顺带把 undefined 字段也规整掉）。
 */
import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'
import type { Message, Session, SessionRecord } from '../types/chat'

export interface PersistSnapshot {
  sessions: SessionRecord[]
  currentId: string
}

export interface PersistAdapter {
  /** 读取全部数据；没有任何数据时返回 null（首访） */
  load(): Promise<PersistSnapshot | null>
  putSessions(sessions: Session[]): Promise<void>
  putMessages(messages: Message[]): Promise<void>
  /**
   * 按 id 删消息。
   * 为什么需要它：「编辑重发」会把这条提问之后的回答全部丢弃，库里也必须一起删——
   * 否则刷新页面，被丢掉的那条回答会从 IndexedDB 里「复活」，一条提问下面挂两个回答。
   */
  deleteMessages(ids: string[]): Promise<void>
  /** 删会话时连它的消息一起删，否则会留下永远读不到的死数据 */
  deleteSession(id: string): Promise<void>
}

/** Vue Proxy → 纯对象。JSON 往返是最省事、最不容易出错的办法 */
function toPlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * 消息 id 形如 `u_mx74juug_000002` / `a_mx74juug_000003`，最后一段是自增序号。
 * 为什么需要它：一次提问和它的回答是同一毫秒创建的，`createdAt` 完全相同，
 * 而 id 的字母前缀（u / a）字典序会把 assistant 排到 user 前面 —— 实测后果就是
 * 「刷新之后 AI 的回答跑到了提问上面」。所以平手时按序号（= 真实插入顺序）排。
 */
function messageSeq(id: string): number {
  const tail = id.slice(id.lastIndexOf('_') + 1)
  const value = Number.parseInt(tail, 10)
  return Number.isFinite(value) ? value : 0
}

/** 消息排序：先时间，再插入顺序 */
function byCreatedThenSeq(a: Message, b: Message): number {
  return a.createdAt - b.createdAt || messageSeq(a.id) - messageSeq(b.id)
}

const DB_NAME = 'd1-chat'
const DB_VERSION = 1
const STORE_SESSIONS = 'sessions'
const STORE_MESSAGES = 'messages'
const INDEX_SESSION_ID = 'sessionId'

interface ChatDatabase extends DBSchema {
  sessions: { key: string; value: Session }
  messages: { key: string; value: Message; indexes: { sessionId: string } }
}

export function isIndexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null
  } catch {
    return false
  }
}

/**
 * IndexedDB 实现。
 * @param dbName 允许改名，压测/演示时可以开一套独立的库，互不污染
 */
export function createIndexedDbAdapter(dbName: string = DB_NAME): PersistAdapter {
  let opening: Promise<IDBPDatabase<ChatDatabase>> | null = null

  function db(): Promise<IDBPDatabase<ChatDatabase>> {
    opening ??= openDB<ChatDatabase>(dbName, DB_VERSION, {
      upgrade(database) {
        database.createObjectStore(STORE_SESSIONS, { keyPath: 'id' })
        const messages = database.createObjectStore(STORE_MESSAGES, { keyPath: 'id' })
        messages.createIndex(INDEX_SESSION_ID, INDEX_SESSION_ID)
      },
    })
    return opening
  }

  return {
    async load() {
      const database = await db()
      const [sessions, messages] = await Promise.all([
        database.getAll(STORE_SESSIONS),
        database.getAll(STORE_MESSAGES),
      ])
      if (sessions.length === 0) return null

      const bySession = new Map<string, Message[]>()
      for (const message of messages) {
        const list = bySession.get(message.sessionId)
        if (list) list.push(message)
        else bySession.set(message.sessionId, [message])
      }

      const records: SessionRecord[] = sessions
        .slice()
        .sort((a, b) => b.updatedAt - a.updatedAt) // 最近更新的排最上面，和左侧列表一致
        .map((session) => ({
          ...session,
          // 同一毫秒内的 user / assistant 时间戳相同，必须再按插入序号兜底排一次，
          // 否则 getAll 的主键顺序会把「提问」和「回答」颠倒（见 messageSeq 注释）
          messages: (bySession.get(session.id) ?? []).sort(byCreatedThenSeq),
        }))

      return { sessions: records, currentId: records[0]?.id ?? '' }
    },

    async putSessions(sessions) {
      if (sessions.length === 0) return
      const database = await db()
      const tx = database.transaction(STORE_SESSIONS, 'readwrite')
      await Promise.all([...sessions.map((s) => tx.store.put(toPlain(s))), tx.done])
    },

    async putMessages(messages) {
      if (messages.length === 0) return
      const database = await db()
      const tx = database.transaction(STORE_MESSAGES, 'readwrite')
      await Promise.all([...messages.map((m) => tx.store.put(toPlain(m))), tx.done])
    },

    async deleteMessages(ids) {
      if (ids.length === 0) return
      const database = await db()
      const tx = database.transaction(STORE_MESSAGES, 'readwrite')
      await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done])
    },

    async deleteSession(id) {
      const database = await db()
      const tx = database.transaction([STORE_SESSIONS, STORE_MESSAGES], 'readwrite')
      const index = tx.objectStore(STORE_MESSAGES).index(INDEX_SESSION_ID)
      let cursor = await index.openCursor(id)
      while (cursor) {
        await cursor.delete()
        cursor = await cursor.continue()
      }
      await tx.objectStore(STORE_SESSIONS).delete(id)
      await tx.done
    },
  }
}

/**
 * 内存实现：单测用 + 浏览器隐私模式（IndexedDB 被禁）时的降级。
 * 功能一样，只是刷新就没了 —— 总比整个应用起不来好。
 */
export function createMemoryAdapter(seed?: PersistSnapshot): PersistAdapter {
  const sessions = new Map<string, Session>()
  const messages = new Map<string, Message>()

  if (seed) {
    for (const record of seed.sessions) {
      const { messages: list, ...meta } = record
      sessions.set(meta.id, meta)
      for (const message of list) messages.set(message.id, message)
    }
  }

  return {
    async load() {
      if (sessions.size === 0) return null
      const records = [...sessions.values()]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((session) => ({
          ...session,
          messages: [...messages.values()].filter((m) => m.sessionId === session.id).sort(byCreatedThenSeq),
        }))
      return { sessions: records, currentId: records[0]?.id ?? '' }
    },
    async putSessions(list) {
      for (const session of list) sessions.set(session.id, toPlain(session))
    },
    async putMessages(list) {
      for (const message of list) messages.set(message.id, toPlain(message))
    },
    async deleteMessages(ids) {
      for (const id of ids) messages.delete(id)
    },
    async deleteSession(id) {
      sessions.delete(id)
      for (const [key, message] of messages) if (message.sessionId === id) messages.delete(key)
    },
  }
}
