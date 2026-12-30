// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { draw, type GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import cageGame from './index'

const LONG_NAMES = [
  '傳說中的漩渦鳴人（仙人模式）',
  '膨脹的Avatar Sample C',
  '剛睡醒的星野愛超級無敵長名字選手（Aelynn）',
  '會發電的初音未來特別限定版',
  '發光的Victoria Rubin',
  '香噴噴的芙莉蓮魔法使',
  '香噴噴的Perseus',
  '軟綿綿的Yuduki',
]

beforeAll(() => {
  const ctx2d = new Proxy(
    {
      measureText: (t: string) => ({ width: draw.measureApprox(t, 20) }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    },
    {
      get: (target, prop) => (prop in target ? (target as Record<PropertyKey, unknown>)[prop] : () => undefined),
      set: () => true,
    },
  )
  HTMLCanvasElement.prototype.getContext = ((type: string) => (type === '2d' ? ctx2d : null)) as never
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
  for (const k of ['error', 'warn', 'log'] as const) vi.spyOn(console, k).mockImplementation(() => {})
})

describe('100-cage-catch display', () => {
  it('捕手與公告保留前後綴，籠子區與 2D 逃跑者名單不再無省略硬切', () => {
    const texts: { s: string; x: number; y: number; size: number }[] = []
    let px = 20
    const g = new Proxy({
      canvas: { dataset: {} },
      set font(v: string) {
        const m = /(\d+)px/.exec(v)
        if (m) px = Number(m[1])
      },
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      textAlign: 'center',
      textBaseline: 'middle',
      clearRect() {},
      save() {},
      restore() {},
      beginPath() {},
      arc() {},
      ellipse() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      rect() {},
      clip() {},
      translate() {},
      setLineDash() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      roundRect() {},
      fill() {},
      stroke() {},
      fillRect() {},
      measureText: (t: string) => ({ width: draw.measureApprox(t, px) }),
      fillText: (t: string, x: number, y: number) => {
        texts.push({ s: String(t), x, y, size: px })
      },
    }, {
      get: (t, k) => (k in t ? (t as Record<PropertyKey, unknown>)[k] : () => undefined),
      set: (t, k, v) => { ;(t as Record<PropertyKey, unknown>)[k] = v; return true },
    }) as unknown as CanvasRenderingContext2D

    const stage = document.createElement('div')
    Object.defineProperty(stage, 'clientWidth', { value: 1920 })
    Object.defineProperty(stage, 'clientHeight', { value: 1080 })
    const players = LONG_NAMES.map((name, i) => ({
      id: `p${i}`,
      name,
      avatar: '',
      emoji: '🪤',
      color: 'purple',
      hex: '#c77dff',
      character: 'bear',
    }))
    const game = cageGame.create({
      gameId: '100-cage-catch',
      roundId: 'r',
      stage,
      duration: 90,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('100-display'),
      player: (id: string) => players.find((p) => p.id === id),
      now: () => 1000,
      gameTime: () => 1,
      inputTime: () => 1000,
      createCanvas: () => ({ canvas: document.createElement('canvas'), g, width: 1920, height: 1080 }),
      setTimeout: () => 0,
      setInterval: () => 0,
      addListener() {},
      requestFrame: () => 0,
      sendToPlayers() {},
      end() {},
    } as unknown as GameContext) as any

    game.initialize()
    game.start()
    game.update(0.016, 0.016)
    const seg = game.logic.segment!
    seg.hunterId = 'p2'
    const benchIds = ['p0', 'p1', 'p3', 'p4', 'p5', 'p6', 'p7']
    game.logic.bench.push(...benchIds)
    benchIds.forEach((id) => {
      const r = game.logic.runners.get(id)
      if (r) r.caughtAt = seg.playStart + 2.5
    })
    game.now = seg.playStart - 0.5

    texts.length = 0
    game.drawHud(g)
    game.drawBench(g)
    game.drawRunner(g, players[0], 500, 500, 30)

    const hunter = texts.find((t) => t.x === 1800 && t.y === 46)
    expect(hunter).toBeTruthy()
    expect(hunter!.s.startsWith('🪤 捕手：')).toBe(true)
    expect(draw.measureApprox(hunter!.s, hunter!.size)).toBeLessThanOrEqual(440 + 1)

    const intro = texts.find((t) => t.x === 930 && t.y === 520)
    expect(intro).toBeTruthy()
    expect(intro!.s.endsWith(' 操作吊籠！')).toBe(true)
    expect(draw.measureApprox(intro!.s, intro!.size)).toBeLessThanOrEqual(540 + 1)

    const benchNames = texts.filter((t) => t.x > 1600 && !t.s.startsWith('撐了 ') && !t.s.includes('籠') && t.s !== '還沒有人被抓' && t.s !== '還在逃：' + game.logic.aliveRunners().length + ' 人' && !t.s.startsWith('🪤'))
    expect(benchNames.length).toBeGreaterThanOrEqual(7)
    for (const item of benchNames) {
      expect(draw.measureApprox(item.s, item.size)).toBeLessThanOrEqual(148 + 1)
      expect(LONG_NAMES.includes(item.s) || item.s.endsWith('…'), `籠子區名字疑似硬切: ${item.s}`).toBe(true)
    }

    const runnerName = texts.find((t) => t.x === 500 && t.y === 549)
    expect(runnerName).toBeTruthy()
    expect(draw.measureApprox(runnerName!.s, runnerName!.size)).toBeLessThanOrEqual(108 + 1)
    expect(LONG_NAMES.includes(runnerName!.s) || runnerName!.s.endsWith('…')).toBe(true)
  })
})
