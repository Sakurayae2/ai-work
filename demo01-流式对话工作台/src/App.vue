<template>
  <div class="page-container">
    <div class="left-history">
      <div class="add-btn" @click="handleNewChat">+新建对话</div>
      <div class="history-list">
        <!-- 按天分组的真实会话列表：点一下就切会话，各自的消息互不污染 -->
        <div v-for="group in groupedSessions" :key="group.date" class="history-item">
          <div class="history-date">{{ group.date }}</div>
          <div v-for="item in group.items" :key="item.id" class="history-title"
            :class="{ active: item.isCurrent }" :title="item.title" @click="handleSwitch(item.id)">
            <span class="history-text">{{ item.title }}</span>
            <!-- 删除：第一下只变「确认?」，第二下才真删（3 秒内不点就恢复）。
                 比 window.confirm 好用——不阻塞、能看清是哪一条，也不打断演示节奏 -->
            <button class="del-btn" :class="{ confirm: pendingDeleteId === item.id }"
              :title="pendingDeleteId === item.id ? '再点一次确认删除' : '删除该对话'" @click.stop="handleDelete(item.id)">
              {{ pendingDeleteId === item.id ? '确认?' : '✕' }}
            </button>
          </div>
        </div>
      </div>
      <!-- 说清「数据在哪」：这是纯前端 Demo，别让人误以为存在云端 -->
      <div class="side-footer">
        <div class="side-footer-sub">纯前端demo，数据存在本机IndexedDB</div>
      </div>
    </div>
    <div class="right-content">
      <div class="content-title">
        <div class="title">流式对话演示</div>
        <!-- 角标是可点的：点开配置面板，切换「mock / 直连 DeepSeek / 本地代理」。
             角标文字如实反映当前数据源 —— 面试官一眼能看出这一屏是不是真的在联网 -->
        <button class="mode" :class="{ 'is-live': providerMode !== 'mock', 'is-warn': !!providerProblem }"
          :title="providerReason" @click="openProviderDialog">
          <span class="mode-dot"></span>
          {{ modeLabel }}
        </button>
      </div>
      <div class="message-box">
        <div class="message-list" ref="listRef" role="log" aria-live="polite" aria-label="对话记录"
          @scroll.passive="auto.onScroll">
          <div class="empty-container" v-if="isEmpty">
            <div class="empty-title">
              💬 有什么可以帮忙的？
            </div>
            <!-- <div class="empty-sub">零配置可玩 · 真流式 SSE · Markdown 渲染 · 多会话 · 刷新不丢</div> -->
            <div class="suggestions">
              <div class="suggestion-item" v-for="item in suggestions" :key="item.id"
                @click="handleClickSuggestions(item.text)">
                {{ item.text }}
              </div>
            </div>
          </div>
          <!-- 虚拟列表：只渲染视口附近十几条，其余用一个「假总高」撑出滚动条 -->
          <div class="messages" v-else :style="{ height: totalSize + 'px' }">
            <div v-for="win in windowItems" :key="win.key" class="message-item" :data-index="win.index"
              :ref="measureElement" :style="{ transform: `translateY(${win.start}px)` }">
              <div v-if="win.message.role === 'user'" class="isUser">
                <div class="message-content" :class="{ editing: editingId === win.message.id }">
                  <!-- 编辑态：原气泡就地变成多行输入 + 取消/保存 -->
                  <template v-if="editingId === win.message.id">
                    <textarea ref="editRef" v-model="editingText" class="edit-input" rows="3"
                      placeholder="改完点「保存并重发」，后面的回答会重新生成"></textarea>
                    <div class="edit-actions">
                      <span class="edit-hint">重发会丢弃这条之后的回答</span>
                      <button class="edit-btn ghost" @click="cancelEdit">取消</button>
                      <button class="edit-btn primary" :disabled="!editingText.trim() || isStreaming"
                        @click="submitEdit">
                        保存并重发
                      </button>
                    </div>
                  </template>
                  <template v-else>
                    <span class="user-text">{{ win.message.content }}</span>
                    <!-- 悬停才出现的编辑入口：不占地方，也不抢视线 -->
                    <button class="msg-edit-btn" :disabled="isStreaming" title="编辑后重新发送"
                      @click="startEdit(win.message)">
                      ✎ 编辑
                    </button>
                  </template>
                </div>
              </div>
              <div v-else class="isAi">
                <div class="message-content">
                  <!-- pending：还没收到第一个字，先给个「思考中」，别让界面像卡死。
                       推理型模型会先想很久（reasoning_content），这里顺带显示思考字数，
                       否则用户会以为连不上。 -->
                  <span v-if="win.message.status === 'pending'" class="stream-status">
                    <span class="thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span>正在思考…
                    <span v-if="win.message.meta?.thinkingChars" class="think-count">
                      · 已思考 {{ win.message.meta.thinkingChars }} 字
                    </span>
                  </span>
                  <!-- 正文：先 markdown-it 渲染、再 DOMPurify 消毒，最后才 v-html。
                       这是全项目唯一允许 v-html 的地方，渲染器在 core/markdown.ts -->
                  <div v-else class="markdown-body" v-html="renderBody(win.message)"></div>
                  <!-- streaming：光标闪烁，肉眼确认「还在流」 -->
                  <span v-if="win.message.status === 'streaming'" class="caret"></span>
                  <!-- aborted / error：明确告诉用户发生了什么，而不是静默停住 -->
                  <span v-if="win.message.status === 'aborted'" class="stream-status">已停止</span>
                  <span v-if="win.message.status === 'error'" class="stream-status error">
                    出错了{{ win.message.error ? '：' + win.message.error : '' }}
                  </span>
                  <!-- 只在「最后一条 + 可重试」时出现：历史里的旧错误不该还能点 -->
                  <button v-if="win.message.id === retryId" class="retry-btn" @click="handleRetry">
                    ↻ 重试
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
        <!-- 用户往上翻历史时右下角留一条「回到最新」的出口，而不是硬把他拽回来 -->
        <button v-if="!atBottom && !isEmpty" class="scroll-bottom-btn" @click="auto.scrollToBottom('smooth')">
          ↓ 回到最新
        </button>
        <div class="send-container">
          <input v-model="inputText" ref="inputRef" @keydown.enter="onEnter" type="text" class="send-input"
            placeholder="发送消息...">
          <!-- 同一个按钮两种身份：空闲时是「发送」，流式时变成「停止」 -->
          <button class="send-btn" :class="{ 'is-stop': isStreaming }" :title="isStreaming ? '停止生成' : '发送'"
            @click="isStreaming ? store.stop() : submit()">
            {{ isStreaming ? '⏹' : '⬆' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 数据源面板：OpenAI 兼容的地址 + Key 都在这里配，切完立刻生效 -->
    <ProviderDialog :open="providerDialogOpen" :config="providerConfig" @close="providerDialogOpen = false"
      @save="handleSaveProvider" @reset="handleResetProvider" />
  </div>
</template>
<script setup lang="ts">
/**
 * 装配层：只干两件事——把 UI 事件转给 store，把 store 的状态摆到模板上。
 * 真正的业务（发请求、状态机、防串台、按帧刷新）全在
 * stores/chat.ts 和 composables/useChatStream.ts 里，这个文件不应该长出逻辑。
 */
import { ref, computed, onMounted, nextTick, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useChatStore } from './stores/chat'
import { useAutoScroll } from './composables/useAutoScroll'
import { useVirtualMessages } from './composables/useVirtualMessages'
import { useMarkdown } from './composables/useMarkdown'
import ProviderDialog from './components/ProviderDialog.vue'
import type { Message } from './types/chat'

const store = useChatStore()
// 必须用 storeToRefs：直接解构 store 会把值「拷」出来，之后流式更新就再也进不了视图
const {
  messages,
  isEmpty,
  isStreaming,
  groupedSessions,
  retryId,
  providerConfig,
  providerMode,
  providerReason,
  providerProblem,
} = storeToRefs(store)

/** 角标上的文字：一眼能看出这一屏是不是真的在联网 */
const modeLabel = computed(() => {
  if (providerProblem.value) return '未配置 · mock'
  if (providerMode.value === 'direct') return 'DeepSeek 直连'
  if (providerMode.value === 'proxy') return '本地代理'
  return 'mock 模式'
})

const providerDialogOpen = ref(false)

function openProviderDialog(): void {
  // 打开面板时如果正在生成，先停一下：用户来改数据源了，继续吐也没意义
  if (isStreaming.value) store.stop()
  providerDialogOpen.value = true
}

/**
 * 保存配置只做一件事：把表单交给 store。
 * 「解析 → 换 provider → 决定要不要落盘」都在 store.applyProviderConfig 里，
 * 这样弹框关掉、页面重开，行为都一样。
 */
function handleSaveProvider(next: Parameters<typeof store.applyProviderConfig>[0]): void {
  store.applyProviderConfig(next)
}

function handleResetProvider(): void {
  store.resetProviderConfig()
}

const suggestions = ref([
  {
    id: 1,
    text: '帮我写一首关于春天的诗'
  },
  {
    id: 2,
    text: '帮我介绍一下武汉'
  },
  {
    id: 3,
    text: '帮我写一段关于旅行的故事'
  },
  {
    id: 4,
    text: '帮我写一段代码'
  }
])

const inputText = ref('')
const inputRef = ref<HTMLInputElement | null>(null)
// 滚动容器，用来做流式时的「贴底」
const listRef = ref<HTMLElement | null>(null)
// 虚拟列表：只渲染视口附近十几条。5000 条时 DOM 从 15000 个降到几十个
const { windowItems, totalSize, measureElement } = useVirtualMessages(listRef, messages)
// 智能贴底：贴着就跟着滚，用户翻历史就停手（逻辑全在 composable 里，App 只管接线）
const auto = useAutoScroll(listRef)
const { atBottom } = auto

// Markdown 渲染器（带缓存）：一条消息的 HTML 只算一次，历史消息不会跟着每帧重算
const markdown = useMarkdown()

/**
 * 把 assistant 消息渲染成安全 HTML。
 * 用户消息不走 Markdown：纯文本 + pre-wrap 更安全，也不会把用户打的 `#`、`**` 当成标题。
 */
function renderBody(item: Message): string {
  return markdown.render(item.id, item.content, item.status === 'streaming')
}

function submit(): void {
  const text = inputText.value
  if (!text.trim() || isStreaming.value) return
  inputText.value = '' // 先清空输入框，发送失败也不该把用户的话留在框里让人再打一遍
  void store.send(text)
}

function onEnter(e: KeyboardEvent): void {
  // 中文输入法选词时按 Enter 也会触发 keydown（此时 isComposing === true）。
  // 不放过这一下，打「武汉」按回车选字就会把半截话直接发出去。
  if (e.isComposing) return
  e.preventDefault()
  submit()
}

function handleClickSuggestions(text: string): void {
  if (isStreaming.value) return
  void store.send(text)
}

function handleNewChat(): void {
  store.newChat()
  inputRef.value?.focus()
}

function handleSwitch(id: string): void {
  store.switchSession(id)
  inputRef.value?.focus()
}

function handleRetry(): void {
  // 不 await：按钮点完立刻回到「思考中」，由 store 推着界面走
  void store.retry()
}

// ---------- 删除会话（两下确认） ----------
/** 正处于「确认?」状态的会话 id；空 = 没有待确认的删除 */
const pendingDeleteId = ref('')
let deleteTimer: ReturnType<typeof setTimeout> | null = null

function handleDelete(id: string): void {
  if (pendingDeleteId.value !== id) {
    // 第一下：只进入确认态，3 秒内不动就自动撤销（避免误触后又忘了）
    pendingDeleteId.value = id
    if (deleteTimer !== null) clearTimeout(deleteTimer)
    deleteTimer = setTimeout(() => {
      pendingDeleteId.value = ''
      deleteTimer = null
    }, 3000)
    return
  }
  if (deleteTimer !== null) {
    clearTimeout(deleteTimer)
    deleteTimer = null
  }
  pendingDeleteId.value = ''
  if (editingId.value && editingId.value === id) cancelEdit()
  store.removeSession(id)
  inputRef.value?.focus()
}

// ---------- 编辑重发 ----------
/** 正在编辑的消息 id；空 = 没有在编辑 */
const editingId = ref('')
const editingText = ref('')
const editRef = ref<HTMLTextAreaElement | null>(null)

function startEdit(item: Message): void {
  if (isStreaming.value) return
  editingId.value = item.id
  editingText.value = item.content
  // 等 DOM 换成 textarea 之后再聚焦，并把光标放到末尾（接着改，而不是重新打）
  void nextTick(() => {
    const el = document.querySelector<HTMLTextAreaElement>('.edit-input')
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  })
}

function cancelEdit(): void {
  editingId.value = ''
  editingText.value = ''
}

function submitEdit(): void {
  const id = editingId.value
  const text = editingText.value
  if (!id || !text.trim() || isStreaming.value) return
  cancelEdit()
  // 不 await：和发送一样，先把界面推成「思考中」，剩下的交给 store
  void store.editAndResend(id, text)
}

// 虚拟列表的总高度是「边量边长」的：最后一条在流式变高时，totalSize 会一点点往上修。
// 这个 watch 就是贴底的真正驱动——不能只靠 ResizeObserver，它的回调晚于样式生效，
// 流式时按帧变化就会越滚越落在后面（实测一秒钟能落后 600px）。
watch(totalSize, async () => {
  await nextTick()
  auto.follow()
})

// 流式时必须贴底，否则新字在下面生成，用户眼里还是上面那几行，像卡住了。
// 但「贴底」是有条件的：用户正往上翻历史时不许抢滚动条（判断在 useAutoScroll 里）。
watch(
  () => [messages.value.length, messages.value[messages.value.length - 1]?.content.length],
  async () => {
    await nextTick()
    auto.bind() // 空状态和消息列表是两个 DOM，换过来之后要重新观察内容层
    auto.follow()
  }
)

// 切会话时整批消息被换掉，也要贴底（否则停在上一段对话的中间，看着像丢了消息）
watch(
  () => store.currentId,
  async () => {
    await nextTick()
    auto.bind()
    auto.follow()
  }
)

onMounted(() => inputRef.value?.focus())

/**
 * 埋点：URL 加 ?metrics=1，每轮结束时在控制台打一张表。
 * 三个指标是面试最常被问的：TTFT（首字延迟）、生成速率、中断率。
 * 不上报、不引第三方 —— 先能量化，再谈优化。
 */
interface MetricRow {
  轮次: number
  状态: string
  首字ms: number
  总耗时ms: number
  字数: number
  速率字每秒: number
}

const metricsOn = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('metrics')
const metricRows: MetricRow[] = []

watch(isStreaming, (now, before) => {
  if (now || !before) return
  const ai = [...messages.value].reverse().find((item) => item.role === 'assistant')
  if (!ai) return

  const ttft = ai.meta?.ttft ?? 0
  const duration = ai.meta?.duration ?? 0
  const chars = ai.content.length
  metricRows.push({
    轮次: metricRows.length + 1,
    状态: ai.status,
    首字ms: Math.round(ttft),
    总耗时ms: Math.round(duration),
    字数: chars,
    速率字每秒: duration > 0 ? Math.round((chars / duration) * 1000) : 0,
  })
  if (metricsOn) console.table(metricRows)
})

// 开发期调试钩子：滚动的状态在 composable 闭包里，控制台里看不见，
// 但调「为什么没贴底」时必须能一眼看到 stick/atBottom。只在 dev 存在，生产包会被 tree-shake 掉。
if (import.meta.env.DEV) {
  ;(window as unknown as Record<string, unknown>).__scrollDebug = { auto, totalSize, messages, listRef }
}
</script>

<style scoped>
/* ────────────────────────────────────────────────────────────────
   主题变量不在这里 —— 统一放在仓库根的 `shared/tokens.css`，
   由 src/main.ts 引入，作品集首页引的是同一份文件。
   要改配色/圆角/字体请改那一处，别在组件里另起变量。
   ──────────────────────────────────────────────────────────────── */
.page-container {
  display: flex;
  width: 100vw;
  height: 100vh;
  /* 移动端地址栏收起/弹出会让 100vh 跳一下，用 dvh 兜底（不支持就忽略这行） */
  height: 100dvh;
  color: var(--text-main);
  overflow: hidden;
  background: var(--bg-app);
  font-feature-settings: 'tnum';
}

/* ───────────────────────── 左侧：会话历史 ───────────────────────── */
.left-history {
  width: 272px;
  flex-shrink: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px 12px 12px;
  background: var(--bg-sidebar);
  border-right: 1px solid var(--border-soft);
}

.add-btn {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 42px;
  margin-bottom: 14px;
  flex-shrink: 0;
  border: 1px solid var(--border-strong);
  border-radius: 12px;
  background: linear-gradient(180deg, #24262c, #1c1e23);
  color: var(--text-main);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.2s var(--ease), border-color 0.2s var(--ease), transform 0.12s var(--ease);
}

.add-btn:hover {
  background: linear-gradient(180deg, #2c2f36, #23262c);
  border-color: #414652;
}

.add-btn:active {
  transform: scale(0.985);
}

.history-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  /* 每个分组之间留白；组内每条之间靠 .history-title 的 margin-bottom 拉开，
     这样鼠标划过时高亮块之间才有「间隔」，不会连成一整片 */
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 2px 2px 8px;
  scrollbar-width: thin;
  scrollbar-color: #2c3038 transparent;
}

.history-list::-webkit-scrollbar {
  width: 6px;
}

.history-list::-webkit-scrollbar-thumb {
  background-color: #2c3038;
  border-radius: 999px;
}

.history-list::-webkit-scrollbar-thumb:hover {
  background-color: #3c414b;
}

.history-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* 日期小标题：吸顶 + 毛玻璃，滚很长的历史也知道自己在哪一天 */
.history-date {
  position: sticky;
  top: -2px;
  z-index: 1;
  padding: 6px 8px 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--text-dim);
  background: linear-gradient(180deg, var(--bg-sidebar) 70%, transparent);
}

.history-title {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 12px 10px 14px;
  margin-bottom: 4px;
  border-radius: 10px;
  font-size: 14px;
  line-height: 1.35;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  cursor: pointer;
  transition: background-color 0.18s var(--ease), color 0.18s var(--ease), transform 0.18s var(--ease);
}

/* 会省略号的是这段文字，不是整条——否则删除按钮的位置会被长标题挤跑 */
.history-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 删除按钮：平时藏起来，鼠标停在那一行才出现。
   这样列表看起来干净，又不会误触 */
.del-btn {
  flex: none;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text-dim);
  font-size: 12px;
  line-height: 20px;
  text-align: center;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.16s var(--ease), background-color 0.16s var(--ease), color 0.16s var(--ease);
}

.history-title:hover .del-btn,
.history-title.active .del-btn,
.del-btn.confirm {
  opacity: 1;
}

.del-btn:hover {
  background: rgb(255 107 107 / 16%);
  color: #ff8f8f;
}

/* 确认态：文字变成「确认?」，红底更醒目 */
.del-btn.confirm {
  width: auto;
  padding: 0 3px;
  background: rgb(255 107 107 / 18%);
  color: #ff8f8f;
  font-size: 11px;
}

.history-title:hover {
  background-color: var(--bg-panel-hover);
  color: var(--text-main);
  transform: translateX(2px);
}

.history-title:active {
  background-color: #2b2f37;
}

/* 当前会话：蓝色底 + 左侧高亮条，和 hover 的灰色块区分得开 */
.history-title.active {
  background: linear-gradient(90deg, rgb(91 140 255 / 18%), rgb(91 140 255 / 6%));
  color: #fff;
  font-weight: 500;
}

.history-title.active::before {
  content: '';
  position: absolute;
  left: 5px;
  top: 50%;
  width: 3px;
  height: 18px;
  border-radius: 2px;
  background: var(--accent);
  transform: translateY(-50%);
}

/* 侧栏底部：一句话说清数据在哪，避免让人以为这是有后端的云应用 */
.side-footer {
  flex-shrink: 0;
  padding: 12px 10px 6px;
  border-top: 1px solid var(--border-soft);
}

.side-footer-title {
  font-size: 12px;
  color: var(--text-muted);
}

.side-footer-sub {
  margin-top: 3px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--text-dim);
}

