import type { StepStatus, ToolName } from '../types/agent'

/**
 * 工具清单 —— 这是「智能体能力」的可视化。
 *
 * 真实项目里这份清单由服务端下发（带 JSON Schema），前端拿它渲染「它能干什么」；
 * 这里写死 5 个，但每个都带齐了 UI 需要的信息，所以后面接真接口时只换数据、不换组件。
 *
 * 关键设计：**风险等级是工具自己的属性，不是模型的判断。**
 * 模型说「这个操作很安全」不能信；我们说 write_file / run_tests 有风险，它就一定要求审批。
 */
export interface ToolDef {
  name: ToolName
  /** 界面上的名字（中文，给非技术同学也能看懂） */
  label: string
  /** 一句话说明它能干什么 */
  hint: string
  /** 一个字符当图标，省掉一套 SVG */
  icon: string
  /**
   * none = 只读，跑完就完
   * write = 会改文件，必须人工确认
   * exec = 会执行命令，必须人工确认
   */
  risk: 'none' | 'write' | 'exec'
  /** 把参数压成一行给界面看，例如 `docs/commands.md` */
  formatArgs: (args: Record<string, string | number | boolean>) => string
}

export const TOOLS: Record<ToolName, ToolDef> = {
  search_files: {
    name: 'search_files',
    label: '搜索文件',
    hint: '按 glob 找文件，只读',
    icon: '⌕',
    risk: 'none',
    formatArgs: (a) => String(a.glob ?? '*'),
  },
  read_file: {
    name: 'read_file',
    label: '读取文件',
    hint: '读一个文件的全文，只读',
    icon: '▤',
    risk: 'none',
    formatArgs: (a) => String(a.path ?? ''),
  },
  write_file: {
    name: 'write_file',
    label: '写入文件',
    hint: '覆盖写一个文件，需要你确认',
    icon: '✎',
    risk: 'write',
    formatArgs: (a) => String(a.path ?? ''),
  },
  run_tests: {
    name: 'run_tests',
    label: '跑测试',
    hint: '执行本地测试命令，需要你确认',
    icon: '▶',
    risk: 'exec',
    formatArgs: (a) => String(a.command ?? 'pnpm test'),
  },
  summarize: {
    name: 'summarize',
    label: '总结',
    hint: '把前面的结果收敛成一段结论，只读',
    icon: '≡',
    risk: 'none',
    formatArgs: () => '—',
  },
}

/** 这个工具会不会改动外部世界（决定要不要弹审批） */
export function isRisky(tool: ToolName): boolean {
  return TOOLS[tool].risk !== 'none'
}

export const TOOL_NAMES = Object.keys(TOOLS) as ToolName[]

/** 步骤状态的展示文案，集中放在这里，避免散落在各个组件里 */
export const STATUS_TEXT: Record<StepStatus, string> = {
  queued: '排队',
  running: '进行中',
  waiting: '等你确认',
  done: '完成',
  failed: '失败',
  skipped: '已跳过',
}

/** 状态颜色用的 class 后缀，和 CSS 里的 .is-xxx 对应 */
export const STATUS_TONE: Record<StepStatus, 'muted' | 'run' | 'warn' | 'ok' | 'bad'> = {
  queued: 'muted',
  running: 'run',
  waiting: 'warn',
  done: 'ok',
  failed: 'bad',
  skipped: 'muted',
}
