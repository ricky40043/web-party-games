import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { Vector3, type Object3D } from 'three'
import { catalog } from '@/catalog'
import { GameRuntime } from '@/sdk/runtime'
import { RhythmMusic } from '@/sdk/rhythm-music'
import type { GameResult, MiniGame, RosterPlayer } from '@/sdk/types'
import type { PartyCharacter } from '@/sdk/three/characters'
import { useRoomStore, type Snapshot } from '@/stores/room'
import { loadGame } from './registry'

const actors: PartyCharacter[] = []
vi.mock('@/sdk/three/characters', async importOriginal => {
  const real = await importOriginal<typeof import('@/sdk/three/characters')>()
  return { ...real, PartyCharacter: class extends real.PartyCharacter {
    constructor(player: RosterPlayer, index: number) {
      super(player, index)
      actors.push(this)
    }
  } }
})

beforeAll(() => {
  setActivePinia(createPinia())
  // jsdom 的 WebGL 降級訊息與既有 Three.js 棄用提醒各重複近千次。
  for (const level of ['error', 'warn'] as const) {
    const log = console[level]
    vi.spyOn(console, level).mockImplementation((...args) => {
      if (/Error creating WebGL context|RGBELoader has been deprecated/.test(String(args[0]))) return
      log(...args)
    })
  }
  vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  vi.spyOn(RhythmMusic, 'load').mockResolvedValue(undefined)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function(this: HTMLCanvasElement, kind: string) {
    if (kind !== '2d') return null
    const gradient = () => ({ addColorStop() {} })
    return new Proxy({
      canvas: this, measureText: (s: string) => ({ width: String(s).length * 16 }),
      createLinearGradient: gradient, createRadialGradient: gradient, createConicGradient: gradient,
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D
  })
})
afterAll(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const people = Array.from({ length: 8 }, (_, i) => ({
  id: 'p' + i, name: '玩家' + i, color: 'red', character: 'bunny', connected: true, ready: true, total: 0, avatar: '',
}))
const games = catalog.filter(g => g.implementationStatus !== 'planned')
it.each(games)('$gameId 中途加入不改當局，下一局重建名單', async meta => {
  const room = useRoomStore()
  room.reset()
  const game = await loadGame(meta.gameId)
  const stage = document.createElement('div')
  let rev = 0
  for (const count of [2, 3, 8]) {
    actors.length = 0
    const ids = people.slice(0, count).map(p => p.id)
    const roundId = meta.gameId + '-' + count
    const snapshot = (n: number) => room.applySnapshot({
      roomId: '1234', rev: ++rev, status: 'playing', players: people.slice(0, n),
      match: { round: { roundId, gameId: meta.gameId, phase: 'playing', roster: ids.slice() } },
    } as Snapshot)
    snapshot(count)
    const results: GameResult[] = []
    const seats = new Set<string>()
    let current!: MiniGame
    const runtime: GameRuntime = new GameRuntime({
      game: { ...game, create(ctx) {
        const instance = game.create(ctx)
        current = instance
        // 只隔離外部模型、音樂與 GPU，仍執行遊戲自己的 initialize/start/update/destroy。
        instance.loadAssets = undefined
        return instance
      } },
      players: room.roster(), roundId, stage, practice: false,
      raf: cb => runtime.isStarted ? 0 : window.setTimeout(() => cb(performance.now()), 100), caf: id => window.clearTimeout(id),
      sendToPlayers: (_, targets) => targets?.forEach(id => seats.add(id)), onResult: r => results.push(r),
    })
    try {
      await runtime.init()
      runtime.start()
      for (let n = 0; !runtime.isStarted && n < 20; n++) await vi.advanceTimersByTimeAsync(1000)

      expect(runtime.isStarted).toBe(true)
      runtime.step(.05)
      expect(results).toHaveLength(0)
      const nextCount = count === 2 ? 3 : 8
      snapshot(nextCount)
      for (const p of people.slice(count, nextCount)) runtime.playerConnection(p.id, true)
      expect(room.players).toHaveLength(nextCount)
      expect(room.roster().map(p => p.id)).toEqual(ids)
      expect(runtime.ctx.players.map(p => p.id)).toEqual(ids)
      if (meta.number === 297) {
        // 星際航行為每人獨立視窗，飛船以傾角表初始化。
        const { banks } = current as unknown as { banks: Map<string, number> }
        expect([...banks.keys()].sort()).toEqual(ids)
        expect([...banks.values()]).toEqual(ids.map(() => 0))
      } else if (meta.number === 300) {
        const { snakes } = (current as unknown as { logic: { snakes: Map<string, { body: { x: number, y: number }[] }> } }).logic
        expect([...snakes.keys()].sort()).toEqual(ids)
        for (const snake of snakes.values()) expect([snake.body[0].x, snake.body[0].y].every(Number.isFinite)).toBe(true)
      } else if (meta.number >= 303 && meta.number <= 317) {
        // 桌遊以每人專屬手機畫面為座位，沒有場上角色。
        expect([...seats].sort()).toEqual(ids)
      } else {
        const spawns = new Map<string, Object3D>(actors.filter(a => a.root.parent && ids.includes(a.player.id)).map(a => [a.player.id, a.root]))
        // 247 只有膠囊手是人形，其餘玩家各操控一個瞄準圈。
        if (meta.number === 247) {
          const { markers } = current as unknown as { markers: Map<string, Object3D> }
          markers.forEach((obj, id) => spawns.set(id, obj))
        }
        expect([...spawns.keys()].sort()).toEqual(ids)
        for (const obj of spawns.values()) expect(obj.getWorldPosition(new Vector3()).toArray().every(Number.isFinite)).toBe(true)
      }
      const dt = 2
      for (let t = 0; t < (meta.timeLimit ?? meta.duration) + 90 && !results.length; t += dt) {
        vi.advanceTimersByTime(dt * 1000)
        runtime.step(dt)
      }
      expect(results).toHaveLength(1)
      const { scores, teams } = results[0]
      expect(Object.keys(scores).sort()).toEqual(ids)
      expect(Object.values(scores).every(Number.isFinite)).toBe(true)
      if (teams || meta.playStyle === 'team') {
        expect(Object.keys(teams ?? {}).sort()).toEqual(ids)
        for (const id of ids) expect(teams?.[id]).toBeTruthy()
      }
      runtime.step(1)
      expect(results).toHaveLength(1)
    } finally {
      runtime.destroy()
      expect(runtime.resourceCount()).toBe(0)
      expect(stage.childElementCount).toBe(0)
    }
  }
}, 30000)

// 經過正式主迴圈，保留 GameRuntime 對畫面 dt 的限制。即使低幀率也要趕在伺服器逾時前結算。
for (const meta of games.filter(g => [64, 68, 69, 298].includes(g.number))) {
  it.each([50, 100, 250, 500, 2000])(meta.gameId + ' 每幀 %i ms 仍依實際經過時間結算', async ms => {
    const game = await loadGame(meta.gameId)
    const results: GameResult[] = []
    let frame!: FrameRequestCallback
    const runtime = new GameRuntime({
      game, roundId: meta.gameId + '-2', stage: document.createElement('div'), practice: false,
      players: people.slice(0, 2).map(p => ({ ...p, hex: '#ff0000', emoji: '🐰' })),
      raf: cb => { frame = cb; return 1 }, caf: () => {},
      sendToPlayers: () => {}, onResult: r => results.push(r),
    })
    try {
      await runtime.init()
      runtime.start()
      frame(0)
      let elapsed = 0
      while (!results.length && elapsed < (meta.duration + 30) * 1000) {
        elapsed += ms
        vi.advanceTimersByTime(ms)
        frame(elapsed)
      }
      expect(results).toHaveLength(1)
      // 固定種子且無輸入時 064 約 4 秒就淘汰，另計頒獎和幀邊界。
      const expectedEnd = meta.number === 64 ? 11 : meta.duration + 7
      expect(elapsed / 1000).toBeLessThanOrEqual(expectedEnd + 3 * ms / 1000)
      expect(Object.keys(results[0].scores).sort()).toEqual(['p0', 'p1'])
    } finally {
      runtime.destroy()
    }
  }, 30000)
}

for (const meta of games.filter(g => [64, 68, 69, 298].includes(g.number))) {
  it.each(['背景', '暫停'])(meta.gameId + ' %s兩分鐘後不在一幀內補完遊戲', async reason => {
    const game = await loadGame(meta.gameId)
    let frame!: FrameRequestCallback
    let current!: MiniGame
    const results: GameResult[] = []
    const runtime = new GameRuntime({
      game: { ...game, create(ctx) {
        const instance = game.create(ctx)
        current = instance
        return instance
      } },
      roundId: meta.gameId + '-2', stage: document.createElement('div'), practice: false,
      players: people.slice(0, 2).map(p => ({ ...p, hex: '#ff0000', emoji: '🐰' })),
      raf: cb => { frame = cb; return 1 }, caf: () => {},
      sendToPlayers: () => {}, onResult: r => results.push(r),
    })
    try {
      await runtime.init()
      runtime.start()
      frame(0)
      frame(100)
      const { logic } = current as unknown as { logic: { now: number; ended: boolean } }
      if (reason === '暫停') runtime.pause()
      vi.advanceTimersByTime(120000)
      if (reason === '暫停') runtime.resume()
      frame(120100)
      expect(runtime.ctx.gameTime()).toBeCloseTo(reason === '暫停' ? .1 : 120.1)
      expect(logic.now).toBeCloseTo(reason === '暫停' ? .1 : 2.1)
      expect(logic.ended).toBe(false)
      const previous = logic.now
      frame(120116)
      expect(logic.now).toBeGreaterThan(previous)
      expect(logic.now - previous).toBeLessThanOrEqual(.1)
      expect(results).toHaveLength(0)
    } finally {
      runtime.destroy()
    }
  })
}
