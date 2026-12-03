/**
 * Mock 剧本：一段固定文本 + 「多快吐一个字」的参数。
 *
 * 为什么单独一个文件：要加「报错剧本」「卡住不动的剧本」「超长文本剧本」时，
 * 全堆在这里，provider 和上层一行都不用改。
 *
 * 默认模式（不带 ?mock= 参数）**每次随机挑一条**——十条回复内容、格式、速度都不一样，
 * 否则面试官连点三次看到三段一模一样的字，第一眼就知道这是假的。
 */
import type { MockScript, MockScriptSource } from '../core/mock-provider'
import type { ChatRequest } from '../types/chat'

/** 短剧本：最朴素的一条，1~2 秒出完，调试时不用等 */
export const basicReply: MockScript = {
  ttft: 800, // 首字延迟 800ms：别设 0，真实模型就是这个量级，设 0 反而看不出「等待态」
  delay: 35, // 每块之间的间隔
  chunkSize: 2, // 每块 2 个字，肉眼能看到「逐字」效果
  text:
    '武汉是湖北省省会，长江与汉江在此交汇，素有「九省通衢」之称。' +
    '市内湖泊众多，东湖是全国最大的城中湖之一，也被称为「江城」。',
}

/**
 * 长剧本：带 Markdown 语法，用来压渲染和滚动性能。
 * 访问 ?mock=long 时固定用这个（E2E 断言需要确定性，不能随机）。
 */
export const longReply: MockScript = {
  ttft: 500,
  delay: 8,
  chunkSize: 2,
  text: `## 武汉简介

武汉是湖北省省会，位于长江与汉江的交汇处。

- **地理位置**：中国中部，长江中游
- **别称**：江城、九省通衢
- **著名景点**：黄鹤楼、东湖、汉口江滩

### 一段代码

\`\`\`ts
const city = '武汉'
console.log(\`欢迎来到\${city}\`)
\`\`\`

| 指标 | 数值 |
| --- | --- |
| 常住人口 | 1377 万 |
| 高校数量 | 83 所 |

> 以上数据仅作演示，不要当真。`,
}

/** 报错剧本：吐 6 块（12 个字）之后挂掉，用来演示「错误提示 + 重试」。 */
export const errorReply: MockScript = {
  ...basicReply,
  failAfter: 6,
  // 只挂第一次：哪怕前面已经聊过几轮，点开 ?mock=error 后的第一句仍然必挂，重试必成功
  once: true,
}

/** 代码 + 解释：讲闭包 */
const closureReply: MockScript = {
  ttft: 620,
  delay: 16,
  chunkSize: 3,
  text: `## 闭包是什么

一句话：**函数记住了它出生时所在的那个作用域**，即使那个作用域已经执行完了。

\`\`\`ts
function createCounter() {
  let count = 0            // 这个变量不会随 createCounter 返回而消失
  return () => ++count     // 返回的函数「抓住」了 count
}

const next = createCounter()
next() // 1
next() // 2
\`\`\`

- 用途：私有状态、防抖节流、模块化
- 代价：被闭包引用的变量不会被回收，循环里创建大量闭包时要注意内存

> 面试追问常问「闭包和内存泄漏的关系」——不是闭包导致泄漏，是**不该长期持有**的引用被闭包持有了。`,
}

/** 代码 + 有序列表：讲事件循环 */
const eventLoopReply: MockScript = {
  ttft: 700,
  delay: 18,
  chunkSize: 3,
  text: `### 事件循环的执行顺序

1. 先跑完当前这一轮同步代码
2. 清空**微任务**队列（Promise.then、queueMicrotask、MutationObserver）
3. 取一个**宏任务**（setTimeout、I/O、事件回调）执行
4. 回到第 2 步，直到两个队列都空

\`\`\`js
console.log('1')
setTimeout(() => console.log('4'), 0)
Promise.resolve().then(() => console.log('3'))
console.log('2')
// 输出：1 2 3 4
\`\`\`

关键点：\`await\` 之后的代码等价于放进微任务，所以它**永远排在**下一个 setTimeout 之前。`,
}

/** 表格：SSE / WebSocket / 轮询 对比 */
const transportReply: MockScript = {
  ttft: 540,
  delay: 12,
  chunkSize: 3,
  text: `## 流式传输三种方案怎么选

| 方案 | 方向 | 协议 | 适合 |
| --- | --- | --- | --- |
| 短轮询 | 客户端反复问 | HTTP | 状态变化慢、实现最省事 |
| SSE | 服务端单向推 | HTTP | **大模型输出**、通知、进度条 |
| WebSocket | 双向 | ws:// | 聊天室、协同编辑、游戏 |

SSE 的三个好处：

1. 就是普通 HTTP，不用改网关和鉴权
2. 浏览器原生断线重连（\`EventSource\` 自带，\`fetch\` 要自己写）
3. 纯文本，抓包和调试都直观

> 本项目的选择：大模型只需要「服务端一直往下说」，SSE 刚好够，不用 WebSocket 的重连接成本。`,
}

