<script setup lang="ts">
import { computed } from 'vue'
import type { FilePatch } from '../types/agent'

/**
 * 渲染一个文件的改动。
 *
 * 为什么 diff 要「先算好再渲染」：
 * LCS 是 O(n*m) 的，如果放在模板里算，任何一次父组件重渲染都会重算一遍，
 * 流式输出时一秒能重渲染几十次，很快就卡了。所以 diff.ts 在生成阶段算好，
 * 这里只做字符串拼接和 class 映射。
 */
const props = defineProps<{ patch: FilePatch }>()

/** 行号列宽度跟着最大行号走，避免 9 行和 100 行时列宽不一致 */
const gutter = computed(() => String(Math.max(props.patch.lines.length, 1)).length + 1)

const sign = (kind: FilePatch['lines'][number]['kind']) =>
  kind === 'add' ? '+' : kind === 'del' ? '−' : ' '
</script>

<template>
  <div class="diff">
    <header class="diff-head">
      <span class="diff-path">{{ patch.path }}</span>
      <span class="diff-count">
        <i class="add">+{{ patch.added }}</i>
        <i class="del">−{{ patch.removed }}</i>
      </span>
    </header>

    <div class="diff-body">
      <div
        v-for="(line, i) in patch.lines"
        :key="i"
        class="diff-line"
        :class="`is-${line.kind}`"
      >
        <span class="diff-no" :style="{ width: `${gutter}ch` }">{{ line.oldNo ?? '' }}</span>
        <span class="diff-no" :style="{ width: `${gutter}ch` }">{{ line.newNo ?? '' }}</span>
        <span class="diff-sign">{{ sign(line.kind) }}</span>
        <span class="diff-text">{{ line.text || ' ' }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.diff {
  border: 1px solid var(--border-soft);
  border-radius: 10px;
  overflow: hidden;
  background: var(--bg-input);
}

.diff-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 12px;
  border-bottom: 1px solid var(--border-soft);
  background: var(--bg-panel);
  font-size: 12px;
}

.diff-path {
  font-family: var(--font-mono, ui-monospace, monospace);
  color: var(--text-main);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.diff-count {
  flex: none;
  display: flex;
  gap: 8px;
  font-family: var(--font-mono, ui-monospace, monospace);
  font-style: normal;
}

.diff-count .add {
  color: var(--ok);
  font-style: normal;
}
.diff-count .del {
  color: #f3606a;
  font-style: normal;
}

.diff-body {
  max-height: 260px;
  overflow: auto;
  padding: 6px 0;
}

.diff-line {
  display: flex;
  align-items: baseline;
  gap: 0;
  padding: 0 12px;
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 12px;
  line-height: 1.7;
  white-space: pre;
}

.diff-no {
  flex: none;
  text-align: right;
  padding-right: 8px;
  color: var(--text-dim);
  opacity: 0.55;
  user-select: none;
  font-variant-numeric: tabular-nums;
}

.diff-sign {
  flex: none;
  width: 14px;
  color: var(--text-dim);
  user-select: none;
}

.diff-text {
  color: var(--text-muted);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

/* 新增 / 删除只上很淡的底色：深色界面里大色块会糊成一片 */
.diff-line.is-add {
  background: rgb(126 226 168 / 7%);
}
.diff-line.is-add .diff-sign,
.diff-line.is-add .diff-text {
  color: #9fe6bc;
}

.diff-line.is-del {
  background: rgb(243 96 106 / 7%);
}
.diff-line.is-del .diff-sign,
.diff-line.is-del .diff-text {
  color: #f59aa1;
  text-decoration: line-through;
  text-decoration-color: rgb(245 154 161 / 45%);
}
</style>
