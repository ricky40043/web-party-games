// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { draw, type GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import ufoGame from './index'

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

describe('095-ufo-catch display', () => {
  it('頂部左右補高對比深底板、駕駛與公告保留前後綴、船艙與頭頂名單不再無省略硬切', () => {
    const texts: { s: string; x: number; y: number; size: number }[] = []
    const plates: { x: number; y: number; w: number; h: number; fill?: unknown }[] = []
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
      roundRect(...a: unknown[]) {
        if (a.length >= 4) plates.push({ x: Number(a[0]), y: Number(a[1]), w: Number(a[2]), h: Number(a[3]), fill: a[5] })
      },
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
      emoji: '🛸',
      color: 'green',
      hex: '#3ddc84',
      character: 'bear',
    }))
    const game = ufoGame.create({
      gameId: '095-ufo-catch',
      roundId: 'r',
      stage,
      duration: 90,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('095-display'),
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
    // 模擬最寬名字擔任駕駛、處於 intro 公告階段，且船艙已有人被抓
    seg.hunterId = 'p2'
    const benchIds = ['p0', 'p1', 'p3', 'p4', 'p5', 'p6', 'p7']
    game.logic.bench.push(...benchIds)
    benchIds.forEach((id) => {
      const r = game.logic.runners.get(id)
      if (r) r.caughtAt = seg.playStart + 3.2
    })
    game.now = seg.playStart - 0.5

    texts.length = 0
    plates.length = 0
    game.drawHud(g)
    game.drawBench(g)
    game.drawUfo(g)
    game.drawRunner(g, players[0], 500, 500, 30)

    // 頂部左右深底板必須存在
    const leftPlate = plates.find((r) => r.x === 22 && r.y === 14 && r.w === 300 && r.h === 98)
    const rightPlate = plates.find((r) => r.x === 1300 && r.y === 14 && r.w === 520 && r.h === 98)
    expect(leftPlate, '缺少左上深底板').toBeTruthy()
    expect(rightPlate, '缺少右上深底板').toBeTruthy()

    // 駕駛與開段公告前後綴完整保留，且寬度受控
    const driver = texts.find((t) => t.x === 1800 && t.y === 46)
    expect(driver).toBeTruthy()
    expect(driver!.s.startsWith('🛸 駕駛：')).toBe(true)
    expect(draw.measureApprox(driver!.s, driver!.size)).toBeLessThanOrEqual(480 + 1)

    const intro = texts.find((t) => t.x === 930 && t.y === 520)
    expect(intro).toBeTruthy()
    expect(intro!.s.endsWith(' 駕駛飛碟！')).toBe(true)
    expect(draw.measureApprox(intro!.s, intro!.size)).toBeLessThanOrEqual(540 + 1)

    // 船艙名單不得無「…」硬切且寬度 <= 148px
    const benchNames = texts.filter((t) => t.x > 1600 && t.y >= 160 && t.s !== '🛸' && !t.s.startsWith('撐了 ') && t.s !== '🛸 飛碟船艙' && t.s !== '還沒有人被抓')
    expect(benchNames.length).toBeGreaterThanOrEqual(7)
    for (const item of benchNames) {
      expect(draw.measureApprox(item.s, item.size)).toBeLessThanOrEqual(148 + 1)
      const isFull = LONG_NAMES.includes(item.s)
      expect(isFull || item.s.endsWith('…'), `船艙名字疑似硬切: ${item.s}`).toBe(true)
    }

    // 飛碟與場上逃跑者 2D 名牌也不得硬切
    const ufoName = texts.find((t) => Math.abs(t.x - game.logic.ufo.x) < 1 && t.y > game.logic.ufo.y - 100 && t.y < game.logic.ufo.y && t.s !== '⚡')
    expect(ufoName).toBeTruthy()
    expect(draw.measureApprox(ufoName!.s, ufoName!.size)).toBeLessThanOrEqual(180 + 1)
    expect(LONG_NAMES.includes(ufoName!.s) || ufoName!.s.endsWith('…')).toBe(true)

    const runnerName = texts.find((t) => t.x === 500 && t.y === 549)
    expect(runnerName).toBeTruthy()
    expect(draw.measureApprox(runnerName!.s, runnerName!.size)).toBeLessThanOrEqual(108 + 1)
    expect(LONG_NAMES.includes(runnerName!.s) || runnerName!.s.endsWith('…')).toBe(true)
  })
})
