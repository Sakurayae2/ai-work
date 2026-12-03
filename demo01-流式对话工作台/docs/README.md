# D1 文档索引

> 本目录放两类东西：**怎么建**（设计/手册）和**怎么讲**（知识点讲解）。
> 换电脑、开新会话、面试前复习，都先看这一页。

---

## 一、现有哪些文档

| 文档 | 内容 | 什么时候读 |
|---|---|---|
| [项目总览.md](./项目总览.md) | **全景总纲**：为什么做（求职背景 + 为什么不是 CRUD）、约束如何推出架构、五层架构与一次发送的完整时间轴、12 个设计决策（问题→选项→选择→代价）、模块地图与行数、性能工程前后数据、安全设计、质量保障、12 条真坑、工程化部署、7 条已知不足、数字速览 | **想一次搞懂整个项目时读这份**（面试前必读一遍） |
| [简历与面试.md](./简历与面试.md) | **怎么把它变成 offer**：一句话定位、简历条目三版（1 行/3 行/6 行）、每句为什么这么写、JD 关键词覆盖表、60 秒 + 3 分钟口播稿、5 个 STAR 难点故事、**25 道高频题 + 8 道陷阱题（附参考答案）**、诚实边界话术、3 分钟演示脚本与兜底、反问清单、投递前检查表、5 分钟速记卡 | **投简历前、面试前一小时**读这份 |
| [设计文档.md](./设计文档.md) | 整体架构、状态机、SSE 算法规格、渲染管线、性能预算、测试计划 | **动手前读一遍**；改动架构时回查 |
| [实施手册.md](./实施手册.md) | 按里程碑 M0→M5 的实施步骤、验收标准、调试手册、20 个坑、五件不要做的事 | **每天开工前**照着当前里程碑读一节 |
| [解析器讲解.md](./解析器讲解.md) | SSE 增量解析：字节/UTF-8/chunk 边界、`feed()`/`parseEvent()`/`end()` 逐块讲、buffer 追踪、10 个测试各模拟什么、面试 30 秒版 + 9 条追问 | **看不懂 `sse-parser.ts` 时**；面试前复习 |
| [mock回放讲解.md](./mock回放讲解.md) | 假服务端：为什么 mock 要吐真字节、`ReadableStream` 手动 `enqueue`/`cancel`、`Array.from` 防 emoji 劈半、剧本参数怎么定、5 个动手实验 | **看不懂 `mock-provider.ts` 时**；面试前复习 |
| [流式渲染讲解.md](./流式渲染讲解.md) | 事件 → 屏幕：四层分工、rAF 合并、`shallowRef`+`triggerRef`、`runId` 防串台、abort 语义、13 条坑对照、5 个实验、8 条面试 Q&A | **看不懂 `useChatStream.ts` / `stores/chat.ts` 时**；面试前复习 |
| [状态机讲解.md](./状态机讲解.md) | 消息状态机：5 状态×6 事件迁移表、纯函数 + 引用相等、`retry()` 为什么复用同一条消息、`requestId` 竞态、多会话单一真源、15 条坑对照、5 个实验、8 条面试 Q&A | **看不懂 `chat-machine.ts` / `stores/chat.ts` 时**；面试前重点复习 |
| [小白扫盲-M1-从字节到文字.md](./小白扫盲-M1-从字节到文字.md) | **零基础版**：13 个概念扫盲（流/UTF-8/SSE/半包/ReadableStream/Promise/abort/Proxy/rAF/Pinia…）、一次点击的完整时间轴、6 个文件逐段「删了会怎样」、报错翻译表、10 道自测题、读陌生代码的方法 | **看不懂上面任何一篇时，先看这个**；复习用 |
| [小白扫盲-M2-状态机与多会话.md](./小白扫盲-M2-状态机与多会话.md) | **零基础版**：快递/地铁线路图/银行取号三个比喻讲状态机与竞态、重试时间轴、`chat-machine.ts` 逐段三问、`send/retry/switchSession` 拆解、12 条报错翻译、10 道自测题 | **看不懂《状态机讲解.md》时先看这个**；复习用 |
| [虚拟列表讲解.md](./虚拟列表讲解.md) | M3 性能：为什么瓶颈是 vnode diff 不是 DOM、为什么不用 `content-visibility`、动态高度测量与滚动锚定、贴底为什么不能只看距离、窗口化逐块讲解、12 条坑对照、**优化前后 5000 条实测数据表**、8 条面试 Q&A | **看不懂 `useVirtualMessages.ts` / `useAutoScroll.ts` 时**；面试被问性能时重点复习 |
| [小白扫盲-M3-虚拟列表.md](./小白扫盲-M3-虚拟列表.md) | **零基础版**：图书馆搬书比喻、13 个概念（视口/scrollTop/translateY/ResizeObserver/FPS/长任务/overscan/CPU 降速/锚定…）、一次滚动的时间轴、两份文件逐段三问、16 条"现象→真因"翻译表、10 道自测题、怎么读一份性能 JSON | **看不懂《虚拟列表讲解.md》时先看这个**；复习用 |
| [Markdown安全讲解.md](./Markdown安全讲解.md) | M4-1：`html:false` + DOMPurify 两层防御、流式围栏补全、高亮按需注册、缓存与限频、坑对照表 12 条、5 个破坏性实验、8 条面试 Q&A | **看不懂 `markdown.ts` 时**；面试被问 XSS 时重点复习 |
| [持久化讲解.md](./持久化讲解.md) | M4-2：为什么不用 localStorage、`PersistAdapter` 接口隔离、两张表 + 索引、Proxy 与 `DataCloneError`、250ms 攒批、`userActed` 竞态守卫、`normalizeOnLoad` | **看不懂 `storage.ts` / store 的持久化块时**；面试问「刷新为什么还在」时用 |
| [小白扫盲-M4-Markdown与持久化.md](./小白扫盲-M4-Markdown与持久化.md) | **零基础版**：排字工人/安检员/仓库管理员三工种、14 个概念（v-html/XSS/围栏/缓存/IndexedDB/Proxy/攒批…）、一次点击+刷新时间轴、8 段代码三问、16 条报错翻译、10 道自测题、3 个一分钟实验 | **看不懂上面两篇时先看这个**；复习用 |
| [部署讲解.md](./部署讲解.md) | M5：`ChatProvider` 双实现、OpenAI 格式转内部 `{delta}`、`selectProvider` 三级优先级、四种 HTTP 错误话术、`pull()` 不产出不能 `return` 的死锁坑、`base: './'` 与 `.nojekyll`、CI 门禁、14 条坑对照、8 条面试 Q&A | **改数据源 / 要发布时读**；面试问「真接口怎么接」「怎么部署」时用 |
| [小白扫盲-M5-真接口与部署.md](./小白扫盲-M5-真接口与部署.md) | **零基础版**：翻译官/魔术师/搬家工人三工种、12 个概念（endpoint/Key/环境变量/CORS/base/gzip/子路径…）、从 mock 切真接口的时间轴、5 段代码三问、12 条报错翻译、10 道自测题 | **看不懂《部署讲解.md》时先看这个**；复习用 |
| [设计规范.md](./设计规范.md) | **视觉语言 v1**：色板表（每色「用在哪/不要用在哪」）、层级口诀、尺寸字号圆角标尺、6 种组件形态可抄片段、动效时长、无障碍、**7 条反例**、已知不达标、新 Demo 5 步检查表 | **做 D2 / 改首页 / 加新组件前必读**；面试被问「你的设计系统怎么落地」时用 |
| [交互打磨讲解.md](./交互打磨讲解.md) | 编辑重发 / 删除会话 / 新建去重 / 剧本按题材路由：为什么编辑要丢弃后续回答、内存与 IndexedDB 怎么一起改、删除为什么要二次确认、`MockScriptSource` 契约为什么从「固定剧本」变成「能看请求」、8 条坑对照 | **改交互逻辑或 mock 剧本前读**；面试问「你怎么保证数据一致」时用 |
| [真接口与密钥讲解.md](./真接口与密钥讲解.md) | **接真 DeepSeek**：三种数据源（mock / 浏览器直连 / 本地代理）、CORS 实测记录、为什么「前端加密」是伪需求、`resolveProvider` 永不抛错、`setProvider` 换源不重建引擎、密钥安全清单、12 条坑对照、8 条面试追问 | **改数据源 / 被问「Key 怎么管」时读**；这是面试最容易被追问的一块 |
| [小白扫盲-数据源与密钥.md](./小白扫盲-数据源与密钥.md) | **零基础版**：前台/大厨/传菜员三个角色讲清「Key 该放哪」、12 个概念（CORS/预检/sessionStorage/掩码…）、一次配置+提问的时间轴、3 段代码三问、12 条报错翻译、10 道自测题 | **看不懂《真接口与密钥讲解.md》时先看这个**；复习用 |
| [shots/](./shots/) | M3 性能优化前后截图（`m3-*.png` + `perf-*.json`）、M4 渲染与刷新截图、**UI 改版后的界面截图 `ui-*.png`**（空状态 / 逐字中 / Markdown / hover 对比 / 手机）、**打磨后的交互截图 `polish-*.png`**（三条不同题材、编辑态、删除二次确认、编辑按钮 hover）、**整站截图 `site-home*.png` / `site-d1-prod.png`**、**接真接口的截图 `live-*.png`**（数据源面板 / 测试连接 / 直连回答 / 代理回答 / 配置不全的黄色角标）、**线上 GitHub Pages 实拍 `pages-home.png` / `pages-d1.png`**、E2E 原始数据（`e2e-m4.json`） | 面试讲性能/持久化/交互时**当场打开对比图**，比嘴说有力 |
| [reference/](./reference/) | 从别处拷来的参考实现（`ChatPage.vue` / `test.vue`，两者内容相同） | **只读不抄**。它的数据模型（`conversations` / `msg.streaming`）和本项目（`Session`/`Message`/`Phase`）不是一套，混用会打架 |
| `决策记录.md` | 每天 3 行：做了什么 / 卡在哪 / 为什么这么选 | **还没建**，第一次 commit 时创建 |

