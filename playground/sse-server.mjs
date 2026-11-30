// sse-server.mjs
import http from 'node:http'
import { readFile } from 'node:fs/promises'

http.createServer(async (req, res) => {
  // 流接口
  if (req.url === '/stream') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',   // ← 加 charset
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    })
    const text = '武汉是湖北省省会，长江与汉江在此交汇。'
    let i = 0
    const timer = setInterval(() => {
      if (i >= text.length) {
        res.write('data: [DONE]\n\n')
        clearInterval(timer); res.end(); return
      }
      const chunk = text.slice(i, i + 2); i += 2
      res.write(`data: ${JSON.stringify({ delta: chunk })}\n\n`)
    }, 80)
    req.on('close', () => clearInterval(timer))
    return
  }

  // 页面
  const html = await readFile(new URL('./index.html', import.meta.url))
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(html)
}).listen(3001, () => console.log('http://localhost:3001'))