/* ───────────────────────── 右侧：对话区 ───────────────────────── */
.right-content {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(1200px 600px at 50% -20%, rgb(91 140 255 / 7%), transparent 60%),
    var(--bg-app);
}

.content-title {
  height: 58px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  border-bottom: 1px solid rgb(255 255 255 / 4%);
  backdrop-filter: blur(8px);
}

.content-title .title {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

/* 小圆点当 logo：纯 CSS，不额外加图片请求 */
.content-title .title::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: linear-gradient(135deg, #7aa2ff, #5b8cff);
  box-shadow: 0 0 0 3px rgb(91 140 255 / 15%);
}

.content-title .mode {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 4px 11px;
  border: 1px solid var(--border-soft);
  border-radius: 999px;
  background: #17191d;
  color: var(--text-muted);
  font-size: 12px;
  font-family: inherit;
  letter-spacing: 0.02em;
  cursor: pointer;
  transition: border-color 0.2s var(--ease), color 0.2s var(--ease), background 0.2s var(--ease);
}

.content-title .mode .mode-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #6b7079;
  transition: background 0.2s var(--ease), box-shadow 0.2s var(--ease);
}

.content-title .mode:hover {
  border-color: var(--border-strong);
  color: var(--text-main);
}

/* 真接口用绿色 + 呼吸光点：不读字也能一眼看出「这一屏在联网」 */
.content-title .mode.is-live {
  border-color: rgb(126 226 168 / 28%);
  background: rgb(126 226 168 / 10%);
  color: #7ee2a8;
}

