// M3 性能测量：同一份脚本跑「优化前 / 优化后」，输出可对比的数字 + 截图
//
// 为什么用页面内 rAF 采样而不是只看 Performance 面板：
//   1) 面板要人眼看、手抄，没法两次对比同一组指标；
//   2) rAF 回调的间隔就是「浏览器实际给你渲染的机会」，帧间隔 > 25ms 就是掉帧；
//   3) longtask API 能抓到「主线程被一个任务占住多久」，这才是卡顿的直接证据。
//
// 用法：
//   $env:APP_PORT="5174"; node scripts/perf-m3.mjs before
//   （Edge 已经用带 ?seed=1000&mock=long 的地址启动，脚本只负责连上去测）
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const label = process.argv[2] ?? 'run'
// 第四个参数可选：CPU 降速倍数（模拟中低端机器）。DevTools 的 Performance 面板也是这么做的。
const throttleArg = process.argv.find((a) => a.startsWith('--throttle='))
const throttle = throttleArg ? Number(throttleArg.split('=')[1]) : 0
const port = process.env.APP_PORT ?? '5174'
// 造多少条消息（默认 1000，压测时用 5000）
const seedArg = process.argv.find((a) => a.startsWith('--seed='))
const seed = seedArg ? seedArg.split('=')[1] : '1000'
const base = 'http://127.0.0.1:9333'
const here = dirname(fileURLToPath(import.meta.url))
const shotsDir = resolve(here, '../docs/shots')
mkdirSync(shotsDir, { recursive: true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function findTarget() {
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(base + '/json')).json()
      const page = list.find((t) => t.type === 'page' && t.url.includes(`:${port}`))
      if (page) return page
    } catch {
      /* 还没起来 */
    }
    await sleep(250)
  }
  throw new Error('找不到页面 target')
}

const target = await findTarget()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((ok, bad) => {
  ws.onopen = ok
  ws.onerror = bad
})

let id = 0
const pending = new Map()
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data)
  const cb = pending.get(msg.id)
  if (cb) {
    pending.delete(msg.id)
    cb(msg)
  }
}
const send = (method, params = {}) =>
  new Promise((ok) => {
    const myId = ++id
    pending.set(myId, ok)
    ws.send(JSON.stringify({ id: myId, method, params }))
  })

async function evaluate(expression) {
  const res = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    timeout: 60000,
  })
  if (res.result?.exceptionDetails) {
    throw new Error('页面报错: ' + JSON.stringify(res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails))
  }
  return res.result?.result?.value
}

async function waitFor(expression, timeout = 20000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return true
    await sleep(100)
  }
  throw new Error('等待超时: ' + expression)
}

async function screenshot(name) {
  const res = await send('Page.captureScreenshot', { format: 'png' })
  const file = resolve(shotsDir, `${name}.png`)
  writeFileSync(file, Buffer.from(res.result.data, 'base64'))
  return file
}

/** 页面内跑 5 秒滚动，逐帧记录间隔 + 长任务 */
const SCROLL_BENCH = (duration) => `(async () => {
  const el = document.querySelector('.message-list')
  if (!el) return { error: 'no .message-list' }
  el.scrollTop = 0
  await new Promise((r) => requestAnimationFrame(() => r()))
  const frames = []
  const longTasks = []
  const po = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) longTasks.push(e.duration)
  })
  try { po.observe({ entryTypes: ['longtask'] }) } catch (e) {}
  const t0 = performance.now()
  let last = t0
  await new Promise((resolve) => {
    function tick(now) {
      frames.push(now - last)
      last = now
      // 每帧往下滚一点，模拟用户一直滚到底的手感
      el.scrollTop = Math.min(el.scrollHeight, el.scrollTop + 16)
      if (now - t0 >= ${duration}) resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  po.disconnect()
  return { frames, longTasks, duration: performance.now() - t0, scrolledTo: el.scrollTop, scrollHeight: el.scrollHeight }
})()`

/** 页面内把一段流式回答跑完，期间采样帧 */
const STREAM_BENCH = (duration) => `(async () => {
  const input = document.querySelector('.send-input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, '压测：请写一段说明')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await new Promise((r) => setTimeout(r, 100))
  document.querySelector('.send-btn').click()

  const frames = []
  const longTasks = []
  const po = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) longTasks.push(e.duration)
  })
  try { po.observe({ entryTypes: ['longtask'] }) } catch (e) {}
  const t0 = performance.now()
  let last = t0
  await new Promise((resolve) => {
    function tick(now) {
      frames.push(now - last)
      last = now
      if (now - t0 >= ${duration}) resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  po.disconnect()
  return { frames, longTasks, duration: performance.now() - t0 }
})()`

