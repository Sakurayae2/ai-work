/**
 * SSE（Server-Sent Events）增量解析器
 *
 * 设计要点（面试会被问，注释里写清楚理由）：
 *
 * 1. 为什么是"类"而不是一个纯函数？
 *    网络流是分块到达的，一个事件可能被拆到两个 chunk，一个 chunk 也可能含多个事件。
 *    所以必须有一个跨调用存活的状态（buffer），纯函数做不到。
 *
 * 2. 为什么自己写而不用 EventSource？
 *    EventSource 只能发 GET、不能带自定义 header、拿不到 AbortSignal、看不见 TTFT。
 *    真实的大模型接口一律是 POST + fetch + ReadableStream，所以解析器必须自己写。
 *
 * 3. 边界由谁负责？
 *    解析器只负责"字节 → 事件"这一层，不关心 data 里是 JSON 还是 `[DONE]`。
 *    `[DONE]` 的语义交给上层（useChatStream）判断 —— 这样解析器可以原封不动
 *    复用给别的 SSE 接口，也不需要跟着业务一起改。
 */

export interface SSEEvent {
  /** 来自 `event:` 字段，绝大多数服务端不发，所以是可选 */
  event?: string
  /** 一个事件的数据体；多行 `data:` 已用 '\n' 拼接 */
  data: string
  /** 来自 `id:` 字段，用于断线重连（本项目暂未用到，但规范里有） */
  id?: string
}

export class SSEParser {
  /** 跨 chunk 残留的未完成文本（注意是string，不是字节） */
  private buffer = ''

  /**
   * 一个流配一个 decoder。
   * 不能全局共享：它内部持有"上次未拼完的半个字符"的状态，
   * 两条流交叉喂会互相污染。
   * 默认构造是 utf-8，这里不写参数也一样。
   */
  private decoder = new TextDecoder()

  /** end() 之后置 true，后续误喂的 chunk 一律忽略，防止 aborted 之后又来数据 */
  private finished = false

  /**
   * 喂一块字节，返回本次能解析出的完整事件（可能 0 个或多个）
   *
   * @param chunk 从 ReadableStreamDefaultReader.read() 拿到的 value
   */
  feed(chunk: Uint8Array): SSEEvent[] {
    // 已经 end 过了，流都关了还来数据（abort 竞态），直接丢掉
    if (this.finished) return []

    // ── 第 1 步：解码后追加到 buffer ────────────────────────────────
    // stream: true 是必须的，不是可选优化。
    // UTF-8 里一个汉字占 3 字节，当 mock 的 chunkSize 是 2 时，
    // 一个汉字必然被劈成"前 2 字节 + 后 1 字节"两块。
    // 不加 stream: true，TextDecoder 会把不完整的那半个字符直接丢掉（或输出 U+FFFD），
    // 结果就是满屏乱码 —— 这是 SSE 最经典的 bug，M1 卡住时第一个要查的点。
    this.buffer += this.decoder.decode(chunk, { stream: true })

    // ── 第 2 步：CRLF 归一化 ──────────────────────────────────────
    // 规范允许 \r\n、\n、\r 三种换行。统一成 \n 之后，下面只需要找 '\n\n'。
    // 注意"只对新增部分归一化"是错的：如果 chunk 结尾是 '\r'、下个 chunk 开头是 '\n'，
    // 只处理新增部分就永远拼不出 '\r\n'。这里每次对整个 buffer 重跑，
    // 反而让"CRLF 跨 chunk"这个坑自动消失了。
    this.buffer = this.buffer.replace(/\r\n/g, '\n')

    // ── 第 3 步：切出所有完整事件 ──────────────────────────────────
    // 事件之间用空行分隔，也就是 '\n\n'（长度 2）。
    // 为什么用 while + indexOf 而不是 buffer.split('\n\n')：
    //   split 是"先切完再挑"，pop() 走"最后一段"，语义上假设只有最后一段是半截；
    //   但一个 chunk 里含 3 个事件时，中间那些也必须逐个产出，
    //   while 循环的语义最直白："只要还能切出一个完整块，就切一个、产一个"。
    const events: SSEEvent[] = []
    let idx: number
    while ((idx = this.buffer.indexOf('\n\n')) >= 0) {
      // 半个字符已经由 decoder 处理，这里拿到的 raw 一定是完整的字符串
      const raw = this.buffer.slice(0, idx)

      // 关键：把消费掉的部分从 buffer 里删掉，剩下的（可能是半截事件）留在 buffer
      // 等下一次 feed 继续拼。漏了这行 = 同一个事件被重复产出，无限循环。
      this.buffer = this.buffer.slice(idx + 2)

      const evt = this.parseEvent(raw)
      // parseEvent 返回 null 表示这是个"不含 data 的块"（纯心跳/纯注释），跳过
      if (evt) events.push(evt)
    }

    return events
  }