.content-title .mode.is-live .mode-dot {
  background: #7ee2a8;
  animation: dot-breathe 2.4s ease-in-out infinite;
}

/* 配置不全（比如选了直连却没填 Key）用黄色：别让人误以为在用真模型 */
.content-title .mode.is-warn {
  border-color: rgb(255 200 100 / 30%);
  background: rgb(255 200 100 / 10%);
  color: #ffcf7a;
}

.content-title .mode.is-warn .mode-dot {
  background: #ffcf7a;
}

@keyframes dot-breathe {
  0%,
  100% {
    box-shadow: 0 0 0 3px rgb(126 226 168 / 14%);
  }

  50% {
    box-shadow: 0 0 0 6px rgb(126 226 168 / 4%);
  }
}

.message-box {
  flex: 1;
  min-height: 0;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.message-list {
  width: 100%;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px 0 12px;
  scrollbar-width: thin;
  scrollbar-color: #2f333b transparent;
}

.message-list::-webkit-scrollbar {
  width: 10px;
}

.message-list::-webkit-scrollbar-track {
  background: transparent;
}

.message-list::-webkit-scrollbar-thumb {
  background-color: #2f333b;
  background-clip: padding-box;
  border: 3px solid transparent;
  border-radius: 999px;
}

.message-list::-webkit-scrollbar-thumb:hover {
  background-color: #444a54;
}

.message-list::-webkit-scrollbar-button {
  display: none;
  width: 0;
  height: 0;
}

/* ───────────────────────── 空状态 ───────────────────────── */
.empty-container {
  width: 100%;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 10px;
  padding: 24px;
}

.empty-title {
  font-size: 26px;
  font-weight: 600;
  letter-spacing: 0.01em;
  text-align: center;
  background: linear-gradient(180deg, #fff, #b9bdc7);
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.empty-sub {
  margin-bottom: 26px;
  font-size: 13px;
  color: var(--text-dim);
  text-align: center;
}

.suggestions {
  width: min(720px, 100%);
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.suggestion-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 52px;
  padding: 12px 16px;
  border: 1px solid var(--border-soft);
  border-radius: 14px;
  background: linear-gradient(180deg, #1b1d22, #17191d);
  color: #c9ccd4;
  font-size: 14px;
  line-height: 1.4;
  cursor: pointer;
  transition: transform 0.16s var(--ease), border-color 0.2s var(--ease), background 0.2s var(--ease),
    box-shadow 0.2s var(--ease), color 0.2s var(--ease);
}

.suggestion-item::before {
  content: '↗';
  flex-shrink: 0;
  font-size: 12px;
  color: var(--text-dim);
  transition: color 0.2s var(--ease);
}

.suggestion-item:hover {
  transform: translateY(-2px);
  border-color: rgb(91 140 255 / 45%);
  background: linear-gradient(180deg, #20232a, #1a1d22);
  color: #fff;
  box-shadow: 0 10px 24px rgb(0 0 0 / 30%);
}

.suggestion-item:hover::before {
  color: var(--accent);
}

/* ───────────────────────── 消息气泡 ───────────────────────── */
.messages {
  width: min(var(--max-read), 86%);
  /* 虚拟列表：高度由 totalSize 撑开，子项绝对定位后自己摆位置 */
  position: relative;
  margin: 0 auto;
}

.message-item {
  /* 绝对定位 + translateY(start)：虚拟列表的标准摆法，改位置不触发重排 */
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  /* 没有 flex gap，用下内边距当气泡间距（内边距计入测量高度，滚动位置才不会偏） */
  padding-bottom: 26px;
}

.isUser {
  display: flex;
  justify-content: flex-end;
}

.isAi {
  display: flex;
}

.message-content {
  padding: 12px 16px;
  border-radius: var(--radius-bubble);
  font-size: 15px;
  line-height: 1.68;
  /* 用 overflow-wrap 而不是 word-break：前者只在「一个词真的放不下」时才断，
     而且不参与内在尺寸计算 —— 这样气泡才能「短回答贴着文字、长回答撑满整栏」。
     word-break: break-word 会把 max-content 算成 min-content，短句气泡会被压成一条 */
  overflow-wrap: break-word;
  /* 注意：这里不能再用 white-space: pre-wrap —— 气泡里现在是 HTML，
     标签之间的换行会被当成真换行渲染出来，段落间距全乱。
     只有用户消息（纯文本）才需要它，见下面的 .isUser 规则 */
}

/* AI：低调的面板色 + 一点描边，长文读起来不刺眼。
   宽度用 fit-content 起步，有正文时（:has）再撑满整栏 —— 纯状态气泡
   （「正在思考…」）没有 .markdown-body，保持小胶囊形状，不会一上来就是一大块空面板 */
.isAi .message-content {
  width: fit-content;
  max-width: 100%;
  border: 1px solid var(--border-soft);
  border-radius: 4px var(--radius-bubble) var(--radius-bubble) var(--radius-bubble);
  background: linear-gradient(180deg, #1d2026, #191b20);
  color: #dfe2e9;
}

.isAi .message-content:has(.markdown-body) {
  width: 100%;
}

/* 用户：主色渐变 + 右下角缺口，一眼区分「我说的」和「它说的」 */
.isUser .message-content {
  position: relative;
  max-width: 78%;
  white-space: pre-wrap;
  border-radius: var(--radius-bubble) var(--radius-bubble) 4px var(--radius-bubble);
  background: var(--user-bubble);
  color: #fff;
  box-shadow: 0 6px 18px rgb(63 99 216 / 22%);
}

/* 编辑入口：放在气泡**左边外侧**、垂直居中。
   为什么不挂在气泡右下角：那里会压住最后一行字，而且长消息一滚就跑到屏幕外。
   放左边的好处是永远贴在气泡旁边，鼠标从气泡移过来也不会闪掉（按钮是气泡的子元素，
   :hover 在子元素上一样算「停在气泡里」）。 */
.msg-edit-btn {
  position: absolute;
  right: calc(100% + 8px);
  top: 50%;
  height: 24px;
  padding: 0 9px;
  border: 1px solid var(--border-strong);
  border-radius: 12px;
  background: var(--bg-panel);
  color: var(--text-muted);
  font-size: 11px;
  line-height: 22px;
  white-space: nowrap;
  cursor: pointer;
  opacity: 0;
  transform: translateY(-50%) translateX(4px);
  transition: opacity 0.16s var(--ease), transform 0.16s var(--ease), color 0.16s var(--ease),
    border-color 0.16s var(--ease);
}

.isUser .message-content:hover .msg-edit-btn,
.msg-edit-btn:focus-visible {
  opacity: 1;
  transform: translateY(-50%) translateX(0);
}

.msg-edit-btn:hover:not(:disabled) {
  color: var(--text-main);
  border-color: var(--accent);
}

.msg-edit-btn:disabled {
  cursor: not-allowed;
  opacity: 0.35;
}

/* 编辑态：气泡整体变宽、去掉渐变改成描边，让人一眼看出「这是输入框，不是已发送的消息」 */
.isUser .message-content.editing {
  width: min(560px, 100%);
  padding: 10px 12px 12px;
  border: 1px solid var(--accent);
  border-radius: 14px;
  background: var(--bg-input);
  color: var(--text-main);
  box-shadow: 0 0 0 4px var(--accent-soft);
}

.edit-input {
  display: block;
  width: 100%;
  min-height: 62px;
  padding: 6px 4px;
  border: none;
  background: transparent;
  color: var(--text-main);
  font: inherit;
  font-size: 15px;
  line-height: 1.6;
  resize: vertical;
  outline: none;
}

.edit-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}

.edit-hint {
  flex: 1;
  font-size: 11px;
  color: var(--text-dim);
}

.edit-btn {
  height: 28px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--border-strong);
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  cursor: pointer;
  transition: background-color 0.16s var(--ease), color 0.16s var(--ease), border-color 0.16s var(--ease);
}

.edit-btn.ghost:hover {
  background: var(--bg-panel-hover);
  color: var(--text-main);
}

.edit-btn.primary {
  border-color: transparent;
  background: var(--accent);
  color: #fff;
}

.edit-btn.primary:hover:not(:disabled) {
  background: #6f9bff;
}

.edit-btn:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

/* 思考中 / 已停止 / 出错了 */
.stream-status {
  display: inline-flex;
  align-items: center;
  margin-top: 2px;
  font-size: 13px;
  color: var(--text-muted);
}

.stream-status.error {
  color: #ff8b83;
}

/* 三个跳动的小点：等首字的时候要有「在动」的反馈，光有文字像卡死了 */
.thinking-dots {
  display: inline-flex;
  gap: 4px;
  margin-right: 8px;
  vertical-align: 1px;
}

/* 推理型模型的思考字数：只是「它还活着」的证据，不抢正文的注意力 */
.think-count {
  color: var(--text-dim);
  font-variant-numeric: tabular-nums;
}

.thinking-dots i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background-color: #9aa0ab;
  animation: thinking-bounce 1.2s infinite ease-in-out;
}

.thinking-dots i:nth-child(2) {
  animation-delay: 0.15s;
}

.thinking-dots i:nth-child(3) {
  animation-delay: 0.3s;
}

@keyframes thinking-bounce {
  0%,
  60%,
  100% {
    transform: translateY(0);
    opacity: 0.35;
  }
  30% {
    transform: translateY(-4px);
    opacity: 1;
  }
}

/* 尊重用户的「减少动效」设置：无障碍不是加分项，是底线 */
@media (prefers-reduced-motion: reduce) {
  .thinking-dots i,
  .caret {
    animation: none;
  }

  .suggestion-item:hover,
  .history-title:hover {
    transform: none;
  }
}

/* 重试按钮：失败/中断之后给一条明确的出路，而不是让用户重打一遍问题 */
.retry-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-top: 10px;
  height: 30px;
  padding: 0 13px;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  background: #20232a;
  color: #c3c7d0;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  transition: background 0.18s var(--ease), border-color 0.18s var(--ease), color 0.18s var(--ease);
}

.retry-btn:hover {
  border-color: rgb(91 140 255 / 50%);
  background: #262a33;
  color: #fff;
}

/* 流式光标：一直闪，证明「还在流」而不是卡住 */
.caret {
  display: inline-block;
  width: 2px;
  height: 1em;
  margin-left: 3px;
  vertical-align: text-bottom;
  background-color: var(--accent);
  animation: caret-blink 1s steps(2, start) infinite;
}

@keyframes caret-blink {
  to {
    visibility: hidden;
  }
}

/* ───────────────────────── 输入区 ───────────────────────── */
.send-container {
  position: relative;
  flex-shrink: 0;
  width: min(var(--max-read), 86%);
  margin: 0 auto 22px;
  height: 56px;
}

.send-input {
  width: 100%;
  height: 100%;
  padding: 0 62px 0 20px;
  border: 1px solid var(--border-strong);
  border-radius: 28px;
  background: var(--bg-input);
  color: var(--text-main);
  font: inherit;
  font-size: 15px;
  outline: none;
  box-shadow: 0 10px 30px rgb(0 0 0 / 35%);
  transition: border-color 0.2s var(--ease), box-shadow 0.2s var(--ease), background 0.2s var(--ease);
}

.send-input::placeholder {
  color: var(--text-dim);
}

.send-input:focus {
  border-color: rgb(91 140 255 / 55%);
  background: #1a1d22;
  box-shadow: 0 0 0 4px var(--accent-soft), 0 10px 30px rgb(0 0 0 / 35%);
}

.send-btn {
  position: absolute;
  top: 50%;
  right: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border: none;
  border-radius: 50%;
  background: linear-gradient(135deg, #6f9bff, #4a7bf5);
  color: #fff;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  transform: translateY(-50%);
  box-shadow: 0 6px 16px rgb(74 123 245 / 35%);
  transition: transform 0.15s var(--ease), box-shadow 0.2s var(--ease), background 0.2s var(--ease);
}

.send-btn:hover {
  box-shadow: 0 8px 22px rgb(74 123 245 / 45%);
}

.send-btn:active {
  transform: translateY(-50%) scale(0.94);
}

/* 流式期间按钮变「停止」：换个颜色，避免误以为还在发送 */
.send-btn.is-stop {
  background: #2c3038;
  color: #dfe2e9;
  box-shadow: none;
}

.send-btn.is-stop:hover {
  background: #363b45;
}

/* 「回到最新」：用户自己滚上去看历史时，不抢他的滚动条，只给一个出口 */
.scroll-bottom-btn {
  position: absolute;
  right: 24px;
  bottom: 92px;
  z-index: 2;
  height: 34px;
  padding: 0 15px;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  background: rgb(35 38 45 / 92%);
  color: #d5d8e0;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  backdrop-filter: blur(8px);
  box-shadow: 0 8px 24px rgb(0 0 0 / 45%);
  transition: background 0.18s var(--ease), transform 0.15s var(--ease), color 0.18s var(--ease);
}

.scroll-bottom-btn:hover {
  background: #2f333c;
  color: #fff;
  transform: translateY(-1px);
}

/* ───────────────────────── 窄屏 ───────────────────────── */
/* 900px 以下：侧栏收窄，气泡左右各留 16px，建议词改单列 */
@media (width <= 900px) {
  .left-history {
    width: 208px;
    padding: 12px 8px 8px;
  }

  .messages,
  .send-container {
    width: 94%;
  }

  .isUser {
    padding-left: 16px;
  }

  .isAi {
    padding-right: 16px;
  }

  .suggestions {
    grid-template-columns: 1fr;
  }

  .content-title {
    padding: 0 14px;
  }
}

/* 640px 以下（手机）：侧栏直接收起来。
   272px 的侧栏放在 390px 的屏幕上会只剩 118px 给正文，比「看不到历史」更糟。
   聊天本身（输入、流式、Markdown、重试）在手机上是完整可用的 */
@media (width <= 640px) {
  .left-history {
    display: none;
  }

  .messages,
  .send-container {
    width: 100%;
    padding: 0 12px;
  }

  .content-title {
    height: 54px;
    padding: 0 12px;
  }

  .content-head {
    min-width: 0;
    font-size: 15px;
  }

  .mode {
    flex: none;
    padding: 4px 10px;
    font-size: 11px;
  }

  .message-item {
    padding-bottom: 20px;
  }

  .message-content {
    font-size: 14px;
    padding: 10px 13px;
  }

  .isUser {
    padding-left: 12px;
  }

  .isAi {
    padding-right: 12px;
  }

  .isUser .message-content {
    max-width: 88%;
  }

  .empty-container {
    padding: 40px 12px 24px;
  }

  .empty-title {
    font-size: 22px;
  }

  .send-container {
    height: 52px;
    margin-bottom: 12px;
  }

  .scroll-bottom-btn {
    right: 12px;
    bottom: 84px;
  }
}

/* 触摸设备没有 hover：删除/编辑按钮不能藏，否则手机上永远点不到。
   降低不透明度代替「悬停出现」，既不挡字也点得到 */
@media (hover: none) {
  .del-btn,
  .msg-edit-btn {
    opacity: 0.65;
    transform: none;
  }
}
</style>
