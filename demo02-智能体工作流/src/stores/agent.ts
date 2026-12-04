import { computed, ref, shallowRef, triggerRef } from 'vue'
import { defineStore } from 'pinia'
import { createRunState, markAborted, reduceEvent } from '../core/agent-machine'
import { startRun, type RunController } from '../core/agent-runtime'
import { findScenario, matchScenario, SCENARIOS } from '../mock/scenarios'
import type { AgentEvent, RunState } from '../types/agent'

/**
 * 把「事件流 → 状态机 → 界面」串起来的地方。
 *
 * 三个刻意为之的设计：
 * 1. **事件批量应用**：流把瞬间到达的一批事件先塞进队列，每帧统一 reduce 一次，
 *    界面只重渲染一次。一个 40 个事件的剧本因此只触发约 4 次渲染，而不是 40 次。
 * 2. **状态放在 shallowRef 里**：RunState 是不可变对象，每次 reduce 都换新对象，
 *    用 shallowRef 就不会给几十个步骤做深层响应式代理，省下的开销在 500 步时非常明显。
 * 3. **运行时实例不进 reactive**：RunController 里有 Promise 和闭包，包进响应式毫无意义，
 *    还会让 Vue 把内部字段全改成 Proxy。
 */

const MAX_EVENTS_PER_FRAME = 24

export const useAgentStore = defineStore('agent', () => {
  const state = shallowRef<RunState>(createRunState())
  const running = ref(false)
  const speed = ref(1)
  const failFirst = ref(false)
  const scenarioId = ref<string>(SCENARIOS[0].id)

  /** 当前运行的控制器；stop 之后置空，防止重复 abort */
  let controller: RunController | null = null
  let frame = 0
  let queue: AgentEvent[] = []

  const scenario = computed(() => findScenario(scenarioId.value) ?? SCENARIOS[0])
  const steps = computed(() => state.value.steps)
  const logs = computed(() => state.value.logs)
  const stats = computed(() => state.value.stats)
  const phase = computed(() => state.value.phase)
  const approval = computed(() => state.value.approval)
  const activeId = computed(() => {
    const cur = state.value.steps.find((s) => s.status === 'running' || s.status === 'waiting')
    return cur?.id ?? null
  })
  const isStreaming = computed(() => state.value.phase === 'planning' || state.value.phase === 'executing')

  /** 把队列里的事件一次性应用，并强制触发一次更新 */
  function flush() {
    if (queue.length === 0) return
    let next = state.value
    for (const ev of queue.splice(0, queue.length)) next = reduceEvent(next, ev)
    state.value = next
    triggerRef(state)
  }

  /** 每帧刷一次：既不会一帧内渲染几十次，也不会有延迟感 */
  function schedule() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      flush()
      if (queue.length > 0) schedule()
    })
  }

  function push(ev: AgentEvent) {
    // 大批事件时本帧只吃一部分，避免长任务卡住输入
    queue.push(ev)
    if (queue.length > MAX_EVENTS_PER_FRAME) flush()
    else schedule()
  }

  async function run(task: string) {
    if (running.value) return
    const matched = matchScenario(task)
    scenarioId.value = matched.id
    running.value = true
    // 清空上一轮：换新对象而不是就地重置，shallowRef 才能感知
    state.value = createRunState()
    triggerRef(state)

    controller = startRun(matched, task, { speed: speed.value, failFirst: failFirst.value })

    try {
      for await (const ev of controller.events) {
        // 状态机自身产生的 run:done 里带的是估算值，这里用运行时给的最终值覆盖
        if (ev.type === 'run:done') {
          queue.push(ev)
          flush()
        } else {
          push(ev)
        }
      }
    } catch (err) {
      push({ type: 'run:error', message: (err as Error).message || '未知错误' })
    } finally {
      flush()
      running.value = false
      controller = null
    }
  }

  /** 停止：立刻把界面切到「已停止」，然后关掉事件流 */
  function stop() {
    if (!controller) return
    const elapsed = state.value.stats.elapsedMs
    state.value = markAborted(state.value, elapsed)
    triggerRef(state)
    controller.abort()
    controller = null
    running.value = false
  }

  /** 同意 / 拒绝当前审批 */
  function resolveApproval(approved: boolean) {
    controller?.approve(approved)
  }

  /** 运行中途换剧本：只影响下一次运行 */
  function selectScenario(id: string) {
    scenarioId.value = id
  }

  function reset() {
    state.value = createRunState()
    triggerRef(state)
    queue = []
  }

  return {
    state,
    running,
    speed,
    failFirst,
    scenarioId,
    scenario,
    steps,
    logs,
    stats,
    phase,
    approval,
    activeId,
    isStreaming,
    run,
    stop,
    resolveApproval,
    selectScenario,
    reset,
  }
})
