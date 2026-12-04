/**
 * D2 的全部类型定义 —— 先看类型，再看实现，顺序别反。
 *
 * 这个 demo 的数据流只有一条主线：
 *   任务(task) → 计划(steps) → 事件流(AgentEvent) → 状态机(reduceEvent) → UI
 *
 * 和 D1 的关系：D1 的事件是「一段文本的增量」(delta)；
 * D2 的事件是「智能体的一举一动」(开始某步 / 调工具 / 要你审批)。
 * 两者都走「生产者不断 yield → 消费者按序 reduce」这一条路，所以管线可以复用同一套思路。
 */

/** 整段运行的状态（粒度是「这一次任务」，不是「某一步」） */
export type RunPhase =
  | 'idle' // 还没开始
  | 'planning' // 模型正在拆步骤（此时还没有 steps）
  | 'executing' // 正在跑步骤
  | 'awaiting_approval' // 卡在人工确认上，等人点按钮
  | 'done' // 全部跑完（可能有步骤被跳过）
  | 'error' // 中途挂了
  | 'aborted' // 用户按了停止

/** 单步的状态 */
export type StepStatus =
  | 'queued' // 排队中，还没轮到
  | 'running' // 正在跑（思考文本在流式输出）
  | 'waiting' // 工具跑完了，但这步需要你确认才能落地
  | 'done'
  | 'failed'
  | 'skipped' // 你拒绝了，这步被跳过

/** 这个 demo 里「工具」是写死的几个，真实 agent 通常从服务端拿工具清单 */
export type ToolName = 'search_files' | 'read_file' | 'write_file' | 'run_tests' | 'summarize'

/** 一次工具调用：谁、什么参数、什么时候开始的 */
export interface ToolCall {
  id: string
  tool: ToolName
  args: Record<string, string | number | boolean>
  startedAt: number
}

/** 工具返回：成功与否、给人看的输出、耗时 */
export interface ToolResult {
  callId: string
  tool: ToolName
  ok: boolean
  /** 一段可直接展示的文本（文件列表 / 代码片段 / 测试输出） */
  output: string
  /** 给 UI 做摘要用的结构化信息，比如 { files: 3 } */
  meta: Record<string, string | number>
  durationMs: number
}

/** 一行 diff：ctx=没变，add=新增，del=删除 */
export interface DiffLine {
  kind: 'ctx' | 'add' | 'del'
  text: string
  /** 旧文件里的行号（add 行没有） */
  oldNo?: number
  /** 新文件里的行号（del 行没有） */
  newNo?: number
}

/** 一个文件的改动 */
export interface FilePatch {
  path: string
  before: string
  after: string
  /** 由 diff.ts 预先算好，UI 直接用（不在渲染时算，避免每帧重算） */
  lines: DiffLine[]
  added: number
  removed: number
}

/** 需要人类确认的一次操作 */
export interface ApprovalRequest {
  stepId: string
  /** 一句话说清「点了同意会发生什么」 */
  summary: string
  /** 涉及的文件与改动 */
  patches: FilePatch[]
  /** 危险等级：write=会改文件；exec=会执行命令 */
  risk: 'write' | 'exec'
}

/** 一个执行步骤 */
export interface Step {
  id: string
  /** 从 1 开始，UI 上显示成 1 / 2 / 3 */
  index: number
  /** 步骤标题，来自计划阶段 */
  title: string
  /** 这一步用哪个工具 */
  tool: ToolName
  status: StepStatus
  /** 模型这步的「思考」，边生成边追加 */
  thinking: string
  /** 工具执行结果（给人看的那段文本） */
  output: string
  call?: ToolCall
  result?: ToolResult
  /** 失败原因 */
  error?: string
  /** 这步耗时（从开始到结束） */
  durationMs?: number
}

/** 右侧日志面板的一行 */
export interface LogEntry {
  id: string
  at: number
  level: 'info' | 'warn' | 'error'
  /** 分类，用来上色 / 过滤 */
  kind: 'plan' | 'tool' | 'approval' | 'state' | 'error'
  text: string
}

/** 可观测指标：跑完要能回答「这次花了多少」 */
export interface RunStats {
  /** 计划了几步 */
  planned: number
  /** 跑完了几步（含跳过的） */
  finished: number
  /** 工具调用次数 */
  toolCalls: number
  /** 重试过几步 */
  retries: number
  /** 从开始到结束的墙钟时间 */
  elapsedMs: number
  /** 估算 token（真实场景看 usage，这里按字符数估） */
  tokens: number
}

/**
 * 事件的判别联合（discriminated union）。
 * 用 type 字段区分，TS 在 switch 里能自动收窄 —— 加事件时编译器会逼你把所有分支补全。
 */
export type AgentEvent =
  | { type: 'run:start'; taskId: string; task: string; at: number }
  | { type: 'plan:ready'; steps: Array<Pick<Step, 'id' | 'title' | 'tool'>> }
  | { type: 'step:start'; stepId: string }
  | { type: 'step:delta'; stepId: string; text: string }
  | { type: 'tool:call'; stepId: string; call: ToolCall }
  | { type: 'tool:result'; stepId: string; result: ToolResult }
  | { type: 'approval:request'; stepId: string; request: ApprovalRequest }
  | { type: 'approval:resolved'; stepId: string; approved: boolean }
  | { type: 'step:done'; stepId: string; durationMs: number }
  | { type: 'step:failed'; stepId: string; error: string }
  | { type: 'step:skipped'; stepId: string; reason: string }
  | { type: 'run:done'; stats: RunStats }
  | { type: 'run:error'; message: string }
  | { type: 'log'; entry: LogEntry }

/** 整个运行的可序列化快照（状态机的输入输出都是它） */
export interface RunState {
  phase: RunPhase
  taskId: string
  task: string
  startedAt: number
  steps: Step[]
  logs: LogEntry[]
  /** 当前等待确认的请求（没有就是 null） */
  approval: ApprovalRequest | null
  /** 被用户拒绝过的步骤 id，用于结尾统计 */
  rejected: string[]
  stats: RunStats
  /** 错误提示（phase=error 时有值） */
  error: string | null
}
