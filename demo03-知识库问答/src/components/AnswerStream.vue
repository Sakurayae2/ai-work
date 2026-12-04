<script setup lang="ts">
/**
 * 中间：答案区。
 *
 * 难点只有一个：答案里的 [1] [2] 要有两种身份——
 * 一是文本（我就要显示这两个字符），二是按钮（点了能跳到出处）。
 * 做法是把字符串按 /\[(\d+)\]/ 切开，命中段渲染成 <button class="cite">，其余当纯文本。
 */
import { computed, nextTick, ref, watch } from 'vue'
import type { Citation, KbState } from '../types/kb'

const props = defineProps<{
  answer: string
  citations: Citation[]
  phase: KbState['phase']
  question: string
}>()

/** 被切出来的片段：文本 or 角标 */
type Piece = { kind: 'text'; text: string } | { kind: 'cite'; no: number }

const pieces = computed<Piece[]>(() => {
  const out: Piece[] = []
  const source = props.answer
  const re = /\[(\d+)\]/g
  let cursor = 0
  let match: RegExpExecArray | null

  while ((match = re.exec(source))) {
    if (match.index > cursor) out.push({ kind: 'text', text: source.slice(cursor, match.index) })
    out.push({ kind: 'cite', no: Number(match[1]) })
    cursor = match.index + match[0].length
  }
  if (cursor < source.length) out.push({ kind: 'text', text: source.slice(cursor) })
  return out
})

/** 引用卡片里被点中的那一条，用来做高亮 */
const activeNo = ref(0)

const cardRefs = ref<HTMLElement[]>([])

/** 点角标：记住是第几条，并把它滚进视野 */
async function jumpTo(no: number): Promise<void> {
  activeNo.value = no
  await nextTick()
  const index = props.citations.findIndex((item) => item.index === no)
  const el = cardRefs.value[index]
  el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}

/** 新一轮答案开始，清掉上一次的高亮 */
watch(
  () => props.question,
  () => {
    activeNo.value = 0
  },
)
</script>

<template>
  <section class="answer" aria-live="polite">
    <p v-if="question" class="q">
      <span class="q-mark">问</span>
      {{ question }}
    </p>

    <p class="text">
      <template v-for="(piece, i) in pieces" :key="i">
        <span v-if="piece.kind === 'text'">{{ piece.text }}</span>
        <button
          v-else
          class="cite"
          type="button"
          :class="{ 'is-active': activeNo === piece.no }"
          :title="`第 ${piece.no} 条出处`"
          @click="jumpTo(piece.no)"
        >
          {{ piece.no }}
        </button>
      </template>
      <span v-if="phase === 'answering'" class="caret" aria-hidden="true" />
    </p>

    <div v-if="citations.length" class="sources">
      <p class="sources-title">出处 · {{ citations.length }} 条</p>
      <ol class="source-list">
        <li
          v-for="(item, i) in citations"
          :key="item.chunkId + item.index"
          :ref="(el) => { if (el) cardRefs[i] = el as HTMLElement }"
          class="source"
          :class="{ 'is-active': activeNo === item.index }"
        >
          <span class="source-no">{{ item.index }}</span>
          <div class="source-main">
            <p class="source-doc">{{ item.docTitle }}</p>
            <p class="source-quote">「{{ item.quote }}」</p>
          </div>
        </li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
.answer {
  width: 100%;
  max-width: var(--max-read);
  margin: 0 auto;
  padding: 4px 0 8px;
}

.q {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin-bottom: 18px;
  font-size: 15px;
  color: var(--text-main);
}

.q-mark {
  flex: none;
  margin-top: 1px;
  padding: 1px 6px;
  border-radius: 6px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 11px;
  line-height: 1.6;
}

.text {
  font-size: 14.5px;
  line-height: 1.95;
  color: var(--text-main);
  white-space: pre-wrap;
  word-break: break-word;
}

/* 角标：是个按钮，但看起来像上标数字 */
.cite {
  display: inline;
  margin: 0 1px;
  padding: 0 3px;
  border: none;
  border-radius: 4px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 11px;
  vertical-align: super;
  line-height: 1;
  cursor: pointer;
  transition: background 0.16s var(--ease), color 0.16s var(--ease);
}

.cite:hover,
.cite.is-active {
  background: var(--accent);
  color: #fff;
}

.caret {
  display: inline-block;
  width: 6px;
  height: 15px;
  margin-left: 2px;
  border-radius: 1px;
  background: var(--accent);
  vertical-align: -2px;
  animation: blink 1s steps(1) infinite;
}

@keyframes blink {
  50% {
    opacity: 0;
  }
}

.sources {
  margin-top: 20px;
  padding-top: 14px;
  border-top: 1px dashed var(--border-soft);
}

.sources-title {
  margin-bottom: 10px;
  font-size: 11.5px;
  letter-spacing: 0.04em;
  color: var(--text-dim);
}

.source-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.source {
  display: flex;
  gap: 9px;
  padding: 9px 11px;
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-btn);
  background: var(--bg-panel);
  transition: border-color 0.2s var(--ease), background 0.2s var(--ease);
}

.source.is-active {
  border-color: rgb(91 140 255 / 45%);
  background: rgb(91 140 255 / 7%);
}

.source-no {
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 5px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 11px;
  line-height: 18px;
  text-align: center;
}

.source-main {
  min-width: 0;
}

.source-doc {
  font-size: 12px;
  color: var(--text-muted);
}

.source-quote {
  margin-top: 3px;
  font-size: 13px;
  line-height: 1.75;
  color: var(--text-main);
}
</style>
