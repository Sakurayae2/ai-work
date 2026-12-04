# AI 前端作品集

| 编号 | 作品 |  |
|---|---|---|
| D1 | 流式对话工作台（SSE、中断重试、虚拟列表） 
| D2 | AI 写作台（TipTap、选区改写、diff 预览）
| D3 | 知识库问答（RAG、引用溯源）
| D4 | Agent 工作流画布 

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

# 2. 本地预览
node scripts/serve-site.mjs
#   首页   http://localhost:4321/
#   Demo1  http://localhost:4321/d1/
```

## 接真模型（三种数据源，页面右上角可切）

点右上角的「mock 模式」角标打开「数据源设置」，有三种：

| 模式 | Key 在哪 | 适用场景 |
|---|---|---|
| **mock 内置剧本**（默认） | 没有 Key | 面试官零配置打开就能玩；不联网、不花钱 |
| **直连 DeepSeek** | 浏览器内存 | 只在本机自测用。Key 会出现在前端，**站点公开时别用** |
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

