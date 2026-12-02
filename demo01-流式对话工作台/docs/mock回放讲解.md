# mock 回放讲解（M1-2）

> 对应代码：`src/core/mock-provider.ts`、`src/mock/reply-basic.ts`
> 前置：[解析器讲解.md](./解析器讲解.md)。下一篇：[流式渲染讲解.md](./流式渲染讲解.md)。

---

## 目录

1. [一句话结论](#一句话结论)
2. [为什么 mock 必须吐「真字节流」](#为什么-mock-必须吐真字节流)
3. [逐块讲解](#逐块讲解)
4. [剧本参数怎么定](#剧本参数怎么定)
5. [坑对照表](#坑对照表)
6. [动手实验](#动手实验)
7. [面试怎么讲](#面试怎么讲)
8. [已知可改进点](#已知可改进点)

---

## 一句话结论

**mock 不是「假数据」，是「假服务端」。**

它的产出物必须是和真接口**同一个类型**（`ReadableStream<Uint8Array>`）、**同一个协议**（SSE 帧 + `[DONE]`），
只有这样，上面那三层（解析器 / 引擎 / store）在 mock 模式下被真实跑过一遍，切真接口时才只需要换一个函数调用。

---

## 为什么 mock 必须吐「真字节流」

如果 mock 长这样：

```ts
// ❌ 常见但错误的三代写法
async function fake(req, onDelta) {
  for (const ch of text) { onDelta(ch); await sleep(30) }   // 直接给字符串
}
```

会发生什么：

| 你省掉的 | 你就永远没测到的 |
|---|---|
| UTF-8 字节解码 | 中文被 chunk 边界劈开时变乱码 |
| SSE 帧解析 | 半包/粘包/心跳行/CRLF |
| `[DONE]` 判定 | 流正常结束但没发 `[DONE]` 的分支 |
| abort 语义 | 用户点停止后 `reader.read()` 抛 `AbortError` 的路径 |
| 背压/取消 | `controller.close()` 在取消后抛 `Invalid state` |

面试官问「你怎么保证你的流式处理是对的」，答案是「我的 mock 走的是和真接口一模一样的管线，18 个测试里 5 个直接跑在真字节流上」。这句话只有 mock 吐字节时才成立。

**成本对比**：多写 40 行 mock（本篇），省掉接真接口时 2 天调试。这笔账在 [设计.md §10](../设计.md) 的「为什么不用 MSW」里算过。

---

## 逐块讲解

### 1. `mock/reply-basic.ts`：数据与节奏分离

```ts
import type { MockScript } from '../core/mock-provider'

export const basicReply: MockScript = {
  ttft: 800,        // 首字延迟：模拟「服务端在思考」
  delay: 35,        // 字间间隔：约 28 字/秒，接近真人打字
  chunkSize: 2,     // 每帧塞几个字
  text: '武汉是湖北省省会……',
}

export const longReply: MockScript = { ttft: 500, delay: 8, chunkSize: 2, text: '...markdown 长文...' }

export function pickScript(useLong = false): MockScript {
  return useLong ? longReply : basicReply
}
```

**为什么把「数据」和「节奏」放一个对象里，而不是写死在 provider 里？**
因为这两个东西是**两个独立的测试维度**：

- 测渲染性能 → 只调 `delay` 和 `chunkSize`（把 delay 从 35 调到 0，看 1500 帧会不会卡）
- 测 UI 状态 → 只调 `ttft`（调成 3000 看「正在思考…」会不会被误判成卡死）

写死在一起，每次改一个都得动 provider 逻辑，很容易改出 bug。

**`chunkSize: 2` 是刻意的。** 设成 20 的话逐字效果就没了；设成 1 又太碎，看起来像卡顿。
2 个字一帧 ≈ 每秒 28 次更新，视觉上刚好是「字在往外冒」。

### 2. `mock-provider.ts`：整个假服务端只有 60 行

```ts
export interface MockScript {
  text: string
  ttft?: number
  delay?: number
  chunkSize?: number
}

/** 按「码点」切块，不会把 emoji / 生僻字劈成两半 */
export function splitIntoChunks(text: string, size: number): string[] {
  const chars = Array.from(text)          // ← 关键
  const n = Math.max(1, Math.floor(size))
  const out: string[] = []
  for (let i = 0; i < chars.length; i += n) out.push(chars.slice(i, i + n).join(''))
  return out
}

export function createMockProvider(script: MockScript): ChatProvider {
  return async (_req: ChatRequest, signal: AbortSignal) => {
    let cancelled = false

    return new ReadableStream<Uint8Array>({
      async start(controller) {
        const closeSafely = () => { try { controller.close() } catch { /* 已关闭，忽略 */ } }

        try {
          await sleep(script.ttft ?? 800)
          if (cancelled || signal.aborted) return closeSafely()

          for (const piece of splitIntoChunks(script.text, script.chunkSize ?? 4)) {
            if (cancelled || signal.aborted) return closeSafely()
            const frame = `data: ${JSON.stringify({ delta: piece })}\n\n`
            controller.enqueue(ENCODER.encode(frame))
            await sleep(script.delay ?? 35)
          }

          // 模拟「服务端发完就挂断」：如果被 abort 了就不再发 [DONE]
          if (cancelled || signal.aborted) return closeSafely()
          controller.enqueue(ENCODER.encode('data: [DONE]\n\n'))
          closeSafely()
        } catch (err) {
          try { controller.error(err) } catch { /* 已关闭，忽略 */ }
        }
      },
      cancel() { cancelled = true },      // ← 上层 reader.cancel() 走到这
    })
  }
}
```

四个必须存在的点，逐个说：

**① `ReadableStream` 的 `start` 里做异步，不是 `pull`**
`start` 在流创建后立刻被调一次，适合「我一个人从头推到尾」。
`pull` 是「上层要一次我给一次」，适合从别的源拉数据。
我们这里是纯生成，用 `start` 最直接。

**② `cancel()` 只设标记**
`start` 是 async 函数，`cancel()` 无法中断它正在等的 `sleep`。
所以取消的最小粒度是「下次睡醒后检查 `cancelled`」——最多多吐一帧，真实网络也做不到更细。

**③ `closeSafely()` 不是洁癖**
流已经被 `cancel()` 之后再 `controller.close()` 会抛 `TypeError: Invalid state`。
这个异常从 `start` 的 async 里冒出去就是 **unhandled rejection**，控制台一片红，
而它长得又很像「真 bug」，会浪费你一下午。

**④ `Array.from` 不是风格问题**
```ts
Array.from('🌏')   // ['🌏']       长度 1
'🌏'.split('')     // ['\ud83c', '\udf0f']  长度 2  ← 拆坏了
```
UTF-16 里 emoji 是**代理对**。`split('')` 从中间切，拼回来就是 `�`。
Vue / 前端面试问「为什么 emoji 渲染成方块」，一半是这个原因。

### 3. 帧格式为什么长这样

```ts
`data: ${JSON.stringify({ delta: piece })}\n\n`
```

- `data: ` 后面必须有一个空格（解析器会删掉第一个空格）
- `{ "delta": "武" }` 这层 JSON 是**业务协议**，不是 SSE 协议。SSE 只要求 `data: 任意文本`
- 末尾 `\n\n` 是**事件分隔符**，少一个 `\n` 解析器就不会切帧
- `[DONE]` 是 OpenAI 兼容接口的约定，不是 SSE 标准。**它也是「流正常结束」的信号**

## 剧本参数怎么定

| 参数 | 含义 | 推荐值 | 调它的目的 |
|---|---|---|---|
| `ttft` | 首字延迟（ms） | 500–1200 | 看「正在思考…」是否被误当成卡死；<200 会显得假 |
| `delay` | 字间间隔（ms） | 35（≈28 字/秒） | 接近真人阅读+打字速度；调到 0 用来测性能 |
| `chunkSize` | 每帧字符数 | 2 | 1 太碎像卡顿，>5 逐字感消失 |

**经验值来源**：真人打字约 200–300 字符/分钟 ≈ 4 字/秒。但流式 AI 是「模型吐 token」，实际体验 20–40 字/秒，比真人快得多。
`sleep(35) + chunkSize 2` ≈ 28 字/秒，和 ChatGPT 的观感接近。

**加一个「慢网络」剧本**（可选，用来测 loading）：

```ts
export const slowReply: MockScript = { ...basicReply, ttft: 3000, delay: 120 }
```

## 坑对照表

| 症状 | 原因 | 在哪一行 |
|---|---|---|
| 控制台刷 `Invalid state` / unhandled rejection | 流已取消还调 `controller.close()` | `closeSafely()` |
| emoji 显示成 `�` | `split('')` 劈开了代理对 | `splitIntoChunks` 用 `Array.from` |
| 点停止后流还在吐 | 循环里没检查 `cancelled` | `if (cancelled \|\| signal.aborted) return closeSafely()` |
| 点停止后消息被标「已完成」 | abort 后仍然发了 `[DONE]` | `[DONE]` 前那次检查 |
| 整段文字一次性出现 | `delay` 设 0 或 `chunkSize` 设很大 | 剧本参数 |
| 中文个别字乱码 | `ENCODER.encode` 每帧独立编码没问题；乱码一般出在解码端 | 去查 `TextDecoder({stream:true})` |
| `pnpm dev` 后页面 404 | Vite 默认只监听 IPv6 | 用 `http://localhost:5173` 而不是 `127.0.0.1` |

## 动手实验

1. **把 `closeSafely` 换成 `controller.close()`** —— 点「停止」，看控制台报什么。这是最值得记的异常。
2. **把 `Array.from` 换成 `split('')`** —— 在 `reply-basic.ts` 的 text 里塞几个 emoji（🌏👨‍👩‍👧），看页面出什么。
3. **删掉循环里的 `if (cancelled)`** —— 点停止后数一下还多吐几个字，理解「取消的最小粒度」。
4. **`delay: 0` + `chunkSize: 1`** —— 3000 字一次性灌进来，观察 rAF 批处理把多少帧压成 60 帧（配合 Performance 面板）。
5. **`ttft: 5000`** —— 看 5 秒的「正在思考…」你能忍多久。这是设计「要不要做骨架屏」的依据。

## 面试怎么讲

**30 秒版**

> 我的 mock 不是返回假字符串，而是实现成一个真正的 `ChatProvider`：返回 `ReadableStream<Uint8Array>`，
> 里面按 SSE 帧格式吐 `data: {"delta":"..."}`，最后发 `data: [DONE]`。
> 好处是解析器、rAF 批处理、abort 三条路径在 mock 模式下就被真字节跑过；
> 切真接口时只改一行 `createMockProvider` → `createHttpProvider`。
> 里面有两个细节我特意处理了：一是 `Array.from` 按码点切块，避免 emoji 被劈坏；
> 二是取消之后不再 `controller.close()`，否则抛 `Invalid state` 变成未捕获异常。

**追问 Q&A**

- **Q：为什么不用 MSW / mockjs？**
  A：MSW 是拦 HTTP 请求，我的 provider 层本来就是个普通函数，没必要引一个 200KB 的库；而且 MSW 在 Node 测试里要额外起 server，我这里测试直接 `fetch` 一个真流。更重要的：MSW 不帮我模拟「中途取消」和「不发 `[DONE]` 就断流」这种真实故障。

- **Q：为什么不直接用 `EventSource`？**
  A：`EventSource` 只支持 GET、不能带自定义 header、不能 `abort` 得很干净、也不能 POST 长 prompt。生产里都是 `fetch` + 手动解析，所以我的 mock 也用 `fetch` 同款流。

- **Q：面试现场没网怎么演示？**
  A：这正是 mock 的意义。整个 demo 零配置、零网络、零 API Key，打开就是完整效果；真接口是「加一个环境变量才启用」的加分项，不是必需品。

- **Q：怎么模拟「服务端报错」？**
  A：加一个 `failAt?: number` 字段，吐到第 N 帧时 `controller.error(new Error('...'))`。这样 `useChatStream` 的 `catch` 分支和 UI 的错误条才有测试覆盖。（现在还没做，见下方改进点。）

- **Q：mock 的节奏是假的，那你的性能数据可信吗？**
  A：不可信，所以要自己造最坏情况：`delay: 0` + 3000 字，用 Performance 面板看 TBT 和 commit 次数。**真实接口的节奏你控制不了，但你可以把 mock 调到比真实更狠。**

## 已知可改进点

1. **没有失败剧本**：现在只有「成功」一条路，`controller.error()` 的分支没被 mock 覆盖（store 的错误测试是手动 `stream.start` 抛错模拟的，不够真）。
2. **节奏是常量**：真实网络有抖动，逐帧间隔应该加 ±30% 随机，看起来才像真的。
3. **没有「先发空包」**：真 OpenAI 接口第一帧常常是 `{"delta":""}`，我现在的剧本直接吐字，TTFT 记录会偏乐观。
4. **没有多轮剧本**：现在是「一问一答固定文案」，做不了「上下文越长越慢」的演示。可以按 `req.messages.length` 动态调 `ttft`。
5. **`[DONE]` 可配置**：有的服务端用 `event: done` 而不是 `data: [DONE]`，剧本里应该能切换，用来验证解析器的泛化。
6. **没有流式中断续传**：真实场景网络断了要从断点续，现在只能整条重发（M2 的重试也只做整条）。