/** 诗歌 */
const poemReply: MockScript = {
  ttft: 900,
  delay: 42, // 慢一点，像在斟酌
  chunkSize: 2,
  text: `## 春

> 风把去年的叶子吹进河里
> 河没有还嘴
>
> 柳条先绿的那一枝
> 总是最先被折断
>
> 我在阳台上晒被子
> 顺便晒了晒
> 一整个冬天没说的话

——写给武汉三月的某个下午。

要再来一首别的题材吗？比如「加班」「通勤」这种，我可以写得更损一点。`,
}

/** 叙事：短故事 */
const storyReply: MockScript = {
  ttft: 760,
  delay: 26,
  chunkSize: 2,
  text: `## 一趟没赶上的火车

凌晨四点半的候车厅，卖泡面的大姐把最后一桶递给我，说「小心烫」。

我坐在离检票口最远的椅子上，因为那里有一盏灯是坏的，暗得刚好能让人放心地打瞌睡。

广播里念到我的车次时，我正梦见自己在一条没有尽头的走廊里找厕所。醒来时车已经开走了二十分钟。

> 后来我没补票，也没改签，在车站外面的台阶上坐到天亮。那天的日出很普通，但我是第一次认真看完它。

（故事纯属虚构，灵感来自候车厅那种「所有人都要去远方」的气味。）`,
}

/** 技术长文：虚拟列表 */
const virtualListReply: MockScript = {
  ttft: 580,
  delay: 10,
  chunkSize: 3,
  text: `### 虚拟列表为什么能救 5000 条消息

核心只有一句话：**只渲染视口里的那几条**。

- 视口高度固定，能装的条数是有上限的（本项目实测是 12 条）
- 每条高度不一样，所以要「测量 + 估算」拼出总高度，滚动条才准
- 滚动时用 \`translateY\` 整体平移，而不是改 \`padding\`（后者会触发重排）

\`\`\`ts
const virtualizer = useVirtualizer({
  count: messages.length,
  getScrollElement: () => el.value,
  estimateSize: () => 120,   // 先按 120px 估
  overscan: 4,               // 上下各多渲染 4 条，滚快了不闪白
})
\`\`\`

| 指标 | 优化前 | 优化后 |
| --- | --- | --- |
| DOM 节点 | 15028 | 64 |
| 流式帧率 | 18.6 fps | 60 fps |

> 代价：动态高度必须测量，测量一错就错位；所以 \`measureElement\` 和 \`resize\` 都要重测。`,
}

/** 代码对比：防抖 vs 节流 */
const debounceReply: MockScript = {
  ttft: 640,
  delay: 14,
  chunkSize: 3,
  text: `## 防抖和节流，别再背错定义

\`\`\`ts
// 防抖：停下来 300ms 才执行一次（搜索框）
function debounce<T extends (...args: never[]) => void>(fn: T, wait = 300) {
  let timer: ReturnType<typeof setTimeout> | null = null
  return (...args: Parameters<T>) => {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => fn(...args), wait)
  }
}
\`\`\`

\`\`\`ts
// 节流：每 300ms 最多执行一次（滚动、resize）
function throttle<T extends (...args: never[]) => void>(fn: T, wait = 300) {
  let last = 0
  return (...args: Parameters<T>) => {
    const now = Date.now()
    if (now - last < wait) return
    last = now
    fn(...args)
  }
}
\`\`\`

- 防抖：**最后一次**说了算
- 节流：**固定频率**，中间的直接丢

> 本项目用在哪：流式渲染把 250 次 setState 合并成 60 次，本质上是「按帧节流」。`,
}

/** 表格 + 代码：HTTP 缓存 */
const cacheReply: MockScript = {
  ttft: 660,
  delay: 12,
  chunkSize: 3,
  text: `### 强缓存和协商缓存

| 类型 | 响应头 | 命中时 | 状态码 |
| --- | --- | --- | --- |
| 强缓存 | \`Cache-Control: max-age=31536000\` | 不请求服务器 | 200 (from disk cache) |
| 协商缓存 | \`ETag\` / \`Last-Modified\` | 问一次「变了吗」 | 304 |

\`\`\`nginx
# 带 hash 的静态资源：直接一年
location /assets/ {
  add_header Cache-Control "public, max-age=31536000, immutable";
}
# HTML：永远要最新的
location = /index.html {
  add_header Cache-Control "no-cache";
}
\`\`\`

一句话记法：**内容变了文件名就变 → 文件可以永久缓存；文件名不变 → 只能协商**。`,
}

