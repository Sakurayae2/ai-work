// E2E 冒烟：用 CDP 驱动 headless Edge，真的点一下建议词，看文字是不是逐字出来。
const base = 'http://127.0.0.1:9333'

async function findTarget() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(base + '/json')).json()
      const page = list.find((t) => t.type === 'page' && t.url.includes('5199'))
      if (page) return page
    } catch {
      /* 还没起来 */
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('找不到页面 target')
}

const target = await findTarget()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  ws.onopen = resolve
  ws.onerror = reject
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
  new Promise((resolve) => {
    const myId = ++id
    pending.set(myId, resolve)
    ws.send(JSON.stringify({ id: myId, method, params }))
  })

async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (res.result?.exceptionDetails) throw new Error('页面报错: ' + JSON.stringify(res.result.exceptionDetails))
  return res.result?.result?.value
}

await send('Runtime.enable')
await new Promise((r) => setTimeout(r, 400))

const emptyVisible = await evaluate(`!!document.querySelector('.empty-container')`)
await evaluate(`document.querySelector('.suggestion-item').click()`)

await new Promise((r) => setTimeout(r, 1300))
const mid = await evaluate(`(() => {
  const el = document.querySelector('.isAi .message-content')
  return el ? { text: el.textContent.trim(), caret: !!el.querySelector('.caret'), total: document.querySelectorAll('.message-item').length } : null
})()`)

await new Promise((r) => setTimeout(r, 3200))
const after = await evaluate(`(() => {
  const el = document.querySelector('.isAi .message-content')
  return el ? { text: el.textContent.trim(), caret: !!el.querySelector('.caret'), btn: document.querySelector('.send-btn').textContent.trim(), scrollTop: document.querySelector('.message-list').scrollTop } : null
})()`)

console.log(JSON.stringify({ emptyVisible, mid, after }, null, 2))
ws.close()
