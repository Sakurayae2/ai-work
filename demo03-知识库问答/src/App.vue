<script setup lang="ts">
/**
 * 页面骨架：左栏知识库 / 中间问答 / 右栏检索证据与统计。
 *
 * 这里只做「接线」：把 store 的状态分发给三个组件，把用户的动作转回 store。
 * 具体的画法和逻辑都在各自组件 / core 里，App.vue 不写业务规则。
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useKbStore } from './stores/kb'
import { PRESET_QUESTIONS } from './mock/documents'
import DocList from './components/DocList.vue'
import AnswerStream from './components/AnswerStream.vue'
import HitPanel from './components/HitPanel.vue'
import KbStats from './components/KbStats.vue'

const store = useKbStore()
const { docs, hits, answer, citations, stats, logs, phase, indexing, question, asked, busy } =
  storeToRefs(store)

const draft = ref('')
const scrollEl = ref<HTMLElement | null>(null)

/** 只有「检索中 / 回答中」才叫忙；建索引时按钮该是禁用的「提问」，不是「停止」 */
const answering = computed(() => phase.value === 'retrieving' || phase.value === 'answering')

/** 进页面就开始建索引：让人一进来就看见「解析中」在动 */
onMounted(() => {
  void store.buildLibrary()
})

/** 提交问题 */
function submit(): void {
  const text = draft.value.trim()
  if (!text || busy.value) return
  store.ask(text)
  draft.value = ''
  void scrollToBottom()
}

/** 预设问题：点一下直接问 */
function askPreset(text: string): void {
  if (busy.value) return
  store.ask(text)
  void scrollToBottom()
}

/** 停止这一轮 */
function stop(): void {
  store.stop()
}

/** Enter 直接提问，Shift+Enter 换行 */
function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
  event.preventDefault()
  submit()
}

async function scrollToBottom(): Promise<void> {
  await nextTick()
  const el = scrollEl.value
  if (el) el.scrollTop = el.scrollHeight
}

/** 答案在流的时候贴底；用户往上翻了就别抢他的滚动 */
watch(answer, async () => {
  const el = scrollEl.value
  if (!el) return
  const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120
  if (nearBottom) await scrollToBottom()
})

/** 日志里的时间只显示到秒 */
function clock(at: number): string {
  const d = new Date(at)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
</script>

<template>
  <div class="app">
    <header class="topbar">
      <div class="brand">
        <span class="logo" aria-hidden="true" />
        <div>
          <p class="name">ragInsight</p>
          <p class="sub">知识库问答 · 本地回放</p>
        </div>
      </div>

      <div class="top-right">
        <p class="badge">
          文档 {{ stats.docs }} · 切片 {{ stats.chunks }}
        </p>
        <button class="btn" type="button" :disabled="indexing" @click="store.rebuild()">
          {{ indexing ? '建索引中…' : '重新建索引' }}
        </button>
      </div>
    </header>

    <main class="workspace">
      <aside class="rail rail-left">
        <DocList :docs="docs" :indexing="indexing" @rebuild="store.rebuild()" />
      </aside>

      <section class="stage">
        <div ref="scrollEl" class="scroll">
          <!-- 还没问过：引导 + 预设问题 -->
          <div v-if="!asked" class="intro">
            <h1>问它，答案会标出出处</h1>
            <p class="lede">
              下面这些文档都是本地的。检索用 BM25，命中哪几句就引哪几句，
              知识库里没有的，它会直接说不知道——不编。
            </p>
            <ul class="presets">
              <li v-for="item in PRESET_QUESTIONS" :key="item.text">
                <button type="button" class="preset" @click="askPreset(item.text)">
                  <span class="preset-q">{{ item.text }}</span>
                  <span class="preset-hint">{{ item.hint }}</span>
                </button>
              </li>
            </ul>
          </div>

          <AnswerStream
            v-else
            :answer="answer"
            :citations="citations"
            :phase="phase"
            :question="question"
          />
        </div>

        <div class="composer">
          <div class="composer-box">
            <textarea
              v-model="draft"
              class="input"
              rows="1"
              placeholder="问点什么，比如：429 该不该重试？"
              @keydown="onKeydown"
            />
            <button
              class="btn"
              :class="answering ? '' : 'btn-primary'"
              type="button"
              :disabled="!answering && (busy || !draft.trim())"
              @click="answering ? stop() : submit()"
            >
              {{ answering ? '停止' : '提问' }}
            </button>
          </div>
          <p class="tips">
            {{
              answering
                ? '可以随时停止，已出来的答案会保留。'
                : indexing
                  ? '正在解析文档、建索引，先等一下。'
                  : 'Enter 发送，Shift + Enter 换行；所有文档都是本地的。'
            }}
          </p>
        </div>
      </section>

      <aside class="rail rail-right">
        <HitPanel :hits="hits" :retrieve-ms="stats.retrieveMs" />

        <details class="logs">
          <summary>运行日志 · {{ logs.length }} 条</summary>
          <ul>
            <li v-for="entry in logs.slice(-40)" :key="entry.id" :class="`lv-${entry.level}`">
              <span class="at">{{ clock(entry.at) }}</span>
              <span class="kind">{{ entry.kind }}</span>
              <span class="what">{{ entry.text }}</span>
            </li>
          </ul>
        </details>

        <KbStats :stats="stats" :phase="phase" />
      </aside>
    </main>
  </div>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--bg-app);
}

