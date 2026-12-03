/**
 * 状态机单测：一个 it 就是迁移表里的一格。
 * 这类测试便宜到「顺手就写」，但能挡住 90% 的界面鬼状态。
 */
import { describe, expect, it } from 'vitest'
import { canRetry, isTerminal, transition } from './chat-machine'

describe('transition() 正常路径', () => {
  it('pending + FIRST_DELTA → streaming', () => {
    expect(transition({ status: 'pending' }, { type: 'FIRST_DELTA' })).toEqual({ status: 'streaming' })
  })

  it('streaming + DELTA → 状态不变，返回同一个对象（不触发无谓渲染）', () => {
    const state = { status: 'streaming' as const }
    expect(transition(state, { type: 'DELTA' })).toBe(state)
  })

  it('pending + DONE → done（一个字都没吐就结束，也算完成，不能卡在 pending）', () => {
    expect(transition({ status: 'pending' }, { type: 'DONE' })).toEqual({ status: 'done' })
  })

  it('streaming + DONE → done', () => {
    expect(transition({ status: 'streaming' }, { type: 'DONE' })).toEqual({ status: 'done' })
  })
})

describe('transition() 中断路径', () => {
  it('streaming + ABORT → aborted', () => {
    expect(transition({ status: 'streaming' }, { type: 'ABORT' })).toEqual({ status: 'aborted' })
  })

  it('pending + ABORT → aborted（首字还没到就点停止）', () => {
    expect(transition({ status: 'pending' }, { type: 'ABORT' })).toEqual({ status: 'aborted' })
  })

  it('pending + FAIL → error，并带上错误原因', () => {
    expect(transition({ status: 'pending' }, { type: 'FAIL', message: '网络断了' })).toEqual({
      status: 'error',
      error: '网络断了',
    })
  })

  it('streaming + FAIL → error，错误原因要覆盖上一次的', () => {
    expect(
      transition({ status: 'streaming', error: '旧错误' }, { type: 'FAIL', message: '新错误' })
    ).toEqual({ status: 'error', error: '新错误' })
  })
})

describe('transition() 重试路径', () => {
  it('error + RETRY → pending，并且 error 被清掉', () => {
    expect(transition({ status: 'error', error: '网络断了' }, { type: 'RETRY' })).toEqual({
      status: 'pending',
    })
  })

  it('aborted + RETRY → pending', () => {
    expect(transition({ status: 'aborted' }, { type: 'RETRY' })).toEqual({ status: 'pending' })
  })
})

describe('transition() 非法迁移一律原样返回', () => {
  it('done + ABORT → 原样（已经说完的话不能再「停止」）', () => {
    const state = { status: 'done' as const }
    expect(transition(state, { type: 'ABORT' })).toBe(state)
  })

  it('done + RETRY → 原样（「重新生成」应该新发一条，不是改这条）', () => {
    const state = { status: 'done' as const }
    expect(transition(state, { type: 'RETRY' })).toBe(state)
  })

  it('streaming + FIRST_DELTA → 原样（重复的「首字」不能把状态打回去）', () => {
    const state = { status: 'streaming' as const }
    expect(transition(state, { type: 'FIRST_DELTA' })).toBe(state)
  })

  it('done + DELTA → 原样（迟到的字不该复活一条已完成的消息）', () => {
    const state = { status: 'done' as const }
    expect(transition(state, { type: 'DELTA' })).toBe(state)
  })
})

describe('canRetry() / isTerminal()', () => {
  it('只有 error / aborted 能重试', () => {
    expect(canRetry('error')).toBe(true)
    expect(canRetry('aborted')).toBe(true)
    expect(canRetry('pending')).toBe(false)
    expect(canRetry('streaming')).toBe(false)
    expect(canRetry('done')).toBe(false)
  })

  it('done / error / aborted 是终态，pending / streaming 不是', () => {
    expect(isTerminal('done')).toBe(true)
    expect(isTerminal('error')).toBe(true)
    expect(isTerminal('aborted')).toBe(true)
    expect(isTerminal('pending')).toBe(false)
    expect(isTerminal('streaming')).toBe(false)
  })
})
