/** 房號固定為 4 碼純數字（後端 room.DefaultIDLength） */
export const ROOM_CODE_LENGTH = 4

/** 只留數字、最多 4 碼（貼上整串、全形數字以外的字元都會被濾掉） */
export function sanitizeRoomCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, ROOM_CODE_LENGTH)
}

export function isValidRoomCode(code: string): boolean {
  return /^\d{4}$/.test(code)
}

/**
 * 從掃到的內容取出房號。接受：
 * - 加入網址：https://xxx/join/1234（可帶 ? 或 #）
 * - 純 4 碼數字：1234
 * 其他內容（別人的 QR Code、網址等）回傳 null。
 */
export function parseRoomCode(text: string): string | null {
  const t = (text ?? '').trim()
  const m = t.match(/\/join\/(\d{4})(?:[/?#]|$)/)
  if (m) return m[1]
  return isValidRoomCode(t) ? t : null
}
