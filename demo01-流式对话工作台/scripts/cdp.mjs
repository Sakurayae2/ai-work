/**
 * 极简 CDP 客户端：用来在无头 Edge 里「真的点一下、真的滚一下」。
 *
 * 为什么不用 Playwright：
 *   这个 Demo 的验收只需要「连上已经开好的浏览器、执行一段 JS、截图」，
 *   装一个 300MB 的浏览器 + 测试框架只为这点事不划算，而且面试官 clone 下来
 *   还得再下一次浏览器驱动。CDP 是浏览器自带的调试协议，Node 18+ 自带 fetch 和 WebSocket。
 *
 * 用法：
 *   1) 先用带调试端口的无头 Edge 打开页面：
 *      msedge --headless=new --remote-debugging-port=9333 --user-data-dir=$env:TEMP\dsh-perf http://localhost:5174/?seed=1000
 *   2) 再 node scripts/xxx.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const shotsDir = resolve(here, '../docs/shots')

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * @param {string} appPort 页面所在端口（用来在 /json 列表里认出正确的那个标签页）
 * @param {{ debugPort?: number }} [options]
 */
export async function connectCdp(appPort, options = {}) {
  const debugPort = options.debugPort ?? 9333
  const base = `http://127.0.0.1:${debugPort}`
  mkdirSync(shotsDir, { recursive: true })

  let target = null
  for (let i = 0; i < 80 && !target; i++) {
    try {
      const list = await (await fetch(`${base}/json`)).json()
      target = list.find((t) => t.type === 'page' && t.url.includes(`:${appPort}`)) ?? null
    } catch {
      /* 浏览器还没起来 */
    }
    if (!target) await sleep(250)
  }
  if (!target) throw new Error(`找不到 :${appPort} 的页面标签页`)

  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((ok, bad) => {
    ws.onopen = ok
    ws.onerror = bad
  })

  let seq = 0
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
      const id = ++seq
      pending.set(id, ok)
      ws.send(JSON.stringify({ id, method, params }))
    })

  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      timeout: 60000,
    })
    const details = res.result?.exceptionDetails
    if (details) {
      throw new Error('页面报错: ' + JSON.stringify(details.exception?.description ?? details))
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

  async function navigate(url) {
    await send('Page.enable')
    await send('Page.navigate', { url })
    await sleep(400)
  }

  async function screenshot(name) {
    const res = await send('Page.captureScreenshot', { format: 'png' })
    const file = resolve(shotsDir, `${name}.png`)
    writeFileSync(file, Buffer.from(res.result.data, 'base64'))
    return file
  }

  /** CPU 降速：模拟中低端设备，DevTools 的 Performance 面板也是这么做的 */
  async function throttleCpu(rate) {
    await send('Emulation.setCPUThrottlingRate', { rate })
  }

  return { send, evaluate, waitFor, navigate, screenshot, throttleCpu, close: () => ws.close() }
}
