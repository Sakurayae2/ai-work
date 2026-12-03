/**
 * 本地代理（零依赖）：把「真 Key」关在 Node 进程里，浏览器只连 localhost。
 *
 * 为什么需要它（这是整个 Demo 里最值得讲的一处取舍）：
 *   浏览器直连 DeepSeek 可行，但 Key 必须出现在前端 —— 一旦站点公开，
 *   任何人 F12 就能拿去刷你的额度。把 Key 挪到本机进程里，
 *   浏览器只认一个 http://localhost:8787，静态站点就可以放心公开。
 *
 * 用法（Key 按优先级找：--key 参数 > 当前进程环境变量 > Windows 注册表里的系统/用户变量）：
 *   node scripts/dev-proxy.mjs                      # 变量已设好，或已设过系统变量
 *   node scripts/dev-proxy.mjs --key=sk-你的真Key    # 完全不想碰环境变量
 *   PowerShell 当前窗口临时设：$env:DEEPSEEK_API_KEY="sk-..."  再启动
 *   可选（也有同名命令行长参数 --port= --upstream= --token=）：
 *     $env:DEEPSEEK_BASE_URL="https://api.deepseek.com"   # 换别的 OpenAI 兼容服务
 *     $env:PROXY_TOKEN="随便一串"                          # 要求浏览器带 X-Local-Token
 *     $env:PROXY_PORT="8787"
 *
 * 注意：Windows「系统变量/用户变量」只发给**之后新启动的进程**。
 * 已经开着的终端、IDE、dsh 这类常驻进程，环境里还是启动那一刻的快照，
 * 所以设完变量在旧窗口里 `echo $env:DEEPSEEK_API_KEY` 会是空的 —— 变量其实已经生效了。
 * 本脚本会自己去读注册表兜底，就是为了免掉「必须重开终端」这一步。
 *
 * 然后页面右上角点「mock 模式」→ 选「本地代理」→ 地址用默认的
 *   http://localhost:8787/v1/chat/completions  → 保存，即可流式对话。
 *
 * 它只做四件事，故意不做别的（不做鉴权系统、不存历史、不记日志），
 * 因为它是一次性的本机工具，不是服务端产品。
 */

import { createServer } from 'node:http'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { execFileSync } from 'node:child_process'

/** 命令行参数：node scripts/dev-proxy.mjs --key=sk-xxx --port=8787 */
function readArg(name) {
  const hit = process.argv.slice(2).find((item) => item.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : ''
}

/**
 * Windows 的「系统变量 / 用户变量」只发给**之后新启动的进程**。
 * 已经在跑的终端、IDE、以及 dsh 这类常驻进程，环境里还是启动那一刻的快照，
 * 所以 `echo $env:DEEPSEEK_API_KEY` 会是空的 —— 变量明明设置成功了。
 * 这里直接读注册表里存的值，绕过「进程继承」这一步，省掉用户重开终端的麻烦。
 */
function readKeyFromRegistry() {
  if (process.platform !== 'win32') return ''
  const command =
    "[Environment]::GetEnvironmentVariable('DEEPSEEK_API_KEY','Machine');" +
    "[Environment]::GetEnvironmentVariable('DEEPSEEK_API_KEY','User')"
  try {
    const output = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', command], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 8000,
    })
    for (const line of output.split(/\r?\n/)) {
      const value = line.trim()
      if (value) return value
    }
  } catch {
    // 读不到就当没有，继续走下面的报错
  }
  return ''
}

const PORT = Number.parseInt(readArg('port') || process.env.PROXY_PORT || '8787', 10)
const UPSTREAM = (readArg('upstream') || process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '')
const PROXY_TOKEN = readArg('token') || process.env.PROXY_TOKEN || ''

/** Key 的三个来源，按优先级：命令行 > 当前进程环境变量 > Windows 注册表里的系统/用户变量 */
const keySources = [
  { from: '--key 参数', value: readArg('key') },
  { from: '进程环境变量（终端里 export/set 的）', value: process.env.DEEPSEEK_API_KEY ?? '' },
  { from: 'Windows 系统/用户变量（注册表）', value: readKeyFromRegistry() },
]
const picked = keySources.find((item) => item.value.trim())
const API_KEY = picked ? picked.value.trim() : ''

