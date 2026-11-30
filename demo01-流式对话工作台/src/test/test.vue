<template>
  <div class="chat-app">
    <!-- 侧边栏 -->
    <aside class="sidebar">
      <button class="new-chat-btn" @click="newChat">
        <span class="plus">+</span> 新对话
      </button>

      <div class="history">
        <div
          v-for="conv in conversations"
          :key="conv.id"
          class="history-item"
          :class="{ active: conv.id === activeConvId }"
          @click="switchConv(conv.id)"
        >
          <span class="history-title" v-if="editingConvId !== conv.id">
            {{ conv.title }}
          </span>
          <input
            v-else
            class="rename-input"
            v-model="renameText"
            @keydown.enter.prevent="commitRename(conv.id)"
            @keydown.esc="cancelRename"
            @blur="commitRename(conv.id)"
            ref="renameInputRef"
          />
          <div class="history-actions" @click.stop>
            <button class="mini-btn" title="重命名" @click="startRename(conv)">✎</button>
            <button class="mini-btn" title="删除" @click="deleteConv(conv.id)">🗑</button>
          </div>
        </div>
      </div>

      <div class="sidebar-footer">
        <div class="user-avatar">U</div>
        <span class="user-name">用户名</span>
      </div>
    </aside>

    <!-- 主区域 -->
    <main class="main">
      <header class="topbar">
        <span class="model-name">ChatGPT</span>
        <span class="conv-title" v-if="activeConv">{{ activeConv.title }}</span>
      </header>

      <!-- 空状态 -->
      <div v-if="!activeConv || activeConv.messages.length === 0" class="empty-state">
        <div class="empty-logo">💬</div>
        <h1 class="empty-title">有什么可以帮忙的？</h1>
        <div class="suggestions">
          <button
            v-for="s in suggestions"
            :key="s"
            class="suggestion-card"
            @click="quickSend(s)"
          >
            {{ s }}
          </button>
        </div>
      </div>

      <!-- 消息区 -->
      <div v-else class="messages" ref="scrollRef">
        <div
          v-for="msg in activeConv.messages"
          :key="msg.id"
          class="message-row"
          :class="msg.role"
        >
          <div class="avatar" :class="msg.role">
            {{ msg.role === 'user' ? 'U' : 'AI' }}
          </div>

          <div class="content">
            <!-- 用户消息编辑态 -->
            <div v-if="editingMsgId === msg.id" class="edit-box">
              <textarea v-model="editText" class="edit-textarea" rows="3" ref="editRef" />
              <div class="edit-actions">
                <button class="btn-sm" @click="cancelEdit">取消</button>
                <button class="btn-sm primary" @click="submitEdit(msg.id)">发送</button>
              </div>
            </div>

            <template v-else>
              <div class="bubble">
                {{ msg.content }}<span v-if="msg.streaming" class="cursor">▍</span>
              </div>

              <div class="msg-actions" v-if="!msg.streaming">
                <button class="action-btn" @click="copyMsg(msg)">复制</button>
                <button
                  v-if="msg.role === 'user'"
                  class="action-btn"
                  @click="startEdit(msg)"
                >
                  编辑
                </button>
                <button
                  v-if="msg.role === 'assistant'"
                  class="action-btn"
                  @click="regenerate(msg.id)"
                >
                  重新生成
                </button>
              </div>
            </template>
          </div>
        </div>

        <div v-if="isGenerating" class="stop-row">
          <button class="stop-btn" @click="stopGenerating">■ 停止生成</button>
        </div>
      </div>

      <!-- 输入区 -->
      <div class="input-area">
        <div class="input-wrapper">
          <textarea
            v-model="input"
            class="chat-input"
            placeholder="发送消息……"
            rows="1"
            @keydown.enter.exact.prevent="send"
            @input="autoResize"
            ref="textareaRef"
          />
          <button class="send-btn" :disabled="!input.trim() || isGenerating" @click="send">
            ↑
          </button>
        </div>
        <p class="disclaimer">AI 可能会犯错，请核实重要信息。</p>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch, reactive } from 'vue'

interface Message {
  id: number
  role: 'user' | 'assistant'
  content: string
  streaming?: boolean
}

interface Conversation {
  id: number
  title: string
  messages: Message[]
  updatedAt: number
}

const suggestions = [
  '用通俗的话解释一下什么是闭包',
  '帮我写一个 Vue3 的登录表单',
  '制定一份 30 天健身计划',
  'SQL 和 NoSQL 有什么区别？',
]

let seed = 1
const nextId = () => seed++

/* ---------------- 会话状态 ---------------- */
const conversations = ref<Conversation[]>([])
const activeConvId = ref<number | null>(null)

