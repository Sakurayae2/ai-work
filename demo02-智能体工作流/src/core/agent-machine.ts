import type { AgentEvent, RunState, RunStats, Step } from '../types/agent'

/**
 * 状态机：一个纯函数，输入「当前状态 + 一个事件」，输出「新状态」。
 *
 * 为什么坚持纯函数：
 * 1. 可以脱离 Vue 测（这些测试跑在 node 里，不挂载组件），把「状态怎么变」和「界面怎么画」彻底分开；
 * 2. 时间旅行 / 回放：事件流存下来，重放一遍就能复现任何一次运行（调试 agent 的必备能力）；
 * 3. 不可变返回新对象，Vue 靠引用变化触发渲染，不会出现「改了字段但没更新」的幽灵 bug。
 *
 * 代价：每来一个 delta 都新建一个 state 对象。这里步骤数 ≤ 10，代价可忽略；
 * D1 里消息可能上千条，所以那边用的是 shallowRef + 手工 triggerRef，两种取舍各有场景。
 */

/** 一次运行的初始状态 */
export function createRunState(): RunState {
  return {
    phase: 'idle',
    taskId: '',
    task: '',
    startedAt: 0,
    steps: [],
    logs: [],
    approval: null,
    rejected: [],
    stats: emptyStats(),
    error: null,
  }
}

export function emptyStats(): RunStats {
  return { planned: 0, finished: 0, toolCalls: 0, retries: 0, elapsedMs: 0, tokens: 0 }
}

/** 日志最多留 300 条：这是给人看的，不是数据库，无限长只会让面板卡 */
const MAX_LOGS = 300

function pushLog(state: RunState, entry: RunState['logs'][number]): RunState['logs'] {
  const next = [...state.logs, entry]
  return next.length > MAX_LOGS ? next.slice(next.length - MAX_LOGS) : next
}

/** 改某一步的辅助函数：浅拷贝数组 + 替换目标对象 */
function patchStep(state: RunState, stepId: string, patch: Partial<Step>): Step[] {
  return state.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s))
}

/** 估算 token：中文按 1 字 ≈ 1 token，英文按 4 字符 ≈ 1 token，够用了 */
export function estimateTokens(text: string): number {
  const cjk = (text.match(/[\u4e00-\u9fa5]/g) ?? []).length
  const rest = text.length - cjk
  return cjk + Math.ceil(rest / 4)
}

/**
 * 主 reducer。
 * 每个 case 都返回新对象；没匹配到的事件原样返回（前向兼容：以后加事件不会崩）。
 */
export function reduceEvent(state: RunState, event: AgentEvent): RunState {
  switch (event.type) {
    case 'run:start':
      return {
        ...createRunState(),
        phase: 'planning',
        taskId: event.taskId,
        task: event.task,
        startedAt: event.at,
        stats: { ...emptyStats() },
      }

    case 'plan:ready': {
      const steps: Step[] = event.steps.map((s, i) => ({
        id: s.id,
        index: i + 1,
        title: s.title,
        tool: s.tool,
        status: 'queued',
        thinking: '',
        output: '',
      }))
      return {
        ...state,
        phase: 'executing',
        steps,
        stats: { ...state.stats, planned: steps.length },
      }
    }

    case 'step:start':
      return {
        ...state,
        phase: 'executing',
        steps: patchStep(state, event.stepId, { status: 'running', thinking: '', output: '', error: undefined }),
      }

    case 'step:delta': {
      const step = state.steps.find((s) => s.id === event.stepId)
      if (!step) return state
      return {
        ...state,
        steps: patchStep(state, event.stepId, { thinking: step.thinking + event.text }),
        stats: { ...state.stats, tokens: state.stats.tokens + estimateTokens(event.text) },
      }
    }

    case 'tool:call':
      return {
        ...state,
        steps: patchStep(state, event.stepId, { call: event.call }),
        stats: { ...state.stats, toolCalls: state.stats.toolCalls + 1 },
      }

    case 'tool:result':
      return {
        ...state,
        steps: patchStep(state, event.stepId, {
          result: event.result,
          output: event.result.output,
        }),
      }

    case 'approval:request':
      return {
        ...state,
        phase: 'awaiting_approval',
        approval: event.request,
        steps: patchStep(state, event.stepId, { status: 'waiting' }),
      }

    case 'approval:resolved': {
      const approved = event.approved
      return {
        ...state,
        // 同意或拒绝，都回到「继续跑」——拒绝只是跳过这一步，不代表整段结束
        phase: 'executing',
        approval: null,
        rejected: approved ? state.rejected : [...state.rejected, event.stepId],
        steps: patchStep(state, event.stepId, {
          status: approved ? 'running' : 'skipped',
          error: approved ? undefined : '你拒绝了这次写入',
        }),
      }
    }

    case 'step:done':
      return {
        ...state,
        steps: patchStep(state, event.stepId, { status: 'done', durationMs: event.durationMs }),
        stats: { ...state.stats, finished: state.stats.finished + 1 },
      }

    case 'step:failed':
      return {
        ...state,
        phase: 'error',
        error: event.error,
        steps: patchStep(state, event.stepId, { status: 'failed', error: event.error }),
      }

    case 'step:skipped':
      return {
        ...state,
        steps: patchStep(state, event.stepId, { status: 'skipped', error: event.reason }),
        stats: { ...state.stats, finished: state.stats.finished + 1 },
      }

    case 'run:done': {
      // finished 从步骤本身数出来，不信生产者传的值（它可能漏算被跳过的那步）
      const finished = state.steps.filter((s) => s.status === 'done' || s.status === 'skipped').length
      return {
        ...state,
        phase: 'done',
        approval: null,
        stats: {
          ...state.stats,
          finished,
          elapsedMs: event.stats.elapsedMs,
          retries: event.stats.retries,
        },
      }
    }

    case 'run:error':
      return { ...state, phase: 'error', error: event.message, approval: null }

    case 'log':
      return { ...state, logs: pushLog(state, event.entry) }

    default:
      return state
  }
}

/** 用户点了「停止」：不是事件流发来的，是 UI 直接改的，所以单独一个函数 */
export function markAborted(state: RunState, elapsedMs: number): RunState {
  return {
    ...state,
    phase: 'aborted',
    approval: null,
    error: null,
    steps: state.steps.map((s) =>
      s.status === 'running' || s.status === 'waiting' ? { ...s, status: 'skipped', error: '已停止' } : s,
    ),
    stats: { ...state.stats, elapsedMs },
  }
}

// ── 选择器：UI 只读这里，不自己算 ───────────────────────────────

export function isTerminal(phase: RunState['phase']): boolean {
  return phase === 'done' || phase === 'error' || phase === 'aborted'
}

/** 0 ~ 1，用于顶部进度条 */
export function progress(state: RunState): number {
  if (state.stats.planned === 0) return state.phase === 'planning' ? 0.05 : 0
  return Math.min(1, state.stats.finished / state.stats.planned)
}

/** 当前正在跑 / 等确认的那一步（用于自动滚动到它） */
export function activeStep(state: RunState): Step | undefined {
  return state.steps.find((s) => s.status === 'running' || s.status === 'waiting')
}

/** 能不能点停止：只有「还在跑」的时候可以 */
export function canAbort(state: RunState): boolean {
  return state.phase === 'planning' || state.phase === 'executing' || state.phase === 'awaiting_approval'
}
