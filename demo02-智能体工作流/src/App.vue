<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useAgentStore } from './stores/agent'
import { SCENARIOS, findScenario } from './mock/scenarios'
import { TOOLS, TOOL_NAMES, isRisky } from './core/tool-registry'
import StepCard from './components/StepCard.vue'
import ApprovalCard from './components/ApprovalCard.vue'
import LogPanel from './components/LogPanel.vue'
import RunStats from './components/RunStats.vue'

/**
 * 页面骨架：顶栏 + 左（剧本/工具）+ 中（时间线/输入）+ 右（日志/统计）。
 *
 * 这里刻意只做「接线」：所有状态变化都在 store 里，所有纯逻辑都在 core 里。
 * 页面组件一旦开始写业务判断，测试就只能靠点界面来跑，很痛苦。
 */
const store = useAgentStore()
const {
  state,
  running,
  speed,
  failFirst,
  scenarioId,
  steps,
  logs,
  stats,
  phase,
  approval,
  activeId,
} = storeToRefs(store)

/* 输入框内容：和剧本分开存，用户改了就不该被剧本覆盖 */
const task = ref(store.scenario.task)

/** 选剧本 = 换输入框里的话，不自动开跑（自动开跑会让人来不及看参数） */
function pick(id: string) {
  store.selectScenario(id)
  task.value = findScenario(id)?.task ?? task.value
}

const canRun = computed(() => task.value.trim().length > 0)
const hasRun = computed(() => steps.value.length > 0 || phase.value !== 'idle')
const isDone = computed(() => phase.value === 'done' || phase.value === 'aborted')

/** 主按钮文案：一个按钮干两件事（跑 / 停），少一个按钮就少一次犹豫 */
const primaryText = computed(() => {
  if (running.value) return '停止'
  if (hasRun.value) return '重跑'
  return '运行'
})

function start() {
  if (running.value || !canRun.value) return
  store.run(task.value)
}

const tools = TOOL_NAMES.map((n) => TOOLS[n])

/** 结论行：跑完才出现，来自剧本，不是模型现场编的 */
const conclusion = computed(() => (phase.value === 'done' ? findScenario(scenarioId.value)?.conclusion : ''))

/* 新步骤出现时滚到可见处：长任务跑到第 6 步时，用户得能看见它 */
const stream = ref<HTMLElement | null>(null)
watch(
  () => steps.value.length + (approval.value ? 1 : 0),
  async () => {
    await nextTick()
    const el = stream.value
    if (!el) return
    const fresh = el.querySelector<HTMLElement>('.step.is-run, .step.is-warn, .approval')
    fresh?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  },
)

/** Ctrl/⌘ + Enter 也能跑：输入框是多行的，Enter 用来换行更符合直觉 */
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    start()
  }
}
</script>

