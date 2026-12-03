# Markdown 安全讲解（M4-1）

> 对应代码：`src/core/markdown.ts`、`src/core/highlight.ts`、`src/composables/useMarkdown.ts`、`src/styles/markdown.css`
> 对应测试：`src/core/markdown.spec.ts`（24 个）

---

## 一、一句话结论

**模型吐出来的是 Markdown 文本，我们不能直接把它塞进 `innerHTML`；必须「先渲染成 HTML，再用 DOMPurify 消毒，最后才 `v-html`」，并且流式过程中要额外处理「写了一半的代码块」。**

这句话里三个关键词，就是三个坑：`v-html` 等于 `innerHTML`（会执行脚本）、消毒必须做在渲染之后（顺序反了没用）、流式内容天生不完整（代码围栏经常只有开头没有结尾）。

---

## 二、全景图

```
模型 / mock 吐出来的字符串
        │
        │  ← 不可信输入（用户可以让模型输出带脚本的"代码示例"）
        ▼
┌───────────────────────────┐
│ closeOpenFence(source)    │  只有流式中调用：补上没闭合的 ``` 围栏
└───────────────────────────┘
        ▼
┌───────────────────────────┐
│ markdown-it (html:false)  │  Markdown → HTML；顺便调 highlightCode 上色
└───────────────────────────┘
        ▼
┌───────────────────────────┐
│ DOMPurify.sanitize(html)  │  白名单过滤：删危险标签/属性/协议，保留 target/rel
└───────────────────────────┘
        ▼
   v-html="renderBody(msg)"   ← 唯一允许的出口（在 App.vue 里）
```

**我负责的是中间三段**：文本 → 安全 HTML。我**不负责**：

| 不归我管 | 归谁 |
|---|---|
| 流式数据怎么一段段到达 | `useChatStream.ts`（M1） |
| 什么时候该重试 / 消息是什么状态 | `chat-machine.ts` + `stores/chat.ts`（M2） |
| 什么时候复用缓存、什么时候重算 | `useMarkdown.ts`（本环节） |
| 气泡长什么样、滚动在哪 | `App.vue` + `markdown.css` |

---

## 三、为什么不能更简单

每一个「看起来多余的细节」，都对应一起真实的翻车方式。

### 3.1 为什么不能 `{{ msg.content }}` 文本插值？

因为那样用户看到的是 `## 标题`、`**粗体**`、```` ```ts ```` 这些原始符号。聊天产品的价值有一半在「答案看起来专业」，Markdown 渲染是刚需。

### 3.2 为什么不能只靠 `html: false`？

`html: false` 只做了一件事：**不让 Markdown 里的原始 HTML 标签变成 DOM**。

但 markdown-it **照样会生成 `<a>` 标签**——包括 `[点我](javascript:alert(1))` 这种。`html: false` 拦不住它，因为那个 `<a>` 是 markdown-it 自己渲染出来的，不是源文本里的 HTML。

> 所以还需要 DOMPurify：它会检查每个属性的协议，`javascript:` 直接删掉。

### 3.3 那为什么还要 `html: false`？不是有 DOMPurify 就够了吗？

这是**纵深防御**，两层不是重复：

- 只靠 `html: false`：链接协议、`<img src=x onerror=>`（如果有人把 html 打开）都能过。
- 只靠 DOMPurify：万一哪天有人为了「支持内嵌 HTML」把 `html: true` 打开，危险标签会先进 DOM 树，只剩一层防线；而且渲染和消毒之间只要有一次疏忽（比如某处忘了调 sanitize），就直接破防。

两层的成本几乎为零，收益是「任何一层失手都不至于全崩」。面试时这么答，比说「我用了 DOMPurify」高一个档次。

### 3.4 为什么必须在渲染**之后**消毒，而不是消毒原始文本？

顺序反了完全没用：

- 先消毒 Markdown 文本 → 你只是把 `**`、`[]()` 里的尖括号处理了，markdown-it 之后照样会生成 `<a href="javascript:…">`。
- 正确顺序：**渲染 → 得到 HTML → 消毒 HTML**。因为要检查的东西（标签、属性、协议）只在 HTML 阶段才存在。

