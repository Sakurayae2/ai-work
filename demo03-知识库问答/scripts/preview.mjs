/**
 * 截图脚本：用无头 Edge + CDP 把 D3 的四个状态拍下来。
 *
 * 为什么不用 Puppeteer：工程零额外依赖，只为截图装个浏览器驱动不值。
 * Node 24 自带 WebSocket，直连 CDP 就够。
 *
 * 用法：node scripts/preview.mjs [baseUrl]
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const BASE = process.argv[2] ?? 'http://localhost:5202/'
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9454
const OUT = join(process.cwd(), 'docs', 'shots')

const profile = mkdtempSync(join(tmpdir(), 'd3-cdp-'))
const edge = spawn(
  EDGE,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--disable-gpu',
    '--hide-scrollbars',
    'about:blank',
  ],
  { stdio: 'ignore' },
)

async function waitTarget(timeoutMs = 15000) {
  const started = Date.now()
  for (;;) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`)
      const list = await res.json()
      const page = list.find((t) => t.type === 'page')
      if (page) return page
    } catch {
      /* 还没起来 */
    }
    if (Date.now() - started > timeoutMs) throw new Error('CDP 没起来')
    await sleep(200)
  }
}

const target = await waitTarget()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))

let seq = 0
const pending = new Map()
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data)
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id)
    pending.delete(msg.id)
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result)
  }
})

const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })

async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + expression)
  return r.result.value
}

async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  const path = join(OUT, `${name}.png`)
  writeFileSync(path, Buffer.from(data, 'base64'))
  return path
}

async function viewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 700,
  })
}

/** 等某个 class 出现 */
async function waitFor(expression, timeoutMs = 15000) {
  const started = Date.now()
  for (;;) {
    if (await evaluate(expression)) return true
    if (Date.now() - started > timeoutMs) throw new Error('等超时: ' + expression)
    await sleep(120)
  }
}

await send('Page.enable')
await send('Runtime.enable')
await send('Page.bringToFront')
await send('Emulation.setFocusEmulationEnabled', { enabled: true })

/* ── 1. 初始态（索引已建好、还没提问）────────────────────────── */
await viewport(1370, 805)
await send('Page.navigate', { url: BASE })
await waitFor(`!!document.querySelector('.preset')`)
await waitFor(`!!document.querySelector('.phase.is-idle')`)
await sleep(400)
console.log(await shot('d3-idle'))

/* ── 2. 问一个能答的，等答完 ────────────────────────────────── */
await evaluate(`document.querySelectorAll('.preset')[0].click()`)
await waitFor(`!!document.querySelector('.phase.is-done')`)
await sleep(500)
console.log(await shot('d3-answer'))

/* ── 3. 问一个库里没有的，看拒答 ────────────────────────────── */
await evaluate(
  `(() => { const t = document.querySelector('.input'); t.value = '退款流程一般要走几天？'; t.dispatchEvent(new Event('input', { bubbles: true })) })()`,
)
await sleep(150)
await evaluate(`document.querySelector('.composer-box .btn').click()`)
await waitFor(`!!document.querySelector('.phase.is-refused')`)
await sleep(500)
console.log(await shot('d3-refused'))

/* ── 4. 手机端 ─────────────────────────────────────────────── */
await viewport(390, 844)
await send('Page.navigate', { url: BASE })
await waitFor(`!!document.querySelector('.preset')`)
await waitFor(`!!document.querySelector('.phase.is-idle')`)
await sleep(600)
console.log(await shot('d3-mobile'))

ws.close()
edge.kill()
try {
  rmSync(profile, { recursive: true, force: true })
} catch {
  /* 临时目录系统会清 */
}
