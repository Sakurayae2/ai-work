/**
 * 代码高亮：highlight.js 的「按需注册」版本。
 *
 * 为什么不直接 `import hljs from 'highlight.js'`：
 * 全量包把所有语言都打进来，gzip 后接近 300kB，而我们只需要 8 种常见语言。
 * 从 `highlight.js/lib/core` 进来按需 `registerLanguage`，包体积能压到它的十分之一。
 */
import hljs from 'highlight.js/lib/core'
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import json from 'highlight.js/lib/languages/json'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import xml from 'highlight.js/lib/languages/xml'
import markdown from 'highlight.js/lib/languages/markdown'
import python from 'highlight.js/lib/languages/python'

/** 注册的语言：够聊天场景用了，加语言只是多一行 register */
const LANGUAGES = {
  javascript,
  typescript,
  json,
  bash,
  css,
  xml,
  markdown,
  python,
} as const

for (const [name, definition] of Object.entries(LANGUAGES)) {
  hljs.registerLanguage(name, definition)
}

/** 代码块上写 `ts` / `js` / `html` 也要能认，不然一半的代码块是没有颜色的 */
const ALIASES: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
  html: 'xml',
  vue: 'xml',
  svg: 'xml',
  py: 'python',
  md: 'markdown',
  jsonc: 'json',
}

/**
 * 把一段代码变成带 `<span class="hljs-*">` 的 HTML。
 *
 * 返回 `null` 表示「这个语言我不认识」——调用方必须退回「纯文本 + 转义」，
 * 绝不能把原始代码直接拼进 HTML（那就是 XSS 入口，用户可以让模型输出 `<img onerror>`）。
 */
export function highlightCode(code: string, language: string): string | null {
  if (!code) return ''

  const raw = language.trim().toLowerCase()
  const name = ALIASES[raw] ?? raw
  if (!hljs.getLanguage(name)) return null

  try {
    // ignoreIllegals：流式时半截代码经常语法不合法，不忽略会直接抛错把整块渲染打断
    return hljs.highlight(code, { language: name, ignoreIllegals: true }).value
  } catch {
    return null
  }
}

/** 供测试/文档使用：当前注册了哪些语言 */
export const REGISTERED_LANGUAGES = Object.keys(LANGUAGES)
