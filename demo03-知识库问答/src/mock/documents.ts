/**
 * 知识库里的四篇文档，全部写死在这里（纯前端、无后端）。
 *
 * 为什么自己编文档：真文档太长、版权也麻烦。这四篇里的每条事实都是「能被检索到、
 * 也能被问出来」的——你可以拿下面 PRESET_QUESTIONS 里的问题去试。
 * 想换成自己的文档：直接在页面左上角「添加文档」上传 .md / .txt 就行。
 */

import type { Doc } from '../types/kb'

/** 造一个文档对象，统一补 id / 字数这几个字段 */
function makeDoc(id: string, title: string, raw: string): Doc {
  return { id, title, raw: raw.trim(), chars: raw.trim().length, addedAt: Date.now() }
}

const ERRORS = `# 接口规范：错误码与重试

所有接口统一返回 JSON，失败时 body 里一定有 error.code 和 error.message 两个字段。

## 错误码含义

400 表示参数错误，服务端不会重试，客户端应该检查请求体。
401 表示未登录或 API Key 无效，需要重新获取凭证后再发一次。
403 表示已登录但没有权限，通常和账号角色有关，重试无用。
429 表示被限流，响应头里带 Retry-After，单位是秒。
500 表示服务端内部错误，可以重试。
502 和 504 是网关层错误，分别代表上游返回异常和上游超时，也可以重试。

## 重试策略

只有 429、500、502、504 值得重试。建议用指数退避：第一次等 1 秒，第二次 2 秒，第三次 4 秒，最多重试 3 次。
不要对 400、401、403 重试，重试只会浪费配额。

## 幂等

POST 请求想安全重试，必须带上 Idempotency-Key 请求头，同一个 key 在 24 小时内只会真正执行一次。`

const DEPLOY = `# 部署手册：GitHub Pages

## 为什么子路径下会白屏

仓库部署在 https://用户名.github.io/仓库名/ 这种子路径下，页面里的 /assets/index.js 会被解析成
域名的根路径，结果 404。解决办法是把构建的 base 配成相对路径 './'。

## 缓存怎么配

index.html 每次发布都会变，必须让浏览器不缓存，用 Cache-Control: no-cache。
带 hash 的静态资源文件名每次都不同，可以直接设一年的强缓存，加 immutable。

## 发布流程

推到 main 分支后，GitHub Actions 会自动跑三步：装依赖、跑单测和类型检查、构建并上传产物。
构建失败时线上还是上一版，不会出现半成品。

## 一个容易踩的坑

Actions 的部署权限默认是关的，要在仓库设置里把 Pages 的发布来源改成 GitHub Actions，否则会报 404。`

const BUTTON = `# 组件库：Button 用法

## 属性

variant 控制外观，可选 primary、secondary、ghost、danger，默认是 secondary。
size 控制尺寸，可选 sm、md、lg，默认是 md。
disabled 为 true 时按钮不可点击，也不会触发任何事件。
loading 为 true 时按钮会自动禁止重复提交，并在左侧显示一个转圈图标。

## 插槽

默认插槽放文案。icon 插槽放在文案左边，用的是 16 像素的图标。
不要用 icon-only 的按钮，无障碍读屏软件读不出来，这种情况必须加 aria-label。

## 常见错误

在 v-for 里用按钮做列表项时，记得给每个按钮加 key，否则鼠标悬停的状态会串。
按钮里的点击事件不要写成内联表达式，超过一行就该抽成方法。`

const ONCALL = `值班 FAQ：线上故障怎么排查

顺序很重要，别一上来就翻代码。

第一步看错误率曲线，是全局上涨还是某个接口上涨，这决定了问题在网关还是在业务。
第二步回想最近一次发布，如果错误率是从发布之后开始涨的，直接回滚，不要边排查边猜。
第三步看依赖，网关、数据库、缓存的健康状态，很多时候不是自己的代码坏了。
第四步才看容量，CPU、内存、连接数有没有打满，尤其是限流和超时同时出现的时候。

白屏故障优先看浏览器控制台，404 多数是静态资源路径配错，JS 报错才去看代码。

接口大面积 429，先确认是不是客户端重试风暴：指数退避没做对的时候，
一个限流会引发更多重试，最后把自己打死。`

/** 初始知识库 */
export const SEED_DOCS: Doc[] = [
  makeDoc('doc-errors', '接口规范：错误码与重试', ERRORS),
  makeDoc('doc-deploy', '部署手册：GitHub Pages', DEPLOY),
  makeDoc('doc-button', '组件库：Button 用法', BUTTON),
  makeDoc('doc-oncall', '值班 FAQ：线上故障排查', ONCALL),
]

/**
 * 首页给的示例问题。
 *
 * 前四个知识库里都有依据，最后一个故意没有——用来演示「查不到就直说，不编」。
 */
export const PRESET_QUESTIONS: Array<{ text: string; hint: string }> = [
  { text: '429 是什么错误，要不要重试？', hint: '接口规范' },
  { text: '为什么部署到子路径会白屏？', hint: '部署手册' },
  { text: 'button 的 variant 有哪些值？', hint: '组件库' },
  { text: '线上故障应该按什么顺序排查？', hint: '值班 FAQ' },
  { text: '退款流程一般要走几天？', hint: '知识库里没有' },
]
