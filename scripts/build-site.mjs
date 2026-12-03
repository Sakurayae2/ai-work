#!/usr/bin/env node
/**
 * 把「作品集首页 + D1 构建产物」拼成一个可以整站丢给 GitHub Pages 的目录。
 *
 * 产出结构（dist-site/ 就是站点根）：
 *   index.html        ← 作品集首页（来自 site/index.html，纯静态）
 *   shared/tokens.css ← 设计 token（首页用 <link> 引，D1 是打包进 bundle 的同一份文件）
 *   shots/            ← 首页展示用的截图（从 D1 的 docs/shots 复制）
 *   d1/index.html     ← 流式对话工作台（vite build 产物，base 用相对路径）
 *   d1/assets/*       ← 哈希过的 js/css
 *   .nojekyll         ← 别让 GitHub Pages 走 Jekyll（否则下划线开头的目录会被吃掉）
 *
 * 为什么 D1 用 `--base=./` 而不是 `/ai-work/d1/`：
 *   相对路径在「本地双击 dist-site/index.html」和「GitHub Pages 子路径」两种场景都能用，
 *   写死绝对路径就只能活在 Pages 上。
 *
 * 用法：node scripts/build-site.mjs
 */
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const demoDir = join(root, 'demo01-流式对话工作台')
const siteDir = join(root, 'site')
const outDir = join(root, 'dist-site')

function step(message) {
  console.log(`\n▸ ${message}`)
}

/**
 * 删除整个目录。
 *
 * 为什么不用 `fs.rmSync(dir, { recursive: true, force: true })`：
 * 在这台 Windows 机器上它**会静默成功但什么都没删**（异步 `fs.rm` 也一样，
 * 回调里 error 为 null，目录却还在），只有 `unlinkSync` / `rmdirSync` 真的生效。
 * 后果是 dist 里的旧 hash 产物越堆越多、被一起发到线上（体积一度涨到 5 倍）。
 * 所以这里自底向上手动删：文件用 unlink，空目录用 rmdir，删完再断言一次。
 */
function removeDir(dir) {
  if (!existsSync(dir)) return
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) removeDir(path)
    else unlinkSync(path)
  }
  rmdirSync(dir)
  if (existsSync(dir)) throw new Error(`没能删掉目录：${dir}`)
}

/** 递归算目录体积，用来在日志里报「这一版多大」 */
function dirSize(dir) {
  let total = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    total += entry.isDirectory() ? dirSize(path) : statSync(path).size
  }
  return total
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} kB`

step('构建 D1（base=./，产物带 hash）')
// 直接喊 node 跑 vite 的入口，而不是 `pnpm exec`：
// Windows 上 pnpm 是个 .cmd，走 shell 会被 Node 警告（DEP0190），走 execFile 又不认 .cmd。
// 用 node + vite.js 最稳，而且不依赖用户 PATH 里有没有 pnpm。
//
// 构建前先清空 dist：不清理的话旧 hash 会一起被发布（见 removeDir 的注释）
const demoDist = join(demoDir, 'dist')
removeDir(demoDist)
execFileSync(process.execPath, [join(demoDir, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--base=./'], {
  cwd: demoDir,
  stdio: 'inherit',
})

if (!existsSync(join(demoDist, 'index.html'))) {
  console.error(`✗ 没找到构建产物：${demoDist}\n  先确认上面 vite build 成功。`)
  process.exit(1)
}

// 防回归：正常产物只有 index.html + assets 下一个 js 一个 css。
// 如果 assets 里出现多个 hash 版本，说明「清空 dist」没生效（Windows 上踩过两次）。
const assetFiles = readdirSync(join(demoDist, 'assets'))
if (assetFiles.length > 2) {
  console.error(
    `✗ dist/assets 里有 ${assetFiles.length} 个文件，应该是 2 个（一 js 一 css）：\n  ` +
      assetFiles.join('\n  ') +
      '\n  说明构建前没清空 dist，旧 hash 会一起被发布出去。',
  )
  process.exit(1)
}

step('拼装站点目录')
removeDir(outDir)
mkdirSync(outDir, { recursive: true })

cpSync(join(siteDir, 'index.html'), join(outDir, 'index.html'))
// 设计 token：首页是纯静态 HTML，靠 <link> 引这一份；D1 是打包进去的（同一源文件）
cpSync(join(root, 'shared'), join(outDir, 'shared'), { recursive: true })
// 首页展示用的截图：直接从 D1 的 docs/shots 里挑一张，避免再维护一份图
mkdirSync(join(outDir, 'shots'), { recursive: true })
cpSync(join(demoDir, 'docs', 'shots', 'ui-long.png'), join(outDir, 'shots', 'd1-markdown.png'))
cpSync(demoDist, join(outDir, 'd1'), { recursive: true })
writeFileSync(join(outDir, '.nojekyll'), '')

step('完成')
const homeSize = statSync(join(outDir, 'index.html')).size
const sharedSize = dirSize(join(outDir, 'shared'))
const shotsSize = dirSize(join(outDir, 'shots'))
const d1Size = dirSize(join(outDir, 'd1'))
console.log(`  首页          ${kb(homeSize)}`)
console.log(`  shared/       ${kb(sharedSize)}（设计 token）`)
console.log(`  shots/        ${kb(shotsSize)}（首页截图）`)
console.log(`  d1/           ${kb(d1Size)}`)
console.log(`  合计          ${kb(homeSize + sharedSize + shotsSize + d1Size)}`)
console.log(`\n产物目录：${outDir}`)
console.log('本地预览：node scripts/serve-site.mjs  （然后开 http://localhost:4321/）')
console.log('发布：把 dist-site/ 推到 gh-pages 分支，或者用仓库里的 GitHub Actions（推 main 自动发布）')
