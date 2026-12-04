<script setup lang="ts">
/**
 * 右栏底部：这次问答的「成本」。
 *
 * 6 个数字，都有明确出处（见 core/kb-machine.ts 的 library:indexed / query:retrieve / answer:done）。
 * 演示时它比解释更直观：切片 31、词条 700+，检索 0.4ms——面试官一眼就知道这是真算的。
 */
import type { KbState } from '../types/kb'

defineProps<{ stats: KbState['stats']; phase: KbState['phase'] }>()

const PHASE_TEXT: Record<KbState['phase'], string> = {
  idle: '就绪',
  indexing: '建索引',
  retrieving: '检索中',
  answering: '回答中',
  done: '回答完成',
  refused: '无依据 · 拒答',
}
</script>

<template>
  <section class="stats">
    <p class="phase" :class="`is-${phase}`">
      <span class="dot" aria-hidden="true" />
      {{ PHASE_TEXT[phase] }}
    </p>

    <dl class="grid">
      <div><dt>文档</dt><dd>{{ stats.docs }}</dd></div>
      <div><dt>切片</dt><dd>{{ stats.chunks }}</dd></div>
      <div><dt>词条</dt><dd>{{ stats.terms }}</dd></div>
      <div><dt>命中</dt><dd>{{ stats.hits }}</dd></div>
      <div><dt>检索</dt><dd>{{ stats.retrieveMs }}ms</dd></div>
      <div><dt>答案</dt><dd>{{ stats.answerTokens }} tok</dd></div>
    </dl>
  </section>
</template>

<style scoped>
.stats {
  padding-top: 12px;
  border-top: 1px solid var(--border-soft);
}

.phase {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 11px;
  font-size: 12px;
  color: var(--text-muted);
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ok);
}

.is-indexing .dot,
.is-retrieving .dot,
.is-answering .dot {
  background: var(--accent);
  animation: breathe 1.3s var(--ease) infinite;
}

.is-refused .dot {
  background: #e3b341;
}

@keyframes breathe {
  50% {
    opacity: 0.35;
  }
}

.grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px 8px;
}

dt {
  font-size: 11px;
  color: var(--text-dim);
}

dd {
  margin: 3px 0 0;
  font-size: 14px;
  color: var(--text-main);
  font-variant-numeric: tabular-nums;
}
</style>