const activeConv = computed(
  () => conversations.value.find((c) => c.id === activeConvId.value) ?? null
)

/* ---------------- 输入 ---------------- */
const input = ref('')
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const scrollRef = ref<HTMLElement | null>(null)

/* ---------------- 生成状态 ---------------- */
const isGenerating = ref(false)
let currentStop: (() => void) | null = null

/* ---------------- 重命名 ---------------- */
const editingConvId = ref<number | null>(null)
const renameText = ref('')
const renameInputRef = ref<HTMLInputElement[] | null>(null)

/* ---------------- 消息编辑 ---------------- */
const editingMsgId = ref<number | null>(null)
const editText = ref('')
const editRef = ref<HTMLTextAreaElement[] | null>(null)

/* ---------------- 会话操作 ---------------- */
function ensureConv(): Conversation {
  if (activeConv.value) return activeConv.value
  const conv: Conversation = {
    id: nextId(),
    title: '新对话',
    messages: [],
    updatedAt: Date.now(),
  }
  conversations.value.unshift(conv)
  activeConvId.value = conv.id
  return conv
}

function newChat() {
  stopGenerating()
  const conv: Conversation = {
    id: nextId(),
    title: '新对话',
    messages: [],
    updatedAt: Date.now(),
  }
  conversations.value.unshift(conv)
  activeConvId.value = conv.id
  input.value = ''
  resetTextarea()
  editingMsgId.value = null
}

function switchConv(id: number) {
  if (id === activeConvId.value) return
  stopGenerating()
  editingMsgId.value = null
  activeConvId.value = id
  scrollToBottom(true)
}

function deleteConv(id: number) {
  const idx = conversations.value.findIndex((c) => c.id === id)
  if (idx === -1) return
  conversations.value.splice(idx, 1)
  if (activeConvId.value === id) {
    activeConvId.value = conversations.value[0]?.id ?? null
  }
}

function startRename(conv: Conversation) {
  editingConvId.value = conv.id
  renameText.value = conv.title
  nextTick(() => renameInputRef.value?.[0]?.focus())
}

function commitRename(id: number) {
  const conv = conversations.value.find((c) => c.id === id)
  if (conv) {
    const t = renameText.value.trim()
    if (t) conv.title = t
  }
  editingConvId.value = null
}

function cancelRename() {
  editingConvId.value = null
}

/* ---------------- 发送 / 流式 ---------------- */
function send() {
  const text = input.value.trim()
  if (!text || isGenerating.value) return
  const conv = ensureConv()

  conv.messages.push({ id: nextId(), role: 'user', content: text })
  if (conv.title === '新对话') {
    conv.title = text.slice(0, 16) + (text.length > 16 ? '…' : '')
  }
  conv.updatedAt = Date.now()

  input.value = ''
  resetTextarea()
  scrollToBottom(true)

  const reply = MOCK_REPLY
  streamReply(conv, reply)
}

function quickSend(text: string) {
  input.value = text
  send()
}

const MOCK_REPLY =
  '这是一条模拟的流式回复，你可以看到文字会逐个出现。接入真实接口后，把 streamReply 里的模拟逻辑换成 fetch + ReadableStream，每收到一个 chunk 就追加到 reply.content 并滚动到底部即可，其余 UI 逻辑不需要改动。'

/**
 * 流式打字机效果（requestAnimationFrame 按时间片输出）
 * @param conv     目标会话
 * @param fullText 完整回复文本（必传，避免 length 报错）
 */
// function streamReply(conv: Conversation, fullText: string) {
//   const reply: Message = {
//     id: nextId(),
//     role: 'assistant',
//     content: '',
//     streaming: true,
//   }
//   conv.messages.push(reply)
//   isGenerating.value = true
//   scrollToBottom(true)

//   const charsPerTick = 2
//   const tickMs = 24

//   let i = 0
//   let rafId = 0
//   let lastTime = 0
//   let stopped = false

//   const stop = () => {
//     if (stopped) return
//     stopped = true
//     cancelAnimationFrame(rafId)
//     reply.streaming = false
//     isGenerating.value = false
//     currentStop = null
//   }
//   currentStop = stop

//   const step = (now: number) => {
//     if (stopped) return
//     if (!lastTime) lastTime = now

//     const elapsed = now - lastTime
//     if (elapsed >= tickMs) {
//       const steps = Math.floor(elapsed / tickMs)
//       const chars = Math.min(steps * charsPerTick, fullText.length - i)
//       reply.content += fullText.slice(i, i + chars)
//       i += chars
//       lastTime = now
//       scrollToBottom(false)
//     }

