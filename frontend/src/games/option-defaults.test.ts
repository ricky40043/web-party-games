import { createPinia, setActivePinia } from 'pinia'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { catalog, type CatalogEntry } from '@/catalog'
import { SynthAudio } from '@/sdk/audio'
import { GameRuntime } from '@/sdk/runtime'
import * as tracks from '@/sdk/custom-tracks'
import { seededRandom } from '@/sdk/random'
import type { MiniGame } from '@/sdk/types'
import { OnlineSnakeLogic } from './300-online-snake/logic'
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

it.each(catalog)('$gameId 未傳選項與明確傳入目錄預設值時的有效規則相同', async meta => {
  const defaults = Object.fromEntries((meta.options ?? []).map(o => [o.key, o.default]))
  const actual = await effective(meta)
  const configured = await effective(meta, defaults)
  expect(actual).toEqual(configured)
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

it.each(['mode', 'attack', 'boost'])('300 只將 %s 選為 1，其他開關仍關閉', async key => {
  const game = await loadGame('300-online-snake')
  const defaults = Object.fromEntries(game.meta.options!.map(o => [o.key, o.default]))
  expect(defaults).toMatchObject({ mode: 0, attack: 0, boost: 0 })
  let stage!: MiniGame
  let buttons: string[] = []
  const roundId = 'snake-' + key
  const runtime = new GameRuntime({
    game: { ...game, create(ctx) {
      stage = game.create(ctx)
      return stage
    } },
    options: { [key]: 1 }, players, roundId, practice: false, stage: document.createElement('div'),
    raf: () => 0, caf() {}, onResult() {},
    sendToPlayers(state, targets) {
      if (targets?.includes('p0') && state.buttons) buttons = state.buttons.map(b => b.id)
    },
  })
  try {
    for (const method of ['go', 'startBgm', 'beep'] as const) {
      vi.spyOn(runtime.ctx.audio, method).mockImplementation(() => {})
    }
    await runtime.init()
    stage.start()
    const logic = (stage as MiniGame & {logic: OnlineSnakeLogic}).logic
    expect(logic.mode).toBe(key === 'mode' ? 'timed' : 'classic')
    expect(logic.attackEnabled).toBe(key === 'attack')
    expect(logic.boostEnabled).toBe(key === 'boost')
    expect(buttons.includes('shoot')).toBe(key === 'attack')
    expect(buttons.includes('boost')).toBe(key === 'boost')

    const snake = logic.getSnake('p0')!
    // 射擊和加速都需要長度大於 3。復活測試則從右邊界直接撞牆。
    const x = key === 'mode' ? logic.gridSize - 1 : 5
    snake.body = [0, 1, 2, 3].map(i => ({ x: x - i, y: 10 }))
    snake.direction = 'RIGHT'
    snake.directionQueue = []
    logic.food = []
    if (key === 'mode') {
      logic.stepTick()
      expect(snake.alive).toBe(false)
      expect(logic.getRespawnRemainingSec('p0')).toBeGreaterThan(0)
      logic.now += logic.respawnDelaySec + .1
      expect(logic.stepTick()).toContainEqual(expect.objectContaining({type: 'respawn', playerId: 'p0'}))
      expect(snake.alive).toBe(true)
      expect(logic.isInvincible(snake)).toBe(true)
      return
    }
    stage.onPlayerInput({
      playerId: 'p0', gameId: game.gameId, roundId, sequenceNumber: 1, timestamp: 0,
      serverTs: 0, inputType: 'press', continuous: false, inputData: { id: key === 'attack' ? 'shoot' : 'boost' },
    })
    if (key === 'attack') {
      expect(snake.body).toHaveLength(3)
      expect(logic.bullets).toContainEqual(expect.objectContaining({playerId: 'p0', x: 6, y: 10}))
    } else {
      expect(snake.boostActive).toBe(true)
      logic.stepTick()
      expect(snake.body[0]).toEqual({ x: 7, y: 10 })
    }
  } finally {
    runtime.destroy()
  }
})
