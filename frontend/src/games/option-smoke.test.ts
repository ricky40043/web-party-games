import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { Group, Vector3 } from 'three'
import { catalog } from '@/catalog'
import type { GameContext, PlayerInput } from '@/sdk'
import { ExpansionRound } from '@/sdk/expansion-round'
import { seededRandom } from '@/sdk/random'
import { loadGame } from './registry'

// 不需要 WebGL 的替身：任何方法都能呼叫，任何屬性都能再取屬性。
const noop: unknown = new Proxy(function () {}, {
  get: (_t, key) => key === Symbol.toPrimitive ? () => 0 : key === 'then' ? undefined : noop,
  set: () => true,
  apply: () => noop,
})
const soft = (known: object) => new Proxy(known, {
  get: (t, key) => key in t ? Reflect.get(t, key) : noop,
})
beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => soft({ width: 0, height: 0, getContext: () => noop }) })
})
afterAll(() => { vi.unstubAllGlobals() })

type Stage = {
  chars: Map<string, unknown>
  field: Group
  now: number
  started: boolean
  setup(): void
  begin(): void
  play(input: PlayerInput): void
  simulate(dt: number, now: number): void
  renderGame(dt: number, now: number): void
  extraHud(g: unknown): void
  isOver(): boolean
  scores(): Record<string, number>
  details(): Record<string, string>
}

function build(game: Awaited<ReturnType<typeof loadGame>>, options: Record<string, number>, n: number) {
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: '玩家' + i, hex: '#ffffff', color: '#ffffff' }))
  const ctx = soft({
    gameId: game.gameId, players, options, random: seededRandom(game.gameId + n), duration: game.meta.duration,
    player: (id: string) => players.find(p => p.id === id), sendToPlayers() {}, music: undefined,
  })
  const stage = game.create(ctx as unknown as GameContext)
  expect(stage).toBeInstanceOf(ExpansionRound)
  const s = stage as unknown as Stage
  Object.assign(s, {
    engine: soft({ canvas: { dataset: {} }, camera: soft({ position: new Vector3() }) }),
    particles: noop,
    assets: soft({ loadGltf: () => new Promise(() => {}), placeModel: () => new Promise(() => {}) }),
    character(id: string, parent: Group = s.field, x = 0, y = 0, z = 0) {
      const root = new Group()
      root.position.set(x, y, z)
      parent.add(root)
      const actor = soft({ root, gear: new Group(), currentAnim: 'idle', currentAction: 'idle', shoulderHeight: 1.1 })
      s.chars.set(id, actor)
      return actor
    },
  })
  return s
}

// 共用 ExpansionRound 的遊戲；最小值配 2 人、最大值配 8 人，正好涵蓋模型不足與陣列讀過頭。
// 113、296～298 與 300 起自成一套畫面，另有各自的測試；299 另有新版進行中。
const own = [113, 296, 297, 298, 299]
const games = catalog.filter(g => g.options?.length && g.number >= 113 && g.number < 300 && !own.includes(g.number))
it.each(games.map(g => [g.number, g.gameId] as const))('%i %s 最小與最大設定都能玩完並畫完整局', async (_number, gameId) => {
  const game = await loadGame(gameId)
  const buttons = 'buttons' in game.controller ? game.controller.buttons!.map(b => b.id) : ['a']
  for (const option of game.meta.options!) for (const [value, n] of [[Math.min(...option.values), 2], [Math.max(...option.values), 8]]) {
    const tag = [gameId, option.key, value, n].join('/')
    const s = build(game, { [option.key]: value }, n)
    const random = seededRandom(tag)
    try {
      s.setup()
      s.started = true
      s.begin()
      const dt = .1, frames = Math.ceil(game.meta.duration / dt)
      for (let frame = 0; frame <= frames; frame++) {
        const now = s.now = Math.min(game.meta.duration, frame * dt)
        if (!s.isOver()) for (let i = 0; i < n; i++) {
          const base = { playerId: 'p' + i } as PlayerInput
          if (frame % 4 === i % 4) s.play({ ...base, inputType: 'axis', inputData: { x: random() * 2 - 1, y: random() * 2 - 1 } } as PlayerInput)
          s.play({ ...base, inputType: random() < .6 ? 'press' : 'release', inputData: { id: buttons[Math.floor(random() * buttons.length)] } } as PlayerInput)
        }
        s.simulate(dt, now)
        s.renderGame(dt, now)
        if (frame % 5 === 0 || s.isOver()) s.extraHud(noop)
        if (s.isOver()) break
      }
      expect(Object.values(s.scores()).every(Number.isFinite)).toBe(true)
      s.details()
    } catch (error) {
      throw new Error(tag + ' 第 ' + s.now.toFixed(1) + ' 秒：' + (error as Error).stack)
    }
  }
}, 30000)
