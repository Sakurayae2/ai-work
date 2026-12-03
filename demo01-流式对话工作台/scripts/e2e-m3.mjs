// M3 验收：虚拟列表 + 智能贴底，顺带回归一次 M2 的错误/重试
//
// 为什么这些只能 E2E：滚动位置、DOM 复用、CPU 掉帧全都是浏览器行为，
// 单测里既没有 scrollHeight 也没有 rAF，用假对象测出来的结论是自欺欺人。
//
// 用法：
//   $env:APP_PORT="5174"; node scripts/e2e-m3.mjs
//   前置：无头 Edge 已带 --remote-debugging-port=9333 启动（见 scripts/cdp.mjs 顶部注释）
import { connectCdp, sleep } from './cdp.mjs'

const port = process.env.APP_PORT ?? '5174'
const app = await connectCdp(port)

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? `  —  ${detail}` : ''}`)
}

// ---------- 场景 1：1000 条消息 + 虚拟列表 ----------
await app.navigate(`http://localhost:${port}/?seed=1000&mock=long`)
await app.waitFor(`document.querySelectorAll('.message-item').length > 0`, 30000)
await sleep(800)

const shaped = await app.evaluate(`(() => {
  const items = document.querySelectorAll('.message-item')
  return {
    rendered: items.length,
    domNodes: document.getElementsByTagName('*').length,
    virtualHeight: Math.round(document.querySelector('.messages').getBoundingClientRect().height),
    firstIndex: Number(items[0]?.dataset.index ?? -1),
  }
})()`)
check(
  '1000 条消息只渲染视口内的少量节点',
  shaped.rendered > 0 && shaped.rendered < 40 && shaped.domNodes < 300,
  JSON.stringify(shaped)
)

// ---------- 场景 2：滚到顶部能正确渲染第 1 条（测动态高度测量有没有错位） ----------
const top = await app.evaluate(`(async () => {
  const list = document.querySelector('.message-list')
  // 必须先有「用户意图」，否则智能贴底会认为你还在底部，把你拽回去
  list.dispatchEvent(new WheelEvent('wheel', { deltaY: -600, bubbles: true }))
  list.scrollTop = 0
  await new Promise((r) => setTimeout(r, 700))
  const items = [...document.querySelectorAll('.message-item')]
  return {
    scrollTop: Math.round(list.scrollTop),
    firstIndex: Number(items[0]?.dataset.index ?? -1),
    text: (items[0]?.textContent ?? '').trim().slice(0, 24),
  }
})()`)
check(
  '滚到顶部渲染出第 1 条（没有错位/空白）',
  top.firstIndex === 0 && top.text.includes('人工智能'),
  JSON.stringify(top)
)

// ---------- 场景 3：流式输出期间始终贴底 ----------
// 回到底部要走「用户真实会走的路」——点「回到最新」。
// 直接写 scrollTop 是假的：代码滚动没有用户意图，智能贴底的判定逻辑根本不会走到。
await app.evaluate(`(() => {
  const btn = document.querySelector('.scroll-bottom-btn')
  if (btn) {
    btn.click()
  } else {
    const list = document.querySelector('.message-list')
    list.dispatchEvent(new WheelEvent('wheel', { deltaY: 99999, bubbles: true }))
    list.scrollTop = list.scrollHeight
  }
  return true
})()`)
await sleep(700)

await app.evaluate(`(() => {
  const input = document.querySelector('.send-input')
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  setter.call(input, '虚拟列表还在跑吗')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  document.querySelector('.send-btn').click()
  return true
})()`)
await app.waitFor(`!!document.querySelector('.isAi .caret')`, 20000)

