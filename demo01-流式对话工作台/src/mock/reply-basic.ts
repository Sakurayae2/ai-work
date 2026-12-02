/**
 * Mock 剧本：一段固定文本 + 「多快吐一个字」的参数。
 *
 * 为什么单独一个文件：以后要加「报错剧本」「卡住不动的剧本」「超长文本剧本」时，
 * 全堆在这里，provider 和上层一行都不用改。
 */
import type { MockScript } from '../core/mock-provider'

/** 短剧本：默认用这个，1~2 秒出完，调试时不用等 */
export const basicReply: MockScript = {
  ttft: 800, // 首字延迟 800ms：别设 0，真实模型就是这个量级，设 0 反而看不出「等待态」
  delay: 35, // 每块之间的间隔
  chunkSize: 2, // 每块 2 个字，肉眼能看到「逐字」效果
  text:
    '武汉是湖北省省会，长江与汉江在此交汇，素有「九省通衢」之称。' +
    '市内湖泊众多，东湖是全国最大的城中湖之一，也被称为「江城」。',
}

/**
 * 长剧本：带 Markdown 语法，用来压渲染和滚动性能。
 * M1 阶段它只会原样显示（`##`、`**` 都能看见），这是故意的——
 * 等 M4 接上 markdown-it，同一个剧本立刻从「乱码」变成「排版好的文章」。
 * 访问 ?mock=long 时用这个。
 */
export const longReply: MockScript = {
  ttft: 500,
  delay: 8,
  chunkSize: 2,
  text: `## 武汉简介

武汉是湖北省省会，位于长江与汉江的交汇处。

- **地理位置**：中国中部，长江中游
- **别称**：江城、九省通衢
- **著名景点**：黄鹤楼、东湖、汉口江滩

### 一段代码

\`\`\`ts
const city = '武汉'
console.log(\`欢迎来到\${city}\`)
\`\`\`

| 指标 | 数值 |
| --- | --- |
| 常住人口 | 1377 万 |
| 高校数量 | 83 所 |

> 以上数据仅作演示，不要当真。`,
}

/** 用 URL 参数选剧本，方便面试时当场切：/?mock=long */
export function pickScript(useLong: boolean): MockScript {
  return useLong ? longReply : basicReply
}
