import { createPinia, setActivePinia } from 'pinia'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { catalog, type CatalogEntry } from '@/catalog'
import { SynthAudio } from '@/sdk/audio'
import { GameRuntime } from '@/sdk/runtime'
import * as tracks from '@/sdk/custom-tracks'
import { seededRandom } from '@/sdk/random'
import { loadGame } from './registry'

const players = Array.from({ length: 4 }, (_, i) => ({
  id: 'p' + i, name: '玩家' + i, color: 'red', hex: '#ff0000', emoji: '🐰', avatar: '', character: 'bunny',
}))

beforeAll(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
  vi.setSystemTime(10000)
  // 保留 SDK 的選曲、譜面生成與所有選項換算，只替換外部音檔與瀏覽器硬體。
  vi.spyOn(SynthAudio.prototype, 'whoosh').mockImplementation(() => {})
  vi.stubGlobal('AudioContext', class {
    destination = {}
    createBuffer(_: number, length: number, sampleRate: number) {
      return {length, sampleRate, getChannelData: () => new Float32Array(length)}
    }
    createGain() { return { gain: {value: 0}, connect() {}, disconnect() {} } }
    async close() {}
  })
  vi.spyOn(tracks, 'loadCustomMp3Track').mockImplementation(async (_, index, duration) => ({
    track: { id: 'mp3-' + index, file: '', duration, bpm: 120, offset: 0,
      beats: Array.from({length: duration * 2}, (_, i) => i / 2) },
    buffer: { length: 0, sampleRate: 24000, numberOfChannels: 0 } as AudioBuffer,
  }))
  for (const level of ['error', 'warn'] as const) {
    const log = console[level]
    vi.spyOn(console, level).mockImplementation((...args) => {
      if (!/Error creating WebGL context|RGBELoader has been deprecated/.test(String(args[0]))) log(...args)
    })
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function(this: HTMLCanvasElement, kind: string) {
    if (kind !== '2d') return null
    const gradient = () => ({ addColorStop() {} })
    return new Proxy({
      canvas: this, measureText: (s: string) => ({ width: s.length * 16 }),
      createLinearGradient: gradient, createRadialGradient: gradient, createConicGradient: gradient,
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D
  })
})
afterAll(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

// 303–317 將引擎存在 create 的閉包內。攔截建構時仍呼叫原本的建構子以涵蓋正規化。
const boards = import.meta.glob<Record<string, new (...args: unknown[]) => object>>('./3*/logic.ts')
async function effective(meta: CatalogEntry, supplied?: Record<string, number>) {
  const game = await loadGame(meta.gameId)
  let board: object | undefined
  let restore: (() => void) | undefined
  if (meta.number >= 303 && meta.number <= 317) {
    const mod = await boards['./' + meta.gameId + '/logic.ts']()
    const key = Object.keys(mod).find(k => k.endsWith('Engine'))!
    const Engine = mod[key]
    const spy = vi.spyOn(mod, key).mockImplementation(function(...args: unknown[]) {
      board = new Engine(...args)
      return board
    })
    restore = () => spy.mockRestore()
  }
  const reads = new Set<string>()
  const options = supplied && new Proxy(supplied, { get(target, key) {
    if (typeof key === 'string') reads.add(key)
    return Reflect.get(target, key)
  } })
  const random = vi.spyOn(Math, 'random').mockImplementation(seededRandom(meta.gameId))
  let instance: {logic?: unknown; chart?: unknown; round?: unknown[]} = {}
  const runtime = new GameRuntime({
    game: { ...game, create(ctx) {
      const stage = game.create(ctx)
      instance = stage as typeof instance
      stage.loadAssets = undefined
      return stage
    } },
    options, players, roundId: meta.gameId, practice: false, stage: document.createElement('div'),
    raf: () => 0, caf() {}, sendToPlayers() {}, onResult() {},
  })
  try {
    await runtime.init()
    for (const key of Object.keys(supplied ?? {})) expect(reads.has(key), '未讀取 ' + key).toBe(true)
    const track = runtime.ctx.music?.track.id
    if (meta.options?.some(o => o.key === 'musicTrack')) expect(track).toMatch(/^mp3-/)
    // 296、297 的難度決定整份譜面。048 的題數由遊戲本身的題組決定。
    const logic = board ?? instance.logic ?? instance.chart
    const questions = meta.number === 48 ? instance.round : undefined
    if (meta.number === 48) expect(questions?.length).toBeGreaterThan(0)
    expect(logic).toBeDefined()
    // 在 destroy 前取出規則資料，包含以 Map / Set 儲存的題目、角色與初始棋盤。
    return JSON.parse(JSON.stringify({logic, track, questions}, (_, value) =>
      value instanceof Map || value instanceof Set ? [...value] : value,
    ))
  } finally {
    runtime.destroy()
    random.mockRestore()
    restore?.()
  }
}

// 待決：只允許這三個欄位出現已確認的差異。任一側改變或差異消失都要重新檢視。
const pending = [
  { gameId: '300-online-snake', key: 'mode', field: 'mode', omitted: 'classic', selected: 'timed' },
  { gameId: '300-online-snake', key: 'attack', field: 'attackEnabled', omitted: false, selected: true },
  { gameId: '300-online-snake', key: 'boost', field: 'boostEnabled', omitted: false, selected: true },
]

it.each(catalog)('$gameId 未傳選項與明確傳入目錄預設值時的有效規則相同', async meta => {
  const defaults = Object.fromEntries((meta.options ?? []).map(o => [o.key, o.default]))
  const actual = await effective(meta)
  const configured = await effective(meta, defaults)
  const expected = { ...configured.logic }
  for (const diff of pending.filter(d => d.gameId === meta.gameId)) {
    expect(defaults[diff.key]).toBe(1)
    expect(configured.logic[diff.field]).toBe(diff.selected)
    expected[diff.field] = diff.omitted
  }
  expect(actual).toEqual({ ...configured, logic: expected })
  for (const option of meta.options ?? []) {
    // 對照組每次只改一個值，證明比對涵蓋這個選項。隨機選曲要避開本局已抽中的曲目。
    const value = option.values.find(n => {
      if (n === option.default) return false
      if (option.key !== 'musicTrack') return true
      return n >= tracks.CUSTOM_TRACK_OFFSET && 'mp3-' + (n - tracks.CUSTOM_TRACK_OFFSET) !== configured.track
    })
    if (value === undefined) throw new Error('缺少可用的對照值 ' + option.key)
    const alternate = await effective(meta, { ...defaults, [option.key]: value })
    expect(alternate, option.key + ' 改為 ' + value + ' 未反映於規則資料').not.toEqual(configured)
  }
}, 20000)
