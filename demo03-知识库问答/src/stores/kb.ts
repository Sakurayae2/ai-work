/**
 * store：把「运行时吐出的事件」翻译成「界面画的状态」。
 *
 * 三件事，别的都不做：
 * 1. 订阅运行时，把事件塞进队列；
 * 2. 每帧最多应用一批（rAF 合并）——事件是按毫秒来的，Vue 不需要那么勤地重渲染；
 * 3. 暴露给界面：state 的各个切片 + 几个动作（建索引 / 提问 / 停止 / 重新建）。
 *
 * 为什么 runtime 用 shallowRef 而不是 ref：
 * 运行时里有 Map、有闭包、有正在跑的 Promise，被 Vue 深度代理一遍既没用又容易出怪问题。
 * 我们只关心「换没换实例」，用 shallowRef 正好。
 */

import { computed, ref, shallowRef, triggerRef } from 'vue'
import { defineStore } from 'pinia'
import { createRagRuntime } from '../core/rag-runtime'
import type { AskHandle, RagRuntime } from '../core/rag-runtime'
import { createKbState, isBusy, reduceEvent } from '../core/kb-machine'
import { SEED_DOCS } from '../mock/documents'
import type { KbEvent, KbState } from '../types/kb'

/** 一帧最多处理多少条事件：留着余量，避免某一帧卡太久 */
const MAX_EVENTS_PER_FRAME = 40

export const useKbStore = defineStore('kb', () => {
  // ── 状态 ────────────────────────────────────────────────────────
  /** 界面的全部数据来源。整体替换，不原地改（见 core/kb-machine.ts） */
  const state = shallowRef<KbState>(createKbState())
  /** 建索引是不是还在进行（左栏的进度条用） */
  const indexing = ref(false)
  /** 上一次提问的问题，答完还能看到 */
  const question = ref('')
  /** 用户点过停止：这一轮的 answer:done 不会再来，界面要自己收尾 */
  const stopped = ref(false)

  // ── 事件队列 + 每帧合并 ─────────────────────────────────────────
  const queue: KbEvent[] = []
  let frame = 0

  function applyBatch(): void {
    frame = 0
    const batch = queue.splice(0, MAX_EVENTS_PER_FRAME)
    if (!batch.length) return
    // 一批事件只触发一次渲染：先连续折叠，最后 triggerRef 一次
    let next = state.value
    for (const event of batch) next = reduceEvent(next, event)
    state.value = next
    triggerRef(state)
    // 这一帧没处理完的，下一帧接着来
    if (queue.length) schedule()
  }

  function schedule(): void {
    if (frame) return
    frame = requestAnimationFrame(applyBatch)
  }

  function enqueue(event: KbEvent): void {
    queue.push(event)
    schedule()
  }

  // ── 运行时 ──────────────────────────────────────────────────────
  let runtime: RagRuntime = createRagRuntime()
  let unsubscribe = runtime.subscribe(enqueue)
  /** 建索引只做一次；重复点「重新建」才重建 */
  let built = false
  let handle: AskHandle | null = null

  function resetRuntime(): void {
    unsubscribe()
    runtime = createRagRuntime()
    unsubscribe = runtime.subscribe(enqueue)
  }

  // ── 动作 ────────────────────────────────────────────────────────
  /** 建索引（进页面自动跑一次） */
  async function buildLibrary(): Promise<void> {
    if (built) return
    built = true
    indexing.value = true
    try {
      await runtime.buildLibrary(SEED_DOCS)
    } finally {
      indexing.value = false
    }
  }

  /** 重新建一遍（改了文档内容后点它） */
  async function rebuild(): Promise<void> {
    handle?.abort()
    handle = null
    stopped.value = false
    built = false
    queue.length = 0
    state.value = createKbState()
    resetRuntime()
    await buildLibrary()
  }

  /** 提问 */
  function ask(text: string): void {
    const q = text.trim()
    if (!q) return
    handle?.abort()
    stopped.value = false
    question.value = q
    handle = runtime.ask(q)
  }

  /** 停止这一轮 */
  function stop(): void {
    if (!handle) return
    handle.abort()
    handle = null
    stopped.value = true
  }

  // ── 派生 ────────────────────────────────────────────────────────
  const phase = computed(() => state.value.phase)
  const docs = computed(() => state.value.docs)
  const hits = computed(() => state.value.hits)
  const answer = computed(() => state.value.answer)
  const citations = computed(() => state.value.citations)
  const stats = computed(() => state.value.stats)
  const logs = computed(() => state.value.logs)
  /** 忙的时候输入框禁用、按钮变「停止」 */
  const busy = computed(() => isBusy(state.value))
  /** 问过一次了吗（没问过就显示引导） */
  const asked = computed(() => question.value !== '' && phase.value !== 'idle')

  return {
    state,
    indexing,
    question,
    stopped,
    phase,
    docs,
    hits,
    answer,
    citations,
    stats,
    logs,
    busy,
    asked,
    buildLibrary,
    rebuild,
    ask,
    stop,
  }
})
