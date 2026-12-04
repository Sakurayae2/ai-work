<script setup lang="ts">
import { computed, ref } from 'vue'
import DiffView from './DiffView.vue'
import type { ApprovalRequest } from '../types/agent'

/**
 * 人工确认卡（human-in-the-loop）。
 *
 * 这是 D2 最核心的一块 UI，也是「智能体能不能交给别人用」的分水岭：
 *   模型可以自己想、自己查、自己算，但只要它要**改文件 / 执行命令**，就必须停下来等人点同意。
 *
 * 三个细节是刻意设计的：
 * 1. 卡片顶部先给「一句话后果」——先让人判断要不要细看，而不是一上来糊一份 diff。
 * 2. diff 折叠区可以展开/收起：大改动默认收起，避免把确认按钮挤到屏幕外。
 * 3. 同意按钮上写的是**具体动作**（写入 1 个文件），不是笼统的「确定」。
 */
const props = defineProps<{ request: ApprovalRequest }>()
const emit = defineEmits<{ (e: 'resolve', approved: boolean): void }>()

const open = ref(true)

const fileCount = computed(() => props.request.patches.length)
const totalAdded = computed(() => props.request.patches.reduce((n, p) => n + p.added, 0))
const totalRemoved = computed(() => props.request.patches.reduce((n, p) => n + p.removed, 0))

const riskText = computed(() =>
  props.request.risk === 'exec' ? '将执行一条命令' : `将写入 ${fileCount.value} 个文件`,
)
</script>

<template>
  <section class="approval" role="alertdialog" aria-label="需要你确认">
    <header class="approval-head">
      <span class="approval-dot" />
      <div>
        <h3>需要你确认</h3>
        <p>{{ request.summary }}</p>
      </div>
    </header>

    <div class="approval-risk">
      <span class="risk-tag">{{ request.risk === 'exec' ? '执行' : '写入' }}</span>
      <span>{{ riskText }}</span>
      <span class="risk-diff">
        <i class="add">+{{ totalAdded }}</i>
        <i class="del">−{{ totalRemoved }}</i>
      </span>
      <button class="link" type="button" @click="open = !open">
        {{ open ? '收起改动' : '展开改动' }}
      </button>
    </div>

    <div v-if="open" class="approval-diff">
      <DiffView v-for="p in request.patches" :key="p.path" :patch="p" />
    </div>

    <footer class="approval-foot">
      <p class="approval-hint">不同意也不会中断：这一步会被跳过，后面的步骤照常跑完。</p>
      <div class="approval-actions">
        <button class="btn btn-ghost" type="button" @click="emit('resolve', false)">跳过这步</button>
        <button class="btn btn-primary" type="button" @click="emit('resolve', true)">
          同意{{ request.risk === 'exec' ? '执行' : `写入${fileCount}个文件` }}
        </button>
      </div>
    </footer>
  </section>
</template>

<style scoped>
/* 注意：这里用了 :style 里的 var() 与全局类名混用，scoped 只作用于本组件的 data-v 属性，
   所以 .btn 这类「设计系统类」写在全局样式里（styles/base.css），组件里不重复定义。 */
.approval {
  border: 1px solid rgb(240 180 41 / 34%);
  border-radius: var(--radius-panel);
  background:
    linear-gradient(180deg, rgb(240 180 41 / 6%), transparent 120px),
    var(--bg-panel);
  overflow: hidden;
}

.approval-head {
  display: flex;
  gap: 10px;
  padding: 14px 16px 0;
}

.approval-dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin-top: 7px;
  border-radius: 50%;
  background: #f0b429;
  box-shadow: 0 0 0 4px rgb(240 180 41 / 14%);
  animation: pulse 1.8s var(--ease) infinite;
}

.approval-head h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: #f6c65b;
}

.approval-head p {
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-muted);
}

.approval-risk {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px 0;
  font-size: 12.5px;
  color: var(--text-muted);
}

.risk-tag {
  padding: 1px 7px;
  border-radius: 5px;
  background: rgb(240 180 41 / 14%);
  color: #f6c65b;
  font-size: 11px;
}

.risk-diff {
  display: flex;
  gap: 6px;
  margin-left: auto;
  font-family: var(--font-mono, ui-monospace, monospace);
  font-style: normal;
}

.risk-diff .add {
  color: var(--ok);
  font-style: normal;
}
.risk-diff .del {
  color: #f3606a;
  font-style: normal;
}

.link {
  border: 0;
  padding: 0;
  background: none;
  color: var(--accent);
  font-size: 12.5px;
  cursor: pointer;
}

.link:hover {
  text-decoration: underline;
}

.approval-diff {
  display: grid;
  gap: 8px;
  padding: 12px 16px 0;
  max-height: 46vh;
  overflow: auto;
}

.approval-foot {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 16px;
  margin-top: 12px;
  border-top: 1px solid var(--border-soft);
  background: rgb(0 0 0 / 14%);
}

.approval-hint {
  margin: 0;
  flex: 1;
  font-size: 12px;
  color: var(--text-dim);
}

.approval-actions {
  display: flex;
  gap: 8px;
}

@keyframes pulse {
  0%,
  100% {
    box-shadow: 0 0 0 3px rgb(240 180 41 / 12%);
  }
  50% {
    box-shadow: 0 0 0 6px rgb(240 180 41 / 6%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .approval-dot {
    animation: none;
  }
}

@media (max-width: 720px) {
  .approval-foot {
    flex-direction: column;
    align-items: stretch;
  }
  .approval-actions {
    justify-content: flex-end;
  }
}
</style>
