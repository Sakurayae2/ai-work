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
        <div class="message-list">
          <div class="empty-container" v-if="isEmpty">
            <div class="empty-title">
              💬有什么可以帮忙的？
            </div>
            <div class="suggestions">
              <div class="suggestion-item" v-for="item in suggestions" :key="item.id" @click="handleClickSuggestions(item.text)">
                {{ item.text }}
              </div>
            </div>
          </div>
          <div class="messages" v-else>
            <div class="message-item" v-for="item in messageList" :key="item.id">
              <div v-if="item.role === 'user'" class="isUser">
                <div class="message-content">
                  {{ item.content }}
                </div>
              </div>
              <div v-else class="isAi">
                <div class="message-content">
                  {{ item.content }}
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="send-container">
          <input v-model="inputText" ref="inputRef" @keydown.enter="handleSend" type="text" class="send-input"
            placeholder="发送消息...">
          <button class="send-btn">⬆</button>
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { ref, onMounted } from 'vue'

let historyList = ref([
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

let suggestions = ref([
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

let messageList = ref([
  {
    id: 1,
    role: 'user',
    content: '介绍一下自己'
  },
  {
    id: 2,
    role: 'assistant',
    content: '你好，我是一个AI助手，很高兴为你服务！'
  },
  {
    id: 3,
    role: 'user',
    content: '啊螺丝扣搭街坊拉萨家乐福机阿里山积分拉萨大家发啦喀什觉得话费卡菊花盛开和飞机喀什的库哈斯看到回sdfjlasjkfljal喀什觉得话费卡菊花盛开和飞机喀什的库哈斯看到回sdfjlasjkfljal喀什觉得话费卡菊花盛开和飞机喀什的库哈斯看到回sdfjlasjkfljal喀什觉得话费卡菊花盛开和飞机喀什的库哈斯看到回sdfjlasjkfljal喀什觉得话费卡菊花盛开和飞机喀什的库哈斯看到回sdfjlasjkfljal喀什觉得话费卡菊花盛开和飞机喀什的库哈斯看到回sdfjlasjkfljal喀什觉得话费卡菊花盛开和飞机喀什的库哈斯看到回sdfjlasjkfljal'
  },
  {
    id: 4,
    role: 'assistant',
    content: '喀什觉得话费卡菊花盛开和飞机喀什的库哈斯看到回sdfjlasjkfljal 拉开建设的法律界案例解放啦就是快乐放假哎了解到发垃圾lalskdfjlasjdflj lasj拉克斯酱豆腐垃圾死了附件安陆市解放路按时间劳动法就爱上了积分垃圾塑料附件啊十六分机阿里山会计法垃圾浪费就奥利弗加拉加了解爱丽丝发动机拉萨家乐福就爱上了附件拉丝机樊辣椒是否了就爱上了飞机拉萨解放拉进来就爱上了就赴拉萨解放了艾灸疗法就复卡上开发和爱看书的付款哈是客户发卡行速度快发贺卡上付款哈是客户卡刷卡对方哈萨克回复喀什疯狂哈萨克的回复喀什卡卡发哈开始的饭卡手动阀库哈斯开发哈开始发卡行是'
  },
  {
    id: 5,
    role: 'user',
    content: '帮我写一篇关于人工智能的文章'
  },
  {
    id: 6,
    role: 'assistant',
    content: '人工智能（Artificial Intelligence，简称AI）是计算机科学的一个'
  }
])
let inputText = ref('')

let isEmpty = ref(true)

let inputRef = ref<HTMLInputElement | null>(null)

const handleSend = () => {
  if (inputText.value.trim() === '') {
    return
  }
  messageList.value.push({
    id: messageList.value.length + 1,
    role: 'user',
    content: inputText.value
  })
  isEmpty.value = false
  inputText.value = ''
  getAiResponse()
}

const handleClickSuggestions = (text: string) => {
  messageList.value.push({
    id: messageList.value.length + 1,
    role: 'user',
    content: text
  })
  isEmpty.value = false
  getAiResponse()
}
const handleNewChat = () => {
  messageList.value = []
  isEmpty.value = true
  inputRef.value?.focus()
}
const getAiResponse = () => {
  setTimeout(() => {
    messageList.value.push({
      id: messageList.value.length + 1,
      role: 'assistant',
      content: '这是AI的回复内容。'
    })
  }, 1000)
  inputRef.value?.focus()
}
onMounted(() => {
  inputRef.value?.focus()
})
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
  gap: 10px;
  padding-bottom: 20px;
}

.message-list {
  width: 60%;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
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
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 50px;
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

.message-avatar {
  width: 40px;
  height: 40px;
  min-width: 40px;
  border-radius: 50%;
  background-color: #43454a;
  display: flex;
  justify-content: center;
  align-items: center;
}

.message-content {
  padding: 10px 15px;
  border-radius: 10px;
  background-color: #43454a;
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
</style>