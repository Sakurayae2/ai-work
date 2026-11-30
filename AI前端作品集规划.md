# AI 前端作品集规划（武汉 · 1-3 年 · AI 产品方向）

> 目标岗位：方寸无忧「前端开发工程师」（9-12K，武汉·武昌·积玉桥，1-3 年，React）
> 交付物：GitHub Pages 上的个人作品集站点 + 4~6 个可在线体验、可讲深度的 Demo

---

## 0. 先给结论

**三条判断：**

1. **这家公司要的不是"会写页面的人"，而是"能把 AI 能力落到前端交互里的人"。**
   JD 八条职责里有五条围绕对话 / 智能写作 / 知识库 / WPS 插件 / 流式输出，五条加分项全是 AI 场景。所以作品集的主线必须是 **AI 交互**，而不是通用后台管理系统。

2. **GitHub Pages 只能托管静态文件，没有后端、不能存 Key。**
   必须先设计"**无后端也能完整演示**"的架构（Mock 流回放 + 用户自填 Key + 可选 Serverless 代理）。这一条不想清楚，Demo 在面试官电脑上大概率白屏或转圈。

3. **面试官只会给你 3 分钟。**
   每个 Demo 配 30 秒录屏 + 一页"难点剖析"，价值远大于多写三个 CRUD。

**如果只做 4 个，做这套：**

> **D1 流式对话工作台 + D2 AI 写作台 + D5 WPS 风格文档助手 + D6 流式渲染性能实验室**

正好覆盖对方四条产品线（对话 / 写作 / 插件 / 性能），且每一个都能讲出别人讲不出的技术细节。

**如果只做 2 个：** D1 + D6。一个证明"能落地"，一个证明"懂原理"。

---

## 1. 岗位拆解：面试官到底在确认什么

| JD 原文 | 真实考察点 | 用什么证明 |
|---|---|---|
| 职责 2：优化流式输出、内容展示、人机交互 | 懂不懂 token 级渲染的性能与状态管理 | D1、D6 |
| 职责 3：WPS 插件开发与维护 | 懂不懂"宿主环境里的前端"、选区与文档 API | D5 |
| 职责 3：文档内容读写、编辑交互、AI 集成 | 富文本、Range/Selection、修订、diff | D2、D5 |
| 职责 4/5：Node.js 服务、接口聚合、第三方接入 | 能不能自己写 BFF、透传 SSE | D7 |
| 职责 6：性能、兼容性、线上问题排查 | 会不会用 Performance 面板定位问题 | D6 |
| 要求 6：SSE/WebSocket、流式响应、中断重试、状态同步 | 流式协议的工程细节 | D1 |
| 要求 7：LLM / 提示词 / RAG / Agent | 是"只调过 API"还是"理解产品" | D3、D4、D8 |
| 要求 8：AI 工具辅助开发 + 代码审查 | 有没有成熟的 AI 协作方法论 | D9 + 技术文章 |
| 加分：富文本 / Markdown / 大文件 | 编辑器与渲染管线功底 | D2、D3 |

**一句话人设定位**（写在首页）：

> 1-3 年前端，专注 **AI 应用的流式交互与文档场景**：把大模型的"流"稳定、流畅、可中断地送进浏览器，并落到对话、写作、知识库、文档插件四类界面里。

---

## 2. 三条硬约束 → 架构决策

### 约束 1：Pages 是纯静态托管

- **多 Demo 单仓库**：`pnpm workspace` + Vite 多入口，构建产物统一到 `dist/`。
- **子路径部署**：项目页路径是 `/<repo>/`，Vite 必须配 `base: '/<repo>/'`，否则资源全 404（这是最常见的翻车点）。
- **SPA 路由 404**：用 HashRouter，或把 `index.html` 复制成 `404.html` 的经典 hack。
- **大文件不进仓库**：PDF 样例、演示数据放 CDN 或按需 `import()`；单文件别超过 10MB。
- **部署**：GitHub Actions + `actions/deploy-pages`，push 即发布。

### 约束 2：API Key 绝不能进仓库

三种模式并存，用 UI 开关切换：

