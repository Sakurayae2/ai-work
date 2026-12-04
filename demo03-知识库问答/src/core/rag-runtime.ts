/**
 * 运行时：把「文档 → 切片 → 索引」和「问题 → 检索 → 答案」跑成一串事件。
 *
 * 这个文件只做三件事：**按节奏发事件、可以被取消、把结果算出来**。
 * 它不认识 Vue、不认识 DOM——所以能在 Node 里直接跑（单测就是这么测的）。
 *
 * 节奏是故意做慢的：真实建索引要几百毫秒到几秒，这里用 sleep 模拟，
 * 你才能看见每篇文档的解析进度，而不是页面一闪就完事。
 */

import { chunkDocument } from './chunker'
import { buildIndex, search } from './retriever'
import type { Index } from './retriever'
import { composeAnswer, REFUSAL } from './answer'
import { estimateTokens } from './estimate'
import type { Chunk, Doc, DocState, KbEvent, Hit } from '../types/kb'

/** 订阅事件的函数 */
export type Subscriber = (event: KbEvent) => void

/** 一次问答应有的句柄 */
export interface AskHandle {
  /** 取消这一轮（停止按钮） */
  abort(): void
}

/** 运行时对外暴露的接口 */
export interface RagRuntime {
  /** 订阅事件，返回退订函数 */
  subscribe(fn: Subscriber): () => void
  /** 建索引：逐篇推进，能把进度画出来 */
  buildLibrary(docs: Doc[]): Promise<void>
  /** 问一个问题 */
  ask(question: string): AskHandle
  /** 当前索引（没建完是 null） */
  getIndex(): Index | null
  /** 已经切好的片数 */
  getChunkCount(): number
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** 把字符串切成一帧一帧吐（2 个字一组），模拟流式 */
function* slices(text: string, size = 2): Generator<string> {
  for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size)
}

export interface RuntimeOptions {
  /** 倍速：1 正常，2 快一倍，0.5 慢一半 */
  speed?: number
  /** 每篇文档的解析耗时（毫秒），测试里调成 0 */
  indexDelay?: number
  /** 检索前的「想一想」耗时（毫秒） */
  retrieveDelay?: number
  /** 每帧间隔（毫秒） */
  tickDelay?: number
}

/**
 * 创建一个运行时。
 *
 * @example
 * const runtime = createRagRuntime()
 * runtime.subscribe((event) => store.apply(event))
 * await runtime.buildLibrary(SEED_DOCS)
 * runtime.ask('429 要不要重试')
 */
