// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { draw, type GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import castleGame from './index'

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

describe('105-castle-crash display', () => {
  it('8 人最寬名字＋高分 9999 時頂部計分牌不再硬切剩 2 字、避開中央計時條與齒輪，分數與頭頂座號完整', () => {
    const texts: { s: string; x: number; y: number; size: number }[] = []
    const cards: { x: number; y: number; w: number; h: number }[] = []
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
      roundRect(...a: number[]) {
        if (a.length >= 4 && a[1] === 18 && a[3] === 56) cards.push({ x: a[0], y: a[1], w: a[2], h: a[3] })
      },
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
      emoji: '⚔️',
      color: 'blue',
      hex: '#38bdf8',
      character: 'bear',
    }))
    const game = castleGame.create({
      gameId: '105-castle-crash',
      roundId: 'r',
      stage,
      duration: 90,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('105-display'),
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
      game.logic.players.get(p.id)!.score = 9999
    })

    texts.length = 0
    cards.length = 0
    game.renderHud(g, 5)

    // 8 張頂部卡片不可壓進中央 timerBar [660, 1260]（外框再多 1～2px） 或右上齒輪 [1845, 1910]
    expect(cards).toHaveLength(8)
    for (const c of cards) {
      const hitTimer = c.x < 1265 && c.x + c.w > 660
      const hitGear = c.x + c.w > 1845
      expect(hitTimer, `card overlap timer: ${c.x}..${c.x + c.w}`).toBe(false)
      expect(hitGear, `card overlap gear: ${c.x}..${c.x + c.w}`).toBe(false)
    }

    // 8 位玩家分數完整顯示為「9999 分」，名字絕不無「…」硬切剩 2 字
    const scoreHits = texts.filter((t) => t.s === '9999 分')
    expect(scoreHits).toHaveLength(8)
    const nameHits = texts.filter((t) => t.y === 33)
    expect(nameHits).toHaveLength(8)
    nameHits.forEach((t, i) => {
      const full = LONG_NAMES[i]!
      if (t.s !== full) expect(t.s.endsWith('…'), `hard cut: ${t.s}`).toBe(true)
      expect([...t.s.replace('…', '')].length).toBeGreaterThanOrEqual(3)
      expect(draw.measureApprox(t.s, t.size)).toBeLessThanOrEqual(84 + 2)
    })

    // 頭頂標籤保留座號、不無「…」硬切
    game.scene = {
      engine: { renderer: {} },
      projectLogic: (x: number, y: number) => ({ x, y }),
    }
    texts.length = 0
    game.drawTags(g)
    expect(texts).toHaveLength(8)
    texts.forEach((t, i) => {
      expect(t.s.startsWith(`${i + 1} `)).toBe(true)
      const rest = t.s.slice(`${i + 1} `.length)
      if (rest !== LONG_NAMES[i]) expect(rest.endsWith('…'), `tag hard cut: ${t.s}`).toBe(true)
    })

    game.scene = null
    game.destroy()
  })
})
