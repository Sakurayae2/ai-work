import { describe, expect, it } from 'vitest'
import { changedLines, diffLines, makePatch, summarizePatches } from './diff'

/**
 * diff 的测试重点不是「算法优雅」，而是**这几种必须要对的情况**：
 * 新文件、纯新增、纯删除、改一行、CRLF、文件末尾换行。
 * 这些情况一旦算错，审批卡就会给用户看假的改动 —— 那是比没有 diff 更危险的事。
 */

const kinds = (lines: Array<{ kind: string }>) => lines.map((l) => l.kind).join(',')

describe('diffLines', () => {
  it('完全一样时全部是上下文，且行号对齐', () => {
    const lines = diffLines('a\nb\nc', 'a\nb\nc')
    expect(kinds(lines)).toBe('ctx,ctx,ctx')
    expect(lines.map((l) => l.oldNo)).toEqual([1, 2, 3])
    expect(lines.map((l) => l.newNo)).toEqual([1, 2, 3])
  })

  it('中间插一行：顺序是 ctx / add / ctx', () => {
    const lines = diffLines('a\nc', 'a\nb\nc')
    expect(kinds(lines)).toBe('ctx,add,ctx')
    expect(lines[1]).toMatchObject({ kind: 'add', text: 'b', newNo: 2 })
    // add 行没有旧行号
    expect(lines[1].oldNo).toBeUndefined()
  })

  it('删掉一行：del 行有新行号缺失', () => {
    const lines = diffLines('a\nb\nc', 'a\nc')
    expect(kinds(lines)).toBe('ctx,del,ctx')
    expect(lines[1]).toMatchObject({ kind: 'del', text: 'b', oldNo: 2 })
    expect(lines[1].newNo).toBeUndefined()
  })

  it('改一行的内容：表现为 1 删 + 1 增', () => {
    const lines = diffLines('name=a\nport=3000', 'name=a\nport=8080')
    expect(kinds(lines)).toBe('ctx,del,add')
    expect(lines[1].text).toBe('port=3000')
    expect(lines[2].text).toBe('port=8080')
  })

  it('新文件：before 为空，全是 add 且行号从 1 开始', () => {
    const lines = diffLines('', 'x\ny')
    expect(kinds(lines)).toBe('add,add')
    expect(lines.map((l) => l.newNo)).toEqual([1, 2])
  })

  it('清空文件：after 为空，全是 del', () => {
    const lines = diffLines('x\ny', '')
    expect(kinds(lines)).toBe('del,del')
  })

  it('CRLF 与 LF 混用时不会把整篇标成全改', () => {
    const lines = diffLines('a\r\nb\r\nc', 'a\nb\nc')
    expect(kinds(lines)).toBe('ctx,ctx,ctx')
  })

  it('文件末尾有无换行不影响结果', () => {
    expect(kinds(diffLines('a\nb', 'a\nb\n'))).toBe('ctx,ctx')
  })

  it('空行也算一行内容，能正确保留', () => {
    const lines = diffLines('a\n\nc', 'a\n\nc\nd')
    expect(kinds(lines)).toBe('ctx,ctx,ctx,add')
    expect(lines[1].text).toBe('')
  })
})

describe('makePatch / summarizePatches', () => {
  const before = '{\n  "scripts": {\n    "dev": "vite"\n  }\n}'
  const after = '{\n  "scripts": {\n    "dev": "vite",\n    "lint": "eslint ."\n  }\n}'

  it('makePatch 会预先算好 added / removed', () => {
    const patch = makePatch('package.json', before, after)
    expect(patch.path).toBe('package.json')
    expect(patch.added).toBe(2) // "dev": "vite", 那行变了 + 新行
    expect(patch.removed).toBe(1)
    expect(patch.lines.length).toBeGreaterThan(0)
  })

  it('汇总多个文件', () => {
    const p1 = makePatch('a.json', before, after)
    const p2 = makePatch('b.md', 'x', 'x\ny')
    const sum = summarizePatches([p1, p2])
    // p1: +2 −1（"dev": "vite" 被替换成两行），p2: +1
    expect(sum).toEqual({ files: 2, added: 3, removed: 1 })
  })

  it('changedLines 只留增删行', () => {
    const patch = makePatch('a.txt', 'a\nb', 'a\nc')
    expect(changedLines(patch).map((l) => l.kind)).toEqual(['del', 'add'])
  })

  it('没有改动时 added/removed 都是 0', () => {
    const patch = makePatch('a.txt', 'same', 'same')
    expect(patch.added).toBe(0)
    expect(patch.removed).toBe(0)
    expect(summarizePatches([patch])).toEqual({ files: 1, added: 0, removed: 0 })
  })
})