/* ── 顶栏 ─────────────────────────────────────────────────────── */
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 54px;
  padding: 0 18px;
  border-bottom: 1px solid var(--border-soft);
  background: var(--bg-app);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}

.logo {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 0 4px var(--accent-soft);
}

.name {
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.sub {
  font-size: 11px;
  color: var(--text-dim);
}

.top-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.badge {
  font-size: 11.5px;
  color: var(--text-dim);
  font-variant-numeric: tabular-nums;
}

/* ── 三栏 ─────────────────────────────────────────────────────── */
.workspace {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 276px minmax(0, 1fr) 322px;
}

.rail {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 16px 16px;
}

/* 关键：不让子项被压扁。默认 flex-shrink:1 会把卡片box压小、内容却还那么大，
   结果就是「证据卡和日志叠在一起」——必须关掉收缩，让它整体滚动 */
.rail > * {
  flex: none;
}

.rail-left {
  border-right: 1px solid var(--border-soft);
}

.rail-right {
  border-left: 1px solid var(--border-soft);
}

/* 右栏：证据区按内容长高（不撑满，否则空闲时中间一大片空），统计条钉在底部 */
.rail-right :deep(.stats) {
  margin-top: auto;
}

/* ── 中间 ─────────────────────────────────────────────────────── */
.stage {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 28px 28px 8px;
}

/* ── 引导 ─────────────────────────────────────────────────────── */
.intro {
  max-width: var(--max-read);
  margin: 0 auto;
  padding-top: 26px;
}

.intro h1 {
  font-size: 26px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.lede {
  margin-top: 12px;
  font-size: 13.5px;
  line-height: 1.85;
  color: var(--text-muted);
}

.presets {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 26px;
}

.preset {
  width: 100%;
  padding: 12px 13px;
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-btn);
  background: var(--bg-panel);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.2s var(--ease),
    background 0.2s var(--ease),
    transform 0.2s var(--ease);
}

.preset:hover {
  border-color: var(--border-strong);
  background: var(--bg-panel-hover);
  transform: translateY(-1px);
}

.preset-q {
  display: block;
  font-size: 13px;
  color: var(--text-main);
}

.preset-hint {
  display: block;
  margin-top: 5px;
  font-size: 11.5px;
  color: var(--text-dim);
}

/* ── 输入 ─────────────────────────────────────────────────────── */
.composer {
  padding: 12px 28px 18px;
}

.composer-box {
  display: flex;
  gap: 10px;
  align-items: flex-end;
  max-width: var(--max-read);
  margin: 0 auto;
  padding: 10px 10px 10px 14px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-panel);
  background: var(--bg-input);
  transition: border-color 0.2s var(--ease), box-shadow 0.2s var(--ease);
}

.composer-box:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.input {
  flex: 1;
  min-height: 24px;
  max-height: 120px;
  padding: 3px 0;
  border: none;
  background: transparent;
  color: var(--text-main);
  font: inherit;
  line-height: 1.6;
  resize: none;
  outline: none;
}

.input::placeholder {
  color: var(--text-dim);
}

.tips {
  max-width: var(--max-read);
  margin: 8px auto 0;
  font-size: 11.5px;
  color: var(--text-dim);
  text-align: center;
}

/* ── 日志 ─────────────────────────────────────────────────────── */
.logs {
  flex: none;
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-btn);
  background: var(--bg-panel);
}

.logs summary {
  padding: 9px 11px;
  font-size: 11.5px;
  color: var(--text-muted);
  cursor: pointer;
  list-style: none;
}

.logs summary::-webkit-details-marker {
  display: none;
}

.logs summary::before {
  content: '▸ ';
  color: var(--text-dim);
}

.logs[open] summary::before {
  content: '▾ ';
}

.logs ul {
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-height: 168px;
  overflow-y: auto;
  padding: 0 11px 10px;
}

.logs li {
  display: flex;
  gap: 7px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--text-dim);
}

.logs .at {
  flex: none;
  font-variant-numeric: tabular-nums;
  opacity: 0.75;
}

.logs .kind {
  flex: none;
  min-width: 46px;
  color: var(--text-muted);
}

.logs .what {
  min-width: 0;
  word-break: break-word;
}

.logs .lv-warn .what {
  color: #e3b341;
}

.logs .lv-error .what {
  color: #ff7b72;
}

/* ── 窄屏：三栏变单列 ─────────────────────────────────────────── */
@media (max-width: 980px) {
  .workspace {
    display: flex;
    flex-direction: column;
    overflow-y: auto;
  }

  /* 同一条规则：窄屏变单列后，子项也不能被压扁，否则文档列表和中间的引导会叠在一起 */
  .workspace > * {
    flex: none;
  }

  .rail-left,
  .rail-right {
    border: none;
    border-top: 1px solid var(--border-soft);
    overflow: visible;
  }

  .stage {
    min-height: 72vh;
  }

  .scroll {
    padding: 18px 16px 4px;
  }

  .composer {
    padding: 10px 16px 14px;
  }

  .presets {
    grid-template-columns: 1fr;
  }

  .rail-right :deep(.stats) {
    margin-top: 0;
  }
}
</style>
