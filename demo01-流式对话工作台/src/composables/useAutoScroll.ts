/**
 * 智能贴底：流式输出时跟着滚，但用户往回翻历史时不许抢他的滚动条。
 *
 * 为什么不能像 M1 那样直接 `scrollTop = scrollHeight`：
 *   用户在往上翻看刚才的回答，模型每来一个字就把他拽回底部 —— 这是聊天界面里
 *   最容易被差评的行为之一。而且用户想「回到底部」时还得自己滚很久。
 *
 * 三个状态：
 *   1) stick = true  贴底中：内容变高就跟着滚到底
 *   2) stick = false 用户手动上滑了：停止自动滚动，右下角出现「回到最新」
 *   3) 用户自己滚回底部（距底 <= threshold）：自动恢复贴底，按钮消失
 */
import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/** 距底部多少像素以内算「在底部」。80 是经验值：大约两行气泡的高度 */
export const STICK_THRESHOLD = 80

export interface UseAutoScrollOptions {
  /** 自定义阈值（像素） */
  threshold?: number
}

export interface UseAutoScrollReturn {
  /** 是否正在自动贴底（false = 用户在看历史） */
  stick: Ref<boolean>
  /** 当前视角是不是在底部（控制「回到最新」按钮） */
  atBottom: Ref<boolean>
  /** 挂到滚动容器的 @scroll 上 */
  onScroll: () => void
  /** 强制滚到底（并恢复贴底） */
  scrollToBottom: (behavior?: ScrollBehavior) => void
  /** 内容变高之后调用：贴底时才滚，不贴底就保持不动 */
  follow: () => void
  /** 内容层的 DOM 换了（空状态 <-> 消息列表、换会话）之后重新挂观察 */
  bind: () => void
}

export function useAutoScroll(
  el: Ref<HTMLElement | null>,
  options: UseAutoScrollOptions = {}
): UseAutoScrollReturn {
  const threshold = options.threshold ?? STICK_THRESHOLD
  const stick = ref(true)
  const atBottom = ref(true)

  function distanceToBottom(): number {
    const node = el.value
    if (!node) return 0
    return node.scrollHeight - node.scrollTop - node.clientHeight
  }

  /**
   * 怎么区分「用户自己滚走的」和「代码/内容变化导致的滚动」？
   *
   * 光看距离不够：流式时内容一变高，scrollHeight 立刻变大，这一瞬间的距离也是「远」，
   * 但它不是用户想离开底部。所以记一下最近一次用户输入（滚轮 / 触摸 / 键盘翻页）的时间，
   * 只有在那之后 200ms 内发生的滚动，才被当成「用户的真实意图」。
   */
  let lastUserIntentAt = 0
  /** 上一次的 scrollTop，用来判断「是不是在往上滚」 */
  let lastTop = 0
  /** 用户意图的有效期：滚轮事件和它引发的 scroll 之间可能隔着几帧 */
  const INTENT_WINDOW = 400

  function markUserIntent(): void {
    lastUserIntentAt = Date.now()
  }

  function onScroll(): void {
    const node = el.value
    if (!node) return
    const top = node.scrollTop
    // 物理事实：在底部时不可能再往下滚，所以「离开底部」必然表现为 scrollTop 变小。
    // 只认「往上滚 + 刚有用户输入」，就不会把「代码滚到底」和「内容变高」误判成用户想走。
    const scrolledUp = top < lastTop - 2
    lastTop = top

    const nearBottom = distanceToBottom() <= threshold
    atBottom.value = nearBottom

    if (nearBottom) {
      // 不管是用户滚回来的还是代码滚下来的，只要到底了就恢复贴底
      stick.value = true
      return
    }
    if (scrolledUp && Date.now() - lastUserIntentAt < INTENT_WINDOW) stick.value = false
  }

  function scrollToBottom(behavior: ScrollBehavior = 'auto'): void {
    const node = el.value
    if (!node) return
    node.scrollTo({ top: node.scrollHeight, behavior })
    atBottom.value = true
    stick.value = true
  }

  function follow(): void {
    if (stick.value) scrollToBottom()
  }

  // 内容高度变化（新消息、图片加载、字体变化）也要跟上，
  // 否则「贴底」只在 scrollTop 被改的那一下成立，下一帧就被内容顶开了。
  let observer: ResizeObserver | null = null

  /** 观察「内容层」而不是滚动容器本身：容器高度是固定的，内容才会变高 */
  function bind(): void {
    if (typeof ResizeObserver === 'undefined') return
    const node = el.value
    if (!node) return
    if (!observer) {
      observer = new ResizeObserver(() => {
        if (stick.value) scrollToBottom()
      })
    }
    observer.disconnect()
    // 第一个子元素就是内容层（.messages / .empty-container / 虚拟列表的占位层）
    observer.observe(node.firstElementChild ?? node)
  }

  onMounted(() => {
    bind()
    lastTop = el.value?.scrollTop ?? 0
    // 用户意图信号：滚轮、触摸滑动、键盘翻页。滚动条拖拽没有独立事件，
    // 但它必然跟随 scroll，而拖拽时距底距离一定在变，用最后一次 pointerdown 兜底。
    const node = el.value
    if (!node) return
    node.addEventListener('wheel', markUserIntent, { passive: true })
    node.addEventListener('touchmove', markUserIntent, { passive: true })
    node.addEventListener('pointerdown', markUserIntent, { passive: true })
    node.addEventListener('keydown', markUserIntent)
  })

  onBeforeUnmount(() => {
    observer?.disconnect()
    observer = null
    const node = el.value
    if (!node) return
    node.removeEventListener('wheel', markUserIntent)
    node.removeEventListener('touchmove', markUserIntent)
    node.removeEventListener('pointerdown', markUserIntent)
    node.removeEventListener('keydown', markUserIntent)
  })

  return { stick, atBottom, onScroll, scrollToBottom, follow, bind }
}
