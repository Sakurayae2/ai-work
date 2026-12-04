import { describe, expect, it } from 'vitest'
import { chunkText, startRun } from './agent-runtime'
import { SCENARIOS, findScenario, matchScenario } from '../mock/scenarios'
import type { AgentEvent } from '../types/agent'

/**
 * 运行时测试：速度调到 0（不真的等），验证**事件顺序**和**授权交互**。
 * 这类测试最值钱的地方是「顺序」——UI 是靠事件顺序讲故事的，
 * 顺序错了（比如先写文件再弹审批）就是产品事故，而单元测试是唯一能稳定守住它的地方。
 */

const fast = { speed: 0, failFirst: false } as const

/** 收集事件；遇到审批请求时按 `decide` 决定同意/拒绝 */
async function collect(
  task: string,
  opts: { approve?: boolean; abortAfter?: number; failFirst?: boolean } = {},
): Promise<AgentEvent[]> {
  const scenario = matchScenario(task)
  const run = startRun(scenario, task, { speed: 0, failFirst: opts.failFirst ?? false })
  const events: AgentEvent[] = []
  let count = 0
  for await (const ev of run.events) {
    events.push(ev)
    count += 1
    if (ev.type === 'approval:request') run.approve(opts.approve ?? true)
    if (opts.abortAfter && count === opts.abortAfter) run.abort()
  }
  return events
}

const types = (events: AgentEvent[]) => events.map((e) => e.type)

describe('chunkText', () => {
  it('按 2 字切块，最后一块可以不足', () => {
    expect(chunkText('abcdef', 2)).toEqual(['ab', 'cd', 'ef'])
    expect(chunkText('abcde', 2)).toEqual(['ab', 'cd', 'e'])
  })

  it('空字符串返回空数组', () => {
    expect(chunkText('')).toEqual([])
  })
})

describe('事件顺序', () => {
  it('开局是 run:start，结尾是 run:done', async () => {
    const events = await collect('把 README 里的命令整理成一张表')
    expect(types(events)[0]).toBe('run:start')
    expect(types(events).at(-1)).toBe('run:done')
  })

  it('plan:ready 在所有 step:start 之前，且带着完整步骤', async () => {
    const events = await collect('把 README 里的命令整理成一张表')
    const planIdx = types(events).indexOf('plan:ready')
    const firstStart = types(events).indexOf('step:start')
    expect(planIdx).toBeGreaterThan(-1)
    expect(planIdx).toBeLessThan(firstStart)

    const plan = events[planIdx]
    expect(plan.type).toBe('plan:ready')
    if (plan.type === 'plan:ready') {
      expect(plan.steps.length).toBe(4)
      expect(plan.steps[0].id).toBe('s1')
    }
  })

  it('每一步内部顺序是：思考 → 工具调用 → 工具结果 → 完成', async () => {
    const events = await collect('把 README 里的命令整理成一张表')
    // 只看第一步（s1）的事件序列
    const forS1 = events.filter((e) => 'stepId' in e && e.stepId === 's1')
    const order = forS1.map((e) => e.type).filter((t) => t !== 'step:delta')
    expect(order).toEqual(['step:start', 'tool:call', 'tool:result', 'step:done'])
  })

  it('需要授权的步骤：审批请求出现在工具调用之前（先给你看，再动手）', async () => {
    const events = await collect('把 README 里的命令整理成一张表')
    const idxRequest = types(events).indexOf('approval:request')
    const writeCall = events.findIndex((e) => e.type === 'tool:call' && e.call.tool === 'write_file')
    expect(idxRequest).toBeGreaterThan(-1)
    expect(idxRequest).toBeLessThan(writeCall ?? Number.MAX_SAFE_INTEGER)
  })

  it('只读剧本一条审批都不弹', async () => {
    const events = await collect('看看 src/components 下有没有没被引用的组件')
    expect(types(events)).not.toContain('approval:request')
    expect(types(events).at(-1)).toBe('run:done')
  })

  it('每个事件都带 timestamp 的日志（便于排查）', async () => {
    const events = await collect('把 README 里的命令整理成一张表')
    const logs = events.filter((e) => e.type === 'log')
    expect(logs.length).toBeGreaterThan(4)
    if (logs[0].type === 'log') expect(logs[0].entry.at).toBeGreaterThan(0)
  })
})