| 模式 | 做法 | 用途 |
|---|---|---|
| **Demo 模式（默认）** | 预录的真实 SSE 流，本地回放（含打字节奏、延迟、错误） | 面试官点开就能用，零配置、零费用 |
| **自带 Key** | 用户粘贴 Key 存 `localStorage`，直连 OpenAI 兼容接口 | 想真跑的时候用；注意部分厂商不允许浏览器直连（CORS） |
| **代理模式** | 自建 Serverless（Vercel Function / Cloudflare Worker）转发，Key 在服务端 | 展示后端能力，顺便做限流防刷 |

> 演示模式是设计的重点：把真实响应录成 `[{delay, delta}]` 数组，逼真还原首 token 延迟、逐字输出、偶发错误。**这是"产品思维"的体现，面试官会问你怎么做的。**

### 约束 3：国内访问 GitHub Pages 不稳定

- 绑自定义域名 + Cloudflare CDN；
- 准备 Gitee Pages / Vercel 镜像备份；
- **最重要**：仓库里提供 `pnpm preview` 一键本地启动 + 全程录屏。面试现场不赌网络。

---

## 3. Demo 总览

| 编号 | 名称 | 一句话 | 对标 JD | 难度 | 工时 | 优先级 |
|---|---|---|---|---|---|---|
| **D1** | 流式对话工作台 StreamChat | 把"流"做稳：中断、重试、续写、千条消息不卡 | 职责 2、要求 6 | ★★★★ | 6-8 天 | **P0** |
| **D2** | AI 写作台 DocWrite | 富文本 + 选区 AI 改写 + diff 预览接受/拒绝 | 职责 3、加分 3 | ★★★★★ | 8-10 天 | **P0** |
| **D3** | 知识库问答 RAG Insight | 上传文档 → 切片 → 问答 → 引用角标定位原文 | 职责 2、要求 7 | ★★★★ | 6-8 天 | **P1** |
| **D4** | Agent 工作流画布 FlowAgent | 拖拽编排节点，实时看每个节点的执行状态 | 要求 7、加分 2 | ★★★★ | 6-7 天 | P1 |
| **D5** | WPS 风格文档助手 DocPilot | 模拟 WPS 任务窗格：选中→AI→修订→接受 | 职责 3、加分 1 | ★★★★ | 6-8 天 | **P0（针对这家）** |
| **D6** | 流式渲染性能实验室 StreamLab | 4 种渲染策略同场对比，实时 FPS/LongTask | 职责 6、要求 2 | ★★★ | 4-5 天 | **P0** |
| **D7** | LLM 网关 Gateway | Express/NestJS 透传 SSE、多厂商适配、限流 | 职责 4/5 | ★★★ | 4-5 天 | P2 |
| **D8** | 提示词调试台 PromptLab | 参数调节 + 多模型并排 + token 费用估算 | 要求 7 | ★★ | 2 天 | P2 |
| **D9** | 研发效能页 + AI Review 工具 | 展示"我怎么用 AI 写这个站" | 要求 8、加分 5 | ★★ | 2-3 天 | P1 |
| D10 | 语音/多模态（可选） | 语音输入 + TTS 朗读 + 图片理解 | 加分 2 | ★★★ | 4 天 | P3 |
| D11 | 浏览器本地模型（可选） | WebLLM 离线跑小模型 | 差异化 | ★★★ | 3 天 | P3 |

> 工时按"业余每周 15 小时"估算。全职找工作可整体压缩 40%。

---

## 4. 逐个 Demo 详解

### D1 · 流式对话工作台 StreamChat ★旗舰

**定位**：不是"又一个 ChatGPT 套壳"，而是**把流式对话的工程问题全部摊开解决一遍**。

**MVP（2 天能跑）**
- 输入 → 流式输出 → Markdown 渲染 + 代码高亮 + 表格
- 停止生成、重新生成、多轮上下文
- 会话列表（本地持久化）、删除/重命名

**进阶（拉开差距的部分）**
- **中断后"继续生成"**：保留已生成内容，从断点续写
- **失败重试**：指数退避，保留半截内容，不清空
- **防串台**：切换会话时 abort 旧请求 + 请求序号校验（典型 bug：切走了还在往新会话里写）
- **虚拟滚动**：1000+ 条消息稳定 60fps
- **多标签同步**：BroadcastChannel + 主标签选举（只有一个标签在跑流）
- **Token 估算与成本显示**、复制为 Markdown、导出
- **思考过程折叠**、**工具调用卡片**（running / done / error 三态）
- 移动端适配（软键盘顶起、滚动锚定）