---

## 二、代码在哪

```
demo01-流式对话工作台/
├── docs/                  ← 你在这里
├── scripts/
│   ├── cdp.mjs            ← CDP 驱动公共库（连 Edge、evaluate、截图、抓性能指标）
│   ├── e2e-smoke.mjs      ← CDP 端到端冒烟（逐字输出）
│   ├── e2e-m2.mjs         ← CDP 端到端验收（报错→重试→多会话，7 步）
│   ├── e2e-m3.mjs         ← CDP 端到端验收（虚拟列表 + 智能贴底，7 步）
│   ├── e2e-m4.mjs         ← CDP 端到端验收（Markdown 渲染 + 刷新持久化，6 步）
│   ├── perf-m3.mjs        ← 性能压测（rAF 采样 FPS/掉帧/longtask + 截图 + JSON）
│   ├── fake-openai.mjs    ← 假 OpenAI 兼容服务器（8799，真 SSE）：没有 Key 也能验收整条直连链路
│   ├── dev-proxy.mjs      ← 本地代理（8787）：Key 放环境变量，浏览器全程看不到它
│   ├── build-site.mjs     ← 整站构建：D1 构建 + 首页 + .nojekyll → dist-site/
│   └── serve-site.mjs     ← 本地静态服务器（验证子路径部署 + 给没有 node 工具链的人）
└── src/
    ├── mock/
    │   ├── reply-basic.ts   ★ 11 套剧本 + 按题材路由（问诗回诗、问闭包回闭包）+ 13 个测试
    │   └── seed.ts          ★ 压测造数（`?seed=5000`，1~5000 上限，id 前缀 seed_）
    ├── core/              ← 纯逻辑，不许 import Vue（可单测）
    │   ├── provider.ts        ChatProvider 类型定义
    │   ├── sse-parser.ts      ★ 已完成 + 10 个测试
    │   ├── mock-provider.ts   ★ 已完成 + 7 个测试（`MockScriptSource` 可接收请求；`failAfter` + `once` 模拟中途报错）
    │   ├── chat-machine.ts    ★ 已完成 + 16 个测试（5 状态 × 6 事件迁移表）
    │   ├── markdown.ts        ★ 已完成 + 24 个测试（markdown-it + DOMPurify + 围栏补全）
    │   ├── highlight.ts       ★ 已完成：hljs core + 按需注册 8 门语言 + 别名映射
    │   ├── storage.ts         ★ 已完成：PersistAdapter（IndexedDB / 内存两份实现，支持按 id 删消息）
    ├── core/              ← 纯逻辑，不许 import Vue（可单测）
    │   ├── provider.ts        ChatProvider 类型定义
    │   ├── provider-config.ts ★ 已完成 + 24 个测试（三种数据源 / 密钥存哪 / 按配置造 provider / 测试连接）
    │   ├── sse-parser.ts      ★ 已完成 + 10 个测试
    │   ├── mock-provider.ts   ★ 已完成 + 7 个测试（`MockScriptSource` 可接收请求；`failAfter` + `once` 模拟中途报错）
    │   ├── chat-machine.ts    ★ 已完成 + 16 个测试（5 状态 × 6 事件迁移表）
    │   ├── markdown.ts        ★ 已完成 + 24 个测试（markdown-it + DOMPurify + 围栏补全）
    │   ├── highlight.ts       ★ 已完成：hljs core + 按需注册 8 门语言 + 别名映射
    │   ├── storage.ts         ★ 已完成：PersistAdapter（IndexedDB / 内存两份实现，支持按 id 删消息）
    │   └── http-provider.ts   ★ 已完成 + 19 个测试（真接口：OpenAI 格式 → 内部 {delta}，四种错误码，首字超时）
    ├── stores/chat.ts     ★ 已完成：多会话 / send / stop / retry / newChat / switchSession / editAndResend / removeSession / 持久化 / applyProviderConfig（23 个测试）
    ├── composables/
    │   ├── useChatStream.ts      ★ 已完成：读流 + rAF 批处理 + 状态机 + 防串台 + `setProvider`
    │   ├── useAutoScroll.ts      ★ 已完成：贴底判定（方向 + 用户意图窗口）+ 回到最新
    │   ├── useVirtualMessages.ts ★ 已完成：窗口化 + 动态测量 + 总高合成（依赖 @tanstack/vue-virtual）
    │   └── useMarkdown.ts        ★ 已完成：已完成消息缓存（上限 200）+ 流式 60ms 限频
    ├── styles/markdown.css  ★ 已完成：Markdown 正文排版 + 高亮配色（D2 可直接复用）
    ├── components/
    │   ├── ProviderDialog.vue ★ 已完成：数据源面板（项目里第一个真组件；Teleport 到 body，只管表单）
    │   └── (其余 8 个 .vue 仍是空文件，留给 D2 抽组件时用)
    ├── types/chat.ts      ← ★ 已完成（含 SessionRecord）
    └── App.vue            ★ 已完成：store 接线 + 逐字渲染 + Markdown + 停止/滚动/输入法/重试/会话列表（含删除二次确认）/编辑重发/虚拟列表/数据源角标
```

