/**
 * 消息列表的虚拟滚动（windowing）。
 *
 * 问题：1000 条消息 = 3000 个 DOM 节点，5000 条 = 15000 个。
 * 实测（6 倍 CPU 降速，见 docs/shots/perf-before-5000-throttle6.json）：
 *   - 流式输出时 18.6fps、40% 掉帧、最长单帧 146ms
 *   - 切回一个 5000 条的会话要 2043ms 才画完
 * 原因不是 DOM 太多，而是**每一帧 Vue 都要对 5000 个 vnode 做 diff**。
 *
 * 解法：只渲染「视口附近」的十几条，其余用总高度撑出滚动条。
 * 用 @tanstack/vue-virtual：它负责
 *   1) 算出视口内该渲染哪几项（含 overscan 预渲染）
 *   2) 每项的真实高度（消息长度差别极大，必须动态测量）
 *   3) 测量结果变化时修正滚动位置，避免「跳一下」
 *
 * 我们只做三件事：把 messages 喂进去、把测量函数挂到 DOM 上、把结果摆到模板上。
 */
import { computed, onBeforeUnmount, onMounted, type ComponentPublicInstance, type Ref } from 'vue'
import { useVirtualizer } from '@tanstack/vue-virtual'
import type { Message } from '../types/chat'

/** 首屏估算高度：真实高度靠 measureElement 量出来，估歪了只会闪一下不会错位 */
export const ESTIMATED_ITEM_HEIGHT = 120

export interface UseVirtualMessagesOptions {
  /** 估算高度（px） */
  estimateSize?: number
  /** 视口外多渲染几项，快速滚动时不至于看到空白 */
  overscan?: number
}

export function useVirtualMessages(
  el: Ref<HTMLElement | null>,
  messages: Ref<Message[]>,
  options: UseVirtualMessagesOptions = {}
) {
  const estimateSize = options.estimateSize ?? ESTIMATED_ITEM_HEIGHT
  const overscan = options.overscan ?? 6

  // 注意：vue 版适配器的 options 要包一层 computed 才会跟着更新——
  // 它内部用 watch(() => unref(options)) 监听，options 是死对象的话 count 永远不变。
  const virtualizer = useVirtualizer(
    computed(() => ({
      count: messages.value.length,
      getScrollElement: () => el.value,
      estimateSize: () => estimateSize,
      overscan,
      // key 用消息 id：流式更新只改内容不改顺序，key 稳定才能复用 DOM
      getItemKey: (index: number) => messages.value[index]?.id ?? index,
    }))
  )

  /** 视口内要渲染的项（含真实高度测量后的 start/size） */
  const windowItems = computed(() =>
    virtualizer.value.getVirtualItems().map((item) => ({
      index: item.index,
      start: item.start,
      key: messages.value[item.index]?.id ?? String(item.index),
      message: messages.value[item.index],
    }))
  )

  /** 整个列表的「假总高」：撑出滚动条，让滚动条长度和真实内容一致 */
  const totalSize = computed(() => virtualizer.value.getTotalSize())

  /**
   * 挂到每个 item 的 :ref 上。
   * 为什么必须这样：消息高度从 20px（「你好」）到 2000px（一段代码）都有，
   * 不量真实高度，滚动位置就会越滚越偏，最后滚不到底。
   */
  function measureElement(node: Element | ComponentPublicInstance | null): void {
    // 模板里 :ref 传进来的是 Element | 组件实例 | null，只认真实 DOM 节点
    if (node instanceof HTMLElement) virtualizer.value.measureElement(node)
  }

  /** 让指定项滚到视口底部（贴底时用，比 scrollTop = scrollHeight 更稳） */
  function scrollToEnd(align: 'start' | 'end' = 'end'): void {
    const last = messages.value.length - 1
    if (last < 0) return
    virtualizer.value.scrollToIndex(last, { align })
  }

  /**
   * 视口宽度一变（拖窗口、手机横竖屏、打开 DevTools），每条消息的换行位置就变了，
   * 之前量到的高度全部作废。不重量会出现「靠后的消息跑到前面去」——
   * 因为每项的 start 还是按旧高度累加的，DOM 顺序被位移覆盖掉了。
   * 见 docs/shots/ui-mobile.png 之前的错误效果。
   */
  function remeasure(): void {
    virtualizer.value.measure()
  }

  onMounted(() => window.addEventListener('resize', remeasure))
  onBeforeUnmount(() => window.removeEventListener('resize', remeasure))

  return { virtualizer, windowItems, totalSize, measureElement, scrollToEnd }
}
