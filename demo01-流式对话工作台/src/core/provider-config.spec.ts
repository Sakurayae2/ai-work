// @vitest-environment jsdom
/**
 * 数据源配置这一层的测试。
 *
 * 为什么单独测它：这里管的是**密钥**。凡是「Key 存哪、怎么显示、什么时候清」
 * 这类代码，都必须有测试盯着 —— 否则下一个改代码的人（可能是三个月后的我）
 * 一句 `localStorage.setItem` 就把安全基线打破了，而且没人会发现。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_CONFIG,
  __resetRuntimeConfigForTest,
  buildChatEndpoint,
  buildModelsEndpoint,
  clearRuntimeConfig,
  loadRuntimeConfig,
  maskKey,
  normalizeBaseUrl,
  normalizeConfig,
  probeModels,
  resolveProvider,
  saveRuntimeConfig,
} from './provider-config'
import type { MockScriptSource } from './mock-provider'

const script: MockScriptSource = {
  ttft: 0,
  delay: 0,
  chunkSize: 2,
  text: 'hi',
}

beforeEach(() => {
  __resetRuntimeConfigForTest()
  sessionStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('地址归一化', () => {
  it('去掉首尾空格和末尾斜杠，避免拼出 //chat/completions', () => {
    expect(normalizeBaseUrl('  https://api.deepseek.com/  ')).toBe('https://api.deepseek.com')
    expect(normalizeBaseUrl('http://localhost:8799///')).toBe('http://localhost:8799')
  })

  it('根地址拼成对话接口，带不带 /v1 都对', () => {
    expect(buildChatEndpoint('https://api.deepseek.com')).toBe('https://api.deepseek.com/chat/completions')
    expect(buildChatEndpoint('https://api.deepseek.com/v1')).toBe('https://api.deepseek.com/v1/chat/completions')
  })

  it('已经是完整地址就原样返回（用户粘了整条 URL 也别拼坏）', () => {
    const full = 'https://api.deepseek.com/v1/chat/completions'
    expect(buildChatEndpoint(full)).toBe(full)
  })

  it('从对话地址能反推出模型列表地址', () => {
    expect(buildModelsEndpoint('https://api.deepseek.com/v1')).toBe('https://api.deepseek.com/v1/models')
    expect(buildModelsEndpoint('https://api.deepseek.com/v1/chat/completions')).toBe('https://api.deepseek.com/v1/models')
  })

  it('空字符串返回空，不抛错', () => {
    expect(buildChatEndpoint('   ')).toBe('')
    expect(buildModelsEndpoint('')).toBe('')
  })
})

describe('Key 掩码', () => {
  it('没填时给人话', () => {
    expect(maskKey('')).toBe('（未填写）')
    expect(maskKey('   ')).toBe('（未填写）')
  })

  it('太短的 Key 只露前两位', () => {
    expect(maskKey('sk-12345')).toBe('sk****')
  })

  it('正常长度的 Key 露头四位和尾四位', () => {
    const masked = maskKey('sk-1234567890abcdef')
    expect(masked.startsWith('sk-1')).toBe(true)
    expect(masked.endsWith('cdef')).toBe(true)
    expect(masked).toContain('*')
    // 中间那段真 Key 不能出现在结果里
    expect(masked).not.toContain('234567890ab')
  })
})

describe('配置兜底', () => {
  it('残缺配置被补齐成默认值，不会把界面搞崩', () => {
    const config = normalizeConfig({ mode: 'nonsense' as never, baseUrl: '  ', model: '', apiKey: '  sk-1  ' })
    expect(config.mode).toBe(DEFAULT_CONFIG.mode)
    expect(config.baseUrl).toBe(DEFAULT_CONFIG.baseUrl)
    expect(config.model).toBe(DEFAULT_CONFIG.model)
    expect(config.apiKey).toBe('sk-1')
    expect(config.remember).toBe(false)
  })

  it('remember 只认真正的 true（字符串 "true" 不算）', () => {
    expect(normalizeConfig({ remember: 'true' as never }).remember).toBe(false)
    expect(normalizeConfig({ remember: true }).remember).toBe(true)
  })
})

describe('存哪里（这是安全基线，改动要极其小心）', () => {
  it('不勾「记住」时只进内存，sessionStorage 里什么都没有', () => {
    saveRuntimeConfig({ ...DEFAULT_CONFIG, mode: 'direct', apiKey: 'sk-secret', remember: false })
    expect(loadRuntimeConfig().apiKey).toBe('sk-secret')
    expect(sessionStorage.getItem('d1-provider-config')).toBeNull()
  })

  it('勾了「记住」才写 sessionStorage，且写的是规范化后的值', () => {
    saveRuntimeConfig({ ...DEFAULT_CONFIG, mode: 'direct', apiKey: ' sk-secret ', baseUrl: 'https://a.com/', remember: true })
    const raw = sessionStorage.getItem('d1-provider-config')
    expect(raw).toBeTruthy()
    const parsed = JSON.parse(raw as string)
    expect(parsed.apiKey).toBe('sk-secret')
    expect(parsed.baseUrl).toBe('https://a.com')
  })

  it('取消勾选会真的把之前存的删掉（否则「取消记住」是骗人的）', () => {
    saveRuntimeConfig({ ...DEFAULT_CONFIG, apiKey: 'sk-secret', remember: true })
    expect(sessionStorage.getItem('d1-provider-config')).toBeTruthy()
    saveRuntimeConfig({ ...DEFAULT_CONFIG, apiKey: 'sk-secret', remember: false })
    expect(sessionStorage.getItem('d1-provider-config')).toBeNull()
  })

  it('clearRuntimeConfig 把内存和会话存储一起清干净', () => {
    saveRuntimeConfig({ ...DEFAULT_CONFIG, apiKey: 'sk-secret', remember: true })
    clearRuntimeConfig()
    expect(loadRuntimeConfig().apiKey).toBe('')
    expect(sessionStorage.getItem('d1-provider-config')).toBeNull()
  })

  it('真 Key 永远不会进 localStorage（这条就是安全基线）', () => {
    saveRuntimeConfig({ ...DEFAULT_CONFIG, apiKey: 'sk-secret', remember: true })
    expect(localStorage.length).toBe(0)
  })
})

describe('按配置造 provider：永不抛错，配置不全就退回 mock', () => {
  it('mock 模式直接给 mock provider', () => {
    const resolved = resolveProvider({ ...DEFAULT_CONFIG, mode: 'mock' }, script)
    expect(resolved.mode).toBe('mock')
    expect(resolved.problem).toBeUndefined()
  })

  it('选了直连却没填 Key → 退回 mock 并说明原因', () => {
    const resolved = resolveProvider({ ...DEFAULT_CONFIG, mode: 'direct', apiKey: '' }, script)
    expect(resolved.mode).toBe('mock')
    expect(resolved.problem).toContain('API Key')
    expect(typeof resolved.provider).toBe('function')
  })

  it('直连配置齐全 → 真的用 http provider（reason 里的 Key 是掩码）', () => {
    const resolved = resolveProvider(
      { ...DEFAULT_CONFIG, mode: 'direct', apiKey: 'sk-1234567890abcdef' },
      script,
    )
    expect(resolved.mode).toBe('direct')
    expect(resolved.reason).toContain('api.deepseek.com')
    expect(resolved.reason).toContain('deepseek-chat')
    expect(resolved.reason).not.toContain('1234567890ab')
  })

  it('代理模式地址为空 → 退回 mock', () => {
    const resolved = resolveProvider({ ...DEFAULT_CONFIG, mode: 'proxy', proxyUrl: '' }, script)
    expect(resolved.mode).toBe('mock')
    expect(resolved.problem).toContain('代理')
  })

  it('代理模式 → http provider 指向代理，且不往浏览器里塞 Key', () => {
    const resolved = resolveProvider({ ...DEFAULT_CONFIG, mode: 'proxy', apiKey: 'ignored' }, script)
    expect(resolved.mode).toBe('proxy')
    expect(resolved.reason).toContain('localhost:8787')
  })
})

describe('测试连接（GET /models）', () => {
  const directConfig = { ...DEFAULT_CONFIG, mode: 'direct' as const, apiKey: 'sk-test' }

  it('成功时把模型 id 列表带回来', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ data: [{ id: 'deepseek-chat' }, { id: 'deepseek-chat-v4.1' }, {}] }),
      })),
    )
    const result = await probeModels(directConfig)
    expect(result.ok).toBe(true)
    expect(result.models).toEqual(['deepseek-chat', 'deepseek-chat-v4.1'])
  })

  it('401 时把状态码和响应体带出来（用户才知道是 Key 错了）', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 401,
        text: async () => '{"error":{"message":"Authentication Fails"}}',
      })),
    )
    const result = await probeModels(directConfig)
    expect(result.ok).toBe(false)
    expect(result.message).toContain('401')
    expect(result.message).toContain('Authentication')
  })

  it('CORS 被拦（fetch 只会给 TypeError）时提示要能说到点子上', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    const result = await probeModels(directConfig)
    expect(result.ok).toBe(false)
    expect(result.message).toContain('CORS')
  })

  it('没填 Key 就不发请求，直接告诉用户', async () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    const result = await probeModels({ ...directConfig, apiKey: '' })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('API Key')
    expect(spy).not.toHaveBeenCalled()
  })
})