### 3.5 为什么流式要单独处理「未闭合的代码块」？

流式输出时，每一帧都是**半成品**：

```
```ts
const a = 1
```

上面这段里最后一行还没吐出来。此时 markdown-it 看到「围栏开了没关」，会把后面所有内容都当代码块——**但不会自己补一个闭合**，于是每次渲染都是「一个没闭合的 `<pre>`」，浏览器会把整个气泡的后续内容全塞进代码块里，视觉上像卡在代码模式。

`closeOpenFence()` 的做法：扫一遍所有行，用栈记「当前是否有围栏开着」，没关就在末尾补一个同样的围栏（`` ` `` 或 `~`，至少三个）。

**为什么只补围栏，不补 `**`、表格、链接？**

- `**` 没闭合时，markdown-it 会老实显示成字面量 `**`，视觉上只是"晚一点变粗"，不影响布局。
- 表格少一列最多列数暂时不对，也不破坏结构。
- 但围栏没闭合会**吞掉文档剩下的一切**——这是唯一会破坏整体结构的。

> 通用原则：流式渲染只修「会破坏结构」的问题，修得越多，结果越不可预测。

### 3.6 为什么外链要 `target="_blank"` + `rel="noopener noreferrer"`？

聊天里的参考链接不该把当前会话顶掉（用户可能正在等回答）。但只加 `target` 有安全风险：新页面能通过 `window.opener` 反向操作本页（把 `location` 改成钓鱼页）。`noopener` 切断这个引用，`noreferrer` 顺手不传 referrer。

**为什么要在两处都加？**

- `markdown.ts` 的 `link_open` 规则里加一次：渲染期就把属性写上。
- DOMPurify 的 `afterSanitizeAttributes` hook 里再加一次：**兜底**。因为 DOMPurify 默认会把 `target`/`rel` 当"未知属性"删掉（除非配 `ADD_ATTR`），万一哪天 `ADD_ATTR` 配错了，hook 还能补。

### 3.7 为什么高亮要自己注册语言，不直接 `import hljs from 'highlight.js'`？

`highlight.js` 全量包带着 190+ 种语言语法，压缩后 900 kB+。聊天里 99% 的代码块是 js/ts/json/bash/css/html/md/python——只注册这 8 种，体积能压到十分之一。

**不认识的怎么办？** `highlightCode()` 返回 `null`，`markdown.ts` 把它 `?? ''` 传给 markdown-it；markdown-it 拿到空字符串会**自己转义**——降级成「无高亮的纯文本」，安全且不影响阅读。

> 注意返回值类型是 `string | null` 而不是 `string`：`null` 表示"我不认识这门语言"，和"认识但高亮结果是空"是两回事。

### 3.8 为什么已完成的消息要缓存，流式的反而"限频"？

- **已完成的消息不会变**，但父组件每收到一帧流式数据就可能重渲染整个列表。一篇文章「markdown-it 解析 + DOMPurify 消毒 + 高亮」要 1~3ms，十几条历史消息每帧全量重算 = 每帧几十毫秒，60fps 预算直接破产。
- **正在流式的消息在变**，缓存必然失效；但如果每帧都全量解析，长回答的渲染开销会随内容线性增长。折中：**最多每 60ms 重算一次**（≈16 次/秒）。人眼分辨不出来，主线程少干 3/4 的活。

缓存 key 是**消息 id**，值里同时存 `source`（上次渲染的原文）和 `html`：`source` 变了才算失效——这比「只存 html、靠外部通知失效」更不容易错。

### 3.9 为什么用户气泡还保留 `white-space: pre-wrap`，AI 气泡反而要 `normal`？

AI 气泡里现在是**真正的 HTML 结构**（`<p>`、`<pre>`、`<table>`）。`pre-wrap` 会把标签之间的换行和缩进也当可见空白渲染出来，表格和段落之间出现莫名其妙的空隙。

