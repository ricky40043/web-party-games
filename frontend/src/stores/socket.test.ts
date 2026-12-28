import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const router = vi.hoisted(() => ({
  currentRoute: { value: { path: '/join/ABCD', name: 'join', params: { roomId: 'ABCD' } } },
  push: vi.fn((path: string) => { router.currentRoute.value = { path, name: 'play', params: { roomId: 'ABCD' } }; return Promise.resolve() }),
  replace: vi.fn(() => Promise.resolve()),
  isReady: () => Promise.resolve(),
}))
vi.mock('@/router', () => ({ default: router }))
import { loadSession, useSocketStore } from './socket'
import { useRoomStore } from './room'

class FakeSocket {
  static OPEN = 1
  static last: FakeSocket
  readyState = 1
  sent: { type: string; data: any }[] = []
  onopen?: () => void
  onmessage?: (e: { data: string }) => void
  constructor() { FakeSocket.last = this }
  send(raw: string) { this.sent.push(JSON.parse(raw)) }
  close() {}
  receive(type: string, data: unknown) { this.onmessage?.({ data: JSON.stringify({ type, data }) }) }
}
beforeEach(() => {
  vi.stubGlobal('WebSocket', FakeSocket)
  sessionStorage.clear(); localStorage.clear()
  router.push.mockClear()
  setActivePinia(createPinia())
})
afterEach(() => { useSocketStore().disconnect(); vi.unstubAllGlobals() })

it('逾時重按後，晚到的第一份與第二份加入成功都進同一個房間、同一個身分', async () => {
  const store = useSocketStore()
  store.connect()
  const ws = FakeSocket.last
  ws.onopen!()
  await Promise.resolve()
  store.joinRoom('ABCD', '小明', 'fox')
  store.joinRoom('ABCD', '小明', 'fox')
  expect(ws.sent.filter((m) => m.type === 'JOIN_ROOM')).toHaveLength(2)

  const success = { roomId: 'ABCD', playerId: 'p1', playerToken: 't1' }
  ws.receive('JOIN_SUCCESS', success)
  expect(router.push).toHaveBeenCalledWith('/play/ABCD')
  expect(loadSession()).toMatchObject({ roomId: 'ABCD', role: 'player', playerId: 'p1', playerToken: 't1' })

  ws.receive('JOIN_SUCCESS', success)
  expect(router.push).toHaveBeenCalledTimes(1)
  expect(useRoomStore().playerId).toBe('p1')
  expect(loadSession()).toMatchObject({ playerId: 'p1', playerToken: 't1' })
  store.send('GAME_INPUT', { roundId: 'r1' })
  expect(ws.sent.at(-1)!.type).toBe('GAME_INPUT')
})
