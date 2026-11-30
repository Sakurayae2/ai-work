# AI 前端作品集规划 · Vue 版（4 年经验 / 全职求职）

> 上一版 [AI前端作品集规划.md](D:\aiwork\AI前端作品集规划.md) 是按 React 写的，本文件取代它。
> 目标：GitHub Pages 作品集 + **5 个 Vue 3 的 AI Demo**，覆盖市面上 AI 前端 JD 的高频要求。
> 节奏：**年前先做 2 个**（D1 流式对话 + D2 写作台），其余排到年后 —— 见 [年前冲刺时间表.md](D:\aiwork\年前冲刺时间表.md)。

---

## 0. 三个前置判断（先看这个，会影响你所有决策）

### ① 4 年经验，作品集要按「中级工程师」的标准做

方寸无忧那条 JD 写的是「1-3 年」。你 4 年、有完整项目经验，所以作品集不能停在「能跑就行」。

判断标准很简单：**一个 3 年经验的人打开你的作品集，应该是「学到了」，而不是「我也行」。**

这意味着不能只交页面，要交出**架构收口** —— 公共能力抽得出、性能测得出、测试跑得通（见 D5）。

### ② Vue 在 AI 赛道确实比 React 少，但不是没有

我扒到的在招岗位里，明确写 Vue 的有：世标认证「AI 应用开发工程师（Vue3 前端方向）」（[猎聘](https://www.liepin.com/job/1985695549.shtml)）、方寸无忧（React/Vue 都收）。另有两条 30-60K 的 AI 前端写的是「React 或 Vue3」。

**策略：**
- 主投明确写 Vue 的岗位（武汉 + 远程）
- 作品集里展示**框架无关的抽象能力**（第 5 个 Demo 会做这件事）
- 如果时间富余，最后补一个 React 小项目（2 周）能直接把可投岗位翻倍 —— 但不强求，先把 5 个 Vue 的做扎实

### ③ 作品集要证明的不是「我会 Vue」，而是「我能扛住 AI 交互的复杂度」

4 年经验的人，HR 默认你会 Vue。真正被卡的是这三件事：

1. **流**：SSE 断线、重试、中断、多标签同步、token 级渲染不卡
2. **文档**：富文本、Markdown、diff、选区映射、大文件
3. **工程**：组件抽得出来、监控埋得上、性能测得出、测试跑得通

5 个 Demo 就按这三条来配。

---

## 1. 我扒了 4 份在招 JD，高频要求长这样

**样本：**
- [A] 武汉·方寸无忧 9-12K（你发的截图）
- [B] 北京 30-60K AI 前端（[猎聘](https://www.liepin.com/a/79777029.shtml)）
- [C] 北京 30-40K 内容创作平台（[猎聘](https://www.liepin.com/a/80991383.shtml)）
- [D] 北京 9-10K AI 应用（Vue3 方向）（[猎聘](https://www.liepin.com/job/1985695549.shtml)）

| 要求 | 命中 | 原文措辞（摘） |
|---|---|---|
| **SSE / WebSocket / Fetch Stream 流式** | 4/4 | 「了解流式数据传输及内容展示机制，如 SSE、WebSocket 或 Fetch Stream」 |
| **对话 / 富文本 / Markdown / 流式内容展示** | 4/4 | 「对话交互、流式内容展示、富文本渲染、文件上传及多媒体处理」 |
| **AI 产品或工具类产品经验** | 4/4 | 「有 AI 产品、智能助手、知识库、效率工具的前端开发经验」 |
| **用 AI 编程工具 + 审查生成代码** | 4/4 | 「能说明使用过程、验证方式及效率改善；能修改和调试 AI 生成的代码」 |
| **性能优化** | 4/4 | 「关注前端性能、兼容性与稳定性，参与性能优化」 |
| **文件上传 / 大文件 / 分片 / OSS 直传** | 3/4 | 「分片上传、断点续传、OSS 直传或大文件处理」（多为加分项） |
| **监控 / 埋点 / 异常上报** | 3/4 | 「前端监控、性能分析、日志采集或用户行为埋点」 |
| **TypeScript** | 3/4 | 「具备 TypeScript 实际项目经验」 |
| **组件库 / 设计规范沉淀** | 2/4 | 「沉淀并维护前端设计规范与组件库」 |
| **Node / 全栈 / 简单接口** | 2/4 | 「具备一定服务端能力，可独立完成简单接口或脚本」 |
| **RAG / Agent / Prompt 认知** | 2/4 | 「对 Prompt、上下文管理、RAG 或 Agent 产品形态有一定认识」 |
| **加载 / 取消 / 失败重试 / 人工修正** | 2/4 | 「完善加载、取消、失败重试和人工修正体验」 |
| **pnpm workspace / Vitest** | 1/4 | 「参与 pnpm workspace 多包项目；用 Vitest 编写测试」 |
| **WPS / Office 插件** | 1/4 | 「WPS 插件的开发与维护」（针对 A） |
| **开源 / 技术博客 / 可展示项目** | 2/4 | 「有开源项目、技术博客或可展示的 AI 产品项目经验」 |

### 从表里能读出的结论

1. **「流式」是硬门槛，不是加分项。** 4 份 JD 全提，且措辞都是"经验"不是"了解概念"。这是你必须做实的第一件事。
2. **「富文本 / Markdown / 流式展示」是第二高频**，且和"对话"绑在一起。只会 `v-html` 渲染 markdown 会当场露怯。
3. **「AI 产品经验」被反复强调** —— 他们不缺会 Vue 的人，缺做过 AI 界面的人。你的 Demo 必须"看起来就像个 AI 产品"。
4. **「AI 编程工具 + 代码审查」出现 4/4**，而且措辞很具体（"说明使用过程、验证方式及效率改善"）。这条最好在作品集里单开一页讲。
5. **加分项集中在"文件/大文件/监控/埋点"** —— 这些是区分"业务仔"和"能扛事的人"的地方，而且**做起来不贵**，性价比极高。
6. **组件库/多包/测试只在 1-2 份里出现**，但那是 30-40K 岗位的原话。你 4 年了，这块要有。

---

## 2. 五个 Demo（定稿）

选型逻辑：**4 个业务 Demo 覆盖 AI 产品的四种主流形态 + 1 个底座 Demo 展示架构能力**。第 5 个是前 4 个的沉淀，所以越晚做越省时间。

| 编号 | 名称 | 形态 | 主打能力 | 覆盖 JD | 全职工期 |
|---|---|---|---|---|---|
| **D1** | **StreamChat** 流式对话工作台 | 对话 | SSE、流式渲染、中断重试、虚拟列表、埋点 | 全部 4 份的"流式" | 8 天 |
| **D2** | **DocWrite** AI 写作台 | 写作 | TipTap/ProseMirror、选区、diff、版本 | 富文本 / Markdown | 9 天 |
| **D3** | **RAG Insight** 知识库问答 | 知识库 | 文件解析、切片、引用溯源、大文件分片上传 | 文件上传 / 大文件 / RAG | 8 天 |
| **D4** | **FlowAgent** 智能体工作流 | Agent | 画布编排、DAG 调度、节点状态流 | Agent / 可视化 | 7 天 |
| **D5** | **Vue AI Kit** 组件库 + 文档站 | 底座 | composables、多包、测试、性能实验室 | 组件库 / 工程化 / 性能 | 7 天 |

**合计约 39 个工作日 ≈ 8 周**（含调试和录屏）。全职做，节奏是舒服的；想 6 周完成就砍 D4。

**五个都做同一个"AI 办公助手"的大主题下的不同侧面**，故事线是：

> 我先做了对话（D1），发现内容要能编辑，于是做了写作台（D2）；内容要有依据，于是接上知识库（D3）；单步 AI 不够，于是做了工作流（D4）；四个项目重复逻辑太多，最后抽成了组件库（D5）。

这个叙事比"我做了 5 个不相干的 demo"强 10 倍，面试时按这个顺序讲。

**WPS 插件怎么办？** 不作为 5 个之一。等你确认要面方寸无忧，**提前 3 天**做一个最小加载项（选中文字→AI 润色→写回），录屏 + 源码放进作品集当"专项小样"。投入 3 天，收益极高，但不值得占一个主名额。

---

## 3. 逐个详解

### D1 · StreamChat 流式对话工作台

**一句话**：不是套壳 ChatGPT，而是把流式对话的工程问题全部摊开解决一遍。

**覆盖**：SSE 协议、流式渲染、中断/重试、状态机、虚拟列表、性能监控埋点、错误兜底。

#### 功能

**MVP（3 天）**
- 输入 → 流式输出 → Markdown + 代码高亮 + 表格 + 公式
- 停止生成 / 重新生成 / 多轮上下文
- 会话列表（IndexedDB 持久化）、重命名、删除

**进阶（5 天，这才是差异）**
- **中断后继续生成**：保留已生成内容，从断点续写
- **失败重试**：指数退避，保留半截内容不清空
- **防串台**：切会话/切路由时 abort 旧流 + 请求序号校验
- **虚拟滚动**：1000+ 条消息 60fps
- **智能贴底**：用户上滑时不强制滚动到底（这是最容易被忽略、也最影响体验的细节）
- **多标签同步**：BroadcastChannel + 单标签选举（只有一个 tab 在跑流）
- **埋点**：TTFT（首 token 延迟）、生成速率、中断率、重试率、错误码分布
- **Token 估算 + 费用显示**、复制/导出 Markdown
- 思考过程折叠、工具调用卡片（running/done/error 三态）

#### Vue 技术栈

`Vue 3.5 + TS + Vite + Pinia + VueUse + UnoCSS + markdown-it + shiki + DOMPurify + @tanstack/vue-virtual + idb`

#### 三个能讲 5 分钟的难点

**难点 1：Vue 的响应式在流式场景是负债**

`ref<Message[]>([])` 会把 1000 条消息全部包成 Proxy。每秒 30 次 token 更新，每次都要过 `track/trigger`，还要触发依赖的 `computed` 重算 Markdown AST —— 主线程直接爆。

解法分三层：
- 流式中的文本**不进响应式**：用一个普通 `let buffer = ''` 累积，rAF 里一次性赋给 `shallowRef`，再 `triggerRef` 手动触发
- 历史消息 `markRaw` 或放 `shallowRef`，避免深代理
- Markdown **不要放 `computed`**（每次 token 都失效重算）；改成 rAF 节流 + 可选的 Worker 解析，并对已完成的段落做 AST 缓存

> 这一段能讲清楚，面试官就知道你是真写过流式，不是抄的。

**难点 2：SSE 解析的健壮性**

不能按 chunk 切（网络分包会把一行 JSON 劈成两半）。正确链路：`TextDecoder(stream: true)` 增量解码 → 维护行缓冲 → 按 `\n\n` 切事件 → 事件内按行取 `data:` 拼接 → `[DONE]` 终止。

还要处理：CRLF、多行 `data:`、注释心跳 `: ping`、`event:` 字段、服务端主动断流、403/429 的 JSON 错误体（流式接口报错时往往不是流）。

**难点 3：竞态与生命周期**

典型 bug：用户切走了，旧流还在往新会话里写。解法：`AbortController` + `requestId` 双保险，回调里 `if (id !== currentId) return`。再配合 `onBeforeUnmount` / `onBeforeRouteLeave` / `watch(sessionId)` 三处清理。

#### 验收数据（要写进作品集）
- 1000 条消息滚动稳定 60fps（DevTools FPS 曲线截图）
- 单次流式渲染的 Long Task 从 ~120ms 降到 < 20ms
- 断网 3 秒自动重连并续写，不重复输出
- Lighthouse Performance ≥ 90

---

### D2 · DocWrite AI 写作台

**一句话**：富文本 + AI 协作。对应 JD 里"智能写作"和"编辑交互"。

#### 功能

**MVP**
- TipTap 编辑器（标题/列表/引用/代码块/表格）
- 选中一段 → 气泡菜单（润色/扩写/精简/换语气）
- 结果以 **diff 内联预览**（红删绿增）→ 接受/拒绝/重来
- 流式写入，可中断

**进阶**
- 斜杠命令 `/` 唤起 AI 指令面板
- **选区跟随**：生成时正文在长，插入点不能漂
- 版本历史：每次 AI 操作一个快照，可回滚、可对比
- Markdown/HTML 导入导出、字数与阅读时长、文档大纲
- 选中内容作为上下文追问（"再正式一点"）

#### 技术栈

`Vue 3 + @tiptap/vue-3 + @tiptap/starter-kit + diff-match-patch + Pinia`

#### 三个难点

**难点 1（Vue 特有，很多人踩）：TipTap 实例必须 `markRaw`**

`const editor = ref(useEditor(...))` 会让编辑器实例被 Vue 包成 Proxy，ProseMirror 内部大量依赖对象 identity 比较（`===`），代理后直接行为异常、光标乱跳、扩展失效。

正确写法：`const editor = shallowRef<Editor>()`，或创建后 `markRaw(editor)`。

> 这个坑说出来，写 Vue + 富文本的面试官会点头。

**难点 2：流式写入不能每 token commit 一次 transaction**

ProseMirror 每 commit 一次就推一次 undo 栈，1000 次 = 撤销要按 1000 下。

方案：流式期间用 **Decoration 做预览**（不进入文档模型，不产生 undo）→ 结束后一次 `replaceWith` 提交 → 手动合并 undo 组。

**难点 3：位置映射 + 中文 diff**

生成过程中文档在变，之前算的插入区间会失效 → 用 ProseMirror `Mapping` / `StepMap` 把位置带过去。
中文 diff 用字符级会出现"半个词高亮"，改成**词级（分词）或句级**，配双栏对照 + 逐段接受。

#### 验收
- 中文 diff 可读性（截图对比字符级 vs 词级）
- 100 次 AI 修改后撤销仍可用（undo 深度合理）
- 生成中手动编辑文档不崩、不串位

---

### D3 · RAG Insight 知识库问答

**一句话**：证明你理解 RAG 的**每一段**，不是只会调 `/chat`。

#### 功能

**MVP**
- 拖拽上传 PDF/DOCX/MD → **前端解析**
- 切片可视化（可调 chunk size / overlap，直观看到"切得好不好"）
- 提问 → 回答带 `[1][2]` 角标 → 点击定位原文并高亮
- 检索结果列表带相关度分数

**进阶**
- **大文件分片上传 + 断点续传**（这条直接命中 3 份 JD 的加分项）
  - `File.slice` 切片 → 并发 3 个 → 进度条 → 暂停/恢复 → 刷新后续传
  - 分片存 IndexedDB，用文件 hash 做秒传判断
- 多文档、按文档过滤、无答案时明确拒答
- 引用 hover 预览、跨页高亮

#### 技术栈

`Vue 3 + pdfjs-dist + mammoth + Web Worker + IndexedDB(idb) + 自写向量检索`

#### 三个难点

**难点 1：前端解析大文件不能阻塞主线程**

一个 50MB PDF 在主线程解析 = 页面卡死 10 秒。方案：Worker 里解析、`postMessage` 流式回传进度、页面保持可交互。切片同理。

**难点 2：引用溯源链路**

回答里的角标 → `chunkId` → 原文 `page + charOffset` → `Range` 高亮。中间任何一环对不上，角标点了没反应，体验直接崩。要设计稳定的 chunk 数据结构（`{id, docId, page, start, end, text}`）。

**难点 3：没有后端怎么做检索**

演示模式：预计算几百条 chunk 的 embedding 存 JSON，暴力余弦相似度 < 10ms，完全够用。
或用 `@xenova/transformers` 在浏览器跑 `all-MiniLM-L6-v2`（约 25MB，首次加载后缓存）。

#### 验收
- 50MB PDF 上传不卡主线程（有进度、可暂停）
- 角标点击 100% 命中原文
- 无答案时明确拒答，不硬编

---

### D4 · FlowAgent 智能体工作流画布

**一句话**：把 JD 里"Agent"这个虚词做成看得见的东西。

#### 功能

**MVP**
- 画布：开始 / LLM / 工具调用 / 条件分支 / 结束，拖拽 + 连线
- 节点配置面板（模型、提示词、工具参数）
- 运行 → 节点依次高亮（pending/running/success/error）
- 右侧执行日志流式追加

**进阶**
- 环检测（拓扑排序，非法连线直接拒绝并提示）
- 单步执行、断点、失败节点重试
- 导入导出 JSON（工作流即配置）
- 运行历史与耗时统计

#### 技术栈

`Vue 3 + @vue-flow/core + Pinia + 自写 DAG 调度器`

#### 三个难点

1. **DAG 执行**：拓扑排序检测环 → 分层并发执行 → 分支结果合并
2. **节点状态高频更新导致整图 patch**：每个节点组件自己订阅自己的状态（`storeToRefs` 精确到节点），不能整张图 `v-for` 重渲染；配 `v-memo` 兜底
3. **画布性能**：100 节点时的连线重算与视口裁剪（只渲染视口内的节点）

#### 验收
- 100 节点画布拖拽 60fps
- 环检测给出人话提示
- 执行中可中止，未执行节点标记 skipped

---

### D5 · Vue AI Kit（组件库 + Composables + 文档站）

**一句话**：前四个 Demo 的沉淀。这是**4 年经验该有的架构收口**，也是最容易被低估的一个。

#### 内容

**1. Composables（核心资产）**
- `useChatStream()` — SSE 客户端封装：状态机、重试、abort、续写
- `useStreamMarkdown()` — buffer + rAF + Worker 的流式渲染
- `useVirtualChat()` — 对话场景的虚拟滚动 + 贴底
- `useChunkUpload()` — 分片上传 + 断点续传
- `useTrack()` — 埋点（TTFT / 中断率 / 重试率 / 错误码）

**2. 组件**
`<AiMessage>` `<StreamingText>` `<StreamingMarkdown>` `<CitationList>` `<ToolCallCard>` `<PromptInput>` `<TokenCounter>`

**3. 文档站（VitePress）**
- 每个组件的 API、用法、可交互示例
- **性能实验室页**：同一段 3000 字回答，4 种渲染策略并排跑（每 chunk setState / buffer+rAF / Worker / 增量渲染），实时显示 FPS、Long Task、内存 —— 把"性能优化"这件事变成可视化证据
- 一页「React 迁移对照表」：`useChatStream` ↔ React hooks 版本，展示抽象能力不是绑死在 Vue 上

#### 技术栈

`pnpm workspace + Vite library mode + Vue 3 + VitePress + Vitest + @vue/test-utils + Changesets + GH Actions`

#### 三个难点

1. **库的 API 设计**：composable 返回什么（`readonly` 的 state + 方法）、SSR 安全（不碰 `window`）、tree-shaking（`sideEffects: false`、按需导出）
2. **打包**：Vite library mode 多入口、`exports` 字段、`.d.ts` 生成、`peerDependencies` 处理 —— 这些是"做过库"和"用过库"的分水岭
3. **测试与发版**：Vitest 单测 + MSW mock SSE 流 + Changesets 版本管理

#### 为什么值得单独做一个

- 直接对应 JD 原文「沉淀并维护前端设计规范与组件库」
- 直接对应「pnpm workspace 多包项目」
- 是你 4 年经验的**证据**：能提炼、能抽象、能维护
- 面试时你可以说"这 5 个项目我一开始写了 5 遍流式逻辑，后来抽成了一个 composable，代码量降了 60%"

---

## 4. 共用底座：Monorepo 结构

```
apps/
  site/          # 作品集站点（VitePress 或自写 Vue SPA）
  chat/          # D1
  writer/        # D2
  rag/           # D3
  flow/          # D4
  docs/          # D5 文档站
packages/
  ai-core/       # 模型适配层 + Mock 流回放器（5 个 app 共用）
  ai-ui/         # D5 的组件与 composables
  stream/        # SSE 客户端（也可并入 ai-core）
  mock/          # 预录的真实响应数据
```

> **`ai-core` 里的 Mock 回放器是整个作品集的生命线**：把真实响应录成 `[{delay, delta}]`，还原首 token 延迟、逐字输出、偶发失败。面试官点开就能玩，不需要任何 Key。这件事本身就是"产品思维"的体现。

---

## 5. Vue 技术栈选型

| 用途 | 选择 | 理由 / 替代 |
|---|---|---|
| 框架 | Vue 3.5 + TS | 你已会；用 `<script setup>` + 泛型组件 |
| 构建 | Vite 6 | 快；lib mode 做 D5 |
| 状态 | Pinia | 大对象用 `shallowRef`/`markRaw` 规避深代理 |
| 路由 | Vue Router 4（hash 模式） | Pages 上刷新不 404 |
| UI | **自写 + UnoCSS** | 别用 Element Plus 做 AI 产品，一眼"后台模板"；D3/D4 可局部用 |
| 工具 | VueUse | `useResizeObserver`/`useIntersectionObserver` 直接用 |
| Markdown | markdown-it + shiki | shiki 主题好看；注意异步高亮别阻塞 |
| 清洗 | DOMPurify | **必须**，`v-html` 前过一遍 |
| 编辑器 | @tiptap/vue-3 | 有 Vue 绑定，且能讲 ProseMirror |
| 画布 | @vue-flow/core | Vue 版 React Flow，省 2 周 |
| 虚拟列表 | @tanstack/vue-virtual | 或 vue-virtual-scroller |
| 图表 | ECharts + vue-echarts | D4 的执行耗时图、D5 的性能曲线 |
| 存储 | idb（IndexedDB） | 比 Dexie 轻；会话、分片都用它 |
| PDF/DOCX | pdfjs-dist / mammoth | 注意 worker 配置 |
| 测试 | Vitest + @vue/test-utils + MSW + Playwright | MSW 能 mock SSE |
| 文档 | VitePress | D5 文档站 |
| CI | GitHub Actions + deploy-pages | 顺带跑 lint/type/test |

---

## 6. 知识地图（Vue 候选人专版）

### 6.1 Vue 3（必须能讲原理，不能只讲用法）
- [必] **响应式原理**：Proxy 的 `get/set`、`track/trigger`、`effect`、依赖收集粒度
- [必] `ref` / `shallowRef` / `reactive` / `shallowReactive` / `markRaw` / `toRaw` 的**适用边界**（这是 D1 的核心）
- [必] `computed` 的缓存与失效时机；为什么不能在里面做重活
- [必] `watch` vs `watchEffect`、`flush: 'pre' | 'post' | 'sync'`、`deep` 的代价
- [必] 组件更新机制：patch、diff、`v-memo`、`v-once`、`KeepAlive`
- [必] 编译优化：静态提升、PatchFlag、Block Tree（能讲 = 明显加分）
- [必] 组合式 API 设计：composable 的边界、`provide/inject`、`defineModel`、`useTemplateRef`
- [必] Pinia：store 设计、`storeToRefs`、`$subscribe` 的性能陷阱
- [加] Vue 3.5 新特性（`useTemplateRef`、响应式 props 解构）
- [加] Vue vs React：响应式 vs 不可变、依赖收集 vs 手动优化（必问题）

### 6.2 流式与网络（最核心）
- [必] SSE 协议：`text/event-stream`、`data:` / `event:` / `id:` / `retry:`、`Last-Event-ID`
- [必] `fetch` + `ReadableStream` + `TextDecoder(stream: true)`
- [必] SSE vs WebSocket vs 轮询的选型
- [必] 断线重连、心跳、幂等重试、背压
- [必] `AbortController` 与取消传播
- [必] HTTP 缓存、CORS 预检、`keep-alive`

### 6.3 渲染与性能
- [必] 关键渲染路径、重排/重绘/合成、layer 提升
- [必] 长任务与调度：`rAF`、`scheduler.postTask`、`MessageChannel`、`requestIdleCallback`
- [必] Performance 面板：火焰图、Long Task、INP、内存快照
- [必] 虚拟滚动原理 + 变高列表的偏移计算
- [加] `content-visibility`、`contain`、`will-change`

### 6.4 编辑器与文档
- [必] contenteditable 的坑：Range/Selection、输入法 composition、粘贴清洗、undo 栈
- [必] ProseMirror：Document/Schema/Transaction/Decoration/**Mapping**
- [必] TipTap 扩展开发（自定义 node/mark/command）
- [必] Markdown 管线 + XSS 防护
- [必] diff：字符级 vs 词级、双栏对照
- [加] pdf.js 文本层、mammoth、docx-preview

### 6.5 AI 应用（够用即可，别陷太深）
- [必] LLM 基础：token、上下文窗口、temperature/top_p、system prompt、多轮裁剪
- [必] 提示词：结构化模板、few-shot、JSON 输出约束
- [必] Function Calling / Tool Use
- [必] RAG 全流程：解析 → 切片 → embedding → 召回 → rerank → 引用
- [必] Agent：ReAct、plan-execute、工作流 DAG、human-in-the-loop
- [必] 幻觉与引用、拒答策略
- [加] 成本与延迟：TTFT、prompt caching、小模型路由

### 6.6 工程化
- [必] pnpm workspace、本地包引用、`exports` 字段
- [必] Vite library mode、`.d.ts` 生成、`peerDependencies`
- [必] Vitest + Vue Test Utils + **MSW mock SSE**
- [必] ESLint/Prettier/Husky/lint-staged
- [必] GitHub Actions：lint → typecheck → test → build → deploy
- [加] Changesets 发版、Lighthouse CI

### 6.7 全栈（加分）
- [必] Node + Express：中间件、流式响应、`res.flushHeaders()`
- [必] SSE 透传不发愁的三个细节：关 compression、心跳 `: ping`、`req.on('close')` 时 abort 上游
- [加] Vercel Function / Cloudflare Worker 部署

---

## 7. 七周全职计划

| 周 | 主线 | 产出 | 周末验收 |
|---|---|---|---|
| W1 | 地基 + D1 MVP | monorepo、`ai-core`（含 Mock 回放）、站点骨架、Actions 自动部署 | 线上能打开，D1 能流式对话 |
| W2 | D1 完成 | 中断续写、重试、虚拟列表、贴底、埋点 | 1000 条不卡；断网可续 |
| W3 | D1 收尾 + D2 开工 | 录屏 v1、D2 编辑器骨架 + 选区 AI | 能选中改写 |
| W4 | D2 主力 | diff 预览、接受/拒绝、版本历史 | 中文 diff 可读；撤销正常 |
| W5 | D3 | 解析、切片、引用溯源、分片上传 | 50MB 不卡；角标 100% 命中 |
| W6 | D4 | 画布、DAG、节点状态、日志流 | 100 节点 60fps |
| W7 | D5 + 内容 | 抽库、文档站、性能实验室、3 篇文章、简历 | 5 个 Demo 全部免 Key 可玩 |

**节奏建议**
- 每周五录一次屏（30 秒），别等到最后集中补 —— 那时候你会改到面目全非，重新录很痛苦
- 每完成一个 Demo 就写 300 字「难点记录」，最后直接拼成文章，不要事后回忆
- 每两周刷一次 Lighthouse，把分数截图存档（要做"性能优化"的证据链）

**如果时间只剩 3 周**：W1-W2 的 D1 + D5 的 `useChatStream` + 一个性能实验室页面。一个做透，好过五个半成品。

---

## 8. 简历与面试（Vue 候选人专版）

### 简历怎么写

> - 独立设计并实现 5 个 AI 应用 Demo（Vue 3 + TS + Vite），沉淀为组件库 Vue AI Kit（pnpm workspace 多包 + VitePress 文档 + Vitest 测试）。
> - 自研 SSE 客户端：支持流式渲染、中断续写、指数退避重试与多标签同步；通过 `shallowRef` + rAF 批处理 + Worker 解析，单次流式渲染 Long Task 由 120ms 降至 18ms，1000 条消息稳定 60fps。
> - 基于 ProseMirror/TipTap 实现 AI 写作台，支持选区改写、词级 diff 预览与版本回滚；解决流式写入导致的 undo 栈爆炸与选区漂移问题。
> - 知识库问答支持前端解析 PDF/DOCX、切片可视化与引用溯源；实现 50MB 文件分片上传与断点续传。
> - 建立 TTFT / 中断率 / 重试率埋点体系，Lighthouse 四项 90+。

### 讲项目的结构（5 分钟）

1. 背景一句话（30s）：解决谁的什么问题
2. **一个难点**（2min）：现象 → 定位 → 方案 → 取舍
3. 数据（30s）：优化前后对比
4. 反思（1min）：哪里没做好、重做会怎么改

只讲一个难点，讲透。不要流水账列功能。

### 必被追问的 12 个问题

1. 为什么用 `shallowRef` 不用 `ref`？深代理到底慢在哪？
2. Vue 的依赖收集和 React 的重渲染，在流式场景下各自的问题是什么？
3. 流式渲染怎么避免卡顿？为什么用 rAF 不用 `setTimeout(0)`？
4. 点"停止"后服务端怎么知道要停？（连接关闭 → `req.on('close')` → abort 上游）
5. 断线重连怎么保证不重复输出？（messageId + 已生成长度）
6. 多个标签页同时开着，怎么保证只有一个在生成？
7. `v-html` 渲染 Markdown 怎么防 XSS？
8. 富文本里 AI 流式插入，位置怎么不漂？
9. 为什么 TipTap 实例要 `markRaw`？
10. RAG 的引用怎么定位到 PDF 的具体位置？
11. 你怎么评估一个 AI 功能"好用"？（TTFT、完成率、重试率、人工修正率）
12. 你这些 Demo 的 Key 怎么管的？（引出三种模式的设计）

### Vue 候选人的加分话术

> "我选 Vue 是因为团队栈，但流式这套东西和框架无关。我在 `useChatStream` 里把协议层、状态机、渲染节流做成了框架无关的模块，React 侧只需要换个 adapter（文档站里有对照表）。"

这句话直接消解"只会 Vue"的顾虑。

---

## 9. 避坑

**不要**
- ❌ 用 Element Plus 搭 AI 对话界面（一眼后台模板，减分）
- ❌ `v-html` 直接渲染模型输出（XSS，且会被追问）
- ❌ 每个 token 改 `ref` 然后 `computed` 重算 Markdown（必卡）
- ❌ 做完 5 个但每个都只有"能对话"
- ❌ 依赖真实 API 才能演示

**要**
- ✅ 每个 Demo 有 Demo 模式（预录流回放），零配置可玩
- ✅ 每个 Demo 有 30 秒录屏 + 一页"难点剖析"
- ✅ 有数据：FPS、Long Task、Lighthouse、包体积、测试覆盖率
- ✅ README 写架构图和取舍，不是只有 `pnpm install`
- ✅ Vite 的 `base` 配成 `/<repo>/`（不配就是线上白屏，第一大坑）
- ✅ 中文排版干净：中英文加空格、标点统一、无错别字

---

## 10. 参考

- [武汉·方寸无忧 前端开发工程师（截图）]
- [北京 AI 前端 30-60K](https://www.liepin.com/a/79777029.shtml)
- [北京 内容创作平台 AI 前端 30-40K](https://www.liepin.com/a/80991383.shtml)
- [北京 AI 应用开发（Vue3 方向）](https://www.liepin.com/job/1985695549.shtml)
- MDN：Streams、Server-sent events、AbortController
- Vue 官方文档「深入响应式系统」「渲染机制」
- ProseMirror Guide（Transform / Decoration / Mapping）
- TipTap Vue 3 文档、@vue-flow/core 文档
- web.dev：INP、渲染性能
