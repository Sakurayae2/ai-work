import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9476
const SHOTS = 'D:/aiwork/ai-work/docs/shots'
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const profile = mkdtempSync(join(tmpdir(), 'dsh-home-'))
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' })

let target = null
for (let i = 0; i < 80 && !target; i += 1) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
    target = list.find((t) => t.type === 'page') ?? null
  } catch { /* 还没起来 */ }
  if (!target) await sleep(200)
}
if (!target) throw new Error('浏览器没起来')

const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad })
let seq = 0
const waiting = new Map()
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data)
  const hit = waiting.get(msg.id)
  if (!hit) return
  waiting.delete(msg.id)
  msg.error ? hit.bad(new Error(JSON.stringify(msg.error))) : hit.ok(msg.result)
}
const send = (method, params = {}) => new Promise((ok, bad) => {
  const id = (seq += 1)
  waiting.set(id, { ok, bad })
  ws.send(JSON.stringify({ id, method, params }))
})

export async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'js 报错')
  return r.result.value
}

export async function setViewport(width = 1370, height = 805) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await sleep(500)
}

export async function shot(name) {
  await sleep(300)
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  const file = `${SHOTS}/${name}.png`
  writeFileSync(file, Buffer.from(data, 'base64'))
  return file
}

export const browser = { send, edge, profile }