/** 把原始帧间隔算成人能看的指标 */
function summarize(raw) {
  const frames = raw.frames.slice(1).sort((a, b) => a - b)
  const n = frames.length
  if (!n) return { frames: 0 }
  const sum = frames.reduce((a, b) => a + b, 0)
  const p = (q) => frames[Math.min(n - 1, Math.floor(n * q))]
  const dropped = frames.filter((d) => d > 25).length
  const worst = raw.longTasks.length ? Math.max(...raw.longTasks) : 0
  return {
    frames: n,
    fps: Math.round((n / (raw.duration / 1000)) * 10) / 10,
    avgFrameMs: Math.round((sum / n) * 10) / 10,
    p95FrameMs: Math.round(p(0.95) * 10) / 10,
    worstFrameMs: Math.round(frames[n - 1] * 10) / 10,
    droppedFrames: dropped,
    droppedRatio: Math.round((dropped / n) * 1000) / 10,
    longTasks: raw.longTasks.length,
    longestTaskMs: Math.round(worst * 10) / 10,
    longTaskTotalMs: Math.round(raw.longTasks.reduce((a, b) => a + b, 0) * 10) / 10,
  }
}

await send('Runtime.enable')
await send('Page.enable')
// 每次测量都重新加载，保证是「刚打开、N 条、没发过消息」的干净状态。
// 地址自己拼而不是用当前标签页的地址：上一次跑完页面可能停在 ?mock=error 或某个会话里。
const startUrl = `http://localhost:${port}/?seed=${seed}&mock=long`
await send('Page.navigate', { url: startUrl })
await sleep(1200)
await waitFor(`!!document.querySelector('.message-list')`)
await waitFor(`document.querySelectorAll('.message-item').length > 0`, 30000)
await sleep(600)

// 只在测量期间降速：测完立刻恢复，免得影响后面的截图
if (throttle > 1) {
  await send('Emulation.setCPUThrottlingRate', { rate: throttle })
  await sleep(500)
}

const meta = await evaluate(`(() => {
  const nav = performance.getEntriesByType('navigation')[0]
  return {
    url: location.href,
    messageItems: document.querySelectorAll('.message-item').length,
    domNodes: document.getElementsByTagName('*').length,
    scrollHeight: document.querySelector('.message-list').scrollHeight,
    domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
    loadMs: nav ? Math.round(nav.duration) : null
  }
})()`)

// 堆内存（JSHeapUsedSize，字节）：虚拟列表最直接的收益就是「DOM 节点和 vnode 都少了」
const heap = await send('Runtime.getHeapUsage')

// 切会话要重建整批 DOM，这是虚拟列表最明显的地方
const switching = await evaluate(`(async () => {
  const N = document.querySelectorAll('.message-item').length
  const t0 = performance.now()
  document.querySelector('.add-btn').click()
  await new Promise((r) => requestAnimationFrame(r))
  const newChatMs = performance.now() - t0
  const titles = [...document.querySelectorAll('.history-title')]
  ;(titles[1] ?? titles[0]).click()
  await new Promise((resolve) => {
    const check = () => {
      if (document.querySelectorAll('.message-item').length === N) {
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      } else requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  })
  const totalMs = performance.now() - t0
  return { newChatMs: Math.round(newChatMs), switchBackMs: Math.round(totalMs - newChatMs) }
})()`)

const scroll = summarize(await evaluate(SCROLL_BENCH(5000)))
const shotScroll = await screenshot(`m3-${label}-scroll`)

const stream = summarize(await evaluate(STREAM_BENCH(4000)))
const shotStream = await screenshot(`m3-${label}-stream`)

if (throttle > 1) await send('Emulation.setCPUThrottlingRate', { rate: 1 })

const out = {
  label,
  at: new Date().toISOString(),
  throttle,
  meta,
  heapUsedMb: Math.round((heap.result?.usedSize ?? 0) / 1024 / 1024),
  switching,
  scroll,
  stream,
  shots: [shotScroll, shotStream],
}
const jsonFile = resolve(shotsDir, `perf-${label}.json`)
writeFileSync(jsonFile, JSON.stringify(out, null, 2), 'utf8')

console.log(JSON.stringify(out, null, 2))
ws.close()
