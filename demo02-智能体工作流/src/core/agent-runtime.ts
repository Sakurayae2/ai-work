import type { AgentEvent, ApprovalRequest, LogEntry, RunStats, ToolResult } from '../types/agent'
import { estimateTokens } from './agent-machine'
import { makePatch, summarizePatches } from './diff'
import type { Scenario, ScriptStep } from '../mock/scenarios'

/**
 * 运行时：把「剧本」变成一条**事件流**。
 *
 * 为什么是事件流而不是「跑完返回一个结果」？
 * 因为智能体的每一步都要**当下就让人看见**：正在想什么、调了什么工具、要你确认什么。
 * 如果做成 await 到最后一并返回，界面在 6 秒里就是死的 —— 用户不知道它在干活还是在卡住。
 *
 * 这个类假装自己是模型：真实项目里 `produce()` 换成「读服务端 SSE 的 agent 事件」，其余不动。
 */

export interface RunOptions {
  /** 速度倍数：1 = 正常；0 = 立即（测试用） */
  speed?: number
  /** 第一次跑时允许剧本里的「故意失败」，重跑就不失败 */
  failFirst?: boolean
  /** 重试次数（只用来填统计） */
  retries?: number
}

export interface RunController {
  /** 消费这条事件流：`for await (const ev of run.events)` */
  events: AsyncIterable<AgentEvent>
  /** 用户点了「同意 / 拒绝」 */
  approve(approved: boolean): void
  /** 用户点了「停止」 */
  abort(): void
  /** 是否有一步正在等确认（UI 用它决定要不要显示审批卡） */
  readonly awaiting: boolean
}

const sleep = (ms: number) => (ms <= 0 ? Promise.resolve() : new Promise((r) => setTimeout(r, ms)))

/** 把一段文字切成小块，模拟「一个 token 一个 token 地吐」 */
export function chunkText(text: string, size = 2): string[] {
  const out: string[] = []
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size))
  return out
}

/** 极简的事件通道：生产者 push，消费者 for-await */
function createChannel() {
  const queue: AgentEvent[] = []
  let wake: (() => void) | null = null
  let closed = false

  return {
    push(event: AgentEvent) {
      // 关掉之后还往里塞，等于让 abort 失效：消费者会把后续事件也读走。
      // 这一句看着小，但是「点了停止还在继续跑」这类 bug 的根源。
      if (closed) return
      queue.push(event)
      wake?.()
      wake = null
    },
    close() {
      closed = true
      wake?.()
      wake = null
    },
    /**
     * 「立刻停」：丢掉队列里还没被消费的事件，再关掉。
     *
     * 为什么不能只 close：speed=0 的回放里，生产者在几个微任务内就把整段事件塞满了队列，
     * 消费者是一边读一边执行的 —— 这时候只关闭通道，队列里剩下的事件照样会被读出来，
     * 界面上就会看到「点了停止，它还继续跑了七八步」。
     */
    abortNow() {
      queue.length = 0
      closed = true
      wake?.()
      wake = null
    },
    async *drain(): AsyncGenerator<AgentEvent> {
      for (;;) {
        const next = queue.shift()
        if (next) {
          yield next
          continue
        }
        if (closed) return
        await new Promise<void>((resolve) => {
          wake = resolve
        })
      }
    },
  }
}

let seq = 0
const nextId = (prefix: string) => `${prefix}-${(seq += 1)}`

/**
 * 启动一次运行。
 * 注意：这里的 `produce()` 是**不 await 的**——它在后台往通道里写事件，
 * 调用方立刻拿到 `events` 开始消费，两者通过通道解耦。
 */
