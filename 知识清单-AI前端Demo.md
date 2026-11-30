# 五个 Demo 的知识清单（自写路线）

> 用法：这不是"读完再动手"的教材，是**边做边查的清单**。
> 每一条都给了「要懂到什么程度」+「自检问题」+「10 分钟验证实验」。
> 标记：🔴 现在必读 ｜ 🟡 写那个 Demo 之前读 ｜ ⚪ 面试前补

---

## 0. 先减负：这些**不用**学

看到"AI 项目"容易慌，先把不需要的划掉：

- ❌ 模型训练 / 微调 / LoRA / 强化学习
- ❌ Transformer 的数学细节、注意力公式推导
- ❌ PyTorch / Python 生态
- ❌ 向量数据库的部署与调优（Milvus/Qdrant 运维）
- ❌ LangChain / LlamaIndex 的深入使用（你写前端，用不到）
- ❌ 提示词的"玄学技巧"

**真相：AI 应用前端 90% 的工作是普通前端活。** 模型那边就是一个 HTTP 接口，返回一段一段的文本。难的不是 AI，是**流式渲染**和**富文本编辑**——这两件事和 AI 没关系，是纯前端硬功夫。

你 4 年 Vue 经验，第 0 层 3 天能过，第 1 层边写边学就行。

---

## 1. 全局地图

| 层 | 主题 | 工时 | 对应 Demo | 什么时候学 |
|---|---|---|---|---|
| **L0** | AI 调用侧概念 + SSE 长相 + Vue 响应式开销 | 3 天 | 全部 | 🔴 现在 |
| **L1** | 流式渲染、状态机、虚拟列表、Markdown 管线 | 5 天 | D1 | 🟡 写 D1 前 |
| **L2** | contenteditable、ProseMirror、diff | 7 天 | D2 | 🟡 写 D2 前 |
| **L3** | PDF/docx 解析、切片、embedding、引用溯源、分片上传 | 5 天 | D3 | 🟡 写 D3 前 |
| **L4** | DAG、拓扑排序、图编辑交互 | 4 天 | D4 | 🟡 写 D4 前 |
| **L5** | monorepo、库打包、测试、埋点 | 4 天 | D5 | 🟡 写 D5 前 |
| **L6** | Performance API、Long Task、INP | 2 天 | 贯穿 | ⚪ 边做边补 |
| **L7** | Node/BFF、部署 | 3 天 | 加分 | ⚪ 有余力 |

**总计约 33 天学习 + 39 天开发**。全职 8 周，学习是嵌在开发里的，不是先学 33 天。

---

## 2. L0 · 开工前（3 天）

### 2.1 AI 调用侧的 10 个概念 🔴

不需要懂原理，只需要懂"接口长什么样、参数什么意思、前端哪里会用到"。

| # | 概念 | 一句话 | 你要能回答 | 前端体现在哪 |
|---|---|---|---|---|
| 1 | **token** | 模型的最小计费/处理单位，中文约 1 字 ≈ 0.6-1 token | 为什么"上下文超限"报错？怎么估算费用？ | 费用显示、上下文裁剪 |
| 2 | **上下文窗口** | 一次请求能塞的最大 token 数（如 128K） | 对话到第 50 轮怎么办？ | 历史消息裁剪策略 |
| 3 | **messages 结构** | `[{role: 'system'\|'user'\|'assistant', content}]` | system 和 user 有什么区别？ | 请求体组装 |
| 4 | **temperature / top_p** | 控制随机性，0 最稳定，1 最发散 | 写代码该用多少？写文案呢？ | 参数面板（D5 会用） |
| 5 | **流式（stream）** | 服务端一段段推 `delta`，不是一次性返回 | 一个 chunk 里有什么？ | **整个 D1 的基础** |
| 6 | **无状态** | 服务端不记你的对话，每轮都要把历史全发过去 | 为什么第 10 轮请求体那么大？ | 消息存储、裁剪 |
| 7 | **embedding** | 把文本变成一串数字（向量），语义近的向量距离近 | 余弦相似度在算什么？ | D3 的检索 |
| 8 | **chunk / overlap** | 长文档切成小块才能检索，块之间要重叠一点 | 块太大/太小分别什么后果？ | D3 的切片可视化 |
| 9 | **function calling** | 模型不直接答，而是输出一个 JSON 说"我要调这个工具" | 谁负责执行工具？ | D4 的工具节点 |
| 10 | **Agent** | 模型 + 工具 + 循环 = 能自己拆任务、调工具、看结果再决定下一步 | Agent 和"工作流"有什么区别？ | D4 |

