/**
 * token 估算。
 *
 * 真模型按 token 计费，前端拿不到精确值（不同模型的分词表不一样）。
 * 这里用最常见的近似：一个汉字≈1 token，其余字符≈4 个 1 token。
 * 只用来给用户一个量级感，不要当成账单。
 */
export function estimateTokens(text: string): number {
  if (!text) return 0
  let cjk = 0
  for (const char of text) {
    if (/[\u4e00-\u9fa5]/.test(char)) cjk += 1
  }
  const rest = text.length - cjk
  return cjk + Math.ceil(rest / 4)
}
