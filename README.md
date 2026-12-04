# AI 前端作品集

三个从零手写的 AI 交互 demo，纯静态，打开就能玩。

线上：<https://sakurayae2.github.io/ai-work/>

| 编号 | 作品 | 状态 |
|---|---|---|
| D1 | **streamChat** 流式对话工作台 —— SSE 流式渲染、五态状态机、虚拟列表、IndexedDB 持久化 | 已完成 |
| D2 | **agentFlow** 智能体工作流 —— 工具调用、改文件前给 diff 确认、执行轨迹、调用日志 | 已完成 |
| D3 | **ragInsight** 知识库问答 —— 本地切片建索引、BM25 检索、答案带出处角标、没依据就拒答 | 已完成 |

## 本地跑

```bash
# D1（http://localhost:5173，端口被占会自动顺延）
cd demo01-流式对话工作台
pnpm install
pnpm dev
```

```bash
# D2（http://localhost:5174 起，同上）
cd demo02-智能体工作流
pnpm install
pnpm dev
```

```bash
# D3（http://localhost:5175 起，同上）
cd demo03-知识库问答
pnpm install
pnpm dev
```

构建整站再预览：

```bash
node scripts/build-site.mjs     # 产物在 dist-site/
node scripts/serve-site.mjs     # http://localhost:4321
```

## 目录

```
demo01-流式对话工作台/    D1 源码 + docs（讲解文档、小白扫盲、截图）
demo02-智能体工作流/      D2 源码 + docs
demo03-知识库问答/        D3 源码 + docs
site/                    作品集首页（单文件，双击也能看）
shared/tokens.css        两个 demo 共用的颜色/圆角/缓动变量
scripts/                 构建、本地服务、CDP 截图与端到端脚本
```

三个 demo 默认都是 **mock 回放 / 本地数据**，不需要任何 Key；D1 右上角可以切到真模型（直连或本地代理）。
