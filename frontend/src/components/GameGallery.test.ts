import { createApp, h } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import { MAX_PLAYLIST, catalog } from '@/catalog'
import type { Settings } from '@/stores/room'
import FinalStandings from './FinalStandings.vue?raw'
import GameGallery from './GameGallery.vue'
import handlers from '../../../backend/internal/ws/handlers_room.go?raw'

const ids = catalog.map(g => g.gameId)
let unmount = () => {}
function open(count: number) {
  const update = vi.fn(), root = document.createElement('div')
  const settings = { selectionMode: 'custom', playlist: ids.slice(0, count) } as unknown as Settings
  const app = createApp({ render: () => h(GameGallery, { settings, playerCount: 2, onUpdate: update }) })
  app.mount(root)
  unmount = () => app.unmount()
  const get = (id: string) => root.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)
  return { root, update, get }
}
afterEach(() => unmount())

it('選滿 50 款後不能再加，並說明上限與怎麼繼續', () => {
  const { root, update, get } = open(MAX_PLAYLIST)
  expect(root.textContent).toContain('已選 50／50 款')
  expect(get('playlist-full')!.textContent).toContain('一場最多 50 款')
  const next = get('pick-' + ids[MAX_PLAYLIST])!
  expect(next.disabled).toBe(true)
  expect(next.title).toContain('一場最多 50 款')
  get('pick-' + ids[0])!.click()
  expect(update).toHaveBeenCalledWith({ playlist: ids.slice(1, MAX_PLAYLIST) })
})

it('還沒滿時可以選到第 50 款', () => {
  const { update, get } = open(MAX_PLAYLIST - 1)
  expect(get('playlist-full')).toBeNull()
  get('pick-' + ids[MAX_PLAYLIST - 1])!.click()
  expect(update).toHaveBeenCalledWith({ selectionMode: 'custom', playlist: ids.slice(0, MAX_PLAYLIST) })
})

it('畫面上限與伺服器一致', () => {
  expect(handlers).toContain(`len(list) < ${MAX_PLAYLIST}`)
})

it('頒獎標題固定一行，手機上依寬度縮小', () => {
  const title = /<h1[^>]*class="([^"]*)"/.exec(FinalStandings)![1]
  expect(title).toContain('whitespace-nowrap')
  expect(title).toContain('vw')
})
