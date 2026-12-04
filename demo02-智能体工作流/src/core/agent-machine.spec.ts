import { describe, expect, it } from 'vitest'
import {
  activeStep,
  canAbort,
  createRunState,
  emptyStats,
  estimateTokens,
  isTerminal,
  markAborted,
  progress,
  reduceEvent,
} from './agent-machine'
import type { AgentEvent, RunState } from '../types/agent'

/**
 * 状态机的测试全部是「喂事件 → 断言状态」，不挂载任何组件。
 * 这是纯函数设计最直接的好处：跑一次 12ms，改 reducer 时能立刻知道有没有踩坏别的分支。
 */

const run: AgentEvent = { type: 'run:start', taskId: 't1', task: '整理命令表', at: 1_000 }
const plan: AgentEvent = {
  type: 'plan:ready',
  steps: [
    { id: 's1', title: '搜文件', tool: 'search_files' },
    { id: 's2', title: '写文件', tool: 'write_file' },
  ],
}

/** 从「已规划」的状态开始，省掉每个用例重复三行 */
function planned(): RunState {
  return reduceEvent(reduceEvent(createRunState(), run), plan)
}

describe('reduceEvent / 基础流转', () => {
  it('run:start 之后进入 planning，并记住任务', () => {
    const s = reduceEvent(createRunState(), run)
    expect(s.phase).toBe('planning')
    expect(s.task).toBe('整理命令表')
    expect(s.taskId).toBe('t1')
    expect(s.startedAt).toBe(1000)
  })

  it('plan:ready 生成步骤，编号从 1 开始，全部排队', () => {
    const s = planned()
    expect(s.phase).toBe('executing')
    expect(s.steps.map((x) => x.index)).toEqual([1, 2])
    expect(s.steps.every((x) => x.status === 'queued')).toBe(true)
    expect(s.stats.planned).toBe(2)
  })

  it('step:start 把这一步变成 running', () => {
    const s = reduceEvent(planned(), { type: 'step:start', stepId: 's1' })
    expect(s.steps[0].status).toBe('running')
  })

  it('step:delta 累加思考文本，并累计 token', () => {
    let s = reduceEvent(planned(), { type: 'step:start', stepId: 's1' })
    s = reduceEvent(s, { type: 'step:delta', stepId: 's1', text: '先看看仓库' })
    s = reduceEvent(s, { type: 'step:delta', stepId: 's1', text: '里有什么' })
    expect(s.steps[0].thinking).toBe('先看看仓库里有什么')
    expect(s.stats.tokens).toBeGreaterThan(0)
  })

  it('未知 stepId 的 delta 被忽略，不会崩', () => {
    const s = reduceEvent(planned(), { type: 'step:delta', stepId: 'nope', text: 'x' })
    expect(s.steps[0].thinking).toBe('')
  })

  it('tool:call 计数 +1，tool:result 把输出写到步骤上', () => {
    let s = reduceEvent(planned(), {
      type: 'tool:call',
      stepId: 's1',
      call: { id: 'c1', tool: 'search_files', args: { glob: '*.md' }, startedAt: 1 },
    })
    expect(s.stats.toolCalls).toBe(1)
    s = reduceEvent(s, {
      type: 'tool:result',
      stepId: 's1',
      result: { callId: 'c1', tool: 'search_files', ok: true, output: 'README.md', meta: {}, durationMs: 10 },
    })
    expect(s.steps[0].output).toBe('README.md')
    expect(s.steps[0].result?.ok).toBe(true)
  })

  it('step:done 让 finished 增加', () => {
    const s = reduceEvent(planned(), { type: 'step:done', stepId: 's1', durationMs: 1200 })
    expect(s.steps[0].status).toBe('done')
    expect(s.steps[0].durationMs).toBe(1200)
    expect(s.stats.finished).toBe(1)
  })
})

describe('人工确认（human-in-the-loop）', () => {
  const request: AgentEvent = {
    type: 'approval:request',
    stepId: 's2',
    request: {
      stepId: 's2',
      summary: '将新建 docs/commands.md',
      risk: 'write',
      patches: [],
    },
  }

  it('approval:request 让整段进入 awaiting_approval，该步变 waiting', () => {
    const s = reduceEvent(planned(), request)
    expect(s.phase).toBe('awaiting_approval')
    expect(s.approval?.summary).toBe('将新建 docs/commands.md')
    expect(s.steps[1].status).toBe('waiting')
  })

  it('同意后回到 executing，审批卡清空', () => {
    let s = reduceEvent(planned(), request)
    s = reduceEvent(s, { type: 'approval:resolved', stepId: 's2', approved: true })
    expect(s.phase).toBe('executing')
    expect(s.approval).toBeNull()
    expect(s.steps[1].status).toBe('running')
    expect(s.rejected).toEqual([])
  })

  it('拒绝后该步变 skipped，并且记进 rejected', () => {
    let s = reduceEvent(planned(), request)
    s = reduceEvent(s, { type: 'approval:resolved', stepId: 's2', approved: false })
    expect(s.steps[1].status).toBe('skipped')
    expect(s.steps[1].error).toContain('拒绝')
    expect(s.rejected).toEqual(['s2'])
    // 拒绝不是整段结束，还要继续跑（所以回到 executing）
    expect(s.phase).toBe('executing')
  })
})