**自检**：能用白话说清 1、5、7、10 这四条，就算过关。

**资源（挑一个看就行）**
- OpenAI 官方 API 文档的 Chat Completions 页（看请求体和 stream 参数）
- DeepSeek 开放平台文档（中文、便宜、接口兼容 OpenAI）
- 任何一篇《RAG 入门》的中文博客（只看流程图那部分）

### 2.2 亲眼看一次原始 SSE 🔴（2 小时，别跳过）

看十篇文章不如亲眼看一次原始数据。这一步做完，D1 的 80% 你就懂了。

**做法 A：用 curl 直接看**
```bash
curl https://api.deepseek.com/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $KEY" \
  -d '{"model":"deepseek-chat","stream":true,
       "messages":[{"role":"user","content":"用一句话介绍武汉"}]}'
```
你会看到一行行长这样：
```
data: {"choices":[{"delta":{"content":"武汉"}}]}

data: {"choices":[{"delta":{"content":"是"}}]}

data: {"choices":[{"delta":{"content":"湖北"}}]}

data: [DONE]
```

**你要观察到的 5 件事：**
1. 每个 chunk 只带**一小段**文字（`delta.content`）
2. 行与行之间是**空行**（`\n\n`）分隔——这是事件边界
3. 有 `[DONE]` 结尾标记
4. 有的 chunk 里 `delta` 是空的（只有 `role` 或 `finish_reason`）
5. 网络抖动时，一行 JSON 可能被**劈成两半**到达——这就是为什么不能按 chunk 切

**做法 B：自己写一个假服务端（推荐，30 行）**
```js
// server.mjs —— node server.mjs
import http from 'node:http'
http.createServer((req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  })
  const text = '武汉是湖北省会，长江与汉江在此交汇。'
  let i = 0
  const timer = setInterval(() => {
    if (i >= text.length) {
      res.write('data: [DONE]\n\n'); clearInterval(timer); res.end(); return
    }
    const chunk = text.slice(i, i + 2); i += 2
    res.write(`data: ${JSON.stringify({ delta: chunk })}\n\n`)
  }, 60)
  req.on('close', () => clearInterval(timer))  // ← 关键：客户端断开要停
}).listen(3001)
```
然后用浏览器 `fetch` 去读。**这个 30 行的服务端，就是你整个作品集的 Mock 回放器的原型。**

### 2.3 Vue 响应式在"高频更新"下的真实开销 🔴

这是你作为 Vue 候选人**最能拉开差距**的一块，也是 D1 性能问题的根源。

**要搞懂 4 件事：**

1. **`ref` 是深代理**：`ref([{...}, {...}])` 会把每个对象、每个属性都包成 Proxy。1000 条消息 = 几千个 Proxy。
2. **每次写入都 `trigger`**：改一次 content，所有依赖它的 `computed` / 组件都要重跑。每秒 30 次 = 每秒 30 次重算。
3. **`shallowRef` 只代理最外层**：换整个值时触发，内部属性变了不管。**流式文本必须用它。**
4. **`markRaw` 让对象完全逃出响应式**：编辑器实例、ProseMirror 文档、第三方库对象都该用它。

**10 分钟验证实验**（一定要做，比看文档有用）：
```js
import { ref, shallowRef, triggerRef } from 'vue'

const a = ref({ text: '' })
const b = shallowRef({ text: '' })

console.time('ref')
for (let i = 0; i < 10000; i++) a.value.text += 'x'
console.timeEnd('ref')

console.time('shallowRef')
for (let i = 0; i < 10000; i++) { b.value.text += 'x'; triggerRef(b) }
console.timeEnd('shallowRef')
```
再把它接到一个 `computed(() => renderMarkdown(x))` 上，用 DevTools Performance 面板看长任务。

