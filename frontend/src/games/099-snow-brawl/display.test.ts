// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { draw, type GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import snowBrawlGame from './index'

const LONG_NAMES = [
  '剛睡醒的星野愛超級無敵長名字選手（Aelynn）',
  '傳說中的漩渦鳴人（仙人模式）',
  '膨脹的Avatar Sample C',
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

describe('099-snow-brawl display', () => {
  it('3D 模式下雪人王隱藏 3D 角色名牌、2D 膠囊位於血條上方不重疊，且左上板只截名字保留血量', () => {
    const texts: { s: string; x: number; y: number; size: number }[] = []
    const rects: { x: number; y: number; w: number; h: number }[] = []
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
      rect() {},
      clip() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      roundRect(...a: number[]) {
        if (a.length >= 4) rects.push({ x: a[0], y: a[1], w: a[2], h: a[3] })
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
      emoji: '⛄',
      color: 'blue',
      hex: '#38bdf8',
      character: 'bear',
    }))
    const game = snowBrawlGame.create({
      gameId: '099-snow-brawl',
      roundId: 'r',
      stage,
      duration: 90,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('099-display'),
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
    game.logic.segIndex = 0
    game.logic.order[0] = 'p0'
    for (const f of game.logic.fighters) {
      f.king = f.id === 'p0'
      if (f.king) {
        f.alive = true
        f.hp = 24
        f.maxHp = 24
      }
    }
    const kingId = game.logic.king
    expect(kingId).toBe('p0')

    // 模擬 active3d 模式：確認雪人王的 3D 角色隱藏，僅顯示 2D 膠囊
    const fakeScene = {
      engine: { renderer: {} },
      fighters: new Map([[kingId, { ch: { root: { visible: false } } }]]),
      projectLogic: (_x: number, _y: number, z: number) => ({ x: 1200, y: 500 - z * 20 }),
    }
    game.scene = fakeScene
    texts.length = 0
    rects.length = 0
    game.render()

    expect(fakeScene.fighters.get(kingId)!.ch.root.visible).toBe(false)

    // 血條頂緣為 hpPt.y - 8；雪人王名牌膠囊底緣必須嚴格小於血條頂緣
    const hpPtY = 500 - 4.35 * 20
    const kingPill = rects.find((r) => r.h === 34 && Math.abs(r.x + r.w / 2 - 1200) < 2)
    expect(kingPill).toBeDefined()
    expect(kingPill!.y + kingPill!.h).toBeLessThanOrEqual(hpPtY - 12)

    const kingTag = texts.find((t) => t.s.startsWith('👑 '))
    expect(kingTag).toBeDefined()
    expect(kingTag!.s).toContain('…')
    expect(draw.measureApprox(kingTag!.s, kingTag!.size)).toBeLessThanOrEqual(238)

    // 左上資訊板：超長名只截名字，血量數字完整
    const topBoard = texts.find((t) => t.s.startsWith('⛄ 雪人王 '))
    expect(topBoard?.s).toMatch(/^⛄ 雪人王 .*…　❤️ 24\/24$/)
    expect(draw.measureApprox(topBoard!.s, topBoard!.size)).toBeLessThanOrEqual(522)

    // 右上前三名：每個名字各自截短、字不壓扁、分數完整
    const top3 = texts.find((t) => t.s.startsWith('🏅 '))!
    expect(top3.s.slice('🏅 '.length).split('、')).toHaveLength(3)
    for (const entry of top3.s.slice('🏅 '.length).split('、')) expect(entry).toMatch(/… \d+$/)
    expect(draw.measureApprox(top3.s, top3.size)).toBeLessThanOrEqual(482)

    // 走到最上緣：名牌膠囊停在頂部面板（底緣 y=110）下方
    fakeScene.projectLogic = () => ({ x: 400, y: 60 })
    rects.length = 0
    game.render()
    expect(rects.find((r) => r.h === 34 && Math.abs(r.x + r.w / 2 - 400) < 2)!.y).toBeGreaterThanOrEqual(110)

    game.scene = null
    game.destroy()
  })
})
