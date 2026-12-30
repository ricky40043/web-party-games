import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, type App } from 'vue'
import { useRoomStore, type PlayerView } from '@/stores/room'

vi.mock('./CharacterPortrait.vue', () => ({ __esModule: true, default: { render: () => null } }))
import PlayerChip from './PlayerChip.vue'
import StandingsTable from './StandingsTable.vue'

const LONG = '拍照很兇的星野愛（Vega）'
const player = (id: string, name: string): PlayerView => ({ id, name, avatar: '', color: 'red', character: 'cat', ready: true, connected: true, total: 0 })
let app: App | undefined
afterEach(() => { app?.unmount(); document.body.innerHTML = '' })
const mount = (component: Parameters<typeof createApp>[0], props = {}) => {
  const pinia = createPinia(), root = document.body.appendChild(document.createElement('div'))
  setActivePinia(pinia)
  const room = useRoomStore()
  const players = [player('a', LONG), player('b', '小明')]
  room.applySnapshot({
    rev: 1, maxPlayers: 8, roomId: '1234', hostName: '', hostConnected: true, status: 'finished',
    settings: { selectionMode: 'custom', playlist: [], rounds: 1, practice: true, intro: true, requireNickname: false },
    players, joinUrl: '', serverTime: 0,
    match: { matchId: 'm', playlist: ['g'], index: 0, round: null, history: [], finished: true, standings: [{ playerId: 'a', rank: 1, total: 205 }, { playerId: 'b', rank: 2, total: 170 }] },
  })
  app = createApp(component, props); app.use(pinia); app.mount(root)
  return [...root.querySelectorAll<HTMLElement>('[data-testid="chip-name"]')]
}

it('名次表的長名字縮小並換行，不截斷；短名字維持原大小', () => {
  const [long, short] = mount(StandingsTable, { compact: true })
  expect(long.textContent).toBe(LONG)
  expect(long.classList.contains('truncate')).toBe(false)
  expect(long.className).toContain('overflow-wrap:anywhere')
  expect(long.classList.contains('text-sm')).toBe(true)
  expect(short.classList.contains('text-base')).toBe(true)
})

it('大廳名牌維持單行，不會被長名字撐高', () => {
  const [name] = mount(PlayerChip, { player: player('a', LONG), showReady: true })
  expect(name.classList.contains('truncate')).toBe(true)
  expect(name.classList.contains('text-base')).toBe(true)
})

it('電視結算畫面的累計排行，名字跟著舞台放大', () => {
  const [name] = mount(StandingsTable, { compact: true })
  document.body.classList.add('round-settlement')
  const css = readFileSync(join(__dirname, 'round-settlement.css'), 'utf8').replace(/\/\*[^]*?\*\//g, '')
  const sized = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel, body]) => /font-size: calc\([\d.]+ \* var\(--unit\)\)/.test(body) && name.matches(sel.trim()))
  document.body.classList.remove('round-settlement')
  expect(sized).toHaveLength(1)
})
