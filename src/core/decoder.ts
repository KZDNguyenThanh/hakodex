/** Giải mã nội dung chương được Hako bảo vệ bằng "xor_shuffle". */
export function xorShuffleDecode(payload: string, key: string): string {
  const parts: unknown = JSON.parse(payload)
  if (!key || !Array.isArray(parts) || !parts.every((p) => typeof p === 'string')) {
    throw new Error('Dữ liệu chương không đúng định dạng')
  }
  const keyBytes = new TextEncoder().encode(key)
  const utf8 = new TextDecoder()
  // 4 ký tự đầu của mỗi phần là số thứ tự.
  const text = (parts as string[])
    .slice()
    .sort((a, b) => Number(a.slice(0, 4)) - Number(b.slice(0, 4)))
    .map((part) => {
      const bytes = Buffer.from(part.slice(4), 'base64')
      return utf8.decode(bytes.map((b, i) => b ^ keyBytes[i % keyBytes.length]))
    })
    .join('')
  const bad = text.split('\uFFFD').length - 1
  if (!text || bad > text.length * 0.01) throw new Error('Giải mã thất bại')
  return text
}
