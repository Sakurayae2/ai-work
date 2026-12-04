<script setup lang="ts">
import { computed } from 'vue'
import type { RunPhase, RunStats } from '../types/agent'

/**
 * 运行统计条。
 *
 * 为什么这六个数字值得占一块地方：
 * 智能体的成本和质量都体现在这里 —— 计划了几步、实际跑完几步、
 * 调了几次工具、重试几次、花了多久、大概多少 token。
 * 没有这块，用户只能看到「转圈」，出了问题也说不清卡在哪。
 */
const props = defineProps<{ stats: RunStats; phase: RunPhase }>()

const items = computed(() => [
  { key: 'planned', label: '计划步骤', value: props.stats.planned },
  { key: 'finished', label: '已完成', value: props.stats.finished },
  { key: 'toolCalls', label: '工具调用', value: props.stats.toolCalls },
  { key: 'retries', label: '重试', value: props.stats.retries },
  { key: 'elapsed', label: '耗时', value: formatMs(props.stats.elapsedMs) },
  { key: 'tokens', label: '约 token', value: props.stats.tokens },
])

/** 秒表：小于 1 秒显示毫秒，超过 1 分钟显示 m s */
function formatMs(ms: number) {
  if (!ms) return '—'
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60000)}m${Math.round((ms % 60000) / 1000)}s`
}

const phaseText = computed(
  () =>
    ({
      idle: '未开始',
      planning: '拆解任务中',
      executing: '执行中',
      awaiting_approval: '等待确认',
      done: '已完成',
      error: '出错',
      aborted: '已停止',
    })[props.phase],
)
</script>

<template>
  <div class="stats">
    <div class="stats-phase" :class="`is-${phase}`">
      <span class="dot" />
      {{ phaseText }}
    </div>
    <dl class="stats-grid">
      <div v-for="it in items" :key="it.key">
        <dt>{{ it.label }}</dt>
        <dd>{{ it.value }}</dd>
      </div>
    </dl>
  </div>
</template>

<style scoped>
.stats {
  padding: 10px 12px 12px;
  border-top: 1px solid var(--border-soft);
}

.stats-phase {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 10px;
  font-size: 12px;
  color: var(--text-muted);
}

.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-dim);
}

.is-planning .dot,
.is-executing .dot {
  background: var(--accent);
  animation: breathe 1.4s var(--ease) infinite;
}
.is-awaiting_approval .dot {
  background: #f0b429;
  animation: breathe 1.4s var(--ease) infinite;
}
.is-done .dot {
  background: var(--ok);
}
.is-error .dot {
  background: #f3606a;
}
.is-aborted .dot {
  background: var(--text-dim);
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px 6px;
  margin: 0;
}

.stats-grid dt {
  font-size: 11px;
  color: var(--text-dim);
}

.stats-grid dd {
  margin: 2px 0 0;
  font-size: 13px;
  color: var(--text-main);
  font-variant-numeric: tabular-nums;
}

@keyframes breathe {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dot {
    animation: none !important;
  }
}
</style>
