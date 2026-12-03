/**
 * 给组件用的 Markdown 入口（带缓存）。
 *
 * 为什么一定要缓存：
 *  - 已经完成的消息不会变，但父组件每收到一帧流式数据就会重新渲染整个列表
 *    （虚拟列表只渲染十几条，但十几条里也可能有 5 条是历史消息）；
 *  - markdown-it 解析 + DOMPurify 消毒 + highlight.js 高亮，一篇文章要 1~3ms。
 *    十几条每次全量重算，就是每帧几十毫秒，白白吃掉 60fps 的预算。
 *
 * 为什么流式的消息不缓存（而是限频）：
 *  它在变，缓存必然失效；但如果每帧都全量解析，长回答时渲染开销会线性增长。
 *  折中是「最多每 60ms 重算一次」——人眼分辨不出来，但主线程少干 3/4 的活。
 */
import { renderMarkdownSafe } from '../core/markdown'

/** 已完成消息的缓存上限：多出来的按插入顺序淘汰（Map 会保持插入顺序） */
const DONE_CACHE_MAX = 200
/** 流式消息最多每 60ms 重算一次 ≈ 每秒 16 次，肉眼已是连续更新 */
const STREAM_INTERVAL_MS = 60

interface CacheEntry {
  source: string
  html: string
  at: number
}

export interface MarkdownView {
  /** 渲染一条消息；同一个 id + 同样的内容会命中缓存 */
  render(id: string, source: string, streaming?: boolean): string
  /** 消息内容被重置（比如重试）时清掉缓存 */
  clear(id?: string): void
  /** 调试/测试用：缓存了多少条已完成消息 */
  size(): number
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

/**
 * 创建一份渲染器实例（缓存跟着实例走）。
 * 组件里 `const { render } = useMarkdown()` 即可；测试里也直接调它。
 */
export function useMarkdown(): MarkdownView {
  const done = new Map<string, CacheEntry>()
  const live = new Map<string, CacheEntry>()

  function render(id: string, source: string, streaming = false): string {
    if (!source) return ''

    if (streaming) {
      const hit = live.get(id)
      if (hit && hit.source === source) return hit.html
      // 内容变了，但离上次解析还不到 60ms：先沿用上一版，别每帧都解析
      if (hit && now() - hit.at < STREAM_INTERVAL_MS) return hit.html
      const html = renderMarkdownSafe(source, { streaming: true })
      live.set(id, { source, html, at: now() })
      return html
    }

    const hit = done.get(id)
    if (hit && hit.source === source) return hit.html

    const html = renderMarkdownSafe(source, { streaming: false })
    done.set(id, { source, html, at: now() })
    live.delete(id) // 这条已经收尾，流式缓存没用了

    if (done.size > DONE_CACHE_MAX) {
      const oldest = done.keys().next().value
      if (oldest !== undefined) done.delete(oldest)
    }
    return html
  }

  function clear(id?: string): void {
    if (id === undefined) {
      done.clear()
      live.clear()
      return
    }
    done.delete(id)
    live.delete(id)
  }

  return { render, clear, size: () => done.size }
}
