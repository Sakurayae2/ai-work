# ragInsight · 文档索引

这个 demo 的文档都在这。按「你想知道什么」挑一篇看。

| 文档 | 写什么 | 什么时候看 |
| --- | --- | --- |
| [知识库问答讲解.md](知识库问答讲解.md) | 设计说明：分词 / 切片 / BM25 / 阈值 / 引用 / 事件流 / 踩坑 / 已知不足 | 想讲清楚「为什么这么写」的时候 |
| [小白扫盲-知识库问答.md](小白扫盲-知识库问答.md) | 从零讲：什么是 RAG、四步流程、术语表、代码从哪读起 | 第一次接触检索 / RAG 的时候 |

截图在 [shots/](shots/)：

- `d3-idle.png` —— 进来时的样子：4 篇文档已索引，5 个预设问题
- `d3-answer.png` —— 答完：答案 + 角标 + 出处卡片 + 右侧证据链
- `d3-refused.png` —— 库里没有的问题：拒答，而不是编
- `d3-mobile.png` —— 390px 窄屏

---

## 目录结构

```
demo03-知识库问答/
├─ src/
│  ├─ types/kb.ts              全部数据结构（Doc / Chunk / Hit / Citation / KbEvent / KbState）
│  ├─ core/
│  │  ├─ tokenizer.ts          中文二字切 + 英文整词 + 停用词
│  │  ├─ chunker.ts            按句拼到 ~200 字一片
│  │  ├─ retriever.ts          倒排索引 + BM25 + 阈值 + 高亮切分
│  │  ├─ answer.ts             摘句子、拼角标、拒答话术
│  │  ├─ estimate.ts           token 数估算
│  │  ├─ kb-machine.ts         纯函数状态机（74 个用例里一半在测它）
│  │  └─ rag-runtime.ts        按节奏发事件、可取消
│  ├─ mock/documents.ts        4 篇本地文档 + 5 条预设问题
│  ├─ stores/kb.ts             事件队列 + 每帧合并 + 动作
│  ├─ components/              DocList / AnswerStream / HitPanel / KbStats
│  └─ App.vue                  三栏骨架
├─ scripts/preview.mjs         无头 Edge + CDP 截图（零依赖）
└─ docs/                       本文档
```

---

## 怎么跑

```bash
pnpm install
pnpm dev          # 开发（默认 5173，被占会自动换端口）
pnpm test         # 74 个单测
pnpm typecheck    # vue-tsc --noEmit
pnpm build        # 产物在 dist/
node scripts/preview.mjs http://localhost:4173/   # 截图（需先 preview）
```

整站预览（含首页和另外两个 demo）：

```bash
cd ..
node scripts/build-site.mjs
node scripts/serve-site.mjs     # http://localhost:4321/
```
