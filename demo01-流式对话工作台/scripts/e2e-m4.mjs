/**
 * M4 端到端验收：Markdown 渲染 + 刷新不丢。
 *
 * 用真实浏览器跑，是因为这两件事都只能在这里验证：
 *  - DOMPurify 要真的 DOM；
 *  - IndexedDB 的结构化克隆、事务、刷新后读取，单测里全是内存假实现，证明不了什么。
 *
 * 跑法（先起 dev server 和带调试端口的无头 Edge，见 docs/M4 章节）：
 *   $env:APP_PORT=5181; node scripts/e2e-m4.mjs
 */
import { connectCdp, sleep } from './cdp.mjs'

const port = process.env.APP_PORT ?? '5181'
const cdp = await connectCdp(port)

/** 页面关键状态：一次取全，避免多次 evaluate 之间状态漂移 */
const SNAPSHOT = `(() => {
  const bubble = document.querySelector('.isAi .message-content')
  const items = [...document.querySelectorAll('.history-title')]
  const body = document.querySelector('.isAi .markdown-body')
  return {
    sessions: items.length,
    titles: items.map((el) => (el.querySelector('.history-text') ?? el).textContent.trim()),
    activeTitle: document.querySelector('.history-title.active .history-text')?.textContent.trim() ?? null,
    messages: document.querySelectorAll('.message-item').length,
    bubbleText: bubble ? bubble.textContent.trim() : null,
    hasMarkdown: !!body,
    headings: body ? [...body.querySelectorAll('h1,h2,h3')].map((el) => el.textContent.trim()) : [],
    hasTable: !!document.querySelector('.isAi .markdown-body table'),
    hasCodeBlock: !!document.querySelector('.isAi .markdown-body pre code'),
    hasHighlight: !!document.querySelector('.isAi .markdown-body .hljs-keyword'),
    hasLinkTarget: !!document.querySelector('.isAi .markdown-body a[target="_blank"]'),
    hasCaret: !!document.querySelector('.isAi .caret'),
    hasPendingText: document.querySelector('.isAi .message-content')?.textContent.includes('正在思考') ?? false,
    emptyVisible: !!document.querySelector('.empty-container')
  }
})()`

/** 读 IndexedDB 里的原始行数：UI 对了不等于库对了（比如只读了缓存） */
const DB_COUNT = `(async () => {
  const open = () => new Promise((resolve, reject) => {
    const req = indexedDB.open('d1-chat')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  const db = await open()
  const count = (store) => new Promise((resolve) => {
    const req = db.transaction(store).objectStore(store).count()
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => resolve(-1)
  })
  const result = { sessions: await count('sessions'), messages: await count('messages') }
  db.close()
  return result
})()`

async function send(text) {
  await cdp.evaluate(`(() => {
    const input = document.querySelector('.send-input')
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(input, ${JSON.stringify(text)})
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await sleep(120)
  await cdp.evaluate(`document.querySelector('.send-btn').click()`)
}

const steps = {}

// ---- 0. 干净开局：清掉上一次跑留下的库，保证"首访" ----
await cdp.send('Storage.clearDataForOrigin', {
  origin: `http://localhost:${port}`,
  storageTypes: 'indexeddb',
})
await cdp.navigate(`http://localhost:${port}/?mock=long`)
await cdp.waitFor(`!!document.querySelector('.add-btn')`)
await cdp.waitFor(`!!document.querySelector('.empty-container')`)
steps['1-首访'] = await cdp.evaluate(SNAPSHOT)
steps['1-首访-库'] = await cdp.evaluate(DB_COUNT)

// ---- 1. 发一条长回答：确认 Markdown 真的渲染成 DOM 了 ----
await send('介绍一下武汉')
await cdp.waitFor(`!!document.querySelector('.isAi .markdown-body h2')`, 20000)
await cdp.waitFor(
  `document.querySelector('.send-btn')?.textContent.trim() === '⬆' && !document.querySelector('.caret')`,
  20000
)
await sleep(400)
steps['2-渲染完成'] = await cdp.evaluate(SNAPSHOT)
steps['2-渲染完成-库'] = await cdp.evaluate(DB_COUNT)
await cdp.screenshot('m4-markdown')

// ---- 2. 刷新页面：会话、消息、Markdown 都必须回来 ----
await cdp.send('Page.reload')
await cdp.waitFor(`!!document.querySelector('.history-title')`, 15000)
await cdp.waitFor(`document.querySelectorAll('.message-item').length === 2`, 15000)
await cdp.waitFor(`!!document.querySelector('.isAi .markdown-body h2')`, 15000)
await sleep(300)
steps['3-刷新后'] = await cdp.evaluate(SNAPSHOT)
steps['3-刷新后-库'] = await cdp.evaluate(DB_COUNT)
await cdp.screenshot('m4-after-reload')

// ---- 3. 再开一个会话发一条：两条会话都要独立存活 ----
await cdp.evaluate(`document.querySelector('.add-btn').click()`)
await sleep(300)
await send('第二个会话')
await cdp.waitFor(
  `document.querySelector('.send-btn')?.textContent.trim() === '⬆' && !document.querySelector('.caret')`,
  20000
)
await sleep(300)
steps['4-两个会话'] = await cdp.evaluate(SNAPSHOT)

await cdp.send('Page.reload')
await cdp.waitFor(`document.querySelectorAll('.history-title').length === 2`, 15000)
await cdp.waitFor(`document.querySelectorAll('.message-item').length === 2`, 15000)
steps['5-刷新后两会话'] = await cdp.evaluate(SNAPSHOT)

// ---- 4. 切回第一个会话：内容要能原样恢复（而且是 Markdown） ----
await cdp.evaluate(`[...document.querySelectorAll('.history-title')].find((el) => !el.classList.contains('active')).click()`)
await sleep(500)
steps['6-切回旧会话'] = await cdp.evaluate(SNAPSHOT)

console.log(JSON.stringify(steps, null, 2))
cdp.close()