**自检**
- 为什么 `ref<Message[]>` 在流式场景是负担？
- `shallowRef` 改了内部属性为什么没更新？怎么手动触发？
- `computed` 里做 Markdown 解析为什么是灾难？

**资源**
- Vue 官方文档「深入响应式系统」（reactivity-in-depth）
- 《Vue.js 设计与实现》第 4 章（响应式原理）—— 中文，讲得比文档细
- Vue 官方文档「渲染机制」

### 2.4 顺手做一件事：把同类产品玩一遍 🔴（半天）

技术可以查，**产品感查不到**。花半天，把豆包 / Kimi / 通义 / ChatGPT 各用 30 分钟，专门盯这些细节并记笔记：

- 首字出来要等多久？等待时界面在干什么（骨架屏？光标闪烁？）
- "停止生成"按钮什么时候出现、点了之后已输出的内容保留吗
- "重新生成"是原地换还是新起一条
- 引用角标长什么样，点了去哪
- 代码块流式输出时会闪吗？怎么处理的
- 长对话滚动，往上翻会不会被强制拉回底部
- 断网了提示什么

**记 10 条。** 这 10 条会直接变成你 D1 的需求文档，也是面试时"你怎么理解 AI 产品体验"的答案。

---

## 3. L1 · D1 流式对话（边写边学，5 天）

### 3.1 流式读取 🟡

| 知识点 | 要懂到什么程度 |
|---|---|
| `fetch` 的 `response.body` | 它是 `ReadableStream`，不是字符串 |
| `getReader()` + `read()` | 返回 `{done, value}`，`value` 是 `Uint8Array` |
| `TextDecoder(..., {stream: true})` | 为什么必须带 `stream: true`（多字节字符会被切开） |
| **行缓冲** | 自己维护 buffer，按 `\n\n` 切事件，剩余部分留着等下一块 |
| `AbortController` | `signal` 传给 fetch；abort 后 `read()` 抛 `AbortError` |
| 顺序 | 解码 → 拼 buffer → 切事件 → 解析每行 `data:` → JSON.parse |

**自检**：为什么不能 `const text = await res.text()`？（答：那就不是流式了，会等到全部结束）

**验证实验**：拿 2.2 的假服务端，写 20 行客户端，把每个 chunk 打出来。再故意用 `setTimeout` 在服务端把一条消息拆成两次 `write`，看你的解析器会不会崩。

### 3.2 流的状态机 🟡

`idle → connecting → streaming → done | error | aborted`

- 用 TS 的 discriminated union 建模（`{status:'streaming', text:string}` 这种），不要用一堆 boolean
- 状态机的价值：**避免"非法状态"**（比如同时 streaming 又 done）
- 在 Pinia 里怎么放：状态 + 动作，不要放组件里

**自检**：用户点"停止"后，状态应该变成什么？已经生成的内容怎么处理？再点"发送"呢？

### 3.3 rAF 批处理 🟡

**问题**：1500 个 chunk = 1500 次 `ref` 赋值 = 1500 次渲染。React 那边叫"每 token setState"，Vue 这边一样会卡。

**方案**：
```
SSE 回调 → 只往普通变量 buffer 里追（零响应式开销）
        → requestAnimationFrame 里把 buffer 赋给 shallowRef + triggerRef
        → 一帧最多更新一次（约 16ms，60fps）
```
为什么用 rAF 不用 `setTimeout(0)`：rAF 和浏览器渲染节拍对齐，不会在渲染中途插入更新，也不会在后台标签页空转。

**自检**：如果用户切到别的标签页，rAF 会怎样？（答：暂停，所以流式内容会"攒着"，回来一次性刷新 —— 这是特性不是 bug，但要处理"回来时状态是否过期"）

