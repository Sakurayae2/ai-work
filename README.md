# AI 前端作品集 · 求职记录

4 年前端（Vue 3 + TypeScript），正在武汉找 AI 应用方向的前端岗。
目标：**2027 年春节（2/6）前拿到 offer**。

---

## 这个仓库是什么

不只是代码，也是**整个求职过程的记录**：岗位调研、作品集规划、学习清单、Demo 设计、每日进度。

## 目录

| 路径 | 内容 |
|---|---|
| `进度.md` | **交接与进度，新会话先读这个** |
| `年前冲刺时间表.md` | 9 周计划、每日节奏、落后预案 |
| `AI前端作品集规划-Vue版.md` | Demo 选型、JD 调研、知识地图 |
| `知识清单-AI前端Demo.md` | 分层学习清单 + 30 题自检 |
| `demo01-流式对话工作台/` | 作品 1：流式对话工作台 |
| `playground/` | SSE / 编码问题的验证环境 |

## 作品计划

| 编号 | 作品 | 状态 |
|---|---|---|
| D1 | 流式对话工作台（SSE、中断重试、虚拟列表） | 进行中 |
| D2 | AI 写作台（TipTap、选区改写、diff 预览） | 未开始 |
| D3 | 知识库问答（RAG、引用溯源） | 年后 |
| D4 | Agent 工作流画布 | 年后 |

## 约定

- 技术栈：Vue 3 + TS + Vite + Pinia
- 部署：GitHub Pages（纯静态，**不能存 API Key**）
- 每个 Demo 必须有 mock 回放模式，面试官零配置可玩
- 前端代码在 `demo01-*/` 里，AI 只提供设计与 review，代码由本人编写

## 本地运行

```bash
# playground：验证 SSE
cd playground
node sse-server.mjs

# D1（搭好后）
cd demo01-流式对话工作台
pnpm install
pnpm dev
```
