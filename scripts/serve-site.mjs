#!/usr/bin/env node
/**
 * 本地预览 dist-site（不装任何依赖，用 node 自带 http）。
 *
 * 为什么不能直接双击 dist-site/index.html：
 *   浏览器的 file:// 协议会拦掉 ES module 和 fetch，页面白屏；
 *   而且 Demo 挂在 /d1/ 子路径下，正好用这个服务器验证「子路径部署」能不能跑。
 *
 * 用法：node scripts/serve-site.mjs [端口]
 */
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist-site')
const port = Number(process.argv[2] ?? 4321)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
}

if (!existsSync(join(root, 'index.html'))) {
  console.error(`✗ 没有 ${root}/index.html，先跑：node scripts/build-site.mjs`)
  process.exit(1)
}

createServer((req, res) => {
  // 只取路径部分，去掉 query；normalize 之后再用 startsWith 兜住 ../ 穿越
  const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0])
  const safePath = normalize(urlPath).replace(/^(\.\.[/\\])+/, '')
  let filePath = join(root, safePath)

  if (!filePath.startsWith(root)) {
    res.writeHead(403).end('forbidden')
    return
  }
  if (existsSync(filePath) && statSync(filePath).isDirectory()) {
    filePath = join(filePath, 'index.html')
  }
  if (!existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end(`404 ${urlPath}`)
    return
  }

  res.writeHead(200, {
    'Content-Type': MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'Cache-Control': 'no-store',
  })
  createReadStream(filePath).pipe(res)
}).listen(port, () => {
  console.log(`站点已启动：http://localhost:${port}/`)
  console.log(`  Demo 1：http://localhost:${port}/d1/`)
})