**仓库里另外还有两块（不在这棵树下）**：

```
ai-work/
├── shared/tokens.css      ← **设计 token 唯一真源**（色板/圆角/字体/缓动），D1 与首页都引这一份
├── site/index.html        ← 作品集首页（纯静态；只写布局，颜色全部来自 tokens.css）
├── dist-site/             ← 构建产物 = 站点根（发布的就是它，已 gitignore）
└── .github/workflows/deploy-pages.yml  ← 装依赖 → 147 单测 → vue-tsc → 构建 → 发布
```

**视觉语言怎么统一**：颜色/圆角/字体只许来自 `shared/tokens.css`，组件形态照抄 [设计规范.md](./设计规范.md)。改配色只改那一个文件，首页和 D1 会一起变。

---

## 三、知识点讲解计划

约定：**每完成一个里程碑，就把该环节「值得讲出来的知识点」写成一篇 `XX讲解.md`，并登记到下表的「状态」列。**

写作目的不是备忘，是**面试稿的原料**——提前把「现象 → 原因 → 解法 → 追问」四段写清楚，面试时才能张口就来。

| 文件 | 覆盖环节 | 核心要讲清的 | 状态 |
|---|---|---|---|
| [解析器讲解.md](./解析器讲解.md) | M1-1 SSE 解析 | UTF-8 跨块、`\n\n` 切分、buffer 生命周期、10 个边界用例 | ✅ 已完成 |
| `mock回放讲解.md` | M1-2 provider + mock | 为什么 mock 要吐原始 SSE 字节而不是直接回调字符串；`ReadableStream` 手动 `enqueue`/`close`；abort 早退 | ✅ 已完成 |
| `流式渲染讲解.md` | M1-3/4 rAF 批处理 | 为什么不用 `setTimeout(0)`；rAF 在后台标签页暂停的取舍；`shallowRef` + `triggerRef` 为什么比 `ref` 快；flush 时机（done/error/abort 三分支） | ✅ 已完成 |
| [状态机讲解.md](./状态机讲解.md) | M2 状态机 + 停止/重试 | 用联合类型代替多个 boolean；requestId 竞态防护；`AbortError` 不是错误；停止后还会多出字的根因 | ✅ 已完成 |
| [虚拟列表讲解.md](./虚拟列表讲解.md) | M3 性能 | 动态高度怎么测（`measureElement`）；为什么先测量再优化；Performance 面板怎么读；贴底判定为什么不能只看距离（方向 + 用户意图窗口）；为什么 windowing 省的是 diff 不是 DOM | ✅ 已完成 |
| [Markdown安全讲解.md](./Markdown安全讲解.md) | M4-1 渲染 | `html: false` vs DOMPurify 两层防御；流式中未闭合代码块的补全；为什么缓存已完成消息的 HTML | ✅ 已完成 |
| [持久化讲解.md](./持久化讲解.md) | M4-2 IndexedDB | Vue Proxy 为什么不能 `structuredClone`；`toRaw` / JSON 序列化；索引设计；写入不 `await` 就丢数据 | ✅ 已完成 |
| [部署讲解.md](./部署讲解.md) | 上线 | GitHub Pages 子路径 + `base: './'`；为什么不能存 API Key；mock 模式怎么做成默认；静态站怎么做「零配置可玩」 | ✅ 已完成 |
| [交互打磨讲解.md](./交互打磨讲解.md) | 打磨 | 编辑重发为什么要丢弃后续回答；内存/IndexedDB 双写一致性；删除的二次确认与边界（删当前/删空/删正在流的）；`MockScriptSource` 按请求路由剧本 | ✅ 已完成 |
| [真接口与密钥讲解.md](./真接口与密钥讲解.md) | 真模型 | 浏览器能不能直连（CORS 实测）；为什么「前端加密」是伪需求；三种数据源怎么切；`resolveProvider` 永不抛错（配错就退回 mock）；Key 的三条真正保护线 | ✅ 已完成 |

