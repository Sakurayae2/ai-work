/**
 * Markdown → 安全 HTML。
 *
 * 两条铁律（面试必问，也是这套代码里唯一不能妥协的地方）：
 *
 * 1. **先渲染、再消毒，最后才 `v-html`。**
 *    `v-html` 等价于 `innerHTML`，塞进去的字符串里的 `<img onerror=...>` 会真的执行。
 *    模型输出 = 不可信输入（用户可以让它输出一段带脚本的"代码示例"），所以必须过 DOMPurify。
 *
 * 2. **`html: false` 是第一层，DOMPurify 是第二层，两层都要有。**
 *    只靠 `html: false`：markdown-it 不会执行 HTML，但它照样会生成 `<a href="javascript:...">`。
 *    只靠 DOMPurify：如果哪天有人把 `html: true` 打开（比如想支持内嵌 HTML），
 *    危险标签已经进了 DOM 树，只剩一层防线。两层叠加，任何一层失手都不至于破防。
 */
import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'
import { highlightCode } from './highlight'

export interface RenderOptions {
  /** 正在流式输出：此时 Markdown 一定是不完整状态，要特殊照顾（见 closeOpenFence） */
  streaming?: boolean
}

/**
 * 流式输出时，代码块经常只写了一半：
 *
 * ````
 * ```ts
 * const a = 1
 * ````  ← 这一行还没吐出来
 *
 * 此时 markdown-it 会把剩下的内容都当成代码块（对），但**不会自己闭合**，
 * 于是每次重新渲染整段都在「代码块里」，页面看起来像卡在代码模式。
 * 这里在渲染前补一个围栏，让它至少形成合法的代码块。
 *
 * 为什么只补围栏、不补 `**` / 表格：
 *  - `**` 没闭合时 markdown-it 自己会显示成字面量，视觉上只是"晚一点变粗"，不影响布局；
 *  - 表格少一列时最多是列数暂时不对，同样不影响布局。
 *  补得越多，渲染结果越不可预测；只补会破坏整个文档结构的那个。
 */
export function closeOpenFence(source: string): string {
  let openMarker: string | null = null

  for (const line of source.split('\n')) {
    const match = /^\s{0,3}(`{3,}|~{3,})/.exec(line)
    if (!match) continue

    const marker = match[1]
    if (openMarker === null) {
      openMarker = marker.slice(0, 3)
    } else if (marker[0] === openMarker[0]) {
      // 同一种字符、长度不短于开启围栏，才算闭合
      openMarker = null
    }
  }

  return openMarker === null ? source : `${source}\n${openMarker}`
}

/** markdown-it 的实例类型（v15 的类型里默认导出是「可 new 的值」，得用 InstanceType 取实例） */
export type MarkdownRenderer = InstanceType<typeof MarkdownIt>

/** 建一次就好：markdown-it 的初始化（规则表）比单次渲染贵得多 */
export function createMarkdownRenderer(): MarkdownRenderer {
  const md = new MarkdownIt({
    html: false, // 第一层防线：禁止内嵌 HTML
    linkify: true, // 裸链接自动变 <a>
    breaks: true, // 单个换行也换行（聊天场景更符合直觉）
    typographer: false,
  })

  md.set({
    highlight(code: string, language: string): string {
      // 返回 '' 时 markdown-it 会自己转义内容，保证「不认识的语言」也安全
      return highlightCode(code, language) ?? ''
    },
  })

  // 外链新窗口打开：聊天里的参考链接不该把当前会话顶掉。
  // 注意 rel 必须带 noopener，否则新页面能通过 window.opener 反向操作本页。
  const defaultLinkOpen = md.renderer.rules.link_open
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const href = String(tokens[idx].attrGet('href') ?? '')
    if (/^https?:\/\//i.test(href)) {
      tokens[idx].attrSet('target', '_blank')
      tokens[idx].attrSet('rel', 'noopener noreferrer')
    }
    return defaultLinkOpen
      ? defaultLinkOpen(tokens, idx, options, env, self)
      : self.renderToken(tokens, idx, options)
  }

  return md
}

const renderer = createMarkdownRenderer()

/**
 * 只渲染、不消毒（纯函数，node 里也能跑，方便单测）。
 * **不要**把这个结果直接交给 `v-html`，必须再走 sanitizeHtml。
 */
export function renderMarkdownHtml(source: string, options: RenderOptions = {}): string {
  if (!source) return ''
  const text = options.streaming ? closeOpenFence(source) : source
  return renderer.render(text)
}

const PURIFY_CONFIG = {
  // markdown-it 生成的外链带 target/rel，DOMPurify 默认会把它当"未知属性"删掉
  ADD_ATTR: ['target', 'rel'],
  // 这些标签在聊天里没有正当用途，反而是钓鱼/劫持的常见载体
  FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed'],
  FORBID_ATTR: ['style'],
}

let linkHookInstalled = false

/** 消毒（DOMPurify）。挂一次 hook，给所有外链补 rel —— 即使渲染器漏了，这里也兜底 */
function ensureLinkHook(): void {
  if (linkHookInstalled) return
  linkHookInstalled = true
  DOMPurify.addHook('afterSanitizeAttributes', (node: Element) => {
    if (node.tagName !== 'A') return
    const href = node.getAttribute('href') ?? ''
    if (!/^https?:\/\//i.test(href)) return
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  })
}

/** 消毒：把危险标签/属性/协议从 HTML 里拿掉 */
export function sanitizeHtml(html: string): string {
  if (!html) return ''
  ensureLinkHook()
  return DOMPurify.sanitize(html, PURIFY_CONFIG)
}

/** 渲染 + 消毒，一步到位。**这是唯一允许喂给 `v-html` 的出口。** */
export function renderMarkdownSafe(source: string, options: RenderOptions = {}): string {
  return sanitizeHtml(renderMarkdownHtml(source, options))
}