export function createRagRuntime(options: RuntimeOptions = {}): RagRuntime {
  const speed = Math.max(0.25, options.speed ?? 1)
  const indexDelay = options.indexDelay ?? 260
  const retrieveDelay = options.retrieveDelay ?? 320
  const tickDelay = options.tickDelay ?? 16

  const subscribers: Subscriber[] = []
  let index: Index | null = null
  let chunkCount = 0
  /** 每次 ask / buildLibrary 自增，用来判断「这一轮是不是已经被顶掉了」 */
  let runId = 0
  /** 当前这一轮是否被用户取消 */
  let aborted = false

  function emit(event: KbEvent): void {
    for (const fn of subscribers) fn(event)
  }

  function log(
    kind: 'index' | 'query' | 'retrieve' | 'answer' | 'error',
    text: string,
    level: 'info' | 'warn' | 'error' = 'info',
  ): void {
    emit({
      type: 'log',
      entry: {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        at: Date.now(),
        level,
        kind,
        text,
      },
    })
  }

  function toDocState(doc: Doc): DocState {
    return { id: doc.id, title: doc.title, chars: doc.chars, status: 'pending', chunks: 0, ms: 0 }
  }

  async function buildLibrary(docs: Doc[]): Promise<void> {
    const startedAt = Date.now()
    runId += 1
    aborted = false
    const myRun = runId
    const stopped = () => aborted || myRun !== runId

    chunkCount = 0
    emit({ type: 'docs:ready', docs: docs.map(toDocState) })
    log('index', `开始建索引：${docs.length} 篇文档`)

    const allChunks: Chunk[] = []
    for (const doc of docs) {
      if (stopped()) return
      emit({ type: 'doc:indexing', docId: doc.id })
      const t0 = Date.now()
      await sleep(indexDelay / speed)
      try {
        const chunks = chunkDocument(doc)
        allChunks.push(...chunks)
        chunkCount += chunks.length
        emit({ type: 'doc:indexed', docId: doc.id, chunks: chunks.length, ms: Date.now() - t0 })
        log('index', `《${doc.title}》切了 ${chunks.length} 片`)
      } catch (error) {
        emit({ type: 'doc:failed', docId: doc.id, error: (error as Error).message })
        log('index', `《${doc.title}》解析失败：${(error as Error).message}`, 'error')
      }
    }

    if (stopped()) return
    index = buildIndex(allChunks)
    // 先写日志再发 library:indexed：这样「索引就绪」这条日志不会成为整串事件的最后一条，
    // 状态机会在 library:indexed 上把 phase 切回 idle（顺序反了，界面会先显示就绪、日志再补一条）
    log('index', `索引就绪：${allChunks.length} 片 / ${index.terms} 个词条，用时 ${Date.now() - startedAt}ms`)
    emit({
      type: 'library:indexed',
      docs: docs.length,
      chunks: allChunks.length,
      terms: index.terms,
      ms: Date.now() - startedAt,
    })
  }

  function ask(question: string): AskHandle {
    const q = question.trim()
    runId += 1
    const myRun = runId
    aborted = false
    const stopped = () => aborted || myRun !== runId

    emit({ type: 'query:start', query: q })
    log('query', `收到问题：${q}`)

    void (async () => {
      await sleep(retrieveDelay / speed)
      if (stopped()) return

      if (!index) {
        emit({ type: 'error', message: '索引还没建好，请稍等' })
        return
      }

      // ---- 第一步：检索 ----
      const t0 = Date.now()
      const hits: Hit[] = search(index, q)
      const ms = Date.now() - t0
      const refused = hits.length === 0
      emit({ type: 'query:retrieve', hits, ms, refused })
      log(
        'retrieve',
        refused
          ? `没有命中（用时 ${ms}ms）`
          : `命中 ${hits.length} 片，最高分 ${hits[0].score}（用时 ${ms}ms）`,
        refused ? 'warn' : 'info',
      )

      // ---- 第二步：把答案流出去 ----
      const draft = refused ? { text: REFUSAL, citations: [] } : composeAnswer(hits)
      const pending = new Map(draft.citations.map((item) => [item.index, item]))

      // 每个角标在文本里的「结束位置」：文本流到这里，这条引用才算真的出现了
      const markerEnd = new Map<number, number>()
      for (const match of draft.text.matchAll(/\[(\d+)\]/g)) {
        markerEnd.set(Number(match[1]), (match.index ?? 0) + match[0].length)
      }

      const shown = new Set<number>()
      let streamed = 0

      for (const piece of slices(draft.text)) {
        if (stopped()) return
        emit({ type: 'answer:delta', text: piece })
        streamed += piece.length

        for (const [no, end] of markerEnd) {
          if (shown.has(no) || streamed < end) continue
          const citation = pending.get(no)
          if (!citation) continue
          shown.add(no)
          emit({ type: 'answer:citation', citation })
        }

        await sleep(tickDelay / speed)
      }

      if (stopped()) return
      emit({
        type: 'answer:done',
        refused,
        answer: draft.text,
        tokens: estimateTokens(draft.text),
      })
      log('answer', refused ? '拒答：知识库里没有依据' : `答案完成，约 ${estimateTokens(draft.text)} tok`)
    })()

    return {
      abort() {
        aborted = true
        log('query', '用户点了停止', 'warn')
      },
    }
  }

  return {
    subscribe(fn) {
      subscribers.push(fn)
      return () => {
        const at = subscribers.indexOf(fn)
        if (at >= 0) subscribers.splice(at, 1)
      }
    },
    buildLibrary,
    ask,
    getIndex: () => index,
    getChunkCount: () => chunkCount,
  }
}
