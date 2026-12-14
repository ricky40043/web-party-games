import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkRoom } from './roomCheck'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('checkRoom', () => {
  it('returns not_found immediately when backend returns 404 ROOM_NOT_FOUND', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ exists: false, code: 'ROOM_NOT_FOUND', message: '找不到這個房間' }), {
          status: 404,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    )
    await expect(checkRoom('9999')).resolves.toEqual({
      status: 'not_found',
      message: '找不到這個房間',
    })
  })

  it('returns ok when room exists and has space', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ exists: true, roomId: '1234', playerCount: 2, maxPlayers: 8, full: false }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    )
    await expect(checkRoom('1234')).resolves.toEqual({ status: 'ok' })
  })

  it('returns full when room is at max capacity', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ exists: true, full: true, code: 'ROOM_FULL', message: '房間人數已滿（最多 8 人）' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    )
    await expect(checkRoom('1234')).resolves.toEqual({
      status: 'full',
      message: '房間人數已滿（最多 8 人）',
    })
  })

  it('falls back to unknown on network error without blocking navigation', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    await expect(checkRoom('1234')).resolves.toEqual({ status: 'unknown' })
  })
})
