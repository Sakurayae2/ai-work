<template>
  <div class="page-container">
    <div class="left-history">
      <div class="add-btn" @click="handleNewChat">+新建对话</div>
      <div class="history-list">
        <div v-for="item in historyList" :key="item.id" class="history-item">
          <div class="history-date">{{ item.date }}</div>
          <div v-for="message in item.messages" :key="message.id" class="history-title">
            {{ message.title }}
          </div>
        </div>
      </div>
    </div>
    <div class="right-content">
      <div class="content-title">
        <div class="title">streamChat</div>
        <div class="mode">
          mock模式
        </div>
      </div>
      <div class="message-box">
        <div class="message-list" ref="listRef">
          <div class="empty-container" v-if="isEmpty">
            <div class="empty-title">
              💬有什么可以帮忙的？
            </div>
            <div class="suggestions">
              <div class="suggestion-item" v-for="item in suggestions" :key="item.id"
                @click="handleClickSuggestions(item.text)">
                {{ item.text }}
              </div>
            </div>
          </div>
          <div class="messages" v-else>
            <div class="message-item" v-for="item in messages" :key="item.id">
              <div v-if="item.role === 'user'" class="isUser">
                <div class="message-content">
                  {{ item.content }}
                </div>
              </div>
              <div v-else class="isAi">
                <div class="message-content">
                  {{ item.content }}
                  <!-- pending：还没收到第一个字，先给个「思考中」，别让界面像卡死 -->
                  <span v-if="item.status === 'pending'" class="stream-status">正在思考…</span>
                  <!-- streaming：光标闪烁，肉眼确认「还在流」 -->
                  <span v-else-if="item.status === 'streaming'" class="caret"></span>
                  <!-- aborted / error：明确告诉用户发生了什么，而不是静默停住 -->
                  <span v-else-if="item.status === 'aborted'" class="stream-status">已停止</span>
                  <span v-else-if="item.status === 'error'" class="stream-status error">
                    出错了{{ item.error ? '：' + item.error : '' }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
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
  </div>
</template>
<script setup lang="ts">
/**
 * 装配层：只干两件事——把 UI 事件转给 store，把 store 的状态摆到模板上。
 * 真正的业务（发请求、状态机、防串台、按帧刷新）全在
 * stores/chat.ts 和 composables/useChatStream.ts 里，这个文件不应该长出逻辑。
 */
import { ref, onMounted, nextTick, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useChatStore } from './stores/chat'

const store = useChatStore()
// 必须用 storeToRefs：直接解构 store 会把值「拷」出来，之后流式更新就再也进不了视图
const { messages, isEmpty, isStreaming } = storeToRefs(store)

// 左侧会话列表：M1 仍是假数据，等 M2/M4 接上 store.sessions 和本地持久化
const historyList = ref([
  {
    id: 1,
    date: '2026-01-02',
    messages: [
      {
        id: 11,
        title: '你好，介绍一下你自己'
      },
      {
        id: 12,
        title: '叫阿三的和客户发开始疯狂打好看咯技术的发卡机开始发力'
      },
      {
        id: 13,
        title: 'sdf'
      }
    ]
  },
  {
    id: 2,
    date: '2026-01-01',
    messages: [
      {
        id: 21,
        title: '顶三个'
      }
    ]
  },
])

const suggestions = ref([
  {
    id: 1,
    text: '帮我写一篇关于人工智能的文章'
  },
  {
    id: 2,
    text: '帮我写一首关于春天的诗'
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

// 流式时必须贴底，否则新字在下面生成，用户眼里还是上面那几行，像卡住了
watch(
  () => [messages.value.length, messages.value[messages.value.length - 1]?.content.length],
  async () => {
    await nextTick()
    const el = listRef.value
    if (el) el.scrollTop = el.scrollHeight
  }
)

onMounted(() => inputRef.value?.focus())
</script>

<style scoped>
.page-container {
  display: flex;
  width: 100vw;
  height: 100vh;
  color: #fff;
  overflow: hidden;
}

.left-history {
  width: 260px;
  height: 100%;
  background-color: #1b1b1c;
}

.add-btn {
  width: 90%;
  height: 40px;
  border-radius: 20px;
  display: flex;
  justify-content: center;
  align-items: center;
  margin: 20px auto;
  background-color: #43454a;
  cursor: pointer;
}

.add-btn:hover {
  background-color: #5c5c5c;
  transition: all 0.4s;
}

.history-list {
  width: 100%;
  height: calc(100% - 80px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.history-item {
  width: 100%;
}

.history-date {
  width: 90%;
  margin: 0 auto;
  margin-left: 20px;
  font-size: 14px;
  color: #b4b2b2;
  margin-bottom: 6px;
}

.history-title {
  width: 90%;
  margin: 0 auto;
  font-size: 15px;
  cursor: pointer;
  padding: 10px 8px;
  border-radius: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.history-title:hover {
  background-color: #43454a;
  transition: all 0.4s;
}

.right-content {
  flex: 1;
  height: 100%;
  min-height: 0;
  background-color: #151517;
  display: flex;
  flex-direction: column;
}

.content-title {
  height: 40px;
  flex-shrink: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 15px;
}

.content-title .title {
  font-size: 16px;
  font-weight: bold;
  margin-left: 20px;
}

.content-title .mode {
  font-size: 16px;
  margin-right: 20px;
}

.message-box {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 20px;
  padding-bottom: 20px;
}

.message-list {
  width: 100%;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: #43454a transparent;
}

.message-list::-webkit-scrollbar {
  width: 8px;
}

.message-list::-webkit-scrollbar-track {
  background: transparent;
}

.message-list::-webkit-scrollbar-thumb {
  background-color: #43454a;
  background-clip: padding-box;
  border: 2px solid transparent;
  border-radius: 999px;
}

.message-list::-webkit-scrollbar-thumb:hover {
  background-color: #6b6d73;
}

.message-list::-webkit-scrollbar-button {
  display: none;
  /* 隐藏上下/左右箭头按钮 */
  width: 0;
  height: 0;
}

.empty-container {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
}

.empty-title {
  font-size: 30px;
}

.messages {
  width: 60%;
  display: flex;
  flex-direction: column;
  gap: 50px;
  margin: 0 auto;
}

.message-item {
  width: 100%;
}

.isUser {
  display: flex;
  gap: 10px;
  justify-content: flex-end;
}

.isAi {
  display: flex;
  gap: 10px;
}

.message-content {
  padding: 10px 15px;
  border-radius: 10px;
  background-color: #43454a;
  /* 流式文本里的 \n 要真的换行，默认 HTML 会把它们全塌成空格 */
  white-space: pre-wrap;
  word-break: break-word;
}

/* 思考中 / 已停止 / 出错了 */
.stream-status {
  margin-left: 6px;
  font-size: 13px;
  color: #a7a7ad;
}

.stream-status.error {
  color: #ff7b72;
}

/* 流式光标：一直闪，证明「还在流」而不是卡住 */
.caret {
  display: inline-block;
  width: 2px;
  height: 1em;
  margin-left: 2px;
  vertical-align: text-bottom;
  background-color: #5686fe;
  animation: caret-blink 1s steps(2, start) infinite;
}

@keyframes caret-blink {
  to {
    visibility: hidden;
  }
}

.suggestions {
  width: 50%;
  margin-top: 20px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}

.suggestion-item {
  width: 100%;
  height: 50px;
  display: flex;
  justify-content: center;
  align-items: center;
  background-color: #43454a;
  border-radius: 15px;
  cursor: pointer;
}

.suggestion-item:hover {
  background-color: #5c5c5c;
  transition: all 0.4s;
}

.send-container {
  width: 60%;
  height: 60px;
  flex-shrink: 0;
  position: relative;
}

.send-input {
  width: 100%;
  height: 100%;
  padding: 0 18px;
  background-color: #2c2c2e;
  border-radius: 20px;
  border: 1px solid #5a5a62;
  color: #fff;
  font: inherit;
  outline: none;
  transition: border-color 0.2s, box-shadow 0.2s;
}

.send-input::placeholder {
  color: #a7a7ad;
}

.send-input:focus {
  border-color: #8b8b95;
  box-shadow: 0 0 0 3px rgb(139 139 149 / 18%);
}

.send-btn {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background-color: #5686fe;
  position: absolute;
  right: 0%;
  top: 50%;
  transform: translate(-50%, -50%);
}

.send-btn:hover {
  background-color: #3a6df0;
  transition: all 0.4s;
}

/* 流式期间按钮变「停止」：换个颜色，避免误以为还在发送 */
.send-btn {
  cursor: pointer;
  border: none;
  color: #fff;
  font-size: 16px;
}

.send-btn.is-stop {
  background-color: #43454a;
}

.send-btn.is-stop:hover {
  background-color: #5c5c5c;
}
</style>