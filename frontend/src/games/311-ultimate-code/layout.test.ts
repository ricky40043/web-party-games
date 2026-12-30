// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { cssAt } from '@/sdk/css-cascade.test-util'
import codeGame from './index'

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

function clampPx(expr: string | undefined, w: number, h: number): number {
  if (!expr) return 0
  const m = /clamp\(\s*([\d.]+)px\s*,\s*([\d.]+)(cqw|cqh)\s*,\s*([\d.]+)px\s*\)/.exec(expr)
  if (m) {
    const lo = Number(m[1])
    const mid = Number(m[2]) * (m[3] === 'cqw' ? w / 100 : h / 100)
    const hi = Number(m[4])
    return Math.max(lo, Math.min(hi, mid))
  }
  return Number.parseFloat(expr) || 0
}

function parseMinMaxPx(gridCols: string | undefined): number {
  const m = /minmax\(\s*([\d.]+)px\s*,\s*1fr\s*\)/.exec(gridCols ?? '')
  return m ? Number(m[1]) : 0
}

describe('311-ultimate-code footer & boom layout', () => {
  it('8 人最寬名字於 1920x1080 與 1280x720 單排 8 欄顯示且爆雷揭曉框不被底部名單遮擋', () => {
    const stage = document.createElement('div')
    const players = LONG_NAMES.map((name, i) => ({
      id: `p${i}`,
      name,
      avatar: '',
      emoji: '💣',
      color: 'orange',
      hex: '#fb923c',
      character: 'bear',
    }))
    let currentPlayerId = ''
    const game = codeGame.create({
      gameId: '311-ultimate-code',
      roundId: 'r',
      stage,
      duration: 180,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: () => 0,
      player: (id: string) => players.find((p) => p.id === id),
      now: () => 1000,
      gameTime: () => 0,
      inputTime: () => 1000,
      createCanvas: () => ({ canvas: document.createElement('canvas'), g: null, width: 1920, height: 1080 }),
      setTimeout: () => 0,
      setInterval: () => 0,
      after: () => {},
      addListener() {},
      requestFrame: () => 0,
      sendToPlayers(msg: unknown) {
        const view = (msg as { ultimateCodeView?: { currentPlayerId?: string } })?.ultimateCodeView
        if (view?.currentPlayerId) currentPlayerId = view.currentPlayerId
      },
      end() {},
    } as unknown as GameContext)

    game.initialize()
    game.start()
    expect(currentPlayerId).toBeTruthy()
    const victimName = players.find((p) => p.id === currentPlayerId)!.name

    game.onPlayerInput({
      gameId: '311-ultimate-code',
      roundId: 'r',
      playerId: currentPlayerId,
      inputType: 'guess',
      inputData: { value: 2 },
      timestamp: 1001,
      sequenceNumber: 1,
      serverTs: 1001,
      continuous: false,
    })

    const boomHead = stage.querySelector('.uc-boom-head')
    const boomBody = stage.querySelector('.uc-boom-body')
    const boomSub = stage.querySelector('.uc-boom-sub')
    expect(boomHead?.textContent).toContain('BOOM!! 終極密碼是')
    expect(boomHead?.textContent).toContain('2')
    expect(boomBody?.textContent).toContain(victimName)
    expect(boomBody?.textContent).toContain('其餘全員 +100 分')
    expect(boomSub?.textContent?.trim().length).toBeGreaterThan(0)
    expect(stage.querySelectorAll('.uc-roster-strip .uc-roster-card')).toHaveLength(8)

    const css = [...document.head.querySelectorAll('style')].find((s) => s.textContent?.includes('.uc-roster-strip'))?.textContent ?? ''

    for (const [w, h] of [[1920, 1080], [1280, 720]] as const) {
      const at = cssAt(css, w, h)
      const px = (v?: string) => clampPx(v, w, h)
      const colMin = parseMinMaxPx(at('.uc-roster-strip', 'grid-template-columns'))
      const stripGap = px(at('.uc-roster-strip', 'gap'))
      expect(colMin, `${w}x${h} minmax`).toBeGreaterThan(0)
      expect(colMin * 8 + stripGap * 7, `${w}x${h} 8-col width=${colMin * 8 + stripGap * 7}`).toBeLessThanOrEqual(w - 28)

      // 估算爆雷揭曉頁垂直總高度（header + main padding + arenaCard + 單排 footer）
      const headerPadV = px(at('.uc-stage-root .ps-header', 'padding'))
      const headerH = headerPadV * 2 + 40
      const mainPadV = px(at('.uc-stage-root .ps-main', 'padding-top')) || 10
      const footerPadV = px(at('.uc-stage-root .ps-footer', 'padding')) || 8
      const cardPadV = px(at('.uc-roster-card', 'padding'))
      const avatarH = px(at('.uc-roster-card .pa-avatar', 'width'))
      const footerH = footerPadV * 2 + 6 + cardPadV * 2 + avatarH + 3

      const arenaPadV = px(at('.uc-arena-card', 'padding'))
      const arenaGap = px(at('.uc-arena-card', 'gap'))
      const bombH = px(at('.uc-bomb-wrap', 'height'))
      const tensionH = px(at(['.uc-tension-label', '.uc-tension-label, .uc-bound-label'], 'font-size')) * 1.4
      const boundH = px(at(['.uc-bound-label', '.uc-tension-label, .uc-bound-label'], 'font-size')) * 1.4
      const rangeNumH = clampPx(at('.uc-range-num', 'font-size'), w, h)
      const rulerTrackH = px(at('.uc-ruler-track', 'height'))
      const rulerGap = px(at('.uc-ruler-wrap', 'gap'))
      const ticksH = px(at('.uc-ruler-ticks', 'font-size')) * 1.4
      const rulerH = rulerTrackH + rulerGap + ticksH

      const statusPadV = px(at('.uc-status-bar', 'padding'))
      const statusGap = px(at('.uc-status-bar', 'gap'))
      const boomHeadH = px(at('.uc-boom-code', 'font-size')) * 1.25
      // 保留長名在窄寬折成兩行的高度餘裕
      const boomBodyH = px(at('.uc-boom-body', 'font-size')) * 1.35 * 2
      const boomSubH = px(at('.uc-boom-sub', 'font-size')) * 1.35
      const statusH = statusPadV * 2 + 3 + boomHeadH + boomBodyH + boomSubH + statusGap * 2

      const arenaH = arenaPadV * 2 + 2 + (bombH + 2 + tensionH) + (boundH + rangeNumH) + rulerH + statusH + arenaGap * 3
      const totalH = headerH + mainPadV * 2 + arenaH + footerH
      expect(Number.isFinite(totalH), `${w}x${h} totalH must be finite: ${totalH}`).toBe(true)
      expect(totalH, `${w}x${h} totalH=${totalH.toFixed(1)} vs h-40=${h - 40}`).toBeLessThanOrEqual(h - 40)
    }

    const at720 = cssAt(css, 1280, 720)
    expect(at720('.uc-roster-strip', 'gap')).toBe('6px')
    expect(at720('.uc-roster-strip', 'grid-template-columns')).toBe('repeat(auto-fit, minmax(132px, 1fr))')
    expect(at720('.uc-roster-card .pa-avatar', 'width')).toBe('30px')
    expect(at720('.uc-roster-name', 'display')).toBe('block')
    expect(at720('.uc-roster-name', 'white-space')).toBe('nowrap')
    expect(at720('.uc-bomb-wrap', 'height')).toBe('92px')
    expect(at720('.uc-arena-card', 'gap')).toBe('8px')

    const mobileAt = cssAt(css, 390, 844)
    expect(mobileAt('.uc-roster-strip', 'display')).toBe('flex')
    expect(mobileAt('.uc-roster-strip', 'flex-wrap')).toBe('nowrap')
    expect(mobileAt('.uc-roster-strip', 'overflow-x')).toBe('auto')

    game.destroy()
  })
})