  /**
   * 解析一个被 '\n\n' 切开的原始块。
   * 单独拆成私有方法的好处：可以在控制台直接喂一个字符串调它，
   * 把"切块逻辑"和"字段语法"两个难点隔离开调试。
   *
   * @param raw 不含结尾空行的一段文本，例如 'data: {"delta":"好"}'
   * @returns 不含 data 字段时返回 null
   */
  private parseEvent(raw: string): SSEEvent | null {
    const dataLines: string[] = []
    let event: string | undefined
    let id: string | undefined

    for (const line of raw.split('\n')) {
      // ① 空行：块内不可能有真空行（有的话早就被当分隔符切走了），防御性跳过
      if (line === '') continue

      // ② 以 ':' 开头的是注释/心跳（常见的是 ': ping'、': keep-alive'）
      //    注意 'data: xxx' 是以 'd' 开头，不会被误伤。
      if (line.startsWith(':')) continue

      // ③ 按"第一个冒号"拆 field / value。
      //    必须用第一次出现的位置：value 里本身可能带冒号（JSON、URL、时间 12:30）。
      const i = line.indexOf(':')
      const field = i < 0 ? line : line.slice(0, i)
      let value = i < 0 ? '' : line.slice(i + 1)

      // ④ 规范规定：冒号后如果有一个空格，删掉它；但只能删一个。
      //    'data:  hi'（两个空格）应该得到 ' hi'，用 trimStart() 就错了。
      if (value.startsWith(' ')) value = value.slice(1)

      // ⑤ data 是"累积"（同一事件可有多行 data），event/id 是"覆盖"
      //    多行 data 拼接时用 '\n'，不是直接字符串相连。
      if (field === 'data') dataLines.push(value)
      else if (field === 'event') event = value
      else if (field === 'id') id = value
      // 其它字段（retry 等）本项目不关心，忽略即可
    }

    // 没有 data 的块不产出事件（心跳就走到这里）
    if (dataLines.length === 0) return null

    // 只把存在的字段写进去，避免产出 { event: undefined } 这种脏对象。
    // （toEqual 虽然会忽略 undefined 属性，但真实运行时 JSON.stringify 会把它丢掉，
    //   两者行为不一致，宁可这里就干净）
    const evt: SSEEvent = { data: dataLines.join('\n') }
    if (event !== undefined) evt.event = event
    if (id !== undefined) evt.id = id
    return evt
  }

  /**
   * 流结束时调用，处理残留（一般不产生事件）。
   *
   * 为什么是"丢弃"而不是"尽力解析"：
   * 流中断时 buffer 里那半截 JSON 一定是坏的（少了大括号或引号），
   * 解析它只会抛异常或者产出一个错误的 delta。
   * 已经显示给用户的字一个都不能退，所以半截直接扔，这是刻意的取舍。
   */
  end(): void {
    this.buffer = ''
    this.finished = true
    // 注意：不调 this.decoder.decode() 去 flush。
    // flush 出来的恰恰是"那个被劈开、还没等齐的半个汉字"，
    // 而我们已经决定丢弃半截，flush 出来反而多一个乱码字符。
  }
}
