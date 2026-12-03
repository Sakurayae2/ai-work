<template>
  <!--
    数据源面板：把「mock / 直连 DeepSeek / 本地代理」和 Key 的输入集中在一个地方。

    为什么用 Teleport 到 body：
      这个面板要在最上层（盖住整页），而 App.vue 的样式是 scoped 的、
      父容器还带 transform/overflow —— 留在原地迟早被裁掉或 z-index 打不过。
  -->
  <Teleport to="body">
    <div v-if="open" class="pd-mask" @click.self="close">
      <div class="pd-panel" role="dialog" aria-modal="true" aria-labelledby="pd-title">
        <header class="pd-head">
          <h2 id="pd-title">数据源设置</h2>
          <button class="pd-x" aria-label="关闭" @click="close">✕</button>
        </header>

        <div class="pd-body">
          <!-- 模式：三选一 -->
          <div class="pd-field">
            <span class="pd-label">用哪个模型回答</span>
            <div class="pd-modes">
              <button v-for="item in MODES" :key="item.value" class="pd-mode" :class="{ active: mode === item.value }"
                @click="mode = item.value">
                <strong>{{ item.label }}</strong>
                <span>{{ item.hint }}</span>
              </button>
            </div>
          </div>

          <!-- 直连 -->
          <template v-if="mode === 'direct'">
            <label class="pd-field">
              <span class="pd-label">API 地址</span>
              <input v-model="baseUrl" class="pd-input" spellcheck="false"
                placeholder="https://api.deepseek.com" />
              <span class="pd-help">官方是 <code>https://api.deepseek.com</code>；末尾带不带 <code>/v1</code> 都行</span>
            </label>

            <label class="pd-field">
              <span class="pd-label">
                模型 id
                <button class="pd-link" type="button" :disabled="probing" @click="probe">
                  {{ probing ? '连接中…' : '测试连接 / 拉取模型列表' }}
                </button>
              </span>
              <input v-model="model" class="pd-input" spellcheck="false" list="pd-models"
                placeholder="deepseek-chat" />
              <datalist id="pd-models">
                <option v-for="item in modelOptions" :key="item" :value="item" />
              </datalist>
              <span class="pd-help">
                默认 <code>deepseek-chat</code>；如果你账号里有别的（例如 V4 系列），把 id 原样填进来即可
              </span>
            </label>

            <label class="pd-field">
              <span class="pd-label">
                API Key
                <button class="pd-link" type="button" @click="showKey = !showKey">{{ showKey ? '隐藏' : '显示' }}</button>
              </span>
              <input v-model="apiKey" class="pd-input pd-mono" :type="showKey ? 'text' : 'password'"
                spellcheck="false" autocomplete="off" placeholder="sk-..." />
              <span class="pd-help">
                只存在这个标签页的内存里；不写 localStorage、不进 IndexedDB、不进代码仓库。
                <template v-if="config.apiKey"> 当前：<code>{{ maskedCurrent }}</code></template>
              </span>
            </label>

            <div class="pd-probe" :class="{ ok: probeState === 'ok', bad: probeState === 'bad' }" v-if="probeMessage">
              {{ probeMessage }}
              <div v-if="modelOptions.length" class="pd-models">
                <button v-for="item in modelOptions" :key="item" class="pd-chip" :class="{ active: model === item }"
                  @click="model = item">{{ item }}</button>
              </div>
            </div>
          </template>

          <!-- 本地代理 -->
          <template v-else-if="mode === 'proxy'">
            <label class="pd-field">
              <span class="pd-label">本地代理地址</span>
              <input v-model="proxyUrl" class="pd-input pd-mono" spellcheck="false"
                placeholder="http://localhost:8787/v1/chat/completions" />
              <span class="pd-help">
                先在本机跑 <code>node scripts/dev-proxy.mjs</code>，Key 放在系统的环境变量里。
                这样浏览器里就没有真 Key 了。
              </span>
            </label>
            <label class="pd-field">
              <span class="pd-label">握手 token（可留空）</span>
              <input v-model="proxyToken" class="pd-input pd-mono" spellcheck="false" placeholder="随便一串，和代理脚本一致即可" />
              <span class="pd-help">代理脚本用 <code>PROXY_TOKEN</code> 校验；留空则任何本机请求都放行</span>
            </label>
            <label class="pd-field">
              <span class="pd-label">模型 id</span>
              <input v-model="model" class="pd-input" spellcheck="false" placeholder="deepseek-chat" />
            </label>
          </template>

        </div>

        <footer class="pd-foot">
          <button class="pd-btn ghost" @click="reset">恢复 mock</button>
          <div class="pd-foot-right">
            <button class="pd-btn ghost" @click="close">取消</button>
            <button class="pd-btn primary" @click="save">保存</button>
          </div>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
