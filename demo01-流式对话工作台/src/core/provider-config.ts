import type { ChatProvider } from './provider'
import type { MockScriptSource } from './mock-provider'
import { createMockProvider } from './mock-provider'
import { createHttpProvider } from './http-provider'

/**
 * 运行时的「用哪个模型」配置。
 *
 * 为什么它必须是一个独立模块，而不是写在 store 里：
 *   1. 它管的是**密钥**，处置方式（存哪、存多久、怎么显示）要能被单独测试，
 *      混在业务 store 里迟早会有人顺手 `localStorage.setItem` 一下；
 *   2. 换数据源这件事和「聊天状态」无关 —— 换 provider 不该动 messages；
 *   3. 面试时这段代码就是回答「你的 Key 怎么管的」的地方。
 *
 * 安全基线（刻意遵守，别改）：
 *   - **默认只放内存**：刷新即失，关标签页即失；
 *   - 显式勾选「本次会话记住」才写 `sessionStorage`（关标签页就没了，不是 localStorage）；
 *   - 永远不写 localStorage / IndexedDB / 任何会被打包或提交的地方；
 *   - 永远不出现在源码、`.env`（仓库里那份 `.env.example` 只有空值）。
 *
 * 关于「中间加密」的实话（写在下面这个常量旁边，因为最容易被误会）：
 *   前端加密只有在「密钥不在前端」时才有意义。如果加密函数和密钥都在这份 JS 里，
 *   攻击者打开 DevTools 就能读到解密后的明文 —— 那是混淆，不是加密。
 *   真正保护 Key 的是三件事：HTTPS（传输）、不落盘（存储）、代理层（把 Key 挪出浏览器）。
 *   本项目三条都给了实现路径，见 `ProxyConfig` 与 `scripts/dev-proxy.mjs`。
 */

export type ProviderMode = 'mock' | 'direct' | 'proxy'

export interface ProviderRuntimeConfig {
  mode: ProviderMode
  /** 直连时的 API 根地址，例如 https://api.deepseek.com */
  baseUrl: string
  /** 模型 id，例如 deepseek-chat / deepseek-reasoner */
  model: string
  /** 直连用的 API Key（proxy 模式下留空） */
  apiKey: string
  /** 本地代理地址（proxy 模式用），例如 http://localhost:8787/v1/chat/completions */
  proxyUrl: string
  /** 本地代理的握手 token（可留空；由代理脚本自己决定要不要校验） */
  proxyToken: string
  /** 是否允许写 sessionStorage（用户勾了才 true） */
  remember: boolean
}

export const DEFAULT_CONFIG: ProviderRuntimeConfig = {
  mode: 'mock',
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-chat',
  apiKey: '',
  proxyUrl: 'http://localhost:8787/v1/chat/completions',
  proxyToken: '',
  remember: false,
}

/** 常见模型，前端只用来做下拉候选；认不出的 id 也允许直接填 */
/**
 * 常见模型名的提示清单（只是 datalist 建议，不参与校验）。
 *
 * 为什么不做白名单校验：模型 id 是账号级的，各家随时会加/改名。
 * 实测同一把 Key 在 `GET /models` 里可能返回 `deepseek-chat`、`deepseek-reasoner`，
 * 也可能返回 `deepseek-flash`、`deepseek-v4-pro` —— 写死任何一个都会把用户挡在门外。
 * 所以：默认给一个最常见的，真值以「测试连接」拉回来的列表为准。
 */
export const MODEL_PRESETS = [
  'deepseek-chat',
  'deepseek-reasoner',
  'deepseek-flash',
  'deepseek-v4-pro',
  'deepseek-v4',
] as const

const STORAGE_KEY = 'd1-provider-config'
/** 内存里的当前配置：模块级单例，刷新就没了 */
let memory: ProviderRuntimeConfig | null = null

/** 把用户随手输入的地址收拾干净：去空格、去末尾斜杠 */
export function normalizeBaseUrl(input: string): string {
  return input.trim().replace(/\/+$/, '')
}

/**
 * 由「根地址」算出对话接口地址。
 *
 * 兼容三种写法，免得用户被 `/v1` 坑一次：
 *   https://api.deepseek.com            → https://api.deepseek.com/chat/completions
 *   https://api.deepseek.com/           → 同上
 *   https://api.deepseek.com/v1         → https://api.deepseek.com/v1/chat/completions
 *   已经是完整地址（自带 /chat/completions）→ 原样返回
 */
