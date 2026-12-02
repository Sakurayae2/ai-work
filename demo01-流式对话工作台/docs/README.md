# D1 文档索引

> 本目录放两类东西：**怎么建**（设计/手册）和**怎么讲**（知识点讲解）。
> 换电脑、开新会话、面试前复习，都先看这一页。

---

## 一、现有哪些文档

| 文档 | 内容 | 什么时候读 |
|---|---|---|
| [设计文档.md](./设计文档.md) | 整体架构、状态机、SSE 算法规格、渲染管线、性能预算、测试计划 | **动手前读一遍**；改动架构时回查 |
| [实施手册.md](./实施手册.md) | 按里程碑 M0→M5 的实施步骤、验收标准、调试手册、20 个坑、五件不要做的事 | **每天开工前**照着当前里程碑读一节 |
| [解析器讲解.md](./解析器讲解.md) | SSE 增量解析：字节/UTF-8/chunk 边界、`feed()`/`parseEvent()`/`end()` 逐块讲、buffer 追踪、10 个测试各模拟什么、面试 30 秒版 + 9 条追问 | **看不懂 `sse-parser.ts` 时**；面试前复习 |
| [mock回放讲解.md](./mock回放讲解.md) | 假服务端：为什么 mock 要吐真字节、`ReadableStream` 手动 `enqueue`/`cancel`、`Array.from` 防 emoji 劈半、剧本参数怎么定、5 个动手实验 | **看不懂 `mock-provider.ts` 时**；面试前复习 |
| [流式渲染讲解.md](./流式渲染讲解.md) | 事件 → 屏幕：四层分工、rAF 合并、`shallowRef`+`triggerRef`、`runId` 防串台、abort 语义、13 条坑对照、5 个实验、8 条面试 Q&A | **看不懂 `useChatStream.ts` / `stores/chat.ts` 时**；面试前复习 |
| [reference/](./reference/) | 从别处拷来的参考实现（`ChatPage.vue` / `test.vue`，两者内容相同） | **只读不抄**。它的数据模型（`conversations` / `msg.streaming`）和本项目（`Session`/`Message`/`Phase`）不是一套，混用会打架 |
| `决策记录.md` | 每天 3 行：做了什么 / 卡在哪 / 为什么这么选 | **还没建**，第一次 commit 时创建 |
| `shots/` | 性能优化前后截图、录屏 | **还没建**，M3 开始时创建 |

---

## 二、代码在哪

```
demo01-流式对话工作台/
├── docs/                  ← 你在这里
├── scripts/e2e-smoke.mjs  ← CDP 端到端冒烟（Node 24 内置 WebSocket）
└── src/
    ├── mock/reply-basic.ts   ★ 剧本数据（ttft/delay/chunkSize/text）
    ├── core/              ← 纯逻辑，不许 import Vue（可单测）
    │   ├── provider.ts        ChatProvider 类型定义
    │   ├── sse-parser.ts      ★ 已完成 + 10 个测试
    │   ├── mock-provider.ts   ★ 已完成 + 3 个测试
    │   └── http-provider.ts   待创建（接真接口才用）
    ├── stores/chat.ts     ★ 已完成：消息列表 / 流式接线 / send / stop / newChat
    ├── composables/
    │   ├── useChatStream.ts   ★ 已完成：读流 + rAF 批处理 + 状态机 + 防串台
    │   ├── useAutoScroll.ts   空文件（M3 虚拟列表时做）
    │   └── useMarkdown.ts     空文件（M4 做）
    ├── components/        ← 8 个 .vue，目前全是空文件（App.vue 直接写模板，M3 才拆）
    ├── types/chat.ts      ← ★ 已完成
    └── App.vue            ★ 已完成：store 接线 + 逐字渲染 + 停止/滚动/输入法
```

---

## 三、知识点讲解计划

约定：**每完成一个里程碑，就把该环节「值得讲出来的知识点」写成一篇 `XX讲解.md`，并登记到下表的「状态」列。**

写作目的不是备忘，是**面试稿的原料**——提前把「现象 → 原因 → 解法 → 追问」四段写清楚，面试时才能张口就来。

| 文件 | 覆盖环节 | 核心要讲清的 | 状态 |
|---|---|---|---|
| [解析器讲解.md](./解析器讲解.md) | M1-1 SSE 解析 | UTF-8 跨块、`\n\n` 切分、buffer 生命周期、10 个边界用例 | ✅ 已完成 |
| `mock回放讲解.md` | M1-2 provider + mock | 为什么 mock 要吐原始 SSE 字节而不是直接回调字符串；`ReadableStream` 手动 `enqueue`/`close`；abort 早退 | ✅ 已完成 |
| `流式渲染讲解.md` | M1-3/4 rAF 批处理 | 为什么不用 `setTimeout(0)`；rAF 在后台标签页暂停的取舍；`shallowRef` + `triggerRef` 为什么比 `ref` 快；flush 时机（done/error/abort 三分支） | ✅ 已完成 |
| `状态机讲解.md` | M2 状态机 + 停止/重试 | 用联合类型代替多个 boolean；requestId 竞态防护；`AbortError` 不是错误；停止后还会多出字的根因 | 📝 计划中 |
| `虚拟列表讲解.md` | M3 性能 | 动态高度怎么测（`measureElement`）；为什么先测量再优化；Performance 面板怎么读；贴底判定 `scrollHeight - scrollTop - clientHeight < 80` | 📝 计划中 |
| `Markdown安全讲解.md` | M4 渲染 | `html: false` vs DOMPurify 两层防御；流式中未闭合代码块的补全；为什么缓存已完成消息的 HTML | 📝 计划中 |
| `持久化讲解.md` | M4 IndexedDB | Vue Proxy 为什么不能 `structuredClone`；`toRaw` / JSON 序列化；索引设计；写入不 `await` 就丢数据 | 📝 计划中 |
| `部署讲解.md` | 上线 | GitHub Pages 子路径 + `base: './'`；为什么不能存 API Key；mock 模式怎么做成默认；静态站怎么做「零配置可玩」 | 📝 计划中 |

> 状态标记：✅ 已完成 / 📝 计划中 / ⏸️ 已砍掉（来说明为什么砍）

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