/**
 * 数据源面板。
 *
 * 设计上只做一件事：**收集配置并交给 store**，自己不直接构造 provider。
 * 原因：构造 provider 会牵动「当前流要不要停」「会话是否保留」，那些属于 store 的职责，
 * 组件里做就会和 store 抢方向盘，出问题也难定位。
 */
import { computed, ref, watch } from 'vue'
import {
  DEFAULT_CONFIG,
  MODEL_PRESETS,
  maskKey,
  normalizeBaseUrl,
  probeModels,
} from '../core/provider-config'
import type { ProviderMode, ProviderRuntimeConfig } from '../core/provider-config'

const props = defineProps<{ open: boolean; config: ProviderRuntimeConfig }>()
const emit = defineEmits<{
  close: []
  save: [config: ProviderRuntimeConfig]
  reset: []
}>()

const MODES: Array<{ value: ProviderMode; label: string; hint: string }> = [
  { value: 'mock', label: 'mock 模式', hint: '无需联网和Key，mock数据' },
  { value: 'direct', label: '直连 DeepSeek', hint: '在浏览器里带 Key 请求，仅建议在本机用' },
  { value: 'proxy', label: '本地代理', hint: 'Key 放在系统环境变量里，浏览器没有' },
]

const mode = ref<ProviderMode>('mock')
const baseUrl = ref('')
const model = ref('')
const apiKey = ref('')
const proxyUrl = ref('')
const proxyToken = ref('')
const remember = ref(false)
const showKey = ref(false)

const probing = ref(false)
const probeState = ref<'idle' | 'ok' | 'bad'>('idle')
const probeMessage = ref('')
const fetchedModels = ref<string[]>([])

/** 候选模型 = 官方预设 ∪ 探测回来的（去重） */
const modelOptions = computed(() => {
  const all = [...MODEL_PRESETS, ...fetchedModels.value]
  return [...new Set(all.filter(Boolean))]
})

const maskedCurrent = computed(() => maskKey(props.config.apiKey))

/** 面板每次打开都从 store 的当前配置重新填一遍，避免显示上一次的手填内容 */
watch(
  () => props.open,
  (open) => {
    if (!open) return
    const cfg = props.config
    mode.value = cfg.mode
    baseUrl.value = cfg.baseUrl
    model.value = cfg.model
    apiKey.value = cfg.apiKey
    proxyUrl.value = cfg.proxyUrl
    proxyToken.value = cfg.proxyToken
    remember.value = cfg.remember
    showKey.value = false
    probeState.value = 'idle'
    probeMessage.value = ''
    fetchedModels.value = []
  },
  { immediate: true },
)

function currentConfig(): ProviderRuntimeConfig {
  return {
    mode: mode.value,
    baseUrl: normalizeBaseUrl(baseUrl.value) || DEFAULT_CONFIG.baseUrl,
    model: model.value.trim() || DEFAULT_CONFIG.model,
    apiKey: apiKey.value.trim(),
    proxyUrl: proxyUrl.value.trim() || DEFAULT_CONFIG.proxyUrl,
    proxyToken: proxyToken.value.trim(),
    remember: remember.value,
  }
}

async function probe(): Promise<void> {
  probing.value = true
  probeState.value = 'idle'
  probeMessage.value = ''
  try {
    const result = await probeModels(currentConfig())
    probeState.value = result.ok ? 'ok' : 'bad'
    probeMessage.value = result.message
    if (result.ok && result.models.length > 0) {
      fetchedModels.value = result.models
      // 如果当前填的模型不在列表里，自动选第一个，省得用户手动挑
      if (!result.models.includes(model.value)) model.value = result.models[0]
    }
  } finally {
    probing.value = false
  }
}

function save(): void {
  emit('save', currentConfig())
  emit('close')
}

function reset(): void {
  emit('reset')
  emit('close')
}

function close(): void {
  emit('close')
}
</script>

<style scoped>
/* 遮罩：靠 blur + 半透明压住背景，比纯黑更像「面板」而不是「弹窗广告」 */
.pd-mask {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgb(6 7 9 / 62%);
  backdrop-filter: blur(6px);
  animation: pd-fade 0.16s ease-out;
}

