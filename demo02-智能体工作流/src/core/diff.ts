import type { DiffLine, FilePatch } from '../types/agent'

/**
 * 行级 diff（LCS 最长公共子序列）。
 *
 * 为什么自己算、不直接信模型给的 diff？
 * 1. 模型给的 diff 是「文本」，可能和真实文件对不上（行号错、上下文错）；
 * 2. 我们要拿它做安全判断（这次到底改了哪几行、有没有删掉关键的 env 配置），
 *    这种东西不能靠模型自己说。
 * 所以：模型只负责给出「改完之后的完整内容」，diff 由前端在本地算 —— 谁能算谁说了算。
 *
 * 算法就是教科书里的那套：先求 LCS 长度矩阵，再回溯出一条编辑路径，
 * 路径上「两边都有」的是 ctx，「只在旧文件里」的是 del，「只在新文件里」的是 add。
 * 表格大小是 (n+1)×(m+1)，我们面对的是几十行的配置文件，几百 KB 也不会卡。
 */

/** 统一换行符 + 去掉末尾多余空行，避免 CRLF 文件被整篇标成「全改」 */
function toLines(text: string): string[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  // 文件末尾的换行会产生一个空字符串，它不算「一行内容」
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

/** 超过这个规模就不算 LCS 了，直接整段替换（现实里我们不会 diff 上百万行） */
const MAX_CELLS = 4_000_000

export function diffLines(before: string, after: string): DiffLine[] {
  const a = toLines(before)
  const b = toLines(after)

  // 快速通道：完全一样 / 一边是空的
  if (a.join('\n') === b.join('\n')) {
    return a.map((text, i) => ({ kind: 'ctx' as const, text, oldNo: i + 1, newNo: i + 1 }))
  }

  if (a.length * b.length > MAX_CELLS) {
    const out: DiffLine[] = []
    a.forEach((text, i) => out.push({ kind: 'del', text, oldNo: i + 1 }))
    b.forEach((text, i) => out.push({ kind: 'add', text, newNo: i + 1 }))
    return out
  }

  // 1) LCS 长度矩阵：lcs[i][j] = a[i..] 与 b[j..] 的最长公共子序列长度
  const rows = a.length
  const cols = b.length
  const lcs: number[][] = Array.from({ length: rows + 1 }, () => new Array<number>(cols + 1).fill(0))
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }

  // 2) 回溯：相等就出 ctx，否则朝「更长的那个子问题」走
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < rows && j < cols) {
    if (a[i] === b[j]) {
      out.push({ kind: 'ctx', text: a[i], oldNo: i + 1, newNo: j + 1 })
      i += 1
      j += 1
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      out.push({ kind: 'del', text: a[i], oldNo: i + 1 })
      i += 1
    } else {
      out.push({ kind: 'add', text: b[j], newNo: j + 1 })
      j += 1
    }
  }
  // 3) 收尾：谁还有剩就全算「删」或「增」
  while (i < rows) {
    out.push({ kind: 'del', text: a[i], oldNo: i + 1 })
    i += 1
  }
  while (j < cols) {
    out.push({ kind: 'add', text: b[j], newNo: j + 1 })
    j += 1
  }
  return out
}

/** 把「改前 / 改后」两段文本打包成一个可渲染的 patch（diff 只在构造时算一次） */
export function makePatch(path: string, before: string, after: string): FilePatch {
  const lines = diffLines(before, after)
  let added = 0
  let removed = 0
  for (const line of lines) {
    if (line.kind === 'add') added += 1
    if (line.kind === 'del') removed += 1
  }
  return { path, before, after, lines, added, removed }
}

/** 审批卡顶部那句「将修改 2 个文件，+8 −1 行」 */
export function summarizePatches(patches: FilePatch[]): { files: number; added: number; removed: number } {
  return patches.reduce(
    (acc, p) => ({ files: acc.files + 1, added: acc.added + p.added, removed: acc.removed + p.removed }),
    { files: 0, added: 0, removed: 0 },
  )
}

/** diff 里真正被改动的行（用于「保留几行上下文」这类展示需要） */
export function changedLines(patch: FilePatch): DiffLine[] {
  return patch.lines.filter((l) => l.kind !== 'ctx')
}