```css
.message-content { white-space: normal; }        /* AI：交给 HTML 自己排版 */
.isUser .message-content { white-space: pre-wrap; }  /* 用户：纯文本，保留手动换行 */
```

用户气泡是纯文本插值（`{{ }}`），保留换行才符合直觉。

---

## 四、逐块讲解

### 4.1 `createMarkdownRenderer()`——只建一次

```ts
const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: false })
md.set({ highlight: (code, language) => highlightCode(code, language) ?? '' })
```

- `html: false`：第一层防线。
- `linkify: true`：裸 URL 自动变链接（聊天场景很常见）。
- `breaks: true`：单个 `\n` 也换行（Markdown 标准要求两个空格或空行，聊天里太反直觉）。
- `typographer: false`：不做引号/省略号的花式替换（中文场景容易把 `"` 变成弯引号，反而怪）。

**为什么 `markdown-it` 实例要模块级建一次？** 初始化要构建规则表，比单次渲染贵得多。每帧 new 一个 = 免费送卡顿。

### 4.2 `renderMarkdownHtml()`——纯函数，只渲染不消毒

```ts
export function renderMarkdownHtml(source, options = {}): string {
  const text = options.streaming ? closeOpenFence(source) : source
  return renderer.render(text)
}
```

它故意**不消毒**：这样它是纯字符串函数，node 里也能跑，单测不用 jsdom。代价是「谁知道这个函数，谁就可能把结果直接 `v-html`」——所以注释里写了「不要直接交给 v-html」，并且对外只暴露 `renderMarkdownSafe`。

### 4.3 `sanitizeHtml()`——白名单 + 兜底 hook

```ts
const PURIFY_CONFIG = {
  ADD_ATTR: ['target', 'rel'],                  // 别把外链属性删了
  FORBID_TAGS: ['style','form','input','button','textarea','select','iframe','object','embed'],
  FORBID_ATTR: ['style'],                        // 内联样式能做的事太多了（position:fixed 盖全屏）
}
```

- `FORBID_TAGS` 里那些标签在聊天里**没有正当用途**，却是钓鱼/劫持的常见载体（假登录框、假按钮、内嵌页面）。
- `FORBID_ATTR: ['style']`：`style` 可以 `position:fixed` + `z-index` 盖住整个界面做点击劫持。宁可让模型输出的内联样式失效。

### 4.4 `useMarkdown()`——带缓存的门面

```ts
render(id, source, streaming?)  // 同一个 id + 同样内容 → 命中缓存
clear(id?)                      // 内容被重置（重试）时清掉
size()                          // 调试用：缓存了多少条已完成消息
```

三个细节：

1. **`DONE_CACHE_MAX = 200`**：Map 天然保持插入顺序，超了就删最早的（`done.keys().next().value`）。不设上限 = 长会话内存无限涨。
2. **流式那条收尾时会 `live.delete(id)`**：它已经进 `done` 了，`live` 里的半成品再留着就是泄漏。
3. **`render()` 第一行 `if (!source) return ''`**：空消息（刚创建的占位气泡）不该走完整解析。

### 4.5 `highlight.ts`——白名单 + 别名

```ts
const LANGUAGES = { javascript, typescript, json, bash, css, xml, markdown, python }
const ALIASES = { js:'javascript', ts:'typescript', sh:'bash', shell:'bash', html:'xml', vue:'xml', py:'python', md:'markdown' }
```

