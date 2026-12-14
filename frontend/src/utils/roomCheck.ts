import { isValidRoomCode, sanitizeRoomCode } from './roomCode'

export type RoomCheckResult =
  | { status: 'ok' }
  | { status: 'not_found'; message: string }
  | { status: 'full'; message: string }
  | { status: 'unknown' }

/**
 * 即時向後端查詢 4 碼房號是否存在與是否滿員，
 * 避免玩家在不存在的房號裡選完角色按加入才跳出錯誤。
 */
export async function checkRoom(rawCode: string, signal?: AbortSignal): Promise<RoomCheckResult> {
  const code = sanitizeRoomCode(rawCode)
  if (!isValidRoomCode(code)) return { status: 'unknown' }
  try {
    const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
      method: 'GET',
      cache: 'no-store',
      signal,
    })
    const contentType = res.headers.get('content-type') ?? ''
    if (!contentType.includes('application/json')) return { status: 'unknown' }
    const data = (await res.json()) as {
      exists?: boolean
      full?: boolean
      code?: string
      message?: string
    }
    if (res.status === 404 && (data.exists === false || data.code === 'ROOM_NOT_FOUND')) {
      return { status: 'not_found', message: data.message || '找不到這個房間，請確認 4 碼房號' }
    }
    if (res.ok && data.exists === true) {
      if (data.full) {
        return { status: 'full', message: data.message || '房間人數已滿（最多 8 人）' }
      }
      return { status: 'ok' }
    }
    return { status: 'unknown' }
  } catch {
    return { status: 'unknown' }
  }
}