### 3.4 Markdown 渲染管线 🟡

| 环节 | 用什么 | 注意 |
|---|---|---|
| 解析 | `markdown-it` | 配 `html: false` 更安全 |
| 代码高亮 | `shiki` | 异步，**别在流式过程中高亮**，等代码块闭合再做 |
| 公式 | `katex` | `$$` 未闭合时别渲染，否则报错 |
| 清洗 | `DOMPurify` | `v-html` 之前**必须**过一遍 |
| 渲染 | `v-html` 或转成 VNode | 复杂自定义块（如工具调用卡片）用 VNode 更灵活 |

**流式渲染的三个坑**：
1. 未闭合的 ``` 代码块 → 页面会乱，要自动补一个闭合
2. 未闭合的 `**` 加粗 → 文字会闪烁，考虑"只渲染到最后一个安全边界"
3. 表格没写完 → 会渲染成半张表，可以延迟到检测到表结束后再渲染

**自检**：为什么不能每个 chunk 都跑一次完整的 `markdown-it.render()`？（答：O(n²)，3000 字要解析 1500 次）

### 3.5 虚拟列表 🟡

- 原理：只渲染视口内 + 上下缓冲区的 N 条，用 padding/transform 撑开滚动高度
- 变高列表：需要测量每项高度 + 前缀和 + 二分查找定位
- 现成方案：`@tanstack/vue-virtual`（支持动态高度）
- **流式场景的特殊问题**：最后一条在长高，要"智能贴底"——用户没上滑时自动滚到底，上滑了就不要再拽他回来

**自检**：为什么虚拟列表不能用 `v-for` + `v-show`？（答：DOM 还在，没省）

### 3.6 其他零碎 🟡

- **IndexedDB**：`idb` 库，存会话和消息；理解"异步 API + 事务"和 localStorage 的区别
- **BroadcastChannel**：多标签页通信；做"只有一个 tab 在跑流"的选举
- **Pinia**：`storeToRefs` 保持响应性；不要解构 store
- **`useTemplateRef`**（Vue 3.5）取 DOM 引用

---

## 4. L2 · D2 编辑器（最难，7 天）

> 这一层是分水岭。写出来了，你的水平就明显高于"只会做后台管理"的候选人。

### 4.1 contenteditable 的坑 🟡（先踩一遍再上框架）

不用框架，先手写一个 50 行的 contenteditable 富文本，你会遇到：
- 光标跑掉
- 中文输入法（composition）过程中内容错乱
- 粘贴带一堆脏 HTML
- 回车生成奇怪的 div
- 撤销栈被意外清空

**踩过这些坑，你才知道 ProseMirror 在替你解决什么。**

**自检**：`compositionstart` / `compositionend` 分别在什么时候触发？为什么中文输入时必须监听？

### 4.2 ProseMirror 的核心模型 🟡

| 概念 | 一句话 | 为什么重要 |
|---|---|---|
| **Document** | 不可变的树，每次编辑产生新树 | 所以能轻松做撤销/协作 |
| **Schema** | 定义了允许哪些节点和标记 | 决定"能写出什么" |
| **Transaction** | 一次编辑的"意图"，可包含多个 Step | 一次 AI 插入 = 一个 transaction |
| **Step / StepMap** | 描述"哪段被替换成了哪段"，带位置映射 | **位置漂移问题的解药** |
| **Decoration** | 不改文档，只改"显示"（加 class / 内联样式） | **流式预览的正确姿势** |
| **Mapping** | 把旧位置映射到新位置 | 生成过程中前文变了，插入点不能漂 |

**自检**
- 为什么流式写入要用 Decoration 而不是直接改文档？（答：不产生 undo 记录，不破坏文档结构）
- `Mapping.map(pos)` 解决什么问题？

**资源**
- ProseMirror 官方 Guide（重点：Document、Transform、Decoration 三章）
- TipTap 文档（Vue 3 集成部分）
- 一篇中文的《ProseMirror 入门》（掘金上有几篇不错的）

### 4.3 TipTap 在 Vue 里的坑 🟡

```js
// ❌ 错：编辑器实例被 Vue 代理
const editor = ref(useEditor({ ... }))