export function buildChatEndpoint(baseUrl: string): string {
  const base = normalizeBaseUrl(baseUrl)
  if (!base) return ''
  if (/\/chat\/completions$/i.test(base)) return base
  return `${base}/chat/completions`
}

/** 由「根地址」算出模型列表地址（用来做「测试连接」和拉候选模型） */
export function buildModelsEndpoint(baseUrl: string): string {
  const base = normalizeBaseUrl(baseUrl)
  if (!base) return ''
  if (/\/chat\/completions$/i.test(base)) return base.replace(/\/chat\/completions$/i, '/models')
  return `${base}/models`
}

/**
 * 显示用的掩码：只露头尾，中间固定星号。
 * 注意这不是加密，目的只有一个 —— 让别人从你屏幕上瞟不到完整 Key。
 */
export function maskKey(key: string): string {
  const value = key.trim()
  if (!value) return '（未填写）'
  if (value.length <= 8) return `${value.slice(0, 2)}****`
  return `${value.slice(0, 4)}${'*'.repeat(Math.min(12, value.length - 8))}${value.slice(-4)}`
}

function isMode(value: unknown): value is ProviderMode {
  return value === 'mock' || value === 'direct' || value === 'proxy'
}

/** 外部传进来的东西不可信：逐字段兜底，别让半截配置把界面搞崩 */
export function normalizeConfig(input: Partial<ProviderRuntimeConfig> | null | undefined): ProviderRuntimeConfig {
  const value = input ?? {}
  return {
    mode: isMode(value.mode) ? value.mode : DEFAULT_CONFIG.mode,
    baseUrl: normalizeBaseUrl(value.baseUrl ?? '') || DEFAULT_CONFIG.baseUrl,
    model: (value.model ?? '').trim() || DEFAULT_CONFIG.model,
    apiKey: (value.apiKey ?? '').trim(),
    proxyUrl: (value.proxyUrl ?? '').trim() || DEFAULT_CONFIG.proxyUrl,
    proxyToken: (value.proxyToken ?? '').trim(),
    remember: value.remember === true,
  }
}

function readSessionStorage(): ProviderRuntimeConfig | null {
  try {
    if (typeof sessionStorage === 'undefined') return null
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    return normalizeConfig(JSON.parse(raw) as Partial<ProviderRuntimeConfig>)
  } catch {
    // 隐私模式 / 存储被禁 / JSON 坏了：都当没有，绝不能因此白屏
    return null
  }
}

/** 取当前配置：内存优先，其次 sessionStorage，最后默认值 */
export function loadRuntimeConfig(): ProviderRuntimeConfig {
  return memory ?? readSessionStorage() ?? { ...DEFAULT_CONFIG }
}

/**
 * 保存配置。
 * - 一定写内存；
 * - `remember` 为真才写 sessionStorage，同时清掉旧的（用户取消勾选要真的清掉）；
 * - 不勾选时，如果之前存过，也要删掉 —— 否则「取消记住」是骗人的。
 */
export function saveRuntimeConfig(next: ProviderRuntimeConfig): ProviderRuntimeConfig {
  const config = normalizeConfig(next)
  memory = config
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (config.remember) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(config))
      else sessionStorage.removeItem(STORAGE_KEY)
    }
  } catch {
    // 存不了就算了，内存里的配置仍然有效
  }
  return config
}

/** 退出真实接口时用：把内存和会话存储一起清干净 */
export function clearRuntimeConfig(): void {
  memory = null
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    /* 忽略 */
  }
}

/** 测试用：把模块级内存重置掉（生产代码不要调） */
export function __resetRuntimeConfigForTest(): void {
  memory = null
}

export interface ResolvedProvider {
  provider: ChatProvider
  mode: ProviderMode
  /** 角标 tooltip 里显示的一句话：为什么现在是这个模式 */
  reason: string
  /** 配置有问题时的补充说明（此时会退回 mock，不会白屏） */
  problem?: string
}

/**
 * 按配置造 provider。**永不抛错**：配置不全就退回 mock 并把原因带出去。
 *
 * 这个「永不抛错」是刻意的：调用点在 store 初始化里，抛出去就是整个页面白屏，
 * 而用户只是「Key 没填完」而已。退回 mock + 界面提示，才是能用的产品。
 */
