import type { ToolName } from '../types/agent'

/**
 * mock 剧本：这个 demo 的全部「智能体行为」都在这个文件里。
 *
 * 为什么不接真模型也能叫「智能体」？
 * 因为智能体真正难的部分不是「会说话」，而是 **计划、调工具、要授权、失败可恢复、过程可观测**。
 * 这些是前端要负责的部分，模型换掉、接口换掉，前端这套东西不用改。
 * 接真接口时，只把 `runScenario()` 换成「读 SSE / WebSocket 的 agent 事件」，UI 一行都不用动。
 *
 * 每个步骤的样子：
 *   thinking → 这步的思考（逐字流式输出，让用户看见它在想什么）
 *   tool     → 调哪个工具
 *   output   → 工具返回什么（给用户看的结果）
 *   patches  → 有这一步就要人工确认（会改文件 / 会执行命令）
 */

export interface ScriptPatch {
  path: string
  before: string
  after: string
}

export interface ScriptStep {
  id: string
  title: string
  tool: ToolName
  /** 这步的思考文本，会一个字一个字地流出来 */
  thinking: string
  args: Record<string, string | number | boolean>
  /** 工具执行耗时（毫秒），模拟真实等待 */
  latencyMs: number
  /** 工具的输出文本 */
  output: string
  meta?: Record<string, string | number>
  /** 有 patches = 这步要人工确认才能落地 */
  patches?: ScriptPatch[]
  approvalSummary?: string
  /** 第一次跑时故意失败（用来演示错误态 + 重试），重跑就不再失败 */
  failFirstTry?: string
}

export interface Scenario {
  id: string
  /** 预设按钮上的名字 */
  label: string
  /** 一句话说清这个任务要干什么 */
  description: string
  /** 用户输入框里会填进去的文本 */
  task: string
  /** 关键词命中越多，越优先选中这个剧本 */
  keywords: string[]
  steps: ScriptStep[]
  /** 跑完之后的一句话结论 */
  conclusion: string
}

/* ────────────────────────────────────────────────────────────────
   剧本 1：把 README 里的命令整理成一张表（默认剧本，最典型的「读 → 改 → 写」）
   ──────────────────────────────────────────────────────────────── */

const README_BEFORE = `# ai-work

## 本地开发

pnpm install
pnpm dev

## 构建

pnpm build
pnpm preview

## 测试

pnpm test
`

const COMMANDS_AFTER = `# 命令速查

| 目的 | 命令 |
| --- | --- |
| 装依赖 | \`pnpm install\` |
| 本地开发 | \`pnpm dev\` |
| 打包 | \`pnpm build\` |
| 预览打包结果 | \`pnpm preview\` |
| 跑测试 | \`pnpm test\` |

> 由 agentFlow 从 README.md 整理而成。
`

const scenarioCommands: Scenario = {
  id: 'commands-table',
  label: '整理命令表',
  description: '读 README，把散落的命令收成一张表，写进 docs/commands.md',
  task: '把 README 里的命令整理成一张表，写进 docs/commands.md',
  keywords: ['readme', '命令', '表', 'docs', '整理'],
  steps: [
    {
      id: 's1',
      title: '先看看仓库里有哪些文档',
      tool: 'search_files',
      thinking: '先确认 README 在哪、有没有已经存在的命令文档，避免重复造一份。',
      args: { glob: '**/*.md' },
      latencyMs: 620,
      output: 'README.md\ndocs/README.md\ndocs/设计规范.md\n进度.md',
      meta: { files: 4 },
    },
    {
      id: 's2',
      title: '读 README，挑出所有命令',
      tool: 'read_file',
      thinking: 'README 里的命令都在 ``` 代码块里，我按代码块抓，正文里的说明不要。',
      args: { path: 'README.md' },
      latencyMs: 480,
      output: README_BEFORE,
      meta: { lines: 18 },
    },
    {
      id: 's3',
      title: '写一份命令速查表',
      tool: 'write_file',
      thinking: '整理成两列表格：目的 + 命令。新文件，不动 README 本身。',
      args: { path: 'docs/commands.md' },
      latencyMs: 520,
      output: '已生成 6 行表格，写入 docs/commands.md',
      meta: { lines: 12 },
      approvalSummary: '将新建 docs/commands.md（6 行表格），README.md 不动',
      patches: [{ path: 'docs/commands.md', before: '', after: COMMANDS_AFTER }],
    },
    {
      id: 's4',
      title: '总结这次做了什么',
      tool: 'summarize',
      thinking: '把关键信息收敛一下：改了哪个文件、动了多少行。',
      args: { scope: 'run' },
      latencyMs: 300,
      output: '新建 docs/commands.md：读 README.md 的 6 条命令，整理成 2 列表格；原有文件未改动。',
    },
  ],
  conclusion: '命令表已经生成好了，README 没动。要改措辞直接编辑 docs/commands.md 就行。',
}

