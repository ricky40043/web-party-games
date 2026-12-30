// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { draw, type GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import constellationGame from './index'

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

describe('057-constellation display', () => {
  it('8 人最寬名字與完成名次並列時，🌟#1 +100 完整顯示且名字不硬切、不碰進度條', () => {
    const texts: { s: string; x: number; y: number; size: number; align: CanvasTextAlign }[] = []
    let px = 20
    let align: CanvasTextAlign = 'center'
    const g = {
      canvas: { dataset: {} },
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
      moveTo() {},
      lineTo() {},
      setLineDash() {},
      roundRect() {},
      fill() {},
      stroke() {},
      fillRect() {},
      measureText: (t: string) => ({ width: draw.measureApprox(t, px) }),
      fillText: (t: string, x: number, y: number) => {
        texts.push({ s: String(t), x, y, size: px, align })
      },
    } as unknown as CanvasRenderingContext2D

    const stage = document.createElement('div')
    Object.defineProperty(stage, 'clientWidth', { value: 1920 })
    Object.defineProperty(stage, 'clientHeight', { value: 1080 })
    const players = LONG_NAMES.map((name, i) => ({
      id: `p${i}`,
      name,
      avatar: '',
      emoji: '⭐',
      color: 'blue',
      hex: '#38bdf8',
      character: 'bear',
    }))
    const game = constellationGame.create({
      gameId: '057-constellation',
      roundId: 'r',
      stage,
      duration: 90,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('057-display'),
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
    game.logic.finishes[game.logic.round] = ['p0']
    const totalStars = game.logic.puzzle.order.length
    game.logic.progress.set('p0', totalStars)

    texts.length = 0
    game.renderHud()

    // lx = 28, 名字起點 lx + 32 = 60, 進度條起點 lx + 178 = 206
    const listNames = texts.filter((t) => t.align === 'left' && t.x === 60)
    expect(listNames).toHaveLength(8)
    for (const item of listNames) {
      const right = item.x + draw.measureApprox(item.s, item.size)
      expect(right, `名字碰到進度條：${item.s} right=${right}`).toBeLessThanOrEqual(206 - 8)
      expect(LONG_NAMES.includes(item.s) || item.s.endsWith('…'), `名字疑似硬切：${item.s}`).toBe(true)
    }

    // 第 1 名完成結果標籤完整（含 🌟#1 +）
    const firstBadge = texts.find((t) => t.s.startsWith('🌟#1 +'))
    expect(firstBadge, '缺少完整名次加分標籤').toBeTruthy()
    expect(firstBadge!.s).toMatch(/^🌟#1 \+\d+$/)
    const badgeLeft = firstBadge!.x - draw.measureApprox(firstBadge!.s, firstBadge!.size)
    // 進度條右緣 = lx + 178 + barW = 28 + 178 + 104 = 310
    expect(badgeLeft, `結果標籤碰到進度條：${firstBadge!.s} left=${badgeLeft}`).toBeGreaterThan(310)
  })
})
