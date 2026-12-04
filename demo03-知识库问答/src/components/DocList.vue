<script setup lang="ts">
/**
 * 左栏：知识库里有哪些文档、每篇解析到哪一步。
 *
 * 这个组件只负责「画」和「抛事件」，不碰运行时——
 * 数据从 props 来，重建索引通过 emit 交给父组件。
 */
import type { DocState } from '../types/kb'

defineProps<{
  docs: DocState[]
  indexing: boolean
}>()

const emit = defineEmits<{ rebuild: [] }>()

/** 状态点 → 文案，只有这四种 */
const STATUS_TEXT: Record<DocState['status'], string> = {
  pending: '排队中',
  indexing: '解析中',
  ready: '已索引',
  failed: '解析失败',
}
</script>

<template>
  <section class="panel">
    <header class="panel-head">
      <h2>知识库</h2>
      <button class="mini" type="button" :disabled="indexing" @click="emit('rebuild')">
        {{ indexing ? '解析中…' : '重建' }}
      </button>
    </header>

    <ul class="doc-list">
      <li v-for="doc in docs" :key="doc.id" class="doc" :class="`is-${doc.status}`">
        <span class="dot" aria-hidden="true" />
        <div class="doc-main">
          <p class="doc-title" :title="doc.title">{{ doc.title }}</p>
          <p class="doc-meta">
            {{ doc.chars }} 字
            <template v-if="doc.status === 'ready'">
              · {{ doc.chunks }} 片 · {{ doc.ms }}ms
            </template>
            <template v-else-if="doc.status === 'failed'">
              · {{ doc.error ?? '失败' }}
            </template>
            <template v-else> · {{ STATUS_TEXT[doc.status] }}</template>
          </p>
        </div>
      </li>
    </ul>

    <p v-if="!docs.length" class="hint">正在准备文档…</p>

    <p class="note">
      这 4 篇是 demo 里写死的本地文档。真实场景是上传 PDF / 网页，
      后端做解析和切分——检索那一套逻辑是一样的。
    </p>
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
  align-items: center;
  justify-content: space-between;
  padding: 0 2px;
}

.panel-head h2 {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--text-muted);
}

.mini {
  height: 24px;
  padding: 0 8px;
  border: 1px solid var(--border-soft);
  border-radius: 8px;
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  cursor: pointer;
  transition: color 0.18s var(--ease), border-color 0.18s var(--ease);
}

.mini:hover:not(:disabled) {
  color: var(--text-main);
  border-color: var(--border-strong);
}

.mini:disabled {
  opacity: 0.5;
  cursor: default;
}

.doc-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.doc {
  display: flex;
  gap: 9px;
  padding: 10px 11px;
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-btn);
  background: var(--bg-panel);
  transition: border-color 0.2s var(--ease), background 0.2s var(--ease);
}

.doc.is-indexing {
  border-color: rgb(91 140 255 / 40%);
  background: rgb(91 140 255 / 6%);
}

.dot {
  width: 7px;
  height: 7px;
  margin-top: 5px;
  border-radius: 50%;
  background: var(--border-strong);
  flex: none;
}

.is-indexing .dot {
  background: var(--accent);
  animation: pulse 1.1s var(--ease) infinite;
}

.is-ready .dot {
  background: var(--ok);
}

.is-failed .dot {
  background: #ff7b72;
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.45;
    transform: scale(0.8);
  }
}

.doc-main {
  min-width: 0;
}

.doc-title {
  font-size: 13px;
  color: var(--text-main);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.doc-meta {
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--text-dim);
  font-variant-numeric: tabular-nums;
}

.hint,
.note {
  font-size: 11.5px;
  line-height: 1.7;
  color: var(--text-dim);
}

.note {
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px dashed var(--border-soft);
}
</style>
