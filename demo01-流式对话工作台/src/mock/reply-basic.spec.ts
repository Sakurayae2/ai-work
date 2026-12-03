/**
 * Mock 剧本的「选题」逻辑测试。
 *
 * 为什么值得单独测：这段代码决定「面试官看到什么」。如果点「写首诗」却回了防抖代码，
 * 整个 Demo 的可信度就没了 —— 这不是审美问题，是功能问题。
 */
import { describe, expect, it } from 'vitest'
import { pickReply, pickReplyFor, pickScript, replyLibrary } from './reply-basic'
import type { ChatRequest } from '../types/chat'

function ask(question: string): ChatRequest {
  return { messages: [{ role: 'user', content: question }] }
}

describe('pickReplyFor：按题材挑回复', () => {
  it('问诗就回诗，不会回一段代码', () => {
    const script = pickReplyFor(ask('帮我写一首关于春天的诗'))
    expect(script.text).toContain('春')
    expect(script.text).toContain('柳条')
  })

  it('问故事就回故事', () => {
    const script = pickReplyFor(ask('帮我写一段关于旅行的故事'))
    expect(script.text).toContain('火车')
  })

  it('问闭包就讲闭包', () => {
    expect(pickReplyFor(ask('说说闭包是什么')).text).toContain('闭包')
  })

  it('问事件循环就讲事件循环（不会被「代码」规则抢走）', () => {
    const text = pickReplyFor(ask('事件循环的执行顺序是什么')).text
    expect(text).toContain('微任务')
  })

  it('问 HTTP 缓存就回缓存', () => {
    expect(pickReplyFor(ask('HTTP 缓存怎么配')).text).toContain('Cache-Control')
  })

  it('问「写一段代码」会给代码，而不是随便一段文字', () => {
    expect(pickReplyFor(ask('帮我写一段代码')).text).toContain('```')
  })

  it('问人工智能文章就给长文（带表格和代码块）', () => {
    const text = pickReplyFor(ask('帮我写一篇关于人工智能的文章')).text
    expect(text).toContain('## 武汉简介')
    expect(text).toContain('|')
  })

  it('认不出题材时才随机：结果一定来自剧本库', () => {
    const script = pickReplyFor(ask('嗯？'))
    expect(replyLibrary).toContain(script)
  })

  it('没有任何用户消息也不崩（走了随机分支）', () => {
    const script = pickReplyFor({ messages: [] })
    expect(replyLibrary).toContain(script)
  })
})

describe('pickReply：连续两次不重复', () => {
  it('避重逻辑保证相邻两条不一样', () => {
    for (let i = 0; i < 20; i += 1) {
      const first = pickReply()
      const second = pickReply()
      expect(second).not.toBe(first)
    }
  })

  it('剧本库至少 8 条，够撑住一场面试', () => {
    expect(replyLibrary.length).toBeGreaterThanOrEqual(8)
  })
})

describe('pickScript：URL 参数决定固定还是随机', () => {
  it('?mock=long / error / basic 都是固定剧本（E2E 要确定性）', () => {
    expect(pickScript('long')).not.toBeTypeOf('function')
    expect(pickScript('error')).not.toBeTypeOf('function')
    expect(pickScript('basic')).not.toBeTypeOf('function')
  })

  it('不传参数时返回函数：每次请求现挑', () => {
    const source = pickScript(null)
    expect(source).toBeTypeOf('function')
    if (typeof source === 'function') {
      expect(replyLibrary).toContain(source(ask('帮我写一首诗')))
    }
  })
})