export function startRun(scenario: Scenario, task: string, options: RunOptions = {}): RunController {
  const speed = options.speed ?? 1
  const failFirst = options.failFirst ?? true
  const channel = createChannel()
  const startedAt = Date.now()

  let aborted = false
  let approvalResolve: ((approved: boolean) => void) | null = null
  let awaiting = false
  /**
   * 粗算 token：思考文本 + 工具输出都算进去。
   * 声明在这一层（不是 produce 里面），因为 streamThinking / runTool 两个内部函数都要写它，
   * 而它们的词法作用域在这一层 —— 放进 produce 会直接 ReferenceError。
   */
  let tokens = 0

  const waitApproval = () =>
    new Promise<boolean>((resolve) => {
      awaiting = true
      approvalResolve = (ok) => {
        awaiting = false
        resolve(ok)
      }
    })

  const log = (kind: LogEntry['kind'], text: string, level: LogEntry['level'] = 'info') => {
    channel.push({ type: 'log', entry: { id: nextId('log'), at: Date.now(), level, kind, text } })
  }

  /** 逐字吐一段思考文本 */
  async function streamThinking(stepId: string, text: string) {
    for (const piece of chunkText(text)) {
      if (aborted) return
      tokens += estimateTokens(piece)
      channel.push({ type: 'step:delta', stepId, text: piece })
      await sleep(16 * speed)
    }
  }

  /** 跑一个工具：先发 call，等一会儿，再发 result */
  async function runTool(step: ScriptStep, ok: boolean): Promise<ToolResult> {
    const callId = nextId('call')
    const startedAtTool = Date.now()
    channel.push({
      type: 'tool:call',
      stepId: step.id,
      call: { id: callId, tool: step.tool, args: step.args, startedAt: startedAtTool },
    })
    log('tool', `调用 ${step.tool}(${Object.values(step.args).join(', ')})`)

    await sleep(step.latencyMs * speed)

    return {
      callId,
      tool: step.tool,
      ok,
      output: ok ? step.output : (step.failFirstTry ?? '未知错误'),
      meta: ok ? (step.meta ?? {}) : { errors: 3 },
      durationMs: Date.now() - startedAtTool,
    }
  }

  async function produce() {
    channel.push({ type: 'run:start', taskId: scenario.id, task, at: startedAt })
    log('plan', `收到任务：${task}`)
    log('state', '开始规划步骤…')

    // ── 规划阶段：真实场景是模型先吐一个计划，这里固定等 700ms
    await sleep(700 * speed)
    if (aborted) return channel.close()

    channel.push({
      type: 'plan:ready',
      steps: scenario.steps.map((s) => ({ id: s.id, title: s.title, tool: s.tool })),
    })
    log('plan', `计划 ${scenario.steps.length} 步：${scenario.steps.map((s) => s.title).join(' → ')}`)

    let toolCalls = 0

    // ── 逐步执行
    for (const step of scenario.steps) {
      if (aborted) break
      const stepStart = Date.now()

      channel.push({ type: 'step:start', stepId: step.id })
      log('state', `▶ ${step.title}`)
      await streamThinking(step.id, step.thinking)
      if (aborted) break

      // ① 需要授权的步骤：先把「要改什么」摆出来，等人类点按钮
      if (step.approvalSummary) {
        const request: ApprovalRequest = {
          stepId: step.id,
          summary: step.approvalSummary,
          risk: step.tool === 'write_file' ? 'write' : 'exec',
          patches: (step.patches ?? []).map((p) => makePatch(p.path, p.before, p.after)),
        }
        channel.push({ type: 'approval:request', stepId: step.id, request })
        const issued = summarizePatches(request.patches)
        log(
          'approval',
          `等待确认：${request.summary}${
            request.patches.length ? `（${issued.files} 个文件，+${issued.added} −${issued.removed}）` : ''
          }`,
          'warn',
        )

        const approved = await waitApproval()
        if (aborted) break
        channel.push({ type: 'approval:resolved', stepId: step.id, approved })

        if (!approved) {
          log('approval', `已拒绝：${step.title}`, 'warn')
          channel.push({ type: 'step:skipped', stepId: step.id, reason: '你拒绝了这次操作' })
          continue
        }
        log('approval', '已同意，继续执行')
      }

      // ② 真正执行工具
      const willFail = failFirst && Boolean(step.failFirstTry)
      const result = await runTool(step, !willFail)
      toolCalls += 1
      channel.push({ type: 'tool:result', stepId: step.id, result })

      if (willFail) {
        log('error', `${step.tool} 失败：${result.output}`, 'error')
        channel.push({ type: 'step:failed', stepId: step.id, error: result.output })
        channel.push({ type: 'run:error', message: `步骤「${step.title}」失败：${result.output}` })
        return channel.close()
      }

      tokens += estimateTokens(result.output)
      log('tool', `${step.tool} 完成（${result.durationMs}ms，${estimateTokens(result.output)} tok）`)
      channel.push({ type: 'step:done', stepId: step.id, durationMs: Date.now() - stepStart })
    }

    if (aborted) return channel.close()

    log('state', '全部步骤完成')
    const stats: RunStats = {
      planned: scenario.steps.length,
      finished: scenario.steps.length,
      toolCalls,
      retries: options.retries ?? 0,
      elapsedMs: Date.now() - startedAt,
      tokens,
    }
    channel.push({ type: 'run:done', stats })
    channel.close()
  }

  // 后台跑，不阻塞调用方
  void produce().catch((err: unknown) => {
    console.error('[produce]', err)
    channel.push({ type: 'run:error', message: err instanceof Error ? err.message : String(err) })
    channel.close()
  })

  return {
    events: {
      [Symbol.asyncIterator]: () => channel.drain(),
    },
    approve(approved: boolean) {
      approvalResolve?.(approved)
      approvalResolve = null
    },
    abort() {
      aborted = true
      // 卡在审批上时，abort 要顺手把等待解开，否则 produce 永远挂着
      approvalResolve?.(false)
      approvalResolve = null
      awaiting = false
      channel.abortNow()
    },
    get awaiting() {
      return awaiting
    },
  }
}