/* ────────────────────────────────────────────────────────────────
   剧本 2：加一个 lint 脚本（含「跑测试失败 → 重试」的完整链路）
   ──────────────────────────────────────────────────────────────── */

const PKG_BEFORE = `{
  "name": "ai-work",
  "scripts": {
    "dev": "vite",
    "build": "vue-tsc --noEmit && vite build",
    "test": "vitest run"
  }
}
`

const PKG_AFTER = `{
  "name": "ai-work",
  "scripts": {
    "dev": "vite",
    "build": "vue-tsc --noEmit && vite build",
    "test": "vitest run",
    "lint": "eslint . --ext .ts,.vue"
  }
}
`

const scenarioLint: Scenario = {
  id: 'add-lint',
  label: '加 lint 脚本',
  description: '往 package.json 加一条 lint 命令，然后真的跑一遍——第一次会失败',
  task: '给项目加一个 lint 脚本，加完跑一遍看看有没有问题',
  keywords: ['lint', 'eslint', '脚本', 'package', '检查'],
  steps: [
    {
      id: 's1',
      title: '读 package.json，看现有脚本',
      tool: 'read_file',
      thinking: '先确认 scripts 里已经有什么，别把已有的覆盖掉。',
      args: { path: 'package.json' },
      latencyMs: 460,
      output: PKG_BEFORE,
      meta: { lines: 9 },
    },
    {
      id: 's2',
      title: '追加 lint 脚本',
      tool: 'write_file',
      thinking: '只在 scripts 里多加一行，原有 4 条命令一个字都不改。',
      args: { path: 'package.json' },
      latencyMs: 500,
      output: '已追加 "lint": "eslint . --ext .ts,.vue"',
      meta: { lines: 10 },
      approvalSummary: '将修改 package.json（+1 行脚本，其余不动）',
      patches: [{ path: 'package.json', before: PKG_BEFORE, after: PKG_AFTER }],
    },
    {
      id: 's3',
      title: '跑一遍 lint 确认能用',
      tool: 'run_tests',
      thinking: '新脚本得跑一次才算数，顺手看看有没有存量问题。',
      args: { command: 'pnpm lint' },
      latencyMs: 900,
      output: 'eslint 退出码 1：3 个 error（App.vue 有未使用变量）',
      meta: { errors: 3 },
      approvalSummary: '将执行 pnpm lint（只读检查，不会改文件）',
      failFirstTry: 'eslint 退出码 1：3 个 error —— src/App.vue:12 定义了未使用的变量 useStats',
    },
    {
      id: 's4',
      title: '总结',
      tool: 'summarize',
      thinking: '命令能跑通了，但存量有 3 个 error，这个要说清楚。',
      args: { scope: 'run' },
      latencyMs: 300,
      output: 'lint 脚本已加好并能正常执行；仓库现有 3 个 eslint error（App.vue 未使用变量），需要修完才算干净。',
    },
  ],
  conclusion: '脚本加好了。lint 本身能跑，但存量有 3 个 error —— 这正是「加个命令」和「加完之后真的干净」的区别。',
}

/* ────────────────────────────────────────────────────────────────
   剧本 3：找没被引用的组件（纯只读，一条审批都不弹 —— 对比用）
   ──────────────────────────────────────────────────────────────── */

