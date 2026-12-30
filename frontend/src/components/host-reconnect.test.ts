import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'

const mocks = vi.hoisted(() => ({
  router: {
    currentRoute: { value: { path: '/host/1234', name: 'host', params: { roomId: '1234' } } },
    push: vi.fn(() => Promise.resolve()),
    replace: vi.fn(() => Promise.resolve()),
    isReady: () => Promise.resolve(),
  },
  runtime: null as any,
}))
vi.mock('@/router', () => ({ default: mocks.router }))
vi.mock('@/games/registry', () => ({
  gameName: (id: string) => id,
  loadGame: async (gameId: string) => ({ gameId, controller: { type: 'single-button' }, instructions: [], scoring: {} }),
}))
vi.mock('@/sdk/runtime', () => ({
  GameRuntime: class {
    isStarted = false
    roundId: string
    ctx = { audio: { countdown() {}, go() {} } }
    calls: string[] = []
    constructor(public opts: any) { this.roundId = opts.roundId; mocks.runtime = this }
    async init() {}
    start() { this.isStarted = true }
    pause() { this.calls.push('pause') }
    resume() { this.calls.push('resume') }
    resyncPhones() { this.opts.sendToPlayers({ prompt: '目前提示' }, ['a']) }
    input() {}
    playerConnection() {}
    destroy() {}
  },
}))
for (const name of ['ConfirmDialog', 'HostSettings', 'InstructionsPanel', 'LatencyPanel', 'RoundResults', 'StandingsTable']) {
  vi.doMock(`./${name}.vue`, () => ({ default: { render: () => null } }))
}

class FakeSocket {
  static OPEN = 1
  static last: FakeSocket
  readyState = 1
  sent: { type: string; data: any }[] = []
  onopen?: () => unknown
  onclose?: () => void
  onmessage?: (e: { data: string }) => void
  constructor() { FakeSocket.last = this }
  send(raw: string) { this.sent.push(JSON.parse(raw)) }
  close() {}
  receive(type: string, data: unknown) { this.onmessage?.({ data: JSON.stringify({ type, data }) }) }
}

let rev = 0
const snapshot = (phase: string) => ({
  rev: ++rev, roomId: '1234', status: 'playing', players: [{ id: 'a', name: 'A', color: 'red', character: 'cat', connected: true }],
  match: { matchId: 'm', index: 0, playlist: [], history: [], standings: [], round: {
    roundId: 'r1', gameId: '001-mash-sprint', index: 0, total: 1, phase, roster: ['a'], duration: 30, practiceRun: 0,
  } },
})
const settle = async () => { for (let i = 0; i < 10; i++) { await Promise.resolve(); await nextTick() } }

let cleanup = () => {}
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', FakeSocket)
  localStorage.clear(); sessionStorage.clear()
  sessionStorage.setItem('party_games_session', JSON.stringify({ roomId: '1234', role: 'host', hostToken: 'h' }))
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

async function mountPlaying() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const { useSocketStore } = await import('@/stores/socket')
  const { default: HostStage } = await import('./HostStage.vue')
  const store = useSocketStore()
  store.connect()
  const ws = FakeSocket.last
  void ws.onopen!()
  await settle()
  ws.receive('REJOIN_SUCCESS', { role: 'host', snapshot: snapshot('playing') })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const app = createApp(HostStage)
  app.use(pinia).mount(el)
  await vi.dynamicImportSettled()
  await settle()
  expect(mocks.runtime.isStarted).toBe(true)
  cleanup = () => { app.unmount(); el.remove(); store.disconnect() }
  return ws
}

/** 斷線 → 重連 → 查房間 → 接回身分，途中回傳新連線 */
async function reopen(old: FakeSocket) {
  old.readyState = 3
  old.onclose!()
  await settle()
  await vi.advanceTimersByTimeAsync(1000)
  const ws = FakeSocket.last
  expect(ws).not.toBe(old)
  void ws.onopen!()
  await settle()
  return ws
}

it('斷線時送出的結算，要等接回房主身分後才重送，否則伺服器會拒收', async () => {
  const old = await mountPlaying()
  old.readyState = 3 // 訊息送不出去
  mocks.runtime.opts.onResult({ scores: { a: 5 } })
  const ws = await reopen(old)
  const types = () => ws.sent.map((m) => m.type)
  expect(types()).toContain('CHECK_ROOM')
  expect(types()).not.toContain('ROUND_RESULT')
  ws.receive('ROOM_STATUS', { exists: true, roomId: '1234' })
  expect(ws.sent.at(-1)).toMatchObject({ type: 'REJOIN_ROOM', data: { liveRoundId: 'r1' } })
  ws.receive('REJOIN_SUCCESS', { role: 'host', snapshot: snapshot('playing') })
  await settle()
  const results = ws.sent.filter((m) => m.type === 'ROUND_RESULT')
  expect(results).toEqual([{ type: 'ROUND_RESULT', data: { roundId: 'r1', scores: { a: 5 } } }])

  // 收到確認後再斷一次，不再重送
  ws.receive('ROUND_SETTLED', { result: { roundId: 'r1', entries: [] }, snapshot: snapshot('settled') })
  const again = await reopen(ws)
  again.receive('ROOM_STATUS', { exists: true, roomId: '1234' })
  again.receive('REJOIN_SUCCESS', { role: 'host', snapshot: snapshot('settled') })
  await settle()
  expect(again.sent.some((m) => m.type === 'ROUND_RESULT')).toBe(false)
})

it('主畫面接回後補送每支手機目前的提示', async () => {
  const ws = await reopen(await mountPlaying())
  ws.receive('ROOM_STATUS', { exists: true, roomId: '1234' })
  ws.receive('REJOIN_SUCCESS', { role: 'host', snapshot: snapshot('playing') })
  await settle()
  expect(ws.sent.filter((m) => m.type === 'HOST_TO_PLAYERS')).toEqual([
    { type: 'HOST_TO_PLAYERS', data: { roundId: 'r1', targets: ['a'], state: { prompt: '目前提示' } } },
  ])
})
