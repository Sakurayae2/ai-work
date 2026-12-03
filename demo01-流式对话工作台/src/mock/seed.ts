/**
 * 压测数据生成器（只给性能测试用，正常使用不会走到这里）
 *
 * 为什么要造「假但真实」的数据：
 *  1) 一条 20 字的消息和一条 400 字带多段的回答，DOM 高度差 10 倍，
 *     虚拟列表的命中率完全不一样，用短的测出来的数字是骗自己的；
 *  2) 用户/助手成对出现，才能看出左右气泡、内边距、换行叠加的真实行高；
 *  3) 内容里故意混入长段落 / 短句，让「动态高度测量」这条路径真的被走到。
 *
 * 用法：http://localhost:5174/?seed=1000 （只认 1~5000，防止手滑把浏览器搞死）
 */
import type { Message } from '../types/chat'

const QUESTIONS = [
  '帮我写一篇关于人工智能的文章',
  '解释一下什么是 SSE，为什么不用 WebSocket',
  '武汉有哪些值得去的地方？',
  '用 TypeScript 写一个防抖函数，并解释每一步',
  '如果消息列表有一千条，怎么优化渲染性能？',
  '什么是闭包？举一个实际项目里的例子',
  '帮我把这段话改得更像产品文案：我们的产品很快',
  '用一句话解释虚拟列表的原理',
]

/** 一条 300~600 字的长回答，用来撑起高度 */
const LONG_ANSWER = [
  '这个问题可以拆成三层来看。',
  '第一层是概念本身：它解决的从来不是「能不能做到」，而是「在什么约束下做到」。约束一旦变化，最优解往往整个换掉，所以先问清楚约束比急着写代码重要。',
  '第二层是数据流：输入进来以后先归一化，再经过一个纯函数的核心，最后由适配层翻译成界面能用的形状。把这层拆开的收益是核心可以被穷举测试，而适配层可以随框架变化重写。',
  '第三层是失败路径：绝大多数 bug 不在正常流程里，而在「超时、取消、重复点击、切走页面」这几种边界上。每一条都要有明确的状态和明确的文案，否则用户看到的就是「转圈到天荒地老」。',
  '最后给一个可操作的判断标准：如果一段逻辑你能用十个手写输入穷举完，它就该是纯函数；如果它必须依赖浏览器环境，那它就只能被 E2E 覆盖，不要硬写单测。'
].join('\n\n')

/** 一条 80~150 字的中等回答 */
const MID_ANSWER =
  '先说结论：能用，但要知道它的边界。它在正常路径上表现很好，代价是边界情况需要额外处理，' +
  '比如连接被中途掐断、数据块刚好切在一个多字节字符中间、或者用户在你流到一半时点了停止。' +
  '这些都不是「异常」，而是常态，所以代码里必须有对应的分支和文案。'

/** 一条 10~30 字的短回答 */
const SHORT_ANSWER = '可以，具体要看你想要多严格的定义。'

export interface SeedOptions {
  /** 生成多少条消息（会取最近的偶数条，保证一问一答成对） */
  count: number
  /** 起始时间戳，用来让列表看起来是「过去的对话」 */
  now?: number
}

/**
 * 生成 count 条消息。
 * 内容长度按 3:4:3 混合，刻意造成高度差异。
 */
export function seedMessages(options: SeedOptions): Message[] {
  const { count } = options
  const now = options.now ?? Date.now()
  const total = Math.max(2, Math.floor(count / 2) * 2) // 成对
  const messages: Message[] = []

  for (let i = 0; i < total; i += 2) {
    const pair = i / 2
    const question = QUESTIONS[pair % QUESTIONS.length]
    const bucket = pair % 10
    const answer = bucket < 3 ? LONG_ANSWER : bucket < 7 ? MID_ANSWER : SHORT_ANSWER
    // 时间往前推，让「按天分组」的标题看起来像真的历史记录
    const ts = now - (total - i) * 60_000

    messages.push({
      id: `seed_u_${pair}`,
      sessionId: 'seed',
      role: 'user',
      content: `${question}${pair > 0 ? `（第 ${pair + 1} 次追问）` : ''}`,
      status: 'done',
      createdAt: ts,
    })
    messages.push({
      id: `seed_a_${pair}`,
      sessionId: 'seed',
      role: 'assistant',
      content: answer,
      status: 'done',
      createdAt: ts + 1_000,
      meta: { duration: 1200 + (pair % 5) * 300, chars: answer.length },
    })
  }

  return messages
}

/** 从 URL 上读 ?seed= 参数；不合法就返回 0 */
export function readSeedCount(search: string): number {
  const raw = new URLSearchParams(search).get('seed')
  if (!raw) return 0
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(Math.floor(n), 5000)
}