> 状态标记：✅ 已完成 / 📝 计划中 / ⏸️ 已砍掉（来说明为什么砍）

### 小白扫盲系列（复习用，每个里程碑一篇）

精讲版是**面试话术**（现象→原因→解法→追问），小白版是**从零建立直觉**（打比方→代码在说啥→删了会怎样）。
看不懂精讲版的时候，先看小白版，再回来看精讲版。

| 文件 | 覆盖环节 | 状态 |
|---|---|---|
| [小白扫盲-M1-从字节到文字.md](./小白扫盲-M1-从字节到文字.md) | M1 全链路（mock → 解析器 → 引擎 → store → App.vue） | ✅ 已完成 |
| [小白扫盲-M2-状态机与多会话.md](./小白扫盲-M2-状态机与多会话.md) | M2 状态机、`aborted` vs `error`、重试、多会话、请求竞态 | ✅ 已完成 |
| [小白扫盲-M3-虚拟列表.md](./小白扫盲-M3-虚拟列表.md) | M3 长列表、测量、滚动位置 | ✅ 已完成 |
| [小白扫盲-M4-Markdown与持久化.md](./小白扫盲-M4-Markdown与持久化.md) | M4 渲染与存储 | ✅ 已完成 |
| [小白扫盲-M5-真接口与部署.md](./小白扫盲-M5-真接口与部署.md) | M5 HTTP provider、环境变量、GitHub Pages | ✅ 已完成 |
| [小白扫盲-数据源与密钥.md](./小白扫盲-数据源与密钥.md) | 接真模型：Key 该放哪、CORS、三种数据源、掩码与存储 | ✅ 已完成 |

