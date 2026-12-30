// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { draw, type GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import bomberGame from './index'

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

describe('301-bomberman display', () => {
  it('保留 3D 名牌（不疊畫 2D 重複頭頂名牌），側卡與勝者橫幅皆不硬切且保留「獲勝！」', () => {
    const texts: { s: string; x: number; y: number; size: number }[] = []
    let px = 20
    const g = {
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
      roundRect() {},
      fill() {},
      stroke() {},
      fillRect() {},
      measureText: (t: string) => ({ width: draw.measureApprox(t, px) }),
      fillText: (t: string, x: number, y: number) => {
        texts.push({ s: String(t), x, y, size: px })
      },
    } as unknown as CanvasRenderingContext2D

    const stage = document.createElement('div')
    Object.defineProperty(stage, 'clientWidth', { value: 1920 })
    Object.defineProperty(stage, 'clientHeight', { value: 1080 })
    const players = LONG_NAMES.map((name, i) => ({
      id: `p${i}`,
      name,
      avatar: '',
      emoji: '💣',
      color: 'red',
      hex: '#ff4d6d',
      character: 'bear',
    }))
    const game = bomberGame.create({
      gameId: '301-bomberman',
      roundId: 'r',
      stage,
      duration: 90,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('301-display'),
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

    // 確認 3D 名牌存在且經過縮放
    for (const p of players) {
      const ch = game.chars.get(p.id)
      expect(ch?.labelBox()).not.toBeNull()
    }

    // 模擬 project2D 回傳中心位置，確認 renderHud 不會再畫出 2D 頭頂名牌
    game.project2D = () => ({ x: 960, y: 540 })
    texts.length = 0
    game.renderHud()

    // 2D 場上中央不該出現任何玩家頭頂名牌
    const centerNameHits = texts.filter((t) => Math.abs(t.x - 960) < 10 && Math.abs(t.y - 540) < 10)
    expect(centerNameHits).toEqual([])

    // 側卡名字不得無「…」硬切且寬度 <= 196px
    const cardTexts = texts.filter((t) => (t.x === 104 || t.x > 1500) && t.s !== '● 存活中' && t.s !== '✖ 已淘汰')
    const nameTexts = cardTexts.filter((t) => !t.s.includes('殺') && !t.s.includes('無特殊') && !t.s.includes('💣') && !t.s.includes('踢') && !t.s.includes('護盾') && t.s.length >= 2)
    expect(nameTexts.length).toBeGreaterThanOrEqual(8)
    for (const t of nameTexts) {
      expect(draw.measureApprox(t.s, t.size)).toBeLessThanOrEqual(196 + 2)
      const full = LONG_NAMES.find((n) => n.startsWith(t.s))
      if (full && t.s !== full) {
        expect(t.s.endsWith('…'), `hard cut: ${t.s}`).toBe(true)
      }
    }

    // 結束單一勝者橫幅：超長名只截名字，保留「獲勝！」
    game.logic.over = true
    game.logic.players.forEach((bp: any, idx: number) => {
      bp.alive = idx === 2
    })
    texts.length = 0
    game.renderHud()
    const banner = texts.find((t) => t.s.includes('獲勝！'))
    expect(banner?.s.startsWith('🏆 ')).toBe(true)
    expect(banner?.s.endsWith(' 獲勝！')).toBe(true)
    const winnerName = banner!.s.slice('🏆 '.length, -' 獲勝！'.length)
    expect(winnerName === LONG_NAMES[2] || winnerName.endsWith('…')).toBe(true)
    expect(draw.measureApprox(banner!.s, banner!.size)).toBeLessThanOrEqual(640 + 2)

    game.destroy()
  })
})
