import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, type Component } from 'vue'
import { useRoomStore, type PlayerView, type RoundView, type Snapshot } from '@/stores/room'

vi.mock('@/stores/socket', () => ({ useSocketStore: () => ({ isConnected: true, send: vi.fn(), setInputHandler: vi.fn(), setLiveRoundProvider: vi.fn() }) }))
vi.mock('@/sdk/three/preload', () => ({ preloadGameAssets: async () => {} }))
vi.mock('./GamePreview.vue', () => ({ default: { render: () => null } }))
vi.mock('@/games/registry', () => ({
  gameName: (id: string) => id,
  loadGame: async (gameId: string) => gameId === trike.gameId ? trike : ({ gameId, controller: { type: 'single-button' }, instructions: [] }),
}))
vi.mock('@/controllers/ControllerPanel.vue', () => ({ __esModule: true, default: { render: () => h('i', { 'data-testid': 'pad' }) } }))
vi.mock('./QRCodeDisplay.vue', () => ({ __esModule: true, default: { props: ['value'], render(this: { value: string }) { return h('i', { 'data-testid': 'qr' }, this.value) } } }))
vi.mock('./CharacterPortrait.vue', () => ({ __esModule: true, default: { render: () => null } }))
vi.mock('./CelebrationCanvas.vue', () => ({ __esModule: true, default: { render: () => null } }))
vi.mock('./GrandAwardStage.vue', () => ({ __esModule: true, default: { render: () => null } }))
import FinalStandings from './FinalStandings.vue'
import HostSettings from './HostSettings.vue'
import JoinBadge from './JoinBadge.vue'
import trike from '@/games/119-trike-dash'
import HostStage from './HostStage.vue'
import PlayerGame from './PlayerGame.vue'

const player = (id: string): PlayerView => ({ id, name: `玩家${id}`, avatar: '', color: 'red', character: 'cat', ready: true, connected: true, total: 0 })
const round = (over: Partial<RoundView> = {}): RoundView => ({
  roundId: 'r1', gameId: '001-mash-sprint', index: 0, total: 2, practice: false, phase: 'playing', roster: ['a', 'b'], duration: 30, practiceRun: 0, ...over,
})
let rev = 0
const snap = (ids: string[], r: RoundView | null, over: Partial<Snapshot> = {}): Snapshot => ({
  rev: ++rev, maxPlayers: 8, roomId: '1234', hostName: '', hostConnected: true, status: r ? 'playing' : 'finished',
  settings: { selectionMode: 'custom', playlist: [], rounds: 1, practice: true, intro: true, requireNickname: false },
  players: ids.map(player), joinUrl: 'https://x/join/1234', serverTime: 0,
  match: { matchId: 'm', playlist: ['g', 'g2'], index: 0, round: r, history: [], finished: !r, standings: ['a', 'b'].map((playerId, i) => ({ playerId, total: 0, rank: i + 1 })) },
  ...over,
})

