// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { draw, type GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import relayGame from './index'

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

describe('112-mountain-relay display', () => {
  it('8 人 2 隊各 4 棒：已通過交棒線不顯示、未過交棒標籤不壓底部棒次列，頂部狀態條只截名字保留棒次與地形', () => {
    const texts: { s: string; x: number; y: number; size: number }[] = []
    let px = 20
    const g = {
      canvas: { dataset: {} },
      set font(v: string) {
        const m = /(\d+(?:\.\d+)?)px/.exec(v)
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
      rect() {},
      clip() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      translate() {},
      roundRect() {},
      fill() {},
      stroke() {},
      fillRect() {},
      createLinearGradient: () => ({ addColorStop() {} }),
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
      emoji: '🏔️',
      color: i < 4 ? 'red' : 'blue',
      hex: i < 4 ? '#ff4d6d' : '#38bdf8',
      character: 'bear',
    }))
    const game = relayGame.create({
      gameId: '112-mountain-relay',
      roundId: 'r',
      stage,
      duration: 90,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('112-display'),
      player: (id: string) => players.find((p) => p.id === id),
      now: () => 1000,
      gameTime: () => 10,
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

    // 情境 A：第 1 隊已進入第 3 棒（leg = 2），模擬交棒線 1/2 在腳下、交棒線 3 接近底部
    const run = game.logic.runs[0]
    run.leg = 2
    run.d = run.legLen * 2 + 1
    // 2D fallback 檢驗
    game.scene = null
    texts.length = 0
    game.drawLane(run, 0, 0, 900)
    const relayLabels2D = texts.filter((t) => t.s.startsWith('🔁 交棒 →'))
    // leg 1 & 2 必須被過濾掉
    const passedTargetNames = [run.team.members[1], run.team.members[2]].map((id) => players.find((p) => p.id === id)?.name)
    for (const lbl of relayLabels2D) {
      expect(lbl.y + lbl.size / 2, `2D 交棒標籤壓到底部棒次列: y=${lbl.y}`).toBeLessThan(954)
      expect(passedTargetNames.every((n) => !n || !lbl.s.includes(n))).toBe(true)
    }

    // 頂部狀態條保留「第 3/4 棒」與地形名，且寬度 <= barW - 180 (680px)
    const statusText = texts.find((t) => t.s.startsWith('第 3/4 棒 '))
    expect(statusText, '缺少完整棒次狀態條').toBeTruthy()
    expect(statusText!.s).toMatch(/^第 3\/4 棒 .+．.+$/)
    expect(draw.measureApprox(statusText!.s, statusText!.size)).toBeLessThanOrEqual(680 + 1)

    // 情境 B：3D 投影落在底部 935 或頂部 150 時必須被隱藏，安全區內才繪製且不超 214px
    const signHeights: number[] = []
    game.scene = {
      engine: { renderer: {} },
      projectLogic: (_lane: number, _cx: number, y: number, h?: number) => {
        if (h) signHeights.push(h)
        return { x: 450, y: y > 800 ? 935 : 420 }
      },
    }
    run.leg = 1
    run.d = run.legLen * 2 - 18
    texts.length = 0
    game.drawLane(run, 0, 0, 900)
    // 跑者名牌中心在 2.75 × 1.42 高，牌子要再高 0.8 以上才不會壓住名字
    expect(Math.min(...signHeights)).toBeGreaterThan(2.75 * 1.42 + 0.8)
    for (const lbl of texts.filter((t) => t.s.startsWith('🔁 交棒 →'))) {
      expect(lbl.y + 20, `3D 交棒標籤底緣壓到底部棒次列: y=${lbl.y}`).toBeLessThan(954)
      expect(lbl.y - 20, `3D 交棒標籤壓到頂部狀態條: y=${lbl.y}`).toBeGreaterThanOrEqual(190)
      expect(draw.measureApprox(lbl.s, lbl.size)).toBeLessThanOrEqual(214 + 1)
    }
  })
})