---

## 四、写文档的格式约定

每篇讲解尽量包含这几节，缺了就补上：

1. **一句话结论** —— 这个文件/这层是干什么的
2. **全景图** —— 数据从哪流到哪，我负责哪一段
3. **为什么不能更简单** —— 每个"看起来多余的细节"防的是哪起事故
4. **坑对照表** —— 症状 → 真正原因 → 在哪一行
5. **动手实验** —— 怎么故意改坏它，让测试红给你看
6. **面试怎么讲** —— 30 秒版 + 追问 Q&A
7. **已知可改进点** —— 被问"你觉得还有什么问题"时用

第 3 和第 7 条最值钱：前者证明你真的踩过坑，后者证明你不是背的。

**每个环节出两篇**（约定）：

1. `XX讲解.md` —— **精讲版 / 面试稿**，按上面 7 节写，重点是「为什么不能更简单」和「已知可改进点」
2. `小白扫盲-XX.md` —— **零基础版 / 复习稿**，必须满足：
   - 每个专业词第一次出现就**打比方**解释（流 = 自来水管，`shallowRef` = 只给书脊装传感器）
   - 每段代码回答三个问题：**它在说啥 / 为什么非写不可 / 删了会怎样**
   - 一份「报错 → 真正原因」翻译表
   - 结尾 10 道自测题（答案折叠在后）
   - 一张「一次点击的完整时间轴」

看不懂精讲版时永远先看小白版。
