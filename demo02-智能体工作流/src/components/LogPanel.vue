<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import type { LogEntry } from '../types/agent'

/**
 * 运行日志。
 *
 * 这一块对应招聘 JD 里「可观测」那一类要求：用户/排障的人需要知道
 * 「这一刻发生了什么、为什么停在这」。
 *
 * 自动滚底要注意分寸：如果用户手动往上翻看历史，就不要再强行拉到底，
 * 否则他会一直被打断。这里用「是否贴底」来判断（和 D1 的聊天滚动同一个思路）。
 */
const props = defineProps<{ logs: LogEntry[]; startedAt: number }>()

const box = ref<HTMLElement | null>(null)
const pinned = ref(true)

function onScroll() {
  const el = box.value
  if (!el) return
  pinned.value = el.scrollHeight - el.scrollTop - el.clientHeight < 24
}

watch(
  () => props.logs.length,
  async () => {
    if (!pinned.value) return
    await nextTick()
    const el = box.value
    if (el) el.scrollTop = el.scrollHeight
  },
)

/** 相对时间比绝对时间戳有用得多：一眼能看出「第几秒调的工具」 */
function rel(at: number) {
  const s = Math.max(0, (at - props.startedAt) / 1000)
  return `+${s.toFixed(1)}s`
}
</script>

<template>
  <div ref="box" class="log" @scroll="onScroll">
    <p v-if="logs.length === 0" class="log-empty">还没有事件。跑一次任务，这里会实时记下每一步。</p>
    <div v-for="l in logs" :key="l.id" class="log-row" :class="[`is-${l.level}`, `kind-${l.kind}`]">
      <span class="log-at">{{ rel(l.at) }}</span>
      <span class="log-kind">{{ l.kind }}</span>
      <span class="log-text">{{ l.text }}</span>
    </div>
  </div>
</template>

<style scoped>
.log {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 8px 10px;
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11.5px;
  line-height: 1.75;
}

.log-empty {
  margin: 8px 4px;
  font-family: var(--font-sans, system-ui, sans-serif);
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-dim);
}

.log-row {
  display: grid;
  grid-template-columns: 46px 46px 1fr;
  gap: 6px;
  padding: 1px 0;
  color: var(--text-muted);
}

.log-at {
  color: var(--text-dim);
  opacity: 0.7;
  font-variant-numeric: tabular-nums;
}

.log-kind {
  color: var(--text-dim);
  opacity: 0.8;
}

.log-text {
  overflow-wrap: anywhere;
}

/* 分类上色：只给「分类列」上色，正文保持可读的灰 */
.kind-tool .log-kind {
  color: var(--accent);
}
.kind-approval .log-kind {
  color: #f6c65b;
}
.kind-plan .log-kind {
  color: var(--ok);
}
.kind-error .log-kind {
  color: #f3606a;
}

.log-row.is-error .log-text {
  color: #f59aa1;
}
.log-row.is-warn .log-text {
  color: #e8c37d;
}
</style>