.pd-panel {
  width: min(620px, 100%);
  max-height: min(760px, 92vh);
  display: flex;
  flex-direction: column;
  background: var(--bg-panel);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-panel);
  box-shadow: 0 24px 80px rgb(0 0 0 / 55%);
  animation: pd-rise 0.18s var(--ease);
}

.pd-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 18px 22px 14px;
  border-bottom: 1px solid var(--border-soft);
}

.pd-head h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--text-main);
}

.pd-x {
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--text-muted);
  font-size: 13px;
  cursor: pointer;
}

.pd-x:hover {
  background: var(--bg-panel-hover);
  color: var(--text-main);
}

.pd-body {
  padding: 18px 22px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.pd-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pd-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
  color: var(--text-muted);
}

.pd-modes {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.pd-mode {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  text-align: left;
  border: 1px solid var(--border-soft);
  border-radius: 12px;
  background: var(--bg-input);
  color: var(--text-muted);
  cursor: pointer;
  transition: border-color 0.15s var(--ease), background 0.15s var(--ease);
}

.pd-mode strong {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-main);
}

.pd-mode span {
  font-size: 11px;
  line-height: 1.5;
}

.pd-mode:hover {
  border-color: var(--border-strong);
}

.pd-mode.active {
  border-color: rgb(91 140 255 / 65%);
  background: var(--accent-soft);
}

.pd-mode.active strong {
  color: var(--accent);
}

.pd-input {
  width: 100%;
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--border-soft);
  border-radius: 10px;
  background: var(--bg-input);
  color: var(--text-main);
  font-size: 13px;
  outline: none;
}

.pd-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.pd-mono {
  font-family: var(--font-mono);
  font-size: 12px;
}

.pd-help {
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--text-dim);
}

.pd-help code,
.pd-security code {
  padding: 1px 5px;
  border-radius: 4px;
  background: rgb(255 255 255 / 6%);
  font-family: var(--font-mono);
  font-size: 11px;
}

.pd-link {
  border: none;
  background: transparent;
  color: var(--accent);
  font-size: 11.5px;
  cursor: pointer;
  padding: 0;
}

.pd-link:disabled {
  color: var(--text-dim);
  cursor: default;
}

.pd-probe {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--border-soft);
  background: var(--bg-input);
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-muted);
}

.pd-probe.ok {
  border-color: rgb(126 226 168 / 45%);
  color: var(--ok);
}

.pd-probe.bad {
  border-color: rgb(255 120 120 / 45%);
  color: #ff9d9d;
}

.pd-models {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.pd-chip {
  padding: 3px 9px;
  border: 1px solid var(--border-soft);
  border-radius: 999px;
  background: transparent;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  cursor: pointer;
}

.pd-chip.active {
  border-color: var(--accent);
  color: var(--accent);
}

.pd-check {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-muted);
  cursor: pointer;
}

.pd-check input {
  margin-top: 2px;
}

.pd-security {
  padding: 14px 16px;
  border: 1px solid var(--border-soft);
  border-radius: 12px;
  background: rgb(91 140 255 / 5%);
}

.pd-security h3 {
  margin: 0 0 8px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-main);
}

.pd-security ul {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--text-muted);
}

.pd-security b {
  color: var(--text-main);
  font-weight: 600;
}

.pd-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 22px 18px;
  border-top: 1px solid var(--border-soft);
}

.pd-foot-right {
  display: flex;
  gap: 8px;
}

.pd-btn {
  height: 34px;
  padding: 0 16px;
  border-radius: 10px;
  font-size: 13px;
  cursor: pointer;
  border: 1px solid transparent;
}

.pd-btn.ghost {
  border-color: var(--border-soft);
  background: transparent;
  color: var(--text-muted);
}

.pd-btn.ghost:hover {
  border-color: var(--border-strong);
  color: var(--text-main);
}

.pd-btn.primary {
  background: var(--user-bubble);
  color: #fff;
  font-weight: 600;
}

.pd-btn.primary:hover {
  filter: brightness(1.06);
}

@keyframes pd-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes pd-rise {
  from { opacity: 0; transform: translateY(8px) scale(0.99); }
  to { opacity: 1; transform: none; }
}

@media (width <= 640px) {
  .pd-modes {
    grid-template-columns: 1fr;
  }

  .pd-mask {
    padding: 12px;
  }
}
</style>
