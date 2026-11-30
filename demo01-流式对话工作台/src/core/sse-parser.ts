export interface SSEEvent {
  event?: string
  data: string
  id?: string
}

export class SSEParser {
  private buffer = ''
  private decoder = new TextDecoder()

  /** 喂一块字节，返回本次能解析出的完整事件（可能 0 个或多个） */
  feed(chunk: Uint8Array): SSEEvent[] { 
    
  }

  /** 流结束时调用，处理残留（一般不产生事件） */
  end(): void { /* 你写 */ }
}