/** 事故复盘：带有序列表 */
const bugReviewReply: MockScript = {
  ttft: 700,
  delay: 18,
  chunkSize: 3,
  text: `## 一次「刷新后顺序错乱」的复盘

**现象**：刷新页面，AI 的回答跑到提问上面去了。

1. 先看数据：两条消息的 \`createdAt\` 完全一样（同一毫秒创建）
2. 再看来源：IndexedDB 的 \`getAll()\` 按**主键字符串**返回，\`a_…\` 排在 \`u_…\` 前面
3. 找到根因：排序只按 \`createdAt\`，平手时保留了库里的顺序

**修法**：平手时按 id 尾部的自增序号排，序号补零保证字典序和数值序一致。

\`\`\`ts
items.sort((a, b) => a.createdAt - b.createdAt || messageSeq(a.id) - messageSeq(b.id))
\`\`\`

> 教训：任何「按时间排序」的地方都要问一句——**时间相同时凭什么决定先后**？
> 现在这个用例有单测守着（同一毫秒 + 库里乱序），回归不了。`,
}

/** 全部可随机挑选的剧本（basic / long / error 三套固定剧本不参与随机） */
export const replyLibrary: MockScript[] = [
  basicReply,
  closureReply,
  eventLoopReply,
  transportReply,
  poemReply,
  storyReply,
  virtualListReply,
  debounceReply,
  cacheReply,
  bugReviewReply,
  longReply,
]

/** 上一次随机到的下标：避免连续两条一模一样（面试官连点两次就露馅） */
let lastPick = -1

/** 随机挑一条回复。第一条随机不保证和上一条不同，所以这里显式避重 */
export function pickReply(): MockScript {
  if (replyLibrary.length === 1) return replyLibrary[0]
  let index = Math.floor(Math.random() * replyLibrary.length)
  if (index === lastPick) index = (index + 1) % replyLibrary.length
  lastPick = index
  return replyLibrary[index]
}

/**
 * 题材路由：用户问了什么，就回什么。
 *
 * 为什么不做成纯随机：点「帮我写一首关于春天的诗」却收到一段防抖代码，
 * 面试官第一反应是「这 demo 坏的」。所以先按关键词挑，认不出来才随机。
 * 规则从具体到宽泛排列，先命中先生效。
 */
const ROUTES: Array<{ test: RegExp; script: MockScript }> = [
  { test: /闭包|closure/i, script: closureReply },
  { test: /事件循环|微任务|宏任务|event\s*loop/i, script: eventLoopReply },
  { test: /防抖|节流|debounce|throttle/i, script: debounceReply },
  { test: /缓存|cache|304|etag/i, script: cacheReply },
  { test: /虚拟列表|性能|卡顿|长列表|5000/i, script: virtualListReply },
  { test: /复盘|故障|事故|线上问题|bug/i, script: bugReviewReply },
  { test: /诗|春天|抒情/i, script: poemReply },
  { test: /故事|旅行|小说|散文/i, script: storyReply },
  { test: /流式|sse|websocket|轮询/i, script: transportReply },
  { test: /代码|函数|实现|写段|写一段.*(函数|代码)/i, script: debounceReply },
  { test: /人工智能|\bai\b|文章|综述/i, script: longReply },
  { test: /武汉|江城|湖北/, script: basicReply },
]

/** 按用户最后一句挑剧本；认不出题材就随机 */
export function pickReplyFor(req: ChatRequest): MockScript {
  const lastUser = [...req.messages].reverse().find((m) => m.role === 'user')
  const question = lastUser?.content ?? ''
  for (const route of ROUTES) {
    if (route.test.test(question)) return route.script
  }
  return pickReply()
}

/**
 * 用 URL 参数选剧本，方便面试时当场切：
 *  - `?mock=long`  固定长文（E2E / 截图要确定性）
 *  - `?mock=error` 固定报错（演示重试）
 *  - `?mock=basic` 固定短句（单测 / 冒烟）
 *  - 其他（含 `?mock=1` 和不带参数）→ 按题材挑，认不出就随机
 */
export function pickScript(name: string | null): MockScriptSource {
  if (name === 'long') return longReply
  if (name === 'error') return errorReply
  if (name === 'basic') return basicReply
  return (req) => pickReplyFor(req)
}