//     if (i < fullText.length) {
//       rafId = requestAnimationFrame(step)
//     } else {
//       reply.streaming = false
//       isGenerating.value = false
//       currentStop = null
//     }
//   }

//   rafId = requestAnimationFrame(step)
// }
function streamReply(conv: Conversation, fullText: string) {
  const reply = reactive<Message>({
    id: nextId(),
    role: 'assistant',
    content: '',
    streaming: true,
  })
  conv.messages.push(reply)
  isGenerating.value = true
  currentStop = () => {
    reply.streaming = false
    isGenerating.value = false
    currentStop = null
  }

  let i = 0
  const tick = () => {
    if (!reply.streaming) return
    if (i >= fullText.length) {
      reply.streaming = false
      isGenerating.value = false
      currentStop = null
      return
    }
    reply.content += fullText[i]
    i++
    setTimeout(tick, 40)
  }
  tick()
}
function stopGenerating() {
  if (!isGenerating.value) return
  currentStop?.()
  currentStop = null
  isGenerating.value = false
}

function regenerate(msgId: number) {
  const conv = activeConv.value
  if (!conv || isGenerating.value) return
  const idx = conv.messages.findIndex((m) => m.id === msgId)
  if (idx === -1) return
  conv.messages.splice(idx)
  streamReply(conv, MOCK_REPLY)
}

/* ---------------- 复制 ---------------- */
async function copyMsg(msg: Message) {
  try {
    await navigator.clipboard.writeText(msg.content)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = msg.content
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
  }
}

/* ---------------- 编辑用户消息 ---------------- */
function startEdit(msg: Message) {
  if (isGenerating.value) return
  editingMsgId.value = msg.id
  editText.value = msg.content
  nextTick(() => editRef.value?.[0]?.focus())
}

function cancelEdit() {
  editingMsgId.value = null
  editText.value = ''
}

function submitEdit(msgId: number) {
  const conv = activeConv.value
  if (!conv) return
  const idx = conv.messages.findIndex((m) => m.id === msgId)
  if (idx === -1) return
  const text = editText.value.trim()
  if (!text) return
  conv.messages[idx].content = text
  conv.messages.splice(idx + 1)
  editingMsgId.value = null
  streamReply(conv, MOCK_REPLY)
}

/* ---------------- 工具 ---------------- */
function autoResize() {
  const el = textareaRef.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = Math.min(el.scrollHeight, 160) + 'px'
}

function resetTextarea() {
  const el = textareaRef.value
  if (el) el.style.height = 'auto'
}

function scrollToBottom(smooth = false) {
  nextTick(() => {
    scrollRef.value?.scrollTo({
      top: scrollRef.value.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    })
  })
}

watch(activeConvId, () => scrollToBottom(true))
</script>

<style scoped>
/* ========== 布局 ========== */
.chat-app {
  display: flex;
  height: 100vh;
  background: #fff;
  color: #1f2329;
  font-size: 14px;
}

/* ========== 侧边栏 ========== */
.sidebar {
  display: flex;
  flex-direction: column;
  width: 260px;
  flex-shrink: 0;
  background: #202123;
  color: #ececf1;
  padding: 8px;
}