// ✅ 对
const editor = shallowRef()
onMounted(() => { editor.value = markRaw(useEditor({ ... })) })
```
原因：ProseMirror 内部大量用 `===` 比较对象，Proxy 之后比较失效，表现为光标乱跳、扩展失灵。

**自检**：为什么第三方库实例普遍要 `markRaw`？

### 4.4 diff 🟡

- `diff-match-patch`：Google 的老库，够用
- 粒度问题：中文按字符 diff 会出现"半个词"高亮，体验差
  - 方案 A：先分词，再按词 diff
  - 方案 B：按句/段 diff，段内再字符 diff
- 展示：内联（红删绿增）vs 双栏对照，各有适用场景

**自检**：LCS（最长公共子序列）和 diff 的关系是什么？（不用能手写，能讲清思路即可）

### 4.5 版本历史 🟡

- 快照式：每次 AI 操作存一份完整文档（简单，占空间）
- 增量式：存 transaction（省空间，恢复麻烦）
- 4 年经验该有的判断：**先快照，够用；数据量大了再优化**

---

## 5. L3 · D3 知识库（5 天）

### 5.1 文件解析 🟡

| 格式 | 库 | 坑 |
|---|---|---|
| PDF | `pdfjs-dist` | 要配 worker；扫描件没有文本层；分栏顺序会乱 |
| DOCX | `mammoth` | 只保留语义结构，样式会丢 |
| MD/TXT | 直接读 | 编码问题（GBK） |

**Vite 里配 pdf.js worker**：
```js
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
GlobalWorkerOptions.workerSrc = workerUrl
```

**自检**：为什么 PDF 解析必须放 Worker？（答：大文件同步解析会冻结主线程十几秒）

### 5.2 切片策略 🟡

- 固定长度 + overlap（最简单，够用）
- 按标题层级切（结构化文档更好）
- 语义切分（复杂，先不做）

**要能回答**：chunk 太大 → 检索不准、浪费上下文；chunk 太小 → 语义不完整、召回碎片化。overlap 是为了防止"一句话被切断"。

### 5.3 embedding 与余弦相似度 🟡

- embedding：文本 → 高维向量（如 384 维）
- 余弦相似度：`cos(A,B) = A·B / (|A||B|)`，越接近 1 越相似
- 浏览器里跑：`@xenova/transformers` + `all-MiniLM-L6-v2`（约 25MB）
- **演示模式的取巧**：预计算几百条 chunk 的向量存 JSON，前端暴力算，10ms 内出结果

**自检**：为什么不能直接用关键词匹配代替向量检索？（答：同义词、语义改写匹配不上）

### 5.4 引用溯源 🟡（这个产品的灵魂）

链路：回答文本中的 `[1]` → chunk id → 原文 `{page, start, end}` → 高亮

**难点**：
- 模型输出的角标格式不一定是 `[1]`，要做容错解析
- PDF 文本层的坐标 → 高亮要用 `pdfjs` 的 text layer，不是简单 `Range`
- 跨页引用怎么展示

**自检**：如果模型编了一个不存在的 `[5]` 怎么办？（答：校验 + 降级展示，不能崩）

### 5.5 分片上传 / 断点续传 🟡（3 份 JD 的加分项）

- `File.slice(start, end)` 切片
- 并发控制（同时 3 个）
- 进度、暂停、恢复
- 分片存 IndexedDB（刷新后续传）
- 文件 hash（`crypto.subtle.digest`）做秒传判断 —— 注意大文件算 hash 很慢，要么放 Worker，要么只 hash 首尾几 MB

**自检**：断点续传的"断点"存在哪？为什么不能只存内存？

---

## 6. L4 · D4 Agent 工作流（4 天）

### 6.1 图与 DAG 🟡

- 有向无环图：节点 + 有向边，不能有环
- **环检测**：DFS 三色标记法（白/灰/黑），或用 Kahn 拓扑排序
- **拓扑执行**：入度为 0 的先跑，跑完减邻居入度
- 分支/并发：同一层可以并行 `Promise.all`

**自检**：为什么必须拒绝成环？如果用户非要连成环怎么办？（答：提示"工作流不能有循环"，而不是静默失败）

### 6.2 图编辑交互 🟡

- 用 `@vue-flow/core`（Vue 版 React Flow），别自己写
- 自定义节点：一个 Vue 组件
- 连线校验：`isValidConnection` 回调
- 画布性能：100 节点时只渲染视口内的

### 6.3 事件流驱动的 UI 🟡

执行时服务端推 `{nodeId, status, output}`，前端要**局部更新**：
- ❌ 整张图 `v-for` 重渲染
- ✅ 每个节点组件自己订阅自己的状态

**自检**：怎么让一个节点组件只在自己状态变化时重渲染？（答：`storeToRefs` + 精确 selector，或每个节点一个独立 store）

---

## 7. L5 · 工程化（4 天）

### 7.1 pnpm workspace 🟡
- `pnpm-workspace.yaml`
- `workspace:*` 协议
- 本地包引用后**要重新 build 才生效**（或用 `vite --watch`）

### 7.2 Vite 库模式 🟡
```js
build: {
  lib: { entry: 'src/index.ts', formats: ['es'] },
  rollupOptions: { external: ['vue'] }  // 别把 vue 打进去
}
```
- `exports` 字段、`types` 字段
- `peerDependencies` vs `dependencies` 的区别
- `.d.ts` 生成用 `vite-plugin-dts`

### 7.3 测试 🟡
- `Vitest` + `@vue/test-utils`
- **MSW mock SSE**：返回一个 `ReadableStream` 的 `Response`，这是关键技巧
- 覆盖率不是越高越好，测"状态机"和"解析器"这类纯逻辑最划算

### 7.4 埋点设计 🟡
- 指标定义：TTFT（首 token 延迟）、生成速率、中断率、重试率、错误码分布
- 上报时机：`navigator.sendBeacon`（页面卸载也能发）
- 采样与聚合：别一个事件发一次请求

**自检**：`sendBeacon` 和 `fetch(keepalive: true)` 的区别？什么场景用哪个？

---

## 8. L6 · 性能与监控（贯穿，边做边补）

| 知识点 | 要懂到什么程度 |
|---|---|
| `PerformanceObserver('longtask')` | 能取到 `entry.duration`，> 50ms 就是长任务 |
| `performance.mark/measure` | 给自己关心的流程打点 |
| INP | 交互到下次绘制的延迟，取代 FID 成为核心指标 |
| DevTools Performance | 会看火焰图、找到"谁占了主线程" |
| DevTools Memory | 会拍快照、看 detached DOM |
| `content-visibility: auto` | 跳过大段不在视口的内容渲染 |

**验证实验**：故意写一个 `for (let i=0;i<1e8;i++)` 同步循环，用 Performance 面板看它变成一个长任务块；然后用 `setTimeout` 切片，看它变成多个小块。

---

## 9. L7 · 加分项（有余力再碰）

- Node + Express 跑一个 SSE 代理（30 行）
- 三个必须知道的细节：关掉 compression、每 15s 发 `: ping`、`req.on('close')` 时 abort 上游
- `res.flushHeaders()` 为什么必须调
- Vercel Function / Cloudflare Worker 部署（国内访问不稳，要说明）

---

## 10. 三周预备节奏（如果你先想学再写）

| 天 | 内容 | 产出 |
|---|---|---|
| D1 | 2.1 十个概念 + 把同类产品玩一遍 | 10 条产品观察笔记 |
| D2 | 2.2 亲眼看 SSE + 自己写假服务端 | 一个能跑的 30 行 SSE server |
| D3 | 2.3 Vue 响应式实验 + 读官方响应式章节 | 10000 次更新的耗时对比数据 |
| D4-5 | 3.1 流式读取 + 3.3 rAF 批处理 | 一个能流式输出 Markdown 的 200 行 demo |
| D6-7 | 3.2 状态机 + 3.8 中断/重试 | 能停止、能重发的对话页 |
| D8-10 | 3.4 Markdown 管线 + 3.5 虚拟列表 | 1000 条消息不卡 |
| D11-14 | 4.1 contenteditable 踩坑 + 4.2 ProseMirror 概念 | 一个能插入 AI 结果的编辑器 |
| D15-17 | 5.1-5.3 文件解析 + 切片 + 向量 | 能上传 PDF 并检索 |
| D18-21 | 6.1-6.2 DAG + 画布 | 能连线的流程图 |

**关键建议：D4-5 那两天最重要。** 把"流式 Markdown 输出"跑通，你就跨过了最大的一道坎，后面都是加法。

---

## 11. 自检题库（能答上 25 题，就可以去面试了）

**流式**
1. 为什么不能 `await res.text()` 读流式响应？
2. `TextDecoder` 为什么要传 `{stream: true}`？
3. SSE 事件之间用什么分隔？为什么要维护行缓冲？
4. 服务端断流了，前端怎么知道？怎么重连？
5. 用户点"停止"，服务端怎么感知？
6. 为什么用 rAF 批处理而不是每次 chunk 都 setState？

**Vue**
7. `ref` 和 `shallowRef` 的差别，什么时候必须用后者？
8. `markRaw` 解决什么问题？举两个必须用的场景。
9. `computed` 里做重计算会有什么后果？
10. `triggerRef` 是干什么的？
11. Vue 的依赖收集和 React 的重渲染，各自在流式场景的问题是什么？

**渲染**
12. Markdown 流式渲染，未闭合的代码块怎么处理？
13. `v-html` 有什么风险？怎么防？
14. 虚拟列表为什么比 `v-show` 省？
15. 用户上滑时怎么避免被强制拉回底部？

**编辑器**
16. ProseMirror 的 Transaction 和 Decoration 分别是什么？
17. 为什么流式写入不能每个 token 提交一次 transaction？
18. 位置漂移是什么？`Mapping` 怎么解决？
19. 中文 diff 为什么要按词而不是按字符？
20. 为什么 TipTap 的 editor 实例要 `markRaw`？

**RAG**
21. chunk 太大/太小分别有什么问题？
22. 余弦相似度在算什么？
23. 引用角标怎么定位到 PDF 的具体位置？
24. 模型编了一个不存在的引用编号，怎么处理？

**Agent**
25. 怎么检测工作流有环？
26. 拓扑排序的执行顺序是怎么定的？
27. 节点状态高频更新，怎么避免整图重渲染？

**性能**
28. 什么是 Long Task？阈值多少？
29. INP 衡量的是什么？
30. 你怎么证明你的优化有效？（答：有前后对比数据）

---

## 12. 资源清单（少而精）

**必读**
- MDN 中文：`Server-sent events`、`Streams API`、`AbortController`
- Vue 官方文档：`深入响应式系统`、`渲染机制`
- ProseMirror 官方 Guide：Document / Transform / Decoration 三章

**强烈推荐**
- 《Vue.js 设计与实现》（霍春阳）—— 第 4 章响应式，中文写得极好
- web.dev 的 INP 与渲染性能文章
- DeepSeek 开放平台文档（中文、便宜，适合练手）

**按需查**
- TipTap 文档（Vue 3 集成）
- `@vue-flow/core` 文档
- `@tanstack/vue-virtual` 文档
- pdfjs-dist 的 examples

**别花时间**
- 任何讲"提示词 100 个技巧"的文章
- LangChain 教程
- 向量数据库对比测评

---

## 13. 最后一句

你 4 年 Vue，L1 之后的东西大部分是"新场景 + 老能力"。真正的新知识只有三块：**SSE 协议**、**ProseMirror 模型**、**AI 调用侧概念**。前两个各 3 天，后一个 1 天。

剩下的不是学出来的，是**调出来的**——性能问题、竞态、光标乱跳，都得自己踩一遍才会。