<template>
  <div class="app">
    <header class="topbar">
      <div class="brand">
        <span class="mark">◈</span>
        <div class="brand-text">
          <h1>agentFlow</h1>
          <p>智能体工作流 · 本地回放</p>
        </div>
      </div>

      <div class="controls">
        <div class="speed" role="group" aria-label="播放速度">
          <button
            v-for="s in [0.5, 1, 2]"
            :key="s"
            type="button"
            :class="{ on: speed === s }"
            :aria-pressed="speed === s"
            @click="speed = s"
          >
            {{ s }}×
          </button>
        </div>

        <label class="switch" title="让第一步故意失败一次，看它怎么恢复">
          <input v-model="failFirst" type="checkbox" />
          <span>失败体验</span>
        </label>

        <button
          v-if="running"
          type="button"
          class="btn btn-ghost"
          @click="store.stop()"
        >
          停止
        </button>
      </div>
    </header>

    <aside class="rail left">
      <section class="rail-block">
        <h2>试试这些任务</h2>
        <button
          v-for="s in SCENARIOS"
          :key="s.id"
          type="button"
          class="scenario"
          :class="{ on: scenarioId === s.id }"
          @click="pick(s.id)"
        >
          <span class="scenario-top">
            <strong>{{ s.label }}</strong>
            <em>{{ s.steps.length }} 步</em>
          </span>
          <span class="scenario-desc">{{ s.description }}</span>
        </button>
      </section>

      <section class="rail-block">
        <h2>它能用的工具</h2>
        <ul class="tools">
          <li v-for="t in tools" :key="t.name" :class="{ risky: isRisky(t.name) }">
            <i class="tool-icon">{{ t.icon }}</i>
            <span class="tool-text">
              <strong>{{ t.label }}</strong>
              <span>{{ t.hint }}</span>
            </span>
            <em v-if="isRisky(t.name)" class="tool-risk">需确认</em>
          </li>
        </ul>
      </section>
    </aside>

    <main class="stage">
      <div ref="stream" class="stream">
        <div v-if="!hasRun" class="intro">
          <h2>给一个任务，看它怎么自己干完</h2>
          <p>
            下面的任务都是本地回放：它会真的拆步骤、调工具、跑测试，写到第几步就流式冒出来。
            涉及改文件的那一步会停下来，等你看完 diff 点同意。
          </p>
          <div class="intro-points">
            <div><b>计划</b><span>先把任务拆成能做完的几步</span></div>
            <div><b>工具</b><span>搜索、读文件、跑测试，每步都有返回值</span></div>
            <div><b>确认</b><span>改文件前给你看 diff，拒绝就不写</span></div>
            <div><b>恢复</b><span>失败一次会自动重试，也会如实报错</span></div>
          </div>
        </div>

        <ol v-else class="timeline">
          <StepCard
            v-for="step in steps"
            :key="step.id"
            :step="step"
            :active="step.id === activeId"
          />

          <li v-if="approval" class="approval-slot">
            <ApprovalCard :request="approval" @resolve="store.resolveApproval" />
          </li>

          <li v-if="isDone" class="conclusion">
            <span class="conclusion-label">{{ phase === 'done' ? '收尾' : '已停止' }}</span>
            <p v-if="phase === 'done'">{{ conclusion }}</p>
            <p v-else>运行已手动停止，未写入任何文件。</p>
          </li>
        </ol>
      </div>

      <div class="composer">
        <!-- 一个胶囊装下「输入 + 动作」：按钮靠右、垂直居中，和 D1/D3 保持一致 -->
        <div class="composer-box">
          <textarea
            v-model="task"
            rows="2"
            placeholder="描述一个任务，例如：把 README 里的命令整理成一张表，写进 docs/commands.md"
            @keydown="onKeydown"
          />
          <button
            type="button"
            class="btn btn-primary composer-send"
            :disabled="!canRun"
            @click="running ? store.stop() : start()"
          >
            {{ primaryText }}
          </button>
        </div>
        <p class="composer-hint">mock 回放，不联网；Ctrl / ⌘ + Enter 直接运行</p>
      </div>
    </main>

    <aside class="rail right">
      <section class="rail-block grow">
        <h2>运行日志</h2>
        <LogPanel :logs="logs" :started-at="state.startedAt" />
      </section>
      <RunStats :stats="stats" :phase="phase" />
    </aside>
  </div>
</template>

<style scoped>
.app {
  display: grid;
  grid-template-columns: 264px minmax(0, 1fr) 336px;
  grid-template-rows: 58px minmax(0, 1fr);
  grid-template-areas:
    'top top top'
    'left stage right';
  height: 100vh;
  overflow: hidden;
}

/* ── 顶栏 ─────────────────────────────────────────────────────── */
.topbar {
  grid-area: top;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 0 16px;
  border-bottom: 1px solid var(--border-soft);
  background: var(--bg-sidebar);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}

.mark {
  color: var(--accent);
  font-size: 16px;
}

.brand-text h1 {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.brand-text p {
  font-size: 11px;
  color: var(--text-dim);
}

.controls {
  display: flex;
  align-items: center;
  gap: 12px;
}

.speed {
  display: flex;
  padding: 2px;
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-btn);
  background: var(--bg-input);
}

.speed button {
  min-width: 38px;
  height: 24px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  cursor: pointer;
  transition: background 0.18s var(--ease), color 0.18s var(--ease);
}

.speed button.on {
  background: var(--bg-panel-hover);
  color: var(--text-main);
}

.switch {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-muted);
  cursor: pointer;
  user-select: none;
}

.switch input {
  width: 14px;
  height: 14px;
  accent-color: var(--accent);
  cursor: pointer;
}

/* ── 两侧栏 ───────────────────────────────────────────────────── */
.rail {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-height: 0;
  padding: 12px;
  border-right: 1px solid var(--border-soft);
  background: var(--bg-sidebar);
  overflow-y: auto;
}

.rail.right {
  border-right: 0;
  border-left: 1px solid var(--border-soft);
  padding: 12px 12px 0;
  overflow: hidden;
}

.rail-block {
  padding: 4px 0 12px;
}

.rail-block.grow {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.rail h2 {
  margin-bottom: 8px;
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.08em;
  color: var(--text-dim);
  text-transform: uppercase;
}

.rail-note {
  margin-top: 10px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--text-dim);
}

.scenario {
  display: block;
  width: 100%;
  margin-bottom: 6px;
  padding: 9px 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-panel);
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background 0.18s var(--ease), border-color 0.18s var(--ease);
}

.scenario:hover {
  background: var(--bg-panel);
}

.scenario.on {
  border-color: var(--border-strong);
  background: var(--bg-panel);
}

.scenario-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.scenario-top strong {
  font-size: 13px;
  font-weight: 500;
}

.scenario-top em {
  font-style: normal;
  font-size: 11px;
  color: var(--text-dim);
}

.scenario-desc {
  display: block;
  margin-top: 3px;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--text-muted);
}