**技术栈**：React 18 + TS + Vite + Zustand + Tailwind + shiki + remark/rehype + DOMPurify + Dexie + @tanstack/react-virtual

**三个能讲 5 分钟的难点**

1. **SSE 解析的健壮性**
   不能按 chunk 切分（网络分包会把一行 JSON 劈成两半）。正确做法：`TextDecoder(stream: true)` 增量解码 → 维护行缓冲 → 按 `\n\n` 切事件 → 每个事件里按行取 `data:` 拼接 → `[DONE]` 终止。
   还要处理：CRLF、多行 `data:`、注释心跳行 `: ping`、`event:` 字段、服务端主动断流。

2. **渲染性能：每 token setState 是灾难**
   一条 3000 字回答 ≈ 1500 个 chunk，React 会渲染 1500 次 Markdown AST。
   方案分层：**buffer + `requestAnimationFrame` 批量 flush**（约 30fps 足够肉眼流畅）→ **Markdown 解析放 Web Worker** → **代码块高亮延迟到流结束** → **未闭合的 ``` 自动补全**避免闪烁 → `useDeferredValue` 把渲染降到低优先级。
   数据：优化前后 long task 从 ~120ms/次 降到 < 20ms，输入框不卡。

3. **流的状态机**
   `idle → connecting → streaming → done / error / aborted` 六态，用 discriminated union 建模。
   `AbortController` + 请求 id；重试必须幂等（复用同一 messageId）；刷新页面要能恢复"生成中"。

**验收标准**
- Lighthouse Performance ≥ 90
- 1000 条消息滚动不掉帧（DevTools FPS 绿）
- 断网 3 秒自动重连并继续，不重复输出
- Chrome / Edge / Safari / 移动端表现一致

---

### D2 · AI 写作台 DocWrite ★旗舰（最难）

**定位**：富文本编辑器 + AI 协作。这是 JD 里"智能写作"和"编辑交互"的直接对应物。

**MVP**
- TipTap 编辑器（标题/加粗/列表/引用/代码块）
- 选中一段 → 气泡菜单（润色 / 扩写 / 精简 / 改写语气）
- 结果以 **diff 形式内联预览**（红删绿增）→ 接受 / 拒绝 / 重新生成
- 流式写入（逐字出现，可中断）

**进阶**
- **斜杠命令**（`/` 唤起 AI 指令面板）
- **选区跟随**：流式生成时正文在增长，插入点不能漂
- **版本历史**：每次 AI 操作生成快照，可回滚、可对比
- Markdown / HTML 导入导出、字数与阅读时长、文档大纲
- 选中内容作为上下文继续追问（"再正式一点"）

**技术栈**：TipTap（ProseMirror）+ React + Zustand + diff-match-patch（或自写 LCS）

**三个难点**

1. **不能每个 token 提交一次 transaction**
   ProseMirror 每次 transaction 都推 undo 栈，1000 次 = 撤销要按 1000 下。
   方案：流式期间用 **Decoration 做预览**（不进入文档模型），结束后一次 `replaceWith` 提交，并手动合并 undo 组。

2. **位置映射**
   生成过程中文档在变，之前算好的插入区间会失效。用 ProseMirror 的 `Mapping` / `StepMap` 把位置"带过去"。

3. **中文 diff 的粒度**
   字符级 diff 在中文上会出现"半个词高亮"的难看效果。用词级（分词）或句级 diff，配双栏对照 + "逐段接受"。

**面试讲法**
- 为什么不用 `textarea` + 字符串替换（选区、撤销、粘贴、输入法全要自己造）
- 协同编辑的边界：OT 与 CRDT（Yjs）分别解决什么问题，什么时候不需要

---

### D3 · 知识库问答 RAG Insight

**定位**：证明你理解 RAG 的**每一段**，而不是只会调一个 `/chat` 接口。

**MVP**
- 拖拽上传 PDF / DOCX / MD → **纯前端解析**（pdf.js、mammoth）
- 展示切片结果（可调 chunk size / overlap），直观看到"切得好不好"
- 提问 → 回答里带 `[1] [2]` 角标 → 点击右侧定位原文并高亮
- 检索结果列表带相关度分数

**进阶**
- 多文档、按文档过滤
- 无答案时明确拒答（"资料里没有提到"），而不是硬编
- 引用 hover 预览、跨页高亮
- 切片策略对比（固定长度 / 按标题 / 语义）对召回的影响

**无后端怎么做检索**（关键设计）
- 演示模式：预计算几百条 chunk 的 embedding 存成 JSON，暴力余弦相似度 < 10ms，完全够用
- 或用 `transformers.js` 在浏览器跑 `all-MiniLM-L6-v2`（约 25MB，首次加载后缓存）

**技术栈**：React + pdf.js + mammoth + 自写向量检索 + pdf.js 文本层高亮

**三个难点**
1. PDF 文本层的坑：分栏顺序错乱、页眉页脚噪音、扫描件无文本层（要给出降级提示）
2. 引用溯源链路：回答角标 → chunkId → 原文 page + charOffset → Range 高亮
3. 上下文预算：召回 8 条可能超上下文，需要截断 + 排序策略

---

### D4 · Agent 工作流画布 FlowAgent

**定位**：把 JD 里"智能体（Agent）"这个概念做成**看得见的东西**。

**MVP**
- 画布：开始 / LLM / 工具调用 / 条件分支 / 结束，拖拽 + 连线 + 删除
- 节点配置面板（模型、提示词、工具参数）
- 点击运行 → 节点依次高亮（pending / running / success / error）
- 右侧执行日志流式追加

**进阶**
- 环检测（拓扑排序，拒绝非法连线并提示）
- 单步执行、断点、失败节点重试
- 导入导出 JSON（工作流即配置）
- 运行历史与耗时统计

**技术栈**：`@xyflow/react` + Zustand + 自写 DAG 调度器

**难点**
- DAG 拓扑执行 + 分支并发（`Promise.all` 但要有序高亮）
- 节点状态实时推送：SSE 事件带 `nodeId`，前端做局部更新，不能整图重渲染
- 100 节点画布性能：节点组件 memo + 只订阅自己的状态

---

### D5 · WPS 风格文档助手 DocPilot ★针对这家公司

**定位**：JD 第 3 条点名要 WPS 插件经验。**GitHub Pages 跑不了真正的 WPS 加载项**，所以用"两条腿走路"：

**(a) Web 版模拟器（可在线体验）**
- 左侧：文档区（docx 渲染成 HTML，`docx-preview` 或 mammoth）
- 右侧：任务窗格（和 WPS 右侧面板一样的形态）
- 选中文字 → 右键/AI 按钮 → 生成结果 → **以"修订"形式插入**（删除线 + 红字）→ 接受/拒绝
- 多轮指令、撤销、字数统计

**(b) 真 WPS 加载项（源码 + 录屏）**
- 用 `wpsjs` 脚手架建最小加载项：`manifest` + ribbon 按钮 + taskpane
- 调 `wps.WpsApplication().Selection` 读写选区，接 AI 接口回填
- 仓库里放：源码、安装说明、60 秒录屏、踩坑记录

> 这一步是**信号极强的差异化**：99% 的候选人没有 Office/WPS 插件经验，你哪怕只跑通一个"选中文字→AI 润色→写回"的闭环，也能聊 20 分钟。

**难点**
1. `contenteditable` 的 Range/Selection 与 WPS JSAPI 的模型差异（一个是 DOM，一个是文档对象）
2. 修订（track changes）的数据结构：不是简单 CSS，要有"原文本 / 新文本 / 作者 / 时间 / 状态"
3. 异步 AI 与文档编辑的竞态：生成期间用户改了文档怎么办（版本号校验 + 冲突提示）
4. 撤销栈与 AI 批量修改的合并

---

### D6 · 流式渲染性能实验室 StreamLab ★性价比最高

**定位**：一天做完，但**最能证明"懂浏览器渲染机制"**（JD 要求 2、职责 6 原话）。

**内容**
同一段 3000 字 Markdown 回答，四种策略并排跑：

| 策略 | 做法 | 预期结果 |
|---|---|---|
| A 朴素 | 每 chunk `setState` + 全量重解析 | 卡顿，long task 堆积 |
| B 批处理 | buffer + rAF flush | 明显改善 |
| C Worker | 解析放 Worker + rAF | 主线程几乎零阻塞 |
| D 增量 | 只解析新增段落 + 虚拟列表 | 最优，内存最低 |

实时面板显示：**FPS、Long Task 次数与总时长、首字到可交互时间、内存占用**。
外加一个子实验：10 万条列表，`虚拟滚动` vs `content-visibility: auto` 的滚动帧率对比。

**难点**
- 如何量化：`PerformanceObserver('longtask')`、`requestAnimationFrame` 帧间隔统计、`performance.mark/measure`
- 如何保证对比公平（同一数据、同一机器、冷却后再跑、跑 3 次取中位数）

**这个 Demo 的面试价值**：直接对应"你做过什么性能优化"这道必问题，而且你有**自己的数据**。

---

### D7 · LLM 网关 Gateway

**定位**：补上 JD 第 4、5 条的 Node.js 能力。

**功能**
- `POST /v1/chat`：透传 SSE 流
- 多厂商适配层（OpenAI / DeepSeek / 通义，统一 delta 格式）
- 限流（令牌桶 / IP）、简单鉴权、请求日志、超时与错误码统一
- 前端 D1 可切到"代理模式"调用它

**难点**
- **流式透传不能开 compression 缓冲**：`res.flushHeaders()` + `Content-Type: text/event-stream` + `Cache-Control: no-cache` + `X-Accel-Buffering: no`
- **心跳**：每 15s 发 `: ping\n\n`，否则 Nginx/Serverless 会掐断
- **上游断开**：`req.on('close')` → abort 上游请求，否则白烧 token
- **Serverless 超时**：Vercel 免费版有执行时长限制，要说明如何拆分为 Edge Function 或换 Worker

**部署**：Vercel / Cloudflare Workers（免费额度足够），把 URL 写进前端配置。

---

### D8 · 提示词调试台 PromptLab（轻量）

- system prompt 模板库、变量填充
- 参数滑杆：temperature / top_p / max_tokens，实时看差异
- 两个模型并排输出 + diff
- token 数与费用估算（按厂商价目表）
- 保存为"预设"，一键复用到 D1

2 天能做完，但对**AI 产品岗**非常讨喜——说明你天天在用，且知道参数意味着什么。

---

### D9 · 研发效能页 + AI Code Review 工具

JD 要求 8 和最后一条加分项，本质在问：**你是不是"用 AI 写代码且有章法"的人。**

**内容**
1. 站点里一页「我是怎么用 AI 写这个站的」：
   - 规则文件（`AGENTS.md` / `.cursorrules`）：项目约定、目录结构、禁止事项
   - 提示词库：需求拆解、单测生成、Review、重构
   - 审查清单：AI 生成代码必须过的 8 条（边界、错误处理、类型、可访问性……）
   - **数据**：AI 生成代码占比、单测覆盖率、返工率
2. 「AI Review」小工具：粘贴 diff → 结构化输出问题清单（JSON Schema 约束）→ 按严重级别分组
3. 3 篇技术文章（见下）

**技术文章选题（每篇 2000 字，配图）**
- 《流式 Markdown 渲染：从每 token setState 到 Worker + rAF》
- 《SSE 断线重连与"继续生成"的工程实现》
- 《RAG 前端的引用溯源怎么做》

---

### D10 / D11（可选，有余力再做）

- **D10 语音多模态**：Web Speech API 语音输入 + TTS 朗读 + 图片理解上传。移动端体验加分。
- **D11 浏览器本地模型**：WebLLM / transformers.js 跑 1B 级模型，断网可用。作为"彩蛋"，说明你理解推理侧的成本与隐私权衡。

---

## 5. 作品集站点本身（第 0 号作品）

站点本身就是工程能力的证明，别用现成模板敷衍。

**信息架构**
- **首页**：一句话定位 + 3 张旗舰项目卡（带 30s 录屏自动播放）+ 技术栈 + 简历 PDF 下载
- **项目页模板**（每个 Demo 都长一样）：
  1. 30 秒录屏（无声、带字幕，< 5MB）
  2. 「在线体验」按钮（Demo 模式，无需 Key）
  3. 一句话价值 + 解决谁的什么问题
  4. 架构图（手绘风格，能看出数据流）
  5. **三个难点**（这是面试官唯一会认真读的部分）
  6. 数据指标（FPS / 体积 / Lighthouse 分数）
  7. 源码链接 + 「如果重做我会怎么改」
- **关于**：技能矩阵、经历、联系方式（邮箱 + GitHub + 微信二维码）
- **博客**：3 篇技术文章

**技术要求**
- Vite + React + TS + Tailwind，首屏 JS < 100KB gzip
- 暗色模式、移动端适配、基础 a11y（键盘可达、focus 可见、语义标签）
- OG 图（分享到微信/飞书有预览）、`sitemap.xml`、自定义 404
- Lighthouse 四项 ≥ 90，并截图放在页面上（自证）

**Monorepo 结构（顺便展示工程化）**

```
apps/
  web/            # 作品集站点
  chat/           # D1
  writer/         # D2
  rag/            # D3
  flow/           # D4
  doc/            # D5
  lab/            # D6