模型很爱写 ```` ```js ````、```` ```ts ````、```` ```vue ````——别名表把这些映射到已注册的语言。没有别名表，`js` 会因为「没注册」直接降级成无高亮，用户会觉得"高亮坏了"。

---

## 五、坑对照表

| 症状 | 真正原因 | 在哪一行 |
|---|---|---|
| 气泡里出现 `<img src=x onerror=alert(1)>` 且真的弹窗 | 结果被塞进了 `v-html`，没消毒 | 出口必须只用 `renderMarkdownSafe` |
| `[点我](javascript:alert(1))` 点击执行脚本 | 只配了 `html:false`，没做 HTML 消毒 | `sanitizeHtml()` |
| 流式到一半，后面所有内容都变成代码块 | 围栏没闭合，markdown-it 不补 | `closeOpenFence()` |
| 外链点了没反应 / 在同页打开把会话顶掉 | DOMPurify 默认删 `target` | `ADD_ATTR: ['target','rel']` |
| 新标签页能反向改本页地址 | 缺 `rel="noopener"` | `link_open` 规则 + `afterSanitizeAttributes` hook |
| 表格/段落之间有大段空白 | AI 气泡还带着 `white-space: pre-wrap` | `.message-content` 改 `normal` |
| 代码块没颜色 | 语言没注册（`js` 而不是 `javascript`） | `ALIASES` 映射表 |
| `import MarkdownIt from 'markdown-it'` 类型报错「不能 new」 | v15 默认导出是可 new 的值，得 `InstanceType` | `type MarkdownRenderer = InstanceType<typeof MarkdownIt>` |
| 长回答流式时掉帧 | 每帧全量解析 + 消毒 + 高亮 | `STREAM_INTERVAL_MS = 60` |
| 重试后气泡还显示上一轮的旧内容 | 缓存 key 是 id，内容变了但没清 | `clear(id)`（store 的 `retry()` 里） |
| 单测里 `DOMPurify.sanitize` 报 `document is not defined` | 默认 node 环境没有 DOM | 文件首行 `// @vitest-environment jsdom` |
| 包体积 900kB+ | 全量 `import hljs from 'highlight.js'` | `highlight.js/lib/core` + 按需注册 |

---

## 六、动手实验（故意改坏它，看测试变红）

1. **关掉消毒**：把 `renderMarkdownSafe` 改成 `return renderMarkdownHtml(source)`，跑 `markdown.spec.ts` → 断言「`<img onerror>` 被删掉」的用例红。
2. **打开 `html: true`**：把 `createMarkdownRenderer` 里的 `html: false` 改成 `true`，跑测试 → XSS 用例仍然绿（因为 DOMPurify 还在），**这就证明了第二层防线真的在工作**。
3. **删掉 `closeOpenFence`**：把 `streaming ? closeOpenFence(source) : source` 改成 `source`，跑测试 → 「未闭合围栏」用例红，断言里能看到 `<pre><code>` 吞掉了后面的段落。
4. **把缓存关掉**：`render()` 里 `if (hit && hit.source === source) return hit.html` 直接删掉，跑「同一内容只解析一次」的用例 → 红（可以用 `size()` 断言）。
5. **把 `STREAM_INTERVAL_MS` 改成 0**：`useMarkdown` 的限频失效。这个测试不好断言语义，但可以在浏览器里开 Performance 面板看长回答时的主线程占用。

---

## 七、面试怎么讲

### 30 秒版

> Markdown 渲染这块我做了三层：第一层 `html: false` 禁止内嵌 HTML，第二层 DOMPurify 白名单消毒（顺便处理 `javascript:` 协议和 `style` 属性），第三层只暴露一个 `renderMarkdownSafe` 出口，组件里不可能绕过。
> 流式场景单独处理了「未闭合代码围栏」——只补围栏不补粗体，因为只有围栏会破坏整篇结构。
> 性能上做了两级缓存：已完成消息按 id 缓存 HTML，流式消息最多 60ms 重算一次，避免每帧全量解析。

### 追问 Q&A

**Q：为什么不信任模型输出？**
A：模型输出等于**用户可控输入**。用户可以让它"输出一段包含 `<img onerror>` 的 HTML 示例"，一句话就能让页面执行脚本。凡是"从网络上来的字符串"都按不可信处理。

**Q：DOMPurify 和 CSP 冲突吗？**
A：不冲突，是互补。CSP 从浏览器层面禁内联脚本，DOMPurify 从内容层面删危险节点。CSP 更彻底但配置麻烦（要处理第三方脚本、内联样式），而且它只是"不执行"，DOM 里的坏节点还在；DOMPurify 是"根本不进去"。生产环境两者都上最好。