.tools li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 10px;
}

.tool-icon {
  width: 18px;
  font-style: normal;
  font-size: 13px;
  line-height: 1.4;
  color: var(--text-dim);
  text-align: center;
}

.tools li.risky .tool-icon {
  color: #f0b429;
}

.tool-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.tool-text strong {
  font-size: 12px;
  font-weight: 500;
}

.tool-text span {
  font-size: 11px;
  line-height: 1.5;
  color: var(--text-dim);
}

.tool-risk {
  margin-left: auto;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgb(240 180 41 / 12%);
  color: #f0b429;
  font-style: normal;
  font-size: 10.5px;
  white-space: nowrap;
}

/* ── 中间舞台 ─────────────────────────────────────────────────── */
.stage {
  grid-area: stage;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.stream {
  flex: 1;
  min-height: 0;
  padding: 20px 22px 8px;
  overflow-y: auto;
}

.intro {
  max-width: 620px;
  margin: 6vh auto 0;
  text-align: center;
}

.intro h2 {
  font-size: 20px;
  font-weight: 600;
}

.intro > p {
  margin-top: 10px;
  font-size: 13px;
  line-height: 1.75;
  color: var(--text-muted);
}

.intro-points {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 22px;
  text-align: left;
}

.intro-points div {
  padding: 11px 12px;
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-panel);
  background: var(--bg-panel);
}

.intro-points b {
  display: block;
  margin-bottom: 3px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--accent);
}

.intro-points span {
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--text-muted);
}

.timeline {
  max-width: 760px;
  margin: 0 auto;
  padding-bottom: 8px;
}

.approval-slot {
  list-style: none;
  margin: 10px 0;
}

.conclusion {
  display: flex;
  gap: 10px;
  margin-top: 12px;
  padding: 12px 14px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-panel);
  background: rgb(255 255 255 / 2%);
}

.conclusion-label {
  flex: none;
  font-size: 11px;
  color: var(--text-dim);
  letter-spacing: 0.06em;
}

.conclusion p {
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--text-muted);
}

/* ── 输入区 ───────────────────────────────────────────────────── */
.composer {
  flex: none;
  padding: 10px 22px 16px;
}

/* 外框负责「边框 + 焦点态」，里面的 textarea 是透明的，这样按钮才能和输入框共享一个胶囊 */
.composer-box {
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: 760px;
  margin: 0 auto;
  padding: 8px 8px 8px 14px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-panel);
  background: var(--bg-input);
  transition: border-color 0.18s var(--ease);
}

.composer-box:focus-within {
  border-color: var(--accent);
}

.composer textarea {
  flex: 1 1 auto;
  min-width: 0;
  padding: 3px 0;
  border: 0;
  background: transparent;
  color: var(--text-main);
  font: inherit;
  line-height: 1.6;
  resize: none;
}

.composer textarea:focus {
  outline: none;
}

.composer textarea::placeholder {
  color: var(--text-dim);
}

.composer-send {
  flex: none;
  height: 36px;
  padding: 0 18px;
  border-radius: var(--radius-btn);
}

.composer-hint {
  max-width: 760px;
  margin: 8px auto 0;
  padding-left: 2px;
  font-size: 11.5px;
  color: var(--text-dim);
}

/* ── 窄屏：三条栏竖过来，日志挪到最下面 ───────────────────────── */
@media (max-width: 980px) {
  .app {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    grid-template-areas:
      'top'
      'left'
      'stage'
      'right';
    height: auto;
    min-height: 100vh;
    overflow: visible;
  }

  .rail {
    border-right: 0;
    border-bottom: 1px solid var(--border-soft);
    overflow: visible;
  }

  .rail.right {
    border-left: 0;
    border-top: 1px solid var(--border-soft);
    padding-bottom: 12px;
  }

  .rail.left .rail-block:nth-child(2) {
    display: none;
  }

  .stream {
    min-height: 320px;
    padding: 14px 14px 8px;
  }

  .composer {
    padding: 8px 14px 14px;
  }

  .intro {
    margin-top: 12px;
  }

  .intro-points {
    grid-template-columns: minmax(0, 1fr);
  }
}
/* 手机端顶栏：品牌 + 控件挤不下，就让控件换行，别把字挤成两行 */
@media (max-width: 620px) {
  .topbar {
    flex-wrap: wrap;
    height: auto;
    padding: 8px 12px;
    gap: 8px;
  }

  .brand-text p {
    display: none;
  }

  .controls {
    flex-wrap: wrap;
    gap: 8px;
  }

  .switch span {
    white-space: nowrap;
  }

  .speed button {
    min-width: 34px;
  }

  /* 输入框跟着屏幕底走：手机上滚到哪都能直接发任务 */
  .composer {
    position: sticky;
    bottom: 0;
    background: var(--bg-app);
    border-top: 1px solid var(--border-soft);
  }
}
</style>