const stick = await app.evaluate(`(async () => {
  const list = document.querySelector('.message-list')
  const samples = []
  for (let i = 0; i < 10; i++) {
    samples.push(Math.round(list.scrollHeight - list.scrollTop - list.clientHeight))
    await new Promise((r) => setTimeout(r, 120))
  }
  return samples
})()`)
check(
  '流式期间始终贴底（距底一直小于 150px）',
  stick.every((d) => d < 150),
  `距底采样=${stick.join(',')}`
)

// ---------- 场景 4：流式期间用户往上翻，不许抢滚动条 ----------
const grabbed = await app.evaluate(`(async () => {
  const list = document.querySelector('.message-list')
  list.dispatchEvent(new WheelEvent('wheel', { deltaY: -600, bubbles: true }))
  list.scrollTop = Math.max(0, list.scrollTop - 1500)
  const before = Math.round(list.scrollTop)
  await new Promise((r) => setTimeout(r, 900))
  return {
    before,
    after: Math.round(list.scrollTop),
    distance: Math.round(list.scrollHeight - list.scrollTop - list.clientHeight),
    button: !!document.querySelector('.scroll-bottom-btn'),
  }
})()`)
// 注意不能断言「scrollTop 一动不动」：虚拟列表边滚边量真实高度，tanstack 会主动微调
// scrollTop 防止画面跳动（这是它的正确行为）。真正要保证的是「没有被拽回底部」。
check(
  '用户翻历史时流式不再抢滚动条',
  grabbed.distance > 400 && grabbed.button,
  JSON.stringify(grabbed)
)

// ---------- 场景 5：点「回到最新」回到底部 ----------
const back = await app.evaluate(`(async () => {
  document.querySelector('.scroll-bottom-btn')?.click()
  await new Promise((r) => setTimeout(r, 900))
  const list = document.querySelector('.message-list')
  return {
    distance: Math.round(list.scrollHeight - list.scrollTop - list.clientHeight),
    button: !!document.querySelector('.scroll-bottom-btn'),
  }
})()`)
check('点「回到最新」回到底部且按钮消失', back.distance < 150 && !back.button, JSON.stringify(back))

const shot = await app.screenshot('m3-e2e-streaming')
console.log('截图:', shot)

// ---------- 场景 6：M2 回归（错误气泡 + 重试） ----------
await app.navigate(`http://localhost:${port}/?mock=error`)
await app.waitFor(`document.querySelectorAll('.suggestion-item').length > 0`, 20000)
await app.evaluate(`document.querySelector('.suggestion-item').click()`)
await app.waitFor(`!!document.querySelector('.retry-btn')`, 20000)
const failed = await app.evaluate(`(() => {
  const ai = document.querySelector('.isAi .message-content')
  return { text: (ai?.textContent ?? '').replace(/\\s+/g, ' ').trim().slice(0, 30), retry: !!document.querySelector('.retry-btn') }
})()`)
check('回归：?mock=error 能出错误气泡 + 重试按钮', failed.retry && failed.text.length > 0, JSON.stringify(failed))

await app.evaluate(`document.querySelector('.retry-btn').click()`)
// 注意：点完重试按钮会立刻消失（状态从 error 回到 pending），所以不能等按钮消失，
// 要等到「回答真的流完」——光标消失、按钮变回发送、内容足够长。
await app.waitFor(
  `(() => {
    const ai = document.querySelector('.isAi .message-content')
    const btn = document.querySelector('.send-btn')
    return !!ai && !document.querySelector('.isAi .caret') && btn?.textContent.trim() === '⬆' && ai.textContent.trim().length > 30
  })()`,
  25000
)
const recovered = await app.evaluate(`(() => {
  const ai = document.querySelector('.isAi .message-content')
  return { len: (ai?.textContent ?? '').trim().length, caret: !!document.querySelector('.isAi .caret') }
})()`)
check('回归：点重试后拿到完整回答', recovered.len > 30 && !recovered.caret, JSON.stringify(recovered))

const failedCount = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failedCount}/${results.length} 项通过`)
app.close()
process.exit(failedCount === 0 ? 0 : 1)