packages/
  ui/             # 共享组件
  stream/         # SSE 客户端 + 回放器（D1/D3/D4/D5 复用）
  ai/             # 模型适配、token 估算、提示词模板
  mock/           # 预录流数据
```

> 抽出 `packages/stream` 这件事本身就是 JD 第 7 条"公共组件与基础能力建设"的证据，面试时一定要讲。

---

## 6. 知识地图（按优先级）

标注：**[必]** 面试必问 / **[加]** 加分项 / **[此岗]** 这家公司特有

### 6.1 JS / TS 基础
- [必] 事件循环、宏任务/微任务、`await` 的调度顺序
- [必] 闭包、原型链、`this` 绑定（能讲清楚即可，不必背八股）
- [必] TS：泛型、联合/交叉、类型收窄、`satisfies`、utility types
- [必] **用 discriminated union 建状态机**（D1 的六态就靠它）
- [必] ESM / CJS 差异、tree shaking 的前提

### 6.2 浏览器与渲染
- [必] 关键渲染路径、重排/重绘/合成、什么时候会提升为独立 layer
- [必] 长任务与主线程调度：`scheduler.postTask`、`MessageChannel`、`requestIdleCallback`
- [必] Performance 面板：火焰图、Long Task、INP、内存快照、Layer 面板
- [必] `requestAnimationFrame` 的节奏与掉帧判断
- [加] `content-visibility`、`contain`、`will-change` 的正确用法（用错更慢）
- [必] 跨域与 CORS 预检、Cookie/SameSite、CSP
- [必] **XSS**：Markdown 渲染必须过 DOMPurify、禁 raw HTML、外链 `rel="noopener noreferrer"`

### 6.3 框架
- [必] React 并发渲染、`useTransition` / `useDeferredValue` 的真实用途
- [必] 闭包陷阱、`memo`/`useMemo`/`useCallback` 的边界（什么时候是负优化）
- [必] 受控 vs 非受控、错误边界、Suspense
- [必] 状态管理选型：局部 state → Zustand → 外部 store + `useSyncExternalStore`（高频更新场景）
- [必] 为什么 Context 会导致全树重渲染，selector 订阅怎么解决
- [加] Vue 3 响应式原理与组合式 API（投 Vue 岗时平替）

### 6.4 工程化
- [必] Vite：依赖预构建、插件机制、`manualChunks` 分包、产物分析（rollup-plugin-visualizer）
- [加] Webpack：loader/plugin、`sideEffects` 与 tree shaking
- [必] pnpm workspace / monorepo、内部包引用
- [必] ESLint + Prettier + Husky + lint-staged + commitlint
- [必] 测试：Vitest + Testing Library + **MSW mock SSE**、Playwright E2E
- [必] CI：GitHub Actions、依赖缓存、`deploy-pages`、Lighthouse CI

### 6.5 网络与流式（这个岗位的核心）
- [必] HTTP/1.1 vs HTTP/2、keep-alive、缓存头
- [必] **SSE 协议细节**：`text/event-stream`、`data:` / `event:` / `id:` / `retry:`、`Last-Event-ID` 重连
- [必] `fetch` + `ReadableStream` + `TextDecoder(stream: true)` 增量解码
- [必] SSE vs WebSocket vs 轮询：各自适用场景（对话用 SSE，协同用 WS）
- [必] 断线重连、心跳、幂等重试、背压
- [必] `AbortController` 与取消传播（前端 → 网关 → 上游）

### 6.6 AI 应用（前端视角）
- [必] LLM 基础：token、上下文窗口、temperature/top_p、system prompt、多轮拼接与裁剪
- [必] 提示词工程：结构化模板（角色/任务/约束/示例/输出格式）、few-shot、CoT、JSON 输出约束
- [必] Function Calling / Tool Use：工具定义、参数解析、结果回填、多轮工具循环
- [必] **RAG 全流程**：解析 → 清洗 → 切片（size/overlap）→ embedding → 召回 top-k → rerank → 拼 prompt → 引用
- [必] **Agent**：ReAct、plan-and-execute、工作流 DAG、human-in-the-loop
- [必] 幻觉与引用、拒答策略、失败兜底
- [加] 各家流式协议差异（OpenAI `choices[0].delta` / Anthropic events / 通义 / 文心）
- [加] 成本与延迟：TTFT、tokens/s、prompt caching、小模型路由
- [加] 评测：人工打分、LLM-as-judge、回归集

### 6.7 编辑器与文档（差异化所在）
- [必] `contenteditable` 的坑：Range/Selection、输入法 composition、粘贴清洗、撤销栈
- [必] ProseMirror 模型：Document / Schema / Transaction / Decoration / Mapping
- [必] TipTap 扩展开发（自定义 node / mark / command）
- [必] Markdown 管线：remark/rehype、GFM 表格、shiki 高亮、KaTeX、Mermaid
- [必] diff：`diff-match-patch`、词级 diff、双栏对照
- [加] PDF/docx 解析：pdf.js 文本层、mammoth
- [此岗] **WPS 加载项**：`wpsjs` 脚手架、`wps.WpsApplication()` JSAPI、任务窗格、ribbon、manifest

### 6.8 Node.js
- [必] Express 中间件模型、错误处理、流式响应
- [必] 流与背压：`pipeline`、Readable/Transform
- [必] 鉴权（JWT / API Key 管理）、限流（令牌桶）
- [加] 部署差异：Vercel Function / Cloudflare Worker / 国内云函数

### 6.9 数据与存储
- [必] IndexedDB（Dexie）：大对象、索引、版本迁移
- [必] `localStorage` 的边界与配额
- [加] `BroadcastChannel` / `SharedWorker` 做多标签同步与主控选举

---

## 7. 八周执行计划（业余，每周 ~15h）

| 周 | 目标 | 产出 | 验收 |
|---|---|---|---|
| W1 | 站点骨架 + 部署链路 | Monorepo、Vite 多入口、Actions 自动部署、首页 | 线上能打开，子路径资源不 404 |
| W2 | D1 MVP | 流式对话 + Markdown + 停止/重发 | 能演示，录屏 v1 |
| W3 | D1 进阶 | 中断续写、重试、虚拟列表、持久化 | 1000 条不卡；断网可恢复 |
| W4-5 | D2 编辑器 | 选区 AI + diff 预览 + 版本历史 | 中文 diff 可读；撤销正常 |
| W6 | D3 或 D5 | 二选一先做（建议先 D5，对口这家） | 引用可定位 / 修订可接受 |
| W7 | D6 + D7 | 性能实验室 + 网关 | 有对比数据；线上可调 |
| W8 | 打磨 + 内容 | 录屏、3 篇文章、简历、Lighthouse 截图 | 全部 Demo 无 Key 可玩 |

**如果时间只剩 2 周**：站点 + D1 + D6，加一页"计划中的 D2/D5"（说明设计思路也算分）。

---

## 8. 简历与面试表达

**简历写法（每条带数字，别写"负责开发"）**

> - 独立设计并实现 AI 对话工作台（React 18 + TS + Vite），自研 SSE 客户端支持流式渲染、中断续写与指数退避重试；通过 Worker 解析 + rAF 批处理，长任务耗时由 120ms 降至 18ms，千条消息滚动稳定 60fps。
> - 基于 ProseMirror 实现 AI 写作编辑器，支持选区改写、字符级 diff 预览与版本回滚；解决流式写入时的位置漂移与 undo 栈爆炸问题。
> - 实现 WPS 加载项 Demo，打通"选中文字 → 模型生成 → 以修订形式写回文档"闭环；Web 端提供等价模拟器。
> - 作品集站点 Monorepo 化，抽取共享 stream/ui/ai 包，Lighthouse 四项 90+，GitHub Actions 自动部署。

**讲项目的结构（5 分钟）**
1. 背景与目标（30s）：解决谁的什么问题
2. **一个难点**（2min）：现象 → 定位 → 方案 → 取舍
3. 数据（30s）：优化前后对比
4. 反思（1min）：哪里做得不好、如果重做怎么改

> 只讲一个难点，讲透。不要流水账列功能。

**大概率被追问的 10 个问题**
1. 流式渲染怎么避免卡顿？为什么用 rAF 而不是 setTimeout？
2. 用户点"停止"后，服务端怎么知道要停？（连接关闭 → `req.on('close')` → abort 上游）
3. 断线重连怎么保证不重复输出？（messageId + 已生成长度 offset）
4. 多个标签页同时开着，怎么保证只有一个在生成？
5. Markdown 渲染怎么防 XSS？
6. 富文本里 AI 流式插入，位置怎么不漂？
7. RAG 的引用怎么定位到 PDF 具体位置？
8. 你怎么评估一个 AI 功能"好用"？（TTFT、完成率、重试率、人工评分）
9. 为什么用 SSE 不用 WebSocket？
10. 你这些 Demo 的 Key 怎么管的？（引出三种模式的设计）

---

## 9. 避坑清单

**不要做**
- ❌ TodoList / 天气 / 商城 / 仿某某官网 —— 烂大街，减分
- ❌ 10 个半成品 —— 不如 4 个完整
- ❌ 只有截图的"作品展示" —— 必须能交互 + 有录屏
- ❌ 依赖真实 API 才能跑 —— 面试官不会给你配 Key

**必须做**
- ✅ 每个 Demo 有「Demo 模式」，零配置可玩
- ✅ 每个 Demo 有 30 秒录屏（无声 + 字幕，< 5MB，GitHub 直接播放）
- ✅ 每个 Demo 有"三个难点"和"如果重做"
- ✅ README 写清架构、启动方式、设计取舍，不是只有 `npm install`
- ✅ 移动端和加载态都要处理（骨架屏、空状态、错误态）
- ✅ 中文排版干净：中英文间加空格、标点统一、无错别字
- ✅ 页脚留邮箱 + GitHub，别让面试官找不到你

**技术细节**
- Vite 的 `base` 忘了配 → 线上白屏（第一大坑）
- HashRouter 或 404.html 兜底，否则刷新即 404
- Demo 模式要模拟**首 token 延迟**和**偶发失败**，太顺滑反而假
- 不要在前端硬编码任何 Key，`.env` 进 `.gitignore`
- GitHub Pages 国内偶尔抽风，准备本地 `pnpm preview` + 录屏

---

## 10. 参考资料

- MDN：Streams API、Server-sent events、AbortController
- web.dev：INP、渲染性能、`content-visibility`
- Vercel AI SDK 源码：参考 `useChat` 的流式状态设计
- ProseMirror 官方 Guide（重点读 Transform / Decoration / Mapping）
- TipTap 文档：自定义扩展
- WPS 开放平台：加载项开发指南（`wpsjs`）
- React Flow（`@xyflow/react`）文档
- 《Building LLM Apps》类文章：RAG / Agent 的工程视角

---

## 附：一句话回答"你为什么做这些"

> 我投的是 AI 产品的前端岗。这类产品 80% 的体验差异不在模型，而在前端——流是否稳、内容是否好读、中断和重试是否体面、引用是否可信、文档里能不能用。我做的这几个 Demo，就是把这几件事各自做到底一遍。