describe('失败与终止', () => {
  it('step:failed 把整段置为 error 并保留原因', () => {
    const s = reduceEvent(planned(), { type: 'step:failed', stepId: 's1', error: 'lint 报 3 个 error' })
    expect(s.phase).toBe('error')
    expect(s.error).toContain('lint')
    expect(s.steps[0].status).toBe('failed')
  })

  it('step:skipped 记完成但不算 done', () => {
    const s = reduceEvent(planned(), { type: 'step:skipped', stepId: 's2', reason: '你拒绝了' })
    expect(s.steps[1].status).toBe('skipped')
    expect(s.stats.finished).toBe(1)
  })

  it('run:done 的 finished 是数出来的，不信生产者传的值', () => {
    let s = reduceEvent(planned(), { type: 'step:done', stepId: 's1', durationMs: 10 })
    s = reduceEvent(s, { type: 'step:skipped', stepId: 's2', reason: 'x' })
    s = reduceEvent(s, {
      type: 'run:done',
      stats: { planned: 99, finished: 99, toolCalls: 5, retries: 1, elapsedMs: 4321, tokens: 10 },
    })
    expect(s.phase).toBe('done')
    expect(s.stats.finished).toBe(2) // 1 done + 1 skipped
    expect(s.stats.planned).toBe(2) // 保留 reducer 自己的数
    expect(s.stats.elapsedMs).toBe(4321) // 时间来自事件
    expect(s.approval).toBeNull()
  })

  it('run:error 直接给整段置错', () => {
    const s = reduceEvent(planned(), { type: 'run:error', message: '网络断了' })
    expect(s.phase).toBe('error')
    expect(s.error).toBe('网络断了')
  })

  it('markAborted 把 running / waiting 的步骤标成已停止', () => {
    let s = reduceEvent(planned(), { type: 'step:start', stepId: 's1' })
    s = markAborted(s, 800)
    expect(s.phase).toBe('aborted')
    expect(s.steps[0].status).toBe('skipped')
    expect(s.steps[0].error).toBe('已停止')
    expect(s.stats.elapsedMs).toBe(800)
  })
})

describe('日志', () => {
  const logEvent = (i: number): AgentEvent => ({
    type: 'log',
    entry: { id: `l${i}`, at: i, level: 'info', kind: 'state', text: `第 ${i} 条` },
  })

  it('日志按顺序追加', () => {
    let s = createRunState()
    s = reduceEvent(s, logEvent(1))
    s = reduceEvent(s, logEvent(2))
    expect(s.logs.map((l) => l.text)).toEqual(['第 1 条', '第 2 条'])
  })

  it('日志最多留 300 条，超出丢最旧的', () => {
    let s = createRunState()
    for (let i = 0; i < 305; i += 1) s = reduceEvent(s, logEvent(i))
    expect(s.logs).toHaveLength(300)
    expect(s.logs[299].text).toBe('第 304 条')
    expect(s.logs[0].text).toBe('第 5 条')
  })
})

describe('选择器', () => {
  it('progress 按 finished/planned 算，未规划时为 0.05', () => {
    expect(progress(reduceEvent(createRunState(), run))).toBeCloseTo(0.05)
    const s = reduceEvent(planned(), { type: 'step:done', stepId: 's1', durationMs: 1 })
    expect(progress(s)).toBeCloseTo(0.5)
  })

  it('activeStep 找到 running 或 waiting 的那一步', () => {
    const s = reduceEvent(planned(), { type: 'step:start', stepId: 's2' })
    expect(activeStep(s)?.id).toBe('s2')
  })

  it('canAbort 只在跑着的时候为真', () => {
    expect(canAbort(planned())).toBe(true)
    expect(canAbort(reduceEvent(planned(), { type: 'run:done', stats: emptyStats() }))).toBe(false)
  })

  it('isTerminal 覆盖 done / error / aborted', () => {
    expect(isTerminal('done')).toBe(true)
    expect(isTerminal('error')).toBe(true)
    expect(isTerminal('aborted')).toBe(true)
    expect(isTerminal('executing')).toBe(false)
  })

  it('estimateTokens：中文按字、英文按 4 字符', () => {
    expect(estimateTokens('你好')).toBe(2)
    expect(estimateTokens('abcd')).toBe(1)
    // 2 个汉字 + " world" 6 个字符 → 2 + ceil(6/4) = 4
    expect(estimateTokens('你好 world')).toBe(4)
  })
})
