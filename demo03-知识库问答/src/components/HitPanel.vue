<script setup lang="ts">
/**
 * 右栏上半：这次检索到底命中了哪几片、分数多少、命中哪些词。
 *
 * 这块面板是「可解释性」的落点：面试官问「凭什么这么答」，指这里。
 */
import { computed } from 'vue'
import { highlight } from '../core/retriever'
import type { Hit } from '../types/kb'

const props = defineProps<{ hits: Hit[]; retrieveMs: number }>()

/** 用最高分当 100%，画成条；分差太小时看起来都一样长，所以设个下限 12% */
const maxScore = computed(() => (props.hits.length ? props.hits[0].score : 1))

function barWidth(score: number): string {
  return `${Math.max(12, Math.round((score / maxScore.value) * 100))}%`
}

/** 原文里的 markdown 标题记号留着很吵，展示前去掉（只去行首的 ##，不动正文） */
function plain(text: string): string {
  return text.replace(/#{1,6}\s*/g, '')
}
</script>

<template>
  <section class="panel">
    <header class="panel-head">
      <h2>检索证据</h2>
      <span v-if="hits.length" class="ms">BM25 · {{ retrieveMs }}ms</span>
    </header>

    <p v-if="!hits.length" class="empty">
      提一个问题，这里会列出被命中的原文片段，以及它是第几名。
    </p>

    <ul v-else class="hit-list">
      <li v-for="(hit, i) in hits" :key="hit.chunk.id" class="hit">
        <div class="hit-head">
          <span class="rank">{{ i + 1 }}</span>
          <span class="doc" :title="hit.chunk.docTitle">{{ hit.chunk.docTitle }}</span>
          <span class="score">{{ hit.score.toFixed(2) }}</span>
        </div>
        <div class="bar"><i :style="{ width: barWidth(hit.score) }" /></div>
        <p class="text">
          <template v-for="(seg, j) in highlight(plain(hit.chunk.text), hit.matched)" :key="j">
            <mark v-if="seg.hit">{{ seg.text }}</mark>
            <span v-else>{{ seg.text }}</span>
          </template>
        </p>
        <p class="words">
          命中：<code v-for="word in hit.matched.slice(0, 5)" :key="word">{{ word }}</code>
        </p>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
}

.panel-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 0 2px;
}

.panel-head h2 {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--text-muted);
}

.ms {
  font-size: 11px;
  color: var(--text-dim);
  font-variant-numeric: tabular-nums;
}

.empty {
  font-size: 12px;
  line-height: 1.8;
  color: var(--text-dim);
}

.hit-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.hit {
  padding: 10px 11px;
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-btn);
  background: var(--bg-panel);
}

.hit-head {
  display: flex;
  align-items: center;
  gap: 7px;
}

.rank {
  flex: none;
  width: 16px;
  height: 16px;
  border-radius: 4px;
  background: var(--bg-panel-hover);
  color: var(--text-muted);
  font-size: 10.5px;
  line-height: 16px;
  text-align: center;
}

.doc {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  color: var(--text-main);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.score {
  font-size: 11.5px;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}

.bar {
  height: 3px;
  margin: 7px 0 8px;
  border-radius: 2px;
  background: var(--bg-input);
  overflow: hidden;
}

.bar i {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: linear-gradient(90deg, var(--accent), #7aa2ff);
}

.text {
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--text-muted);
  word-break: break-word;
}

.text mark {
  padding: 0 1px;
  border-radius: 2px;
  background: rgb(91 140 255 / 22%);
  color: var(--text-main);
}

.words {
  margin-top: 7px;
  font-size: 11px;
  color: var(--text-dim);
}

.words code {
  margin-right: 4px;
  padding: 0 4px;
  border-radius: 4px;
  background: var(--bg-input);
  color: var(--text-muted);
  font-size: 10.5px;
}
</style>
