// M2 端到端验收：错误提示 → 重试 → 新建对话 → 切会话恢复
// 用 CDP 驱动 headless Edge，全程真实点击，不 mock 任何 DOM。
const base = 'http://127.0.0.1:9333'
// dev server 端口不固定（5173 被占时会顺延），用环境变量传进来
const port = process.env.APP_PORT ?? '5174'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function findTarget() {
  for (let i = 0; i < 60; i++) {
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
  const res = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  })
  if (res.result?.exceptionDetails) {
    throw new Error('页面报错: ' + JSON.stringify(res.result.exceptionDetails))
  }
  return res.result?.result?.value
}

/** 轮询直到表达式为真，超时抛错（比死等固定毫秒稳） */
async function waitFor(expression, timeout = 12000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return true
    await sleep(100)
  }
  throw new Error('等待超时: ' + expression)
}

/** 读当前界面的关键状态 */
const SNAPSHOT = `(() => {
  const bubble = document.querySelector('.isAi .message-content')
  const active = document.querySelector('.history-title.active .history-text')
  const items = [...document.querySelectorAll('.history-title')]
  return {
    sessions: items.length,
    titles: items.map((el) => (el.querySelector('.history-text') ?? el).textContent.trim()),
    activeTitle: active ? active.textContent.trim() : null,
    emptyVisible: !!document.querySelector('.empty-container'),
    messages: document.querySelectorAll('.message-item').length,
    bubbleText: bubble ? bubble.textContent.trim() : null,
    hasCaret: !!(bubble && bubble.querySelector('.caret')),
    hasRetry: !!document.querySelector('.retry-btn'),
    sendBtn: document.querySelector('.send-btn')?.textContent.trim() ?? null
  }
})()`

await send('Runtime.enable')

// 从干净状态开始：这个用例假设「首访是空状态」，但浏览器配置目录里可能留着上次的会话。
// 自带 ?mock=error 重新加载，再点一次「新建对话」拿到一个空会话——注意不能去删 IndexedDB，
// 应用自己持着连接，deleteDatabase 会一直 onblocked 卡死（踩过）。
await send('Page.enable')
await send('Page.navigate', { url: `http://localhost:${port}/?mock=error` })
await sleep(1200)
await waitFor(`!!document.querySelector('.add-btn')`)
await evaluate(`document.querySelector('.add-btn').click()`)
await waitFor(`!!document.querySelector('.suggestion-item')`)

const steps = {}
steps['1-初始'] = await evaluate(SNAPSHOT)

// ---- 报错剧本：点建议词，等它吐一半挂掉 ----
await evaluate(`document.querySelector('.suggestion-item').click()`)
await waitFor(`!!document.querySelector('.retry-btn')`)
steps['2-报错'] = await evaluate(SNAPSHOT)

// ---- 点重试：应该原地重跑并成功（剧本只挂第一次） ----
await evaluate(`document.querySelector('.retry-btn').click()`)
await waitFor(
  `!document.querySelector('.retry-btn') && document.querySelector('.send-btn')?.textContent.trim() === '⬆' && !document.querySelector('.caret')`
)
steps['3-重试成功'] = await evaluate(SNAPSHOT)

// ---- 新建对话：消息清空、左侧多一条 ----
await evaluate(`document.querySelector('.add-btn').click()`)
await sleep(300)
steps['4-新建对话'] = await evaluate(SNAPSHOT)

// ---- 新会话里发一条：标题自动取首句 ----
await evaluate(`(() => {
  const input = document.querySelector('.send-input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, '多会话隔离测试')
  input.dispatchEvent(new Event('input', { bubbles: true }))
})()`)
await sleep(120)
await evaluate(`document.querySelector('.send-btn').click()`)
await waitFor(`document.querySelector('.send-btn')?.textContent.trim() === '⬆' && !document.querySelector('.caret')`, 15000)
steps['5-新会话发送'] = await evaluate(SNAPSHOT)

// ---- 切回老会话：消息应该原样恢复 ----
await evaluate(`[...document.querySelectorAll('.history-title')].find((el) => !el.classList.contains('active')).click()`)
await sleep(400)
steps['6-切回老会话'] = await evaluate(SNAPSHOT)

// ---- 再切到新会话 ----
await evaluate(`[...document.querySelectorAll('.history-title')].find((el) => !el.classList.contains('active')).click()`)
await sleep(400)
steps['7-再切到新会话'] = await evaluate(SNAPSHOT)

console.log(JSON.stringify(steps, null, 2))
ws.close()