describe('人工确认', () => {
  it('同意 → 继续执行，没有 skipped；拒绝 → 该步被跳过，整段仍能跑完', async () => {
    const ok = await collect('把 README 里的命令整理成一张表', { approve: true })
    expect(types(ok)).not.toContain('step:skipped')
    expect(types(ok).at(-1)).toBe('run:done')

    const rejected = await collect('把 README 里的命令整理成一张表', { approve: false })
    expect(types(rejected)).toContain('step:skipped')
    expect(types(rejected).at(-1)).toBe('run:done')
    const resolved = rejected.filter((e) => e.type === 'approval:resolved')
    expect(resolved).toHaveLength(1)
    if (resolved[0].type === 'approval:resolved') expect(resolved[0].approved).toBe(false)
  })

  it('拒绝写入后，后面那步总结仍然会执行', async () => {
    const events = await collect('把 README 里的命令整理成一张表', { approve: false })
    const doneIds = events.flatMap((e) => (e.type === 'step:done' ? [e.stepId] : []))
    expect(doneIds).toContain('s4')
  })
})

describe('失败与停止', () => {
  it('failFirst 时第三步会失败，并以 run:error 收尾', async () => {
    const events = await collect('给项目加一个 lint 脚本', { failFirst: true })
    expect(types(events)).toContain('step:failed')
    expect(types(events).at(-1)).toBe('run:error')
    const failed = events.find((e) => e.type === 'step:failed')
    if (failed?.type === 'step:failed') expect(failed.error).toContain('eslint')
  })

  it('失败的那次工具调用结果是 ok:false', async () => {
    const events = await collect('给项目加一个 lint 脚本', { failFirst: true })
    const bad = events.find((e) => e.type === 'tool:result' && !e.result.ok)
    expect(bad).toBeTruthy()
  })

  it('abort 之后不再产生任何事件，也不会发出 run:done', async () => {
    const events = await collect('把 README 里的命令整理成一张表', { abortAfter: 3 })
    expect(events).toHaveLength(3)
    expect(types(events)).not.toContain('run:done')
  })

  it('卡在审批时 abort，流也能正常结束（不会永远挂着）', async () => {
    const scenario = matchScenario('把 README 里的命令整理成一张表')
    const run = startRun(scenario, '把 README 里的命令整理成一张表', fast)
    const seen: string[] = []
    for await (const ev of run.events) {
      seen.push(ev.type)
      if (ev.type === 'approval:request') run.abort()
    }
    expect(seen).toContain('approval:request')
    expect(seen).not.toContain('run:done')
  })
})

describe('剧本库', () => {
  it('关键词能路由到对的剧本', () => {
    expect(matchScenario('给项目加一个 lint 脚本').id).toBe('add-lint')
    expect(matchScenario('有没有没被引用的组件').id).toBe('dead-components')
    expect(matchScenario('gitignore 里补上 coverage').id).toBe('gitignore')
  })

  it('一句都没命中时回落到第一个剧本，不会抛错', () => {
    expect(matchScenario('随便说点什么').id).toBe(SCENARIOS[0].id)
  })

  it('按 id 查找', () => {
    expect(findScenario('add-lint')?.label).toBe('加 lint 脚本')
    expect(findScenario('不存在')).toBeUndefined()
  })

  it('每个剧本的步骤 id 唯一，且写文件一定带 diff', () => {
    for (const s of SCENARIOS) {
      const ids = s.steps.map((x) => x.id)
      expect(new Set(ids).size).toBe(ids.length)
      for (const step of s.steps) {
        if (step.tool === 'write_file') {
          expect(step.patches?.length, `${s.id}/${step.id} 缺 patches`).toBeGreaterThan(0)
          expect(step.approvalSummary, `${s.id}/${step.id} 缺 approvalSummary`).toBeTruthy()
        }
        if (step.failFirstTry) expect(step.approvalSummary).toBeTruthy()
      }
    }
  })
})
