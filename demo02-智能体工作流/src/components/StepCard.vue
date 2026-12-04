<script setup lang="ts">
import { computed, ref } from 'vue'
import { STATUS_TEXT, STATUS_TONE, TOOLS } from '../core/tool-registry'
import type { Step } from '../types/agent'
import DiffView from './DiffView.vue'

/**
 * 一个步骤卡片。
 *
 * 组件只负责「怎么显示」，不判断业务：
 * 状态文案、色调、工具名都来自 tool-registry，改一处全站生效。
 * 这类「展示映射集中在注册表」的写法，是让 UI 不随业务膨胀的关键。
 */
const props = defineProps<{
  step: Step
  active: boolean
}>()

const emit = defineEmits<{ (e: 'focus', id: string): void }>()

const tool = computed(() => TOOLS[props.step.tool])
const tone = computed(() => STATUS_TONE[props.step.status])
const statusText = computed(() => STATUS_TEXT[props.step.status])
const isWaiting = computed(() => props.step.status === 'waiting')

/**
 * 长输出默认收起。
 * read_file 返回的是整份文件，一张卡里塞 60 行会把下面几步挤到屏幕外；
 * 想看的人点「展开全部」就行 —— 默认少即是多，需要时再给全量。
 */
const lineCount = computed(() => (props.step.output ? props.step.output.split('\n').length : 0))
const isLong = computed(() => lineCount.value > 10 || (props.step.output?.length ?? 0) > 420)
const expanded = ref(false)

/** 耗时展示：小于 1 秒显示毫秒，避免出现「0.0s」 */
const duration = computed(() => {
  const ms = props.step.durationMs
  if (ms == null) return ''
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`
})
</script>

<template>
  <article
    class="step"
    :class="[`is-${tone}`, { 'is-active': active }]"
    :data-step="step.id"
    @click="emit('focus', step.id)"
  >
    <header class="step-head">
      <span class="step-index">{{ step.index }}</span>

      <div class="step-title">
        <h3>{{ step.title }}</h3>
        <p class="step-tool">
          <i class="tool-icon">{{ tool.icon }}</i>
          {{ tool.label }}
          <span v-if="step.call" class="tool-args">{{ tool.formatArgs(step.call.args) }}</span>
        </p>
      </div>

      <div class="step-meta">
        <span v-if="duration" class="step-duration">{{ duration }}</span>
        <span class="step-status">{{ statusText }}</span>
      </div>
    </header>

    <!-- 思考文本：边生成边追加，所以用 pre-wrap 保留换行 -->
    <p v-if="step.thinking" class="step-thinking">{{ step.thinking }}</p>

    <!-- 工具输出：等宽字体，只给「人看的摘要」，不是所有原始字节 -->
    <template v-if="step.output && !isWaiting">
      <pre class="step-output" :class="{ clipped: isLong && !expanded }">{{ step.output }}</pre>
      <button v-if="isLong" type="button" class="step-more" @click.stop="expanded = !expanded">
        {{ expanded ? '收起' : `展开全部（${lineCount} 行）` }}
      </button>
    </template>

    <p v-if="step.error" class="step-error">{{ step.error }}</p>

    <!--
      注意这里没有 diff：改动内容属于「审批请求」，由 ApprovalCard 统一渲染。
      如果这里也画一遍，同一份 diff 会出现两次，用户不知道该点哪个「同意」。
    -->
  </article>
</template>

<style scoped>
.step {
  position: relative;
  padding: 14px 16px;
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-panel);
  background: var(--bg-panel);
  cursor: default;
  transition:
    border-color 0.2s var(--ease),
    background 0.2s var(--ease),
    transform 0.2s var(--ease);
}

/* 左侧竖条表示状态，不额外占空间 */
.step::before {
  content: '';
  position: absolute;
  left: 0;
  top: 14px;
  bottom: 14px;
  width: 2px;
  border-radius: 2px;
  background: var(--border-strong);
  transition: background 0.25s var(--ease);
}

.step.is-run::before {
  background: var(--accent);
}
.step.is-ok::before {
  background: var(--ok);
}
.step.is-warn::before {
  background: #f0b429;
}
.step.is-bad::before {
  background: #f3606a;
}

.step.is-active {
  background: var(--bg-panel-hover);
  border-color: var(--border-strong);
}

.step.is-run {
  border-color: rgb(91 140 255 / 32%);
}

.step-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.step-index {
  flex: none;
  width: 20px;
  height: 20px;
  margin-top: 1px;
  border-radius: 6px;
  background: var(--bg-input);
  color: var(--text-muted);
  font-size: 11px;
  line-height: 20px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.step-title {
  flex: 1;
  min-width: 0;
}

.step-title h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 500;
  color: var(--text-main);
  line-height: 1.45;
}

.step-tool {
  margin: 4px 0 0;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-dim);
}

.tool-icon {
  font-style: normal;
  color: var(--text-muted);
}

.tool-args {
  max-width: 280px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--bg-input);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11px;
}

.step-meta {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
}

.step-duration {
  color: var(--text-dim);
  font-variant-numeric: tabular-nums;
}

.step-status {
  color: var(--text-muted);
}

.step.is-run .step-status {
  color: var(--accent);
}
.step.is-ok .step-status {
  color: var(--ok);
}
.step.is-warn .step-status {
  color: #f0b429;
}
.step.is-bad .step-status {
  color: #f3606a;
}

.step-thinking {
  margin: 10px 0 0;
  padding-left: 30px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-muted);
  white-space: pre-wrap;
  word-break: break-word;
}

.step-output {
  margin: 10px 0 0 30px;
  padding: 10px 12px;
  max-height: 220px;
  overflow: auto;
  border-radius: 10px;
  background: var(--bg-input);
  border: 1px solid var(--border-soft);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-muted);
  white-space: pre-wrap;
  word-break: break-word;
}

/* 收起态：高度截断 + 底部渐隐，告诉人「下面还有」而不是硬切一刀 */
.step-output.clipped {
  max-height: 170px;
  overflow: hidden;
  mask-image: linear-gradient(#000 72%, transparent);
  -webkit-mask-image: linear-gradient(#000 72%, transparent);
}

.step-more {
  margin-top: 6px;
  padding: 3px 8px;
  border: 1px solid var(--border-soft);
  border-radius: 8px;
  background: transparent;
  color: var(--text-muted);
  font-size: 11.5px;
  cursor: pointer;
  transition: color 0.18s var(--ease), border-color 0.18s var(--ease);
}

.step-more:hover {
  color: var(--text-main);
  border-color: var(--border-strong);
}
.step-error {
  margin: 10px 0 0 30px;
  font-size: 12.5px;
  color: #f3606a;
}

.step-preview {
  margin: 10px 0 0 30px;
}
</style>
