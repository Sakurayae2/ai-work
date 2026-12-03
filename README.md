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
| `site/` | 作品集首页（纯静态，构建时和 D1 拼成一个站点） |
| `shared/tokens.css` | **设计 token（唯一真源）**：D1 和首页都引这一份，改配色只改这里 |
| `docs/设计规范.md` | 色板 / 间距 / 圆角 / 组件形态 / 反例，新作品按它走 |
| `scripts/` | 站点构建 / 本地预览脚本（`build-site.mjs`、`serve-site.mjs`） |
| `playground/` | SSE / 编码问题的验证环境 |

## 作品计划

| 编号 | 作品 | 状态 |
|---|---|---|
| D1 | 流式对话工作台（SSE、中断重试、虚拟列表） | **已完成 12/03** |
| D2 | AI 写作台（TipTap、选区改写、diff 预览） | 未开始 |
| D3 | 知识库问答（RAG、引用溯源） | 年后 |
| D4 | Agent 工作流画布 | 年后 |

## 约定

- 技术栈：Vue 3 + TS + Vite + Pinia
- **视觉：所有作品共用 `shared/tokens.css` + `docs/设计规范.md`**（深色、四层背景、一个强调色），
  新页面不再各自造色板
- 部署：GitHub Pages（纯静态，**不能存 API Key**）
- 每个 Demo 必须有 mock 回放模式，面试官零配置可玩
- 前端代码在 `demo01-*/` 里，AI 只提供设计与 review，代码由本人编写

## 本地运行

```bash
# playground：验证 SSE
cd playground
node sse-server.mjs

# D1：开发模式（http://localhost:5173，被占会自动顺延）
cd demo01-流式对话工作台
pnpm install
pnpm dev

# D1：单测 / 类型检查 / 构建
cd demo01-流式对话工作台
pnpm exec vitest run
pnpm exec vue-tsc --noEmit
pnpm build
```

## 整站预览与部署

```bash
# 1. 拼站点：首页 + D1（产物在 dist-site/，D1 挂在 /d1/ 子路径）
node scripts/build-site.mjs

# 2. 本地预览（不要直接双击 index.html，file:// 下 ES module 会被浏览器拦掉）
node scripts/serve-site.mjs
#   首页   http://localhost:4321/
#   Demo1  http://localhost:4321/d1/
```

**发布**：推到 `main` 即可，`.github/workflows/deploy-pages.yml` 会依次跑单测 → 类型检查 → 构建 → 发布到
GitHub Pages（仓库 Settings → Pages → Source 选 `GitHub Actions`，只配一次）。
站点地址：`https://sakurayae2.github.io/ai-work/`。

不接真接口也能玩：默认 mock 模式，**不需要任何 API Key**。

## 接真模型（三种数据源，页面右上角可切）

点右上角的「mock 模式」角标打开「数据源设置」，有三种：

| 模式 | Key 在哪 | 适用场景 |
|---|---|---|
| **mock 内置剧本**（默认） | 没有 Key | 面试官零配置打开就能玩；不联网、不花钱 |
| **直连 DeepSeek** | 浏览器内存（可选 `sessionStorage`） | 只在本机自测用。Key 会出现在前端，**站点公开时别用** |
| **本地代理** | Node 进程的环境变量 | 想公开站点时用这个：浏览器只连 `127.0.0.1`，全程看不到 Key |

```bash
# ① 没有 Key 也想验证「真的在发 HTTP」：假 OpenAI 服务器（真 SSE，零依赖）
cd demo01-流式对话工作台
node scripts/fake-openai.mjs          # → http://localhost:8799
#   页面里：数据源设置 → 直连 → API 地址填 http://localhost:8799 → Key 随便填 → 测试连接 → 保存

# ② 有真 Key，且想「Key 不进浏览器」：本地代理
$env:DEEPSEEK_API_KEY="sk-..."        # PowerShell；bash 用 export
node scripts/dev-proxy.mjs            # → http://127.0.0.1:8787
#   页面里：数据源设置 → 本地代理 → 保存
```

> 关于「中间加密」：前端加密不是安全措施（解密函数就在同一份 JS 里）。
> 真正保护 Key 的是 **HTTPS + 不落盘 + 代理层**，本项目三条都实现了，细节见
> `demo01-流式对话工作台/docs/真接口与密钥讲解.md`。

