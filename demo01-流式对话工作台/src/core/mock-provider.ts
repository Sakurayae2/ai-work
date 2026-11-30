// // src/core/mock-provider.ts  —— 骨架给你，细节你自己补
// export function createMockProvider(script: MockScript): ChatProvider {
//   return async (_req, signal) => {
//     return new ReadableStream<Uint8Array>({
//       async start(controller) {
//         const enc = new TextEncoder()
//         const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

//         await sleep(script.ttft)                       // 模拟首字延迟
//         for (const piece of splitIntoChunks(script.text, script.chunkSize)) {
//           if (signal.aborted) { controller.close(); return }   // ← 必须处理
//           controller.enqueue(
//             enc.encode(`data: ${JSON.stringify({ delta: piece })}\n\n`)
//           )
//           await sleep(script.delay)
//         }
//         controller.enqueue(enc.encode('data: [DONE]\n\n'))
//         controller.close()
//       },
//     })
//   }
// }