.new-chat-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 44px;
  padding: 0 12px;
  border: 1px solid #4d4d4f;
  border-radius: 6px;
  color: #ececf1;
  transition: background 0.2s;
}
.new-chat-btn:hover { background: #2a2b32; }
.plus { font-size: 18px; }

.history {
  flex: 1;
  overflow-y: auto;
  margin-top: 12px;
}
.history-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 10px;
  border-radius: 6px;
  cursor: pointer;
  color: #c5c5d2;
  position: relative;
}
.history-item:hover { background: #2a2b32; }
.history-item.active { background: #343541; color: #fff; }

.history-title {
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rename-input {
  flex: 1;
  min-width: 0;
  background: #40414f;
  border: 1px solid #565869;
  border-radius: 4px;
  color: #fff;
  padding: 2px 6px;
  outline: none;
}

.history-actions {
  display: none;
  gap: 2px;
  flex-shrink: 0;
}
.history-item:hover .history-actions { display: flex; }
.mini-btn {
  color: #c5c5d2;
  font-size: 12px;
  padding: 2px 4px;
  border-radius: 4px;
}
.mini-btn:hover { background: #40414f; color: #fff; }

.sidebar-footer {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  border-top: 1px solid #3a3b43;
}
.user-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #10a37f;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
}
.user-name { color: #ececf1; }

/* ========== 主区域 ========== */
.main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: #fff;
}

.topbar {
  height: 56px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 20px;
  border-bottom: 1px solid #ececec;
}
.model-name { font-weight: 600; }
.conv-title {
  color: #8a9099;
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ========== 空状态 ========== */
.empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.empty-logo { font-size: 40px; margin-bottom: 14px; }
.empty-title {
  font-size: 22px;
  font-weight: 600;
  margin-bottom: 28px;
}
.suggestions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  width: 100%;
  max-width: 560px;
}
.suggestion-card {
  padding: 14px 16px;
  text-align: left;
  border: 1px solid #e5e5e5;
  border-radius: 10px;
  background: #fff;
  color: #1f2329;
  font-size: 14px;
  line-height: 1.5;
  transition: all 0.2s;
}
.suggestion-card:hover {
  border-color: #10a37f;
  background: #f5fbf9;
}

/* ========== 消息区 ========== */
.messages {
  flex: 1;
  overflow-y: auto;
  padding: 24px 0 8px;
}

.message-row {
  display: flex;
  gap: 16px;
  max-width: 760px;
  margin: 0 auto 24px;
  padding: 0 24px;
}
.message-row.user { flex-direction: row-reverse; }

.avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
  color: #fff;
}
.avatar.user { background: #10a37f; }
.avatar.assistant { background: #343541; }

.content { min-width: 0; max-width: 80%; }
.message-row.user .content {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.bubble {
  padding: 10px 14px;
  border-radius: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.message-row.assistant .bubble { background: #f7f7f8; }
.message-row.user .bubble { background: #10a37f; color: #fff; }

.cursor {
  display: inline-block;
  width: 2px;
  animation: blink 1s steps(1) infinite;
  margin-left: 1px;
}
@keyframes blink { 50% { opacity: 0; } }

.msg-actions {
  display: flex;
  gap: 6px;
  margin-top: 6px;
  opacity: 0;
  transition: opacity 0.15s;
}
.message-row:hover .msg-actions { opacity: 1; }
.action-btn {
  font-size: 12px;
  color: #8a9099;
  padding: 3px 8px;
  border-radius: 6px;
  transition: all 0.15s;
}
.action-btn:hover { background: #f2f4f7; color: #1f2329; }

/* 编辑态 */
.edit-box { width: 100%; }
.edit-textarea {
  width: 100%;
  border: 1px solid #d9d9e3;
  border-radius: 8px;
  padding: 8px 10px;
  outline: none;
  resize: vertical;
  font: inherit;
  line-height: 1.5;
}
.edit-textarea:focus { border-color: #10a37f; }
.edit-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}
.btn-sm {
  height: 28px;
  padding: 0 12px;
  border-radius: 6px;
  border: 1px solid #d9d9e3;
  background: #fff;
  font-size: 13px;
}
.btn-sm:hover { background: #f7f7f8; }
.btn-sm.primary {
  background: #10a37f;
  border-color: #10a37f;
  color: #fff;
}
.btn-sm.primary:hover { background: #0d8a6b; }

/* 停止生成 */
.stop-row {
  display: flex;
  justify-content: center;
  margin: -8px 0 16px;
}
.stop-btn {
  padding: 6px 14px;
  border: 1px solid #d9d9e3;
  border-radius: 18px;
  font-size: 13px;
  color: #40414f;
  background: #fff;
  transition: all 0.15s;
}
.stop-btn:hover { background: #f7f7f8; border-color: #b8b8c0; }

/* ========== 输入区 ========== */
.input-area {
  padding: 12px 24px 20px;
  border-top: 1px solid #ececec;
}
.input-wrapper {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  max-width: 760px;
  margin: 0 auto;
  padding: 8px 8px 8px 16px;
  border: 1px solid #d9d9e3;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
}
.input-wrapper:focus-within { border-color: #10a37f; }

.chat-input {
  flex: 1;
  border: none;
  outline: none;
  resize: none;
  max-height: 160px;
  line-height: 1.5;
  font-size: 15px;
  background: transparent;
  padding: 6px 0;        /* 新增：上下留白，文字居中 */
  box-sizing: border-box;
}
.chat-input::placeholder { color: #9b9ba5; }

.send-btn {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: #10a37f;
  color: #fff;
  font-size: 18px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.2s, opacity 0.2s;
}
.send-btn:hover:not(:disabled) { background: #0d8a6b; }
.send-btn:disabled { background: #d9d9e3; cursor: not-allowed; }

.disclaimer {
  max-width: 760px;
  margin: 10px auto 0;
  text-align: center;
  font-size: 12px;
  color: #9b9ba5;
}

/* 滚动条 */
.messages::-webkit-scrollbar,
.history::-webkit-scrollbar { width: 8px; }
.messages::-webkit-scrollbar-thumb,
.history::-webkit-scrollbar-thumb {
  background: rgba(0, 0, 0, 0.15);
  border-radius: 4px;
}
</style>