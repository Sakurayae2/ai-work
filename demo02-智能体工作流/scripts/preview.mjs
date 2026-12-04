/**
 * 截图脚本：用无头 Edge + CDP 把 D2 的四个状态拍下来。
 *
 * 为什么不用 Puppeteer：整个工程零额外依赖，装一个浏览器驱动只为截图不值。
 * Node 24 自带 WebSocket，直连 CDP 就够了。
 *
 * 用法：node scripts/preview.mjs [baseUrl]
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const BASE = process.argv[2] ?? 'http://localhost:5201/'
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9453
const OUT = join(process.cwd(), 'docs', 'shots')

const profile = mkdtempSync(join(tmpdir(), 'd2-cdp-'))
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

/** 等 CDP 端口起来 */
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
  const { writeFileSync } = await import('node:fs')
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

await send('Page.enable')
await send('Runtime.enable')
await send('Page.bringToFront')
await send('Emulation.setFocusEmulationEnabled', { enabled: true })

/* ── 1. 初始态 ─────────────────────────────────────────────── */
await viewport(1370, 805)
await send('Page.navigate', { url: BASE })
await sleep(1200)
console.log(await shot('d2-idle'))

/* ── 2. 跑起来，停在审批卡 ──────────────────────────────────── */
await evaluate(`document.querySelector('.btn-primary').click()`)
for (let i = 0; i < 120; i += 1) {
  if (await evaluate(`!!document.querySelector('.approval')`)) break
  await sleep(150)
}
await evaluate(`document.querySelector('.stream').scrollTop = 9999`)
await sleep(500)
console.log(await shot('d2-approval'))

/* ── 3. 同意，跑到结束 ─────────────────────────────────────── */
await evaluate(`[...document.querySelectorAll('.approval button')].find((b) => /同意|写入/.test(b.textContent)).click()`)
for (let i = 0; i < 200; i += 1) {
  const phase = await evaluate(`document.querySelector('.stats-phase')?.className ?? ''`)
  if (phase.includes('is-done')) break
  await sleep(150)
}
await evaluate(`document.querySelector('.stream').scrollTop = 9999`)
await sleep(600)
console.log(await shot('d2-done'))

/* ── 4. 手机端 ─────────────────────────────────────────────── */
await viewport(390, 844)
await send('Page.navigate', { url: BASE })
await sleep(900)
console.log(await shot('d2-mobile'))

ws.close()
edge.kill()
try {
  rmSync(profile, { recursive: true, force: true })
} catch {
  /* 文件被占用就算了，临时目录系统会清 */
}