const scenarioDeadCode: Scenario = {
  id: 'dead-components',
  label: '找没用的组件',
  description: '扫一遍组件目录，看哪些组件没被任何地方引用（全程只读）',
  task: '看看 src/components 下有没有没被引用的组件',
  keywords: ['未引用', '没用', '组件', '死代码', 'dead'],
  steps: [
    {
      id: 's1',
      title: '列出所有组件文件',
      tool: 'search_files',
      thinking: '先把组件文件全捞出来，才有比对的基础。',
      args: { glob: 'src/components/*.vue' },
      latencyMs: 540,
      output: 'src/components/ProviderDialog.vue\nsrc/components/MessageItem.vue\nsrc/components/EmptyState.vue\nsrc/components/DevPanel.vue',
      meta: { files: 4 },
    },
    {
      id: 's2',
      title: '看统一的导出入口',
      tool: 'read_file',
      thinking: '如果组件是走 index.ts 统一导出，没出现在里面的基本就是没人用。',
      args: { path: 'src/components/index.ts' },
      latencyMs: 420,
      output: `export { default as ProviderDialog } from './ProviderDialog.vue'
export { default as MessageItem } from './MessageItem.vue'
`,
      meta: { lines: 2 },
    },
    {
      id: 's3',
      title: '给出结论',
      tool: 'summarize',
      thinking: '两个在入口里、两个不在，再把「不在」的两个点出来。',
      args: { scope: 'run' },
      latencyMs: 280,
      output: 'EmptyState.vue、DevPanel.vue 未出现在导出入口，也没有被其他文件 import —— 疑似死代码，建议人工确认后删除。',
    },
  ],
  conclusion: '这两个组件建议删之前先全局搜一次文件名，别只看入口（有些页面是直接按路径 import 的）。',
}

/* ────────────────────────────────────────────────────────────────
   剧本 4：改 .gitignore（演示「覆盖式写入」的风险）
   ──────────────────────────────────────────────────────────────── */

const IGNORE_BEFORE = `node_modules
dist
.DS_Store
`

const IGNORE_AFTER = `node_modules
dist
dist-site
.DS_Store
coverage
*.log
`

const scenarioGitignore: Scenario = {
  id: 'gitignore',
  label: '补 .gitignore',
  description: '把构建产物和覆盖率目录补进忽略列表（覆盖面比较大，注意看 diff）',
  task: '把 dist-site、coverage 和日志文件加进 .gitignore',
  keywords: ['gitignore', '忽略', 'coverage', 'log'],
  steps: [
    {
      id: 's1',
      title: '先看现有 .gitignore',
      tool: 'read_file',
      thinking: '这文件是「整份覆盖写」，先看清楚原来有什么，不然容易把别人的条目弄丢。',
      args: { path: '.gitignore' },
      latencyMs: 380,
      output: IGNORE_BEFORE,
      meta: { lines: 3 },
    },
    {
      id: 's2',
      title: '补 3 条忽略规则',
      tool: 'write_file',
      thinking: '保留原有 3 条，追加 dist-site、coverage、*.log。',
      args: { path: '.gitignore' },
      latencyMs: 460,
      output: '已追加 3 条规则，原有 3 条保留',
      meta: { lines: 6 },
      approvalSummary: '将覆盖 .gitignore（+3 行，原有条目全部保留）',
      patches: [{ path: '.gitignore', before: IGNORE_BEFORE, after: IGNORE_AFTER }],
    },
    {
      id: 's3',
      title: '确认没有漏删',
      tool: 'summarize',
      thinking: '检查一遍 diff 里有没有被删掉的既有条目。',
      args: { scope: 'run' },
      latencyMs: 260,
      output: '原有 3 条忽略规则全部保留，新增 dist-site、coverage、*.log，无删除。',
    },
  ],
  conclusion: '这类「整份覆盖」的写入最容易出事故，所以 diff 里要看的是「有没有被删掉的行」，而不是只看新增。',
}

/* ────────────────────────────────────────────────────────────────
   剧本清单 + 路由
   ──────────────────────────────────────────────────────────────── */

export const SCENARIOS: Scenario[] = [scenarioCommands, scenarioLint, scenarioDeadCode, scenarioGitignore]

/** 用户输入自由文本时，按关键词命中数挑剧本；一个都没命中就用第一个 */
export function matchScenario(text: string): Scenario {
  const lower = text.toLowerCase()
  let best = SCENARIOS[0]
  let bestScore = 0
  for (const s of SCENARIOS) {
    const score = s.keywords.reduce((acc, k) => (lower.includes(k.toLowerCase()) ? acc + 1 : acc), 0)
    if (score > bestScore) {
      best = s
      bestScore = score
    }
  }
  return best
}

export function findScenario(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id)
}
