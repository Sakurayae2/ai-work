// @vitest-environment jsdom
/**
 * Markdown 渲染的测试。
 *
 * 为什么必须有 jsdom：DOMPurify 要真的 DOM 才能工作（它内部用 document 解析 HTML）。
 * 整个项目只有这一个测试文件需要浏览器环境，所以用文件顶部的注释声明，
 * 而不是把全局 environment 改成 jsdom（node 环境的测试跑得更快）。
 *
 * 这里测的重点不是「Markdown 排版对不对」，而是：
 *  - 流式时未闭合的代码块会不会把整段吞掉；
 *  - 危险内容是不是真的被挡住了（这条线比排版重要一万倍）。
 */
import { describe, expect, it } from 'vitest'
import {
  closeOpenFence,
  renderMarkdownHtml,
  renderMarkdownSafe,
  sanitizeHtml,
} from './markdown'
import { highlightCode } from './highlight'
import { useMarkdown } from '../composables/useMarkdown'

describe('closeOpenFence（流式未闭合代码块）', () => {
  it('未闭合的 ``` 会自动补一个', () => {
    const text = '```ts\nconst a = 1'
    expect(closeOpenFence(text)).toBe('```ts\nconst a = 1\n```')
  })

  it('已经闭合的代码块原样返回', () => {
    const text = '```ts\nconst a = 1\n```'
    expect(closeOpenFence(text)).toBe(text)
  })

  it('~~~ 围栏也认', () => {
    const text = '~~~js\nlet a = 1'
    expect(closeOpenFence(text)).toBe('~~~js\nlet a = 1\n~~~')
  })

  it('没有代码块时不动原文', () => {
    expect(closeOpenFence('普通文本\n第二行')).toBe('普通文本\n第二行')
  })

  it('行内的反引号不会被误判成围栏', () => {
    const text = '用 `const a` 这种行内代码'
    expect(closeOpenFence(text)).toBe(text)
  })
})

describe('renderMarkdownHtml（只渲染不消毒）', () => {
  it('标题渲染成 h2', () => {
    expect(renderMarkdownHtml('## 武汉简介')).toContain('<h2>武汉简介</h2>')
  })

  it('表格渲染成 table', () => {
    const html = renderMarkdownHtml('| 指标 | 数值 |\n| --- | --- |\n| 人口 | 1377 万 |')
    expect(html).toContain('<table>')
    expect(html).toContain('1377 万')
  })

  it('外链自动加 target 和 rel', () => {
    const html = renderMarkdownHtml('看 [文档](https://example.com/doc)')
    expect(html).toContain('href="https://example.com/doc"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('html: false 会把内嵌 HTML 转义成字面量（第一层防线）', () => {
    const html = renderMarkdownHtml('<img src=x onerror=alert(1)>')
    expect(html).toContain('&lt;img')
    expect(html).not.toContain('<img')
  })

  it('流式时未闭合的代码块也能渲染成 pre', () => {
    const html = renderMarkdownHtml('```ts\nconst a = 1', { streaming: true })
    expect(html).toContain('<pre>')
    expect(html).toContain('<code')
  })
})

describe('sanitizeHtml（第二层防线）', () => {
  it('script 标签被去掉', () => {
    const html = sanitizeHtml('<script>alert(1)</script><p>ok</p>')
    expect(html).not.toContain('<script')
    expect(html).toContain('<p>ok</p>')
  })

  it('onerror 这类事件属性被去掉', () => {
    const html = sanitizeHtml('<img src="x" onerror="alert(1)">')
    expect(html).not.toContain('onerror')
  })

  it('javascript: 协议被去掉', () => {
    const html = sanitizeHtml('<a href="javascript:alert(1)">点我</a>')
    expect(html).not.toContain('javascript:')
  })

  it('style 属性和 iframe 被去掉', () => {
    const html = sanitizeHtml('<div style="position:fixed">x</div><iframe src="//evil"></iframe>')
    expect(html).not.toContain('style=')
    expect(html).not.toContain('<iframe')
  })
})

describe('renderMarkdownSafe（渲染 + 消毒）', () => {
  it('外链的 target/rel 在消毒后仍然保留', () => {
    const html = renderMarkdownSafe('[文档](https://example.com/doc)')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('代码块会带高亮 class', () => {
    const html = renderMarkdownSafe('```ts\nconst city = "武汉"\n```')
    expect(html).toContain('hljs-keyword')
  })

  it('不认识的语言退回转义文本，不抛错', () => {
    const html = renderMarkdownSafe('```unknownlang\n<script>alert(1)</script>\n```')
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('<script>')
  })
})

describe('highlightCode', () => {
  it('别名 ts 能认出来', () => {
    expect(highlightCode('const a = 1', 'ts')).toContain('hljs-keyword')
  })

  it('空字符串返回空串', () => {
    expect(highlightCode('', 'ts')).toBe('')
  })

  it('不认识的语言返回 null（调用方据此退回转义）', () => {
    expect(highlightCode('x', 'brainfuck')).toBeNull()
  })
})

describe('useMarkdown（缓存）', () => {
  it('同一条已完成消息重复渲染命中缓存（只算一次）', () => {
    const view = useMarkdown()
    const first = view.render('m1', '## 标题', false)
    const second = view.render('m1', '## 标题', false)
    expect(second).toBe(first)
    expect(view.size()).toBe(1)
  })

  it('内容变了会重新渲染', () => {
    const view = useMarkdown()
    const first = view.render('m1', '## 标题', false)
    const second = view.render('m1', '## 换个标题', false)
    expect(second).not.toBe(first)
    expect(second).toContain('换个标题')
  })

  it('流式渲染不会污染已完成缓存', () => {
    const view = useMarkdown()
    view.render('m1', '一半', true)
    expect(view.size()).toBe(0)
  })

  it('clear(id) 后重新计算', () => {
    const view = useMarkdown()
    const first = view.render('m1', '## A', false)
    view.clear('m1')
    expect(view.size()).toBe(0)
    expect(view.render('m1', '## A', false)).toBe(first)
  })
})