let cleanup = () => {}
let room: ReturnType<typeof useRoomStore>
const pinia = createPinia()
beforeEach(() => {
  vi.useFakeTimers()
  setActivePinia(pinia)
  room = useRoomStore()
  room.reset()
})
afterEach(() => { cleanup(); vi.useRealTimers() })
async function mount(c: Component, props = {}) {
  const el = document.createElement('div')
  const app = createApp({ render: () => h(c, props) })
  app.use(pinia).mount(el)
  cleanup = () => app.unmount()
  await vi.advanceTimersByTimeAsync(0)
  return { q: (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`), all: (id: string) => el.querySelectorAll(`[data-testid="${id}"]`) }
}

it('TV: small room code, QR on demand, short notice for each newcomer only', async () => {
  room.applySnapshot(snap(['a', 'b'], round()))
  const { q, all } = await mount(JoinBadge)
  expect(q('join-badge-code')!.textContent).toBe('1234')
  expect(q('qr')).toBeNull()
  expect(all('join-notice')).toHaveLength(0) // already in the room when the page (re)loads
  q('join-badge-toggle')!.click(); await nextTick()
  expect(q('qr')!.textContent).toBe('https://x/join/1234')

  room.applySnapshot(snap(['a', 'b', 'c'], round())); await nextTick()
  expect(q('join-notice')!.textContent).toContain('玩家c 已加入，下一款上場')
  room.applySnapshot(snap(['a', 'b', 'c'], round())); await nextTick()
  expect(all('join-notice')).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(5100)
  expect(all('join-notice')).toHaveLength(0)

  room.applySnapshot(snap([...'abcdefgh'], round({ index: 1 }))); await nextTick()
  expect(all('join-notice')).toHaveLength(5)
  expect(q('join-notice')!.textContent).toContain('下一場上場')
  expect(q('join-badge-code')!.textContent).toBe('已滿')
  expect(q('join-badge-panel')).toBeNull()
})

it('phone: a late player spectates without a controller, then gets one next game', async () => {
  room.playerId = 'c'
  room.applySnapshot(snap(['a', 'b', 'c'], round({ phase: 'countdown' })))
  const { q } = await mount(PlayerGame)
  expect(q('spectating')!.textContent).toContain('下一款會自動上場')
  expect(q('pad')).toBeNull()
  room.applySnapshot(snap(['a', 'b', 'c'], round({ phase: 'settled' }))); await nextTick()
  expect(q('late-result-note')!.textContent).toContain('下一款就上場')
  room.applySnapshot(snap(['a', 'b', 'c'], round({ roundId: 'r2', index: 1, roster: ['a', 'b', 'c'] })))
  await vi.advanceTimersByTimeAsync(0)
  expect(q('spectating')).toBeNull()
  expect(q('pad')).not.toBeNull()
})

it('phone: joining on the last game or at the awards says there is no next game', async () => {
  room.playerId = 'c'
  room.applySnapshot(snap(['a', 'b', 'c'], round({ index: 1 })))
  let view = await mount(PlayerGame)
  expect(view.q('spectating')!.textContent).toContain('沒有下一款')
  cleanup()
  room.applySnapshot(snap(['a', 'b', 'c'], null))
  view = await mount(FinalStandings)
  expect(view.q('final-waiting')!.textContent).toContain('這場還沒上場')
  cleanup()
  room.playerId = 'a'
  view = await mount(FinalStandings)
  expect(view.q('final-waiting')).toBeNull()
})

it('ignores an older snapshot that arrives late', () => {
  const old = snap(['a', 'b', 'c'], round({ phase: 'playing' }))
  room.applySnapshot(snap(['a', 'b', 'c'], round({ phase: 'settled' })))
  room.applySnapshot(old)
  expect(room.round!.phase).toBe('settled')
  room.applySnapshot(snap(['a', 'b'], round({ phase: 'playing' })))
  expect(room.round!.phase).toBe('playing')
})

it('restores the result screen when the host reloads on it', () => {
  const s = snap(['a', 'b'], round({ phase: 'settled' }))
  s.match!.history = [{ roundId: 'r1', gameId: 'g', index: 0, practice: false, lowerIsBetter: false, entries: [] }]
  room.applySnapshot(s)
  expect(room.lastResult?.roundId).toBe('r1')
})

it('keeps the idle opponent colour when a second player joins a solo round', () => {
  const s = snap(['a', 'b'], round({ roster: ['a', 'idle-opponent'] }))
  s.players[1].color = 'blue'
  room.applySnapshot(s)
  expect(room.playerById('idle-opponent')!.color).toBe('blue')
})

it('主機設定與側標共用邀請網址，滿員立即收起並停用', async () => {
  room.applySnapshot(snap(['a', 'b'], round()))
  const { q, all } = await mount(HostSettings)
  q('quality-toggle')!.click()
  await nextTick()
  expect(q('host-invite')!.textContent).toContain('1234')
  expect(q('host-invite')!.textContent).toContain('2 / 8')
  q('host-invite-open')!.click()
  await nextTick()
  expect(all('qr')).toHaveLength(1)
  expect(q('qr')!.textContent).toBe(room.snapshot!.joinUrl)
  expect(q('quality-menu')).toBeNull()
  room.applySnapshot(snap([...'abcdefgh'], round()))
  await nextTick()
  expect(q('qr')).toBeNull()
  q('quality-toggle')!.click()
  await nextTick()
  expect(q('host-invite')!.textContent).toContain('8 / 8')
  expect(q('host-invite-open')!.textContent).toBe('已滿')
  expect(q('host-invite-open')!.hasAttribute('disabled')).toBe(true)
})

it('電視改設定立刻更新說明，同款下一局重設為目錄預設', async () => {
  const r = round({ gameId: trike.gameId, phase: 'instructions', roundId: '' })
  room.applySnapshot(snap(['a', 'b'], r))
  const { q } = await mount(HostStage)
  const text = () => q('instructions-panel')!.textContent
  expect(text()).toContain('260 公尺')
  q('quality-toggle')!.click()
  await nextTick()
  const select = q('game-option-finish') as HTMLSelectElement
  select.value = '130'
  select.dispatchEvent(new Event('change'))
  await nextTick()
  expect(text()).toContain('130 公尺')
  const sameMatch = snap(['a', 'b'], r)
  room.applySnapshot(sameMatch)
  await nextTick()
  expect(text()).toContain('130 公尺')
  room.applySnapshot(snap(['a', 'b'], { ...r, index: 1 }))
  await nextTick()
  expect(text()).toContain('260 公尺')
  q('quality-toggle')!.click()
  await nextTick()
  const again = q('game-option-finish') as HTMLSelectElement
  again.value = '195'
  again.dispatchEvent(new Event('change'))
  await nextTick()
  expect(text()).toContain('195 公尺')
  const newMatch = snap(['a', 'b'], { ...r, index: 1 })
  newMatch.match!.matchId = 'new'
  room.applySnapshot(newMatch)
  await nextTick()
  expect(text()).toContain('260 公尺')
})

it('手機中途觀戰與重連取本局設定，連玩同一款不沿用舊距離', async () => {
  room.playerId = 'c'
  const ids = ['a', 'b', 'c']
  const r = round({ gameId: trike.gameId, options: { finish: 130 } })
  room.applySnapshot(snap(ids, r))
  let view = await mount(PlayerGame)
  expect(view.q('spectating')!.textContent).toContain('130 公尺')
  expect(view.q('pad')).toBeNull()
  cleanup()

  const next = { ...r, index: 1, roster: ids, roundId: 'r2' }
  room.applySnapshot(snap(ids, { ...next, phase: 'paused', options: { finish: 195 } }))
  view = await mount(PlayerGame)
  const text = () => view.q('player-instructions')!.textContent
  expect(text()).toContain('195 公尺')
  room.applySnapshot(snap(ids, { ...next, phase: 'instructions', roundId: '', options: { finish: 195 } }))
  await nextTick()
  expect(text()).toContain('先到終點的人贏')
  expect(text()).not.toContain('公尺')
  room.applySnapshot(snap(ids, { ...next, phase: 'countdown', roundId: 'r3', options: undefined }))
  await nextTick()
  expect(text()).toContain('260 公尺')
  expect(text()).not.toContain('130 公尺')
  expect(text()).not.toContain('195 公尺')
  room.applySnapshot(snap(ids, { ...next, phase: 'playing', roundId: 'r3', options: undefined }))
  await nextTick()
  expect(view.q('player-instructions')).toBeNull()
  expect(view.q('pad')).not.toBeNull()
})