export function resolveProvider(config: ProviderRuntimeConfig, script: MockScriptSource): ResolvedProvider {
  if (config.mode === 'mock') {
    return { provider: createMockProvider(script), mode: 'mock', reason: 'mock 模式：内置剧本，不联网、不需要 Key' }
  }

  if (config.mode === 'proxy') {
    const endpoint = config.proxyUrl.trim()
    if (!endpoint) {
      return {
        provider: createMockProvider(script),
        mode: 'mock',
        reason: 'mock 模式（本地代理地址为空，已回退）',
        problem: '没填本地代理地址',
      }
    }
    return {
      provider: createHttpProvider({
        endpoint,
        // 代理模式：浏览器里没有真 Key，鉴权由代理脚本用环境变量完成
        apiKey: '',
        authorization: 'none',
        headers: config.proxyToken ? { 'X-Local-Token': config.proxyToken } : undefined,
        model: config.model,
      }),
      mode: 'proxy',
      reason: `本地代理 · ${endpoint} · ${config.model}`,
    }
  }

  // direct
  const endpoint = buildChatEndpoint(config.baseUrl)
  if (!config.apiKey) {
    return {
      provider: createMockProvider(script),
      mode: 'mock',
      reason: 'mock 模式（没有填 API Key，已回退）',
      problem: '没有填 API Key',
    }
  }
  if (!endpoint) {
    return {
      provider: createMockProvider(script),
      mode: 'mock',
      reason: 'mock 模式（接口地址为空，已回退）',
      problem: '接口地址为空',
    }
  }
  return {
    provider: createHttpProvider({ endpoint, apiKey: config.apiKey, model: config.model }),
    mode: 'direct',
    reason: `直连 ${endpoint} · ${config.model} · Key ${maskKey(config.apiKey)}`,
  }
}

export interface ProbeResult {
  ok: boolean
  /** 成功时是模型 id 列表，失败时是错误说明 */
  models: string[]
  message: string
}

/**
 * 「测试连接」：打 `GET /models`。
 *
 * 为什么用 /models 而不是发一条对话：
 *   - 便宜（不计 token）、快、不用等流；
 *   - 一次能同时验证「地址对不对」「Key 有没有效」「浏览器能不能跨域」三件事；
 *   - 顺便把账号里可用的模型名拉回来，用户不用猜 `deepseek-chat` 还是别的。
 */
export async function probeModels(config: ProviderRuntimeConfig, signal?: AbortSignal): Promise<ProbeResult> {
  if (config.mode === 'proxy') {
    const endpoint = config.proxyUrl.trim()
    if (!endpoint) return { ok: false, models: [], message: '没填本地代理地址' }
    return requestModels(endpoint.replace(/\/chat\/completions$/i, '/models'), undefined, config.proxyToken, signal)
  }

  const endpoint = buildModelsEndpoint(config.baseUrl)
  if (!endpoint) return { ok: false, models: [], message: '接口地址为空' }
  if (!config.apiKey) return { ok: false, models: [], message: '请先填 API Key' }
  return requestModels(endpoint, config.apiKey, undefined, signal)
}

async function requestModels(
  endpoint: string,
  apiKey: string | undefined,
  proxyToken: string | undefined,
  signal?: AbortSignal,
): Promise<ProbeResult> {
  try {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`
    if (proxyToken) headers['X-Local-Token'] = proxyToken

    const res = await fetch(endpoint, { method: 'GET', headers, signal })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      return { ok: false, models: [], message: `接口返回 ${res.status}：${body.slice(0, 200) || '（无响应体）'}` }
    }
    const data = (await res.json()) as { data?: Array<{ id?: string }> }
    const models = (data.data ?? []).map((item) => item.id).filter((id): id is string => typeof id === 'string')
    return {
      ok: true,
      models,
      message: models.length > 0 ? `连上了，可用模型 ${models.length} 个` : '连上了，但没返回模型列表',
    }
  } catch (err) {
    // fetch 在 CORS 被拦时只会给一个 TypeError，看不到状态码 —— 所以这句话必须写清楚
    const name = err instanceof Error ? err.name : 'Error'
    const detail = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      models: [],
      message: name === 'AbortError' ? '已取消' : `连不上：${detail}（可能是地址写错、网络不通，或被 CORS 拦了）`,
    }
  }
}
