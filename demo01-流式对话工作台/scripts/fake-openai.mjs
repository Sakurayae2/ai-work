/**
 * 假 OpenAI 兼容服务器（零依赖，只用 node 内置模块）。
 *
 * 为什么需要它：
 *   1. 没有真 Key 也要能验证「弹框 → 直连 → 真流式」整条链路（本机 E2E 就靠它）；
 *   2. 面试官在现场没有 Key 时，也能演示「这不是假动画，是真的在发 HTTP」；
 *   3. 它是 `http-provider` 的活文档：协议长什么样，看这个文件就够了。
 *
 * 跑起来：
 *   node scripts/fake-openai.mjs            # 默认 8799
 *   node scripts/fake-openai.mjs 9000       # 换个端口
 *
 * 然后在页面右上角点「mock 模式」→ 选「直连 DeepSeek」→
 *   API 地址填 http://localhost:8799  Key 随便填（假服务器只检查有没有带）
 *   → 测试连接 → 保存 → 发消息，你会看到真的 SSE 逐字输出。
 *
 * 它实现了两个接口，够 http-provider 用：
 *   GET  /models            → OpenAI 的模型列表格式（用于「测试连接」）
 *   POST /chat/completions  → text/event-stream，逐块发 `data: {...}`，最后 `data: [DONE]`
 */

import { createServer } from 'node:http'

const PORT = Number.parseInt(process.argv[2] ?? '8799', 10)

/** 假服务器「支持的模型」：故意多给几个，好验证前端不写死模型名 */
const MODELS = ['deepseek-chat', 'deepseek-chat-v4.1', 'deepseek-reasoner']

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Local-Token',
  'Access-Control-Max-Age': '600',
}

/**
 * 生成一段带 Markdown 的回答。
 * 把 model 和用户问题都写进正文，这样一眼能确认「参数真的传过来了」。
 */
function buildAnswer(model, question) {
  return [
    `我是假服务器（不是真的 DeepSeek），当前模型 id：\`${model}\`。`,
    '',
    `你问的是：「${question.slice(0, 40)}」`,
    '',
    '这条回答能证明三件事：',
    '',
    '1. 请求真的是从浏览器发出去的（Network 里能看到 `POST /chat/completions`）；',
    '2. 响应是标准 SSE，`http-provider` 的解析器把它逐块变成了字；',
    '3. 换成真 Key 时，前端一行代码都不用改。',
    '',
    '```ts',
    "const res = await fetch('/chat/completions', {",
    "  method: 'POST',",
    "  headers: { Authorization: 'Bearer sk-...' },",
    "  body: JSON.stringify({ model, messages, stream: true }),",
    '})',
    '```',
    '',
    '| 检查项 | 假服务器 | 真 DeepSeek |',
    '| --- | --- | --- |',
    '| 地址 | localhost:8799 | api.deepseek.com |',
    '| 协议 | OpenAI 兼容 | OpenAI 兼容 |',
    '| 计费 | 0 | 按 token |',
    '',
    '> 换成真地址只需改「API 地址」这一格，其余不动。',
  ].join('\n')
}

/** 按码点切块，避免把 emoji / 中文的代理对劈开 */
function splitChunks(text, size) {
  const chars = Array.from(text)
  const out = []
  for (let i = 0; i < chars.length; i += size) out.push(chars.slice(i, i + size).join(''))
  return out
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`)

  // 预检：浏览器带 Authorization 头时一定会先来问一次
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS)
    res.end()
    return
  }

  if (req.method === 'GET' && url.pathname.endsWith('/models')) {
    res.writeHead(200, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ object: 'list', data: MODELS.map((id) => ({ id, object: 'model' })) }))
    return
  }

  if (req.method === 'POST' && url.pathname.endsWith('/chat/completions')) {
    if (!req.headers.authorization) {
      // 真实 DeepSeek 这里是 401 + JSON；故意复刻，好验证前端的错误分支
      res.writeHead(401, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'Authentication Fails：假服务器要求带 Authorization 头', type: 'authentication_error' } }))
      return
    }

    let payload = {}
    try {
      payload = JSON.parse(await readBody(req))
    } catch {
      res.writeHead(400, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: '请求体不是合法 JSON' } }))
      return
    }

    const model = typeof payload.model === 'string' ? payload.model : 'unknown'
    const messages = Array.isArray(payload.messages) ? payload.messages : []
    const lastUser = [...messages].reverse().find((m) => m?.role === 'user')
    const question = typeof lastUser?.content === 'string' ? lastUser.content : '（空）'

    res.writeHead(200, {
      ...CORS_HEADERS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    })

    let closed = false
    req.on('close', () => {
      closed = true
    })

    const chunks = splitChunks(buildAnswer(model, question), 3)
    // 先发一个空 delta：真实接口也常这么干（含 role 帧），验证解析器能跳过它
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { role: 'assistant' } }] })}\n\n`)

    for (const piece of chunks) {
      if (closed) return
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`)
      await new Promise((resolve) => setTimeout(resolve, 18))
    }

    if (closed) return
    res.write('data: [DONE]\n\n')
    res.end()
    return
  }

  res.writeHead(404, { ...CORS_HEADERS, 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ error: { message: `没有这个路由：${req.method} ${url.pathname}` } }))
})

server.listen(PORT, () => {
  console.log(`假 OpenAI 服务器已启动：http://localhost:${PORT}`)
  console.log(`  GET  http://localhost:${PORT}/models`)
  console.log(`  POST http://localhost:${PORT}/chat/completions`)
  console.log('页面里把这个地址填进「数据源设置 → 直连 → API 地址」，Key 随便填。')
})