**Q：为什么不在后端消毒？**
A：也可以，但前端是最后一道门。后端消毒漏了（比如正则写错、白名单过宽），前端还有一层。而且这个 Demo 是纯静态站（GitHub Pages），根本没有后端。

**Q：`v-html` 和 `innerHTML` 有区别吗？**
A：本质一样，Vue 的 `v-html` 就是 `el.innerHTML = value`。区别是 Vue 不会帮你做任何转义——所以"用了 Vue 就安全"是错觉。

**Q：流式渲染 Markdown 还有别的坑吗？**
A：有。①表格没写完时列数会跳（我选择不管，视觉上只是"晚一点对齐"）；②`` ` `` 单行代码写成了一半会显示成字面量；③链接 `[文字](http://...` 没闭合时会显示原始文本。这些都只影响"这一小段"，不影响结构，所以流式期不修，收尾后自然正确。

**Q：为什么缓存 key 用消息 id 而不是内容 hash？**
A：id 便宜且稳定。内容 hash 要算一遍字符串（长文也不便宜），而且流式时内容每帧都变，hash 每帧都不同等于没缓存。用 id + 存 `source` 做失效判断，两个好处都拿到了。

**Q：highlight.js 为什么不用 `highlightAuto`？**
A：`highlightAuto` 要遍历所有已注册语言全部试一遍，对长代码块是灾难级开销。代码块语言标了就用标注的，没标就不高亮（`null` → 逃逸成纯文本）。

**Q：这套东西 D2 写作台能复用吗？**
A：能，整个 `markdown.ts` + `useMarkdown.ts` + `markdown.css` 直接 import 过去就是一套。写作台只是多了"编辑态"——那时气泡里是 `textarea`，不是 `v-html`。

---

## 八、已知可改进点

被问「你觉得还有什么问题」时用：

1. **没有图片白名单**：`![alt](https://evil/x.png)` 会真的去请求外部图片（IP 泄漏 / 追踪像素）。生产该配 `img-src` 白名单或代理。
2. **没有 CSV/数学公式**：`$$` 公式和复杂表格没支持，因为演示不需要。要加就是再挂一个 markdown-it 插件。
3. **`breaks: true` 是产品味的选择**：严格的 Markdown 不这么做。如果哪天要"和 GitHub 渲染完全一致"，得关掉它。
4. **缓存没有按会话清理**：删除会话时 `useMarkdown` 的缓存不会跟着清（虽然 id 不会复用，不会显示错内容，但内存白占）。该在删会话时调 `clear(id)` 逐条清。
5. **流式限频是"固定 60ms"**：长文更该降频、短文可以更频繁。理想是按"内容长度"动态调整。
6. **没有 XSS 回归测试集**：现在只有几条手写用例。生产该挂一份公开的 XSS payload 列表（比如 OWASP 那份）做回归。
7. **`FORBID_ATTR: ['style']` 有点粗暴**：模型输出的 `<sub>`、`<kbd>` 之类带了样式就全废。更细的做法是保留 `style` 但过滤危险属性值。

---

## 九、数据（本环节的实测结果）

| 项目 | 数值 |
|---|---|
| 单测 | `markdown.spec.ts` 24 个用例（含 8 条 XSS payload） |
| 全量单测 | 7 文件 / 74 通过 |
| 生产构建 | `js 319.63 kB / gzip 120.44 kB`、`css 8.33 kB / gzip 2.23 kB` |
| 包体积变化 | M3 结束 124.49 kB（gzip 46.02）→ M4 结束 319.63 kB（gzip 120.44） |
| 体积构成 | DOMPurify 85.2 kB（gzip 22.5）、hljs core 74.5 kB（gzip 22.0）、ts 语言 20.9 kB、js 语言 17.4 kB，其余是 markdown-it 与业务代码 |
| 缓存收益 | 已完成消息零重算；流式消息从「每帧」降到「每 60ms」，主线程少干约 3/4 |

> 体积从 46 kB 涨到 120 kB（gzip）是**明码标价的取舍**：要让答案"看起来专业"，Markdown + 高亮 + 消毒这三样都省不掉。面试时主动说这个数字，比面试官问出来再解释好。
