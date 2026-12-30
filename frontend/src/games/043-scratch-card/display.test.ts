// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { draw, type GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import scratchGame from './index'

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

describe('043-scratch-card display', () => {
  it('8 人最寬名字＋9999 分時分數完整顯示、名字縮字省略且不碰觸分數文字', () => {
    const texts: { s: string; x: number; y: number; size: number; align: CanvasTextAlign }[] = []
    let px = 20
    let align: CanvasTextAlign = 'center'
    const ctxRecord = {
      canvas: { width: 1920, height: 1080, dataset: {} },
      set font(v: string) {
        const m = /(\d+(?:\.\d+)?)px/.exec(v)
        if (m) px = Number(m[1])
      },
      set textAlign(v: CanvasTextAlign) {
        align = v
      },
      get textAlign() {
        return align
      },
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      textBaseline: 'middle',
      clearRect() {},
      save() {},
      restore() {},
      beginPath() {},
      arc() {},
      rect() {},
      clip() {},
      roundRect() {},
      scale() {},
      translate() {},
      rotate() {},
      setLineDash() {},
      fill() {},
      stroke() {},
      fillRect() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      measureText: (t: string) => ({ width: draw.measureApprox(t, px) }),
      fillText: (t: string, x: number, y: number) => {
        texts.push({ s: String(t), x, y, size: px, align })
      },
    }
    const g = new Proxy(ctxRecord, {
      get: (t, k) => (k in t ? (t as Record<PropertyKey, unknown>)[k] : () => undefined),
      set: (t, k, v) => {
        ;(t as Record<PropertyKey, unknown>)[k] = v
        return true
      },
    }) as unknown as CanvasRenderingContext2D
    HTMLCanvasElement.prototype.getContext = ((type: string) => (type === '2d' ? g : null)) as never

    const stage = document.createElement('div')
    Object.defineProperty(stage, 'clientWidth', { value: 1920 })
    Object.defineProperty(stage, 'clientHeight', { value: 1080 })
    const players = LONG_NAMES.map((name, i) => ({
      id: `p${i}`,
      name,
      avatar: '',
      emoji: '🎫',
      color: 'pink',
      hex: '#ff5ca8',
      character: 'bear',
    }))
    const game = scratchGame.create({
      gameId: '043-scratch-card',
      roundId: 'r',
      stage,
      duration: 90,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('043-display'),
      player: (id: string) => players.find((p) => p.id === id),
      now: () => 1000,
      gameTime: () => 5,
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
    players.forEach((p) => {
      game.logic.players.get(p.id)!.total = 9999
    })

    texts.length = 0
    game.renderScreen()

    const scores = texts.filter((t) => t.s === '9999分')
    expect(scores).toHaveLength(8)

    for (const sc of scores) {
      const scoreLeft = sc.x - draw.measureApprox(sc.s, sc.size)
      const nameItem = texts.find((t) => t.align === 'left' && Math.abs(t.y - sc.y) < 1 && t.x < sc.x)
      expect(nameItem, `找不到對應名字：${sc.x},${sc.y}`).toBeTruthy()
      const nameRight = nameItem!.x + draw.measureApprox(nameItem!.s, nameItem!.size)
      expect(nameRight, `名字碰到分數：${nameItem!.s} right=${nameRight} scoreLeft=${scoreLeft}`).toBeLessThanOrEqual(scoreLeft - 6)
      expect(LONG_NAMES.includes(nameItem!.s) || nameItem!.s.endsWith('…'), `名字疑似硬切：${nameItem!.s}`).toBe(true)
    }
  })
})