if (!API_KEY) {
  console.error('[dev-proxy] 没有找到 DEEPSEEK_API_KEY。三种给法，选一个：')
  console.error('  1) 当前终端临时设：$env:DEEPSEEK_API_KEY="sk-..."   然后同一窗口里启动')
  console.error('  2) 直接传参：      node scripts/dev-proxy.mjs --key=sk-...')
  console.error('  3) 系统变量已经设过（你多半是这种）：本脚本会自动读注册表，')
  console.error('     但如果连读取都失败，就关掉这个窗口重开一个新的再启动')
  process.exit(1)
}

if (picked.from !== '--key 参数' && picked.from.includes('注册表')) {
  console.log('[dev-proxy] 说明：当前进程环境里没有这个变量（设置后没重开终端），已直接从注册表读到')
}

/**
 * 只放行本机页面。
 *
 * 为什么用「host 是 localhost/127.0.0.1」而不是写死端口白名单：
 *   白名单迟早会漏（vite 端口一变就挂，我第一次就漏了 5191）；
 *   而这里真正的边界是「监听 127.0.0.1 + 只回显本机 Origin」——
 *   外网站的请求即使发过来也读不到响应（浏览器按 Origin 拦），
 *   所以按 host 判断既安全又不折腾端口。
 */
function isLocalOrigin(origin) {
  return typeof origin === 'string' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
}

function corsHeaders(origin) {
  const allow = isLocalOrigin(origin) ? origin : 'http://localhost:5173'
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Local-Token',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

/** 把浏览器的请求原样转给上游，再把响应（含 SSE 流）原样转回来 */
function forward(req, res, pathname) {
  const origin = req.headers.origin
  const cors = corsHeaders(origin)

  // 握手 token：设了 PROXY_TOKEN 就必须一致，防止本机别的网页偷偷借用
  if (PROXY_TOKEN && req.headers['x-local-token'] !== PROXY_TOKEN) {
    res.writeHead(401, { ...cors, 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { message: '缺少或错误的 X-Local-Token' } }))
    return
  }

  const target = new URL(UPSTREAM + pathname)
  const isHttps = target.protocol === 'https:'
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
    Authorization: `Bearer ${API_KEY}`,
  }

  const upstream = (isHttps ? httpsRequest : httpRequest)(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || (isHttps ? 443 : 80),
      path: target.pathname + target.search,
      method: req.method,
      headers,
    },
    (upstreamRes) => {
      // 直接把上游状态码和 content-type 透传：前端的错误分支才好判断
      res.writeHead(upstreamRes.statusCode ?? 502, {
        ...cors,
        'Content-Type': upstreamRes.headers['content-type'] ?? 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
      })
      upstreamRes.pipe(res)
      upstreamRes.on('error', () => res.end())
    },
  )

  upstream.on('error', (err) => {
    if (res.headersSent) {
      res.end()
      return
    }
    res.writeHead(502, { ...cors, 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { message: `连不上上游：${err.message}` } }))
  })

  // 浏览器点「停止」时会断开，这里顺手掐掉上游，别让 token 继续烧
  res.on('close', () => upstream.destroy())

  if (req.method === 'POST') {
    readBody(req).then((body) => upstream.end(body)).catch(() => upstream.destroy())
  } else {
    upstream.end()
  }
}

const server = createServer((req, res) => {
  const origin = req.headers.origin
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(origin))
    res.end()
    return
  }

  const pathname = new URL(req.url ?? '/', `http://localhost:${PORT}`).pathname

  if (req.method === 'GET' && pathname.endsWith('/models')) {
    forward(req, res, '/models')
    return
  }
  if (req.method === 'POST' && pathname.endsWith('/chat/completions')) {
    forward(req, res, '/chat/completions')
    return
  }

  res.writeHead(404, { ...corsHeaders(origin), 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ error: { message: `没有这个路由：${req.method} ${pathname}` } }))
})

// 只监听回环地址：不暴露到局域网，这是「本机代理」应有的边界
server.listen(PORT, '127.0.0.1', () => {
  console.log(`[dev-proxy] http://127.0.0.1:${PORT} → ${UPSTREAM}`)
  console.log(`[dev-proxy] Key 已就绪（${API_KEY.slice(0, 4)}****${API_KEY.slice(-4)}），浏览器全程看不到它`)
  console.log('[dev-proxy] 页面里：右上角「mock 模式」→ 本地代理 → 保存')
})
