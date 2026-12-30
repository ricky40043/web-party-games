// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import { cssAt } from '@/sdk/css-cascade.test-util'
import beautyGame from './index'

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

describe('306-todays-beauty layout', () => {
  it('8 人最寬名字評審頁於 1920x1080 與 1280x720（無 focus／有 focus）完整顯示兩列照片作者且底部單列不裁切', () => {
    const stage = document.createElement('div')
    const players = LONG_NAMES.map((name, i) => ({
      id: `p${i}`,
      name,
      avatar: '',
      emoji: '📸',
      color: 'pink',
      hex: '#ec4899',
      character: 'bear',
    }))
    let qid = 1
    const game = beautyGame.create({
      gameId: '306-todays-beauty',
      roundId: 'r',
      stage,
      duration: 180,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('306-layout'),
      player: (id: string) => players.find((p) => p.id === id),
      now: () => 1000,
      gameTime: () => 0,
      inputTime: () => 1000,
      createCanvas: () => ({ canvas: document.createElement('canvas'), g: null, width: 1920, height: 1080 }),
      setTimeout: () => 0,
      setInterval: () => 0,
      after: () => {},
      addListener(target: EventTarget, event: string, handler: EventListenerOrEventListenerObject) {
        target.addEventListener(event, handler)
      },
      requestFrame: () => 0,
      sendToPlayers(msg: unknown) {
        const view = (msg as { beautyView?: { questionId?: number } })?.beautyView
        if (typeof view?.questionId === 'number') qid = view.questionId
      },
      end() {},
    } as unknown as GameContext)

    game.initialize()
    game.start()
    for (let i = 0; i < 8; i++) {
      game.onPlayerInput({
        gameId: '306-todays-beauty',
        roundId: 'r',
        playerId: `p${i}`,
        inputType: 'photo_submit',
        inputData: { questionId: qid, photoId: `ph${i}`, url: `/api/photos/ph${i}` },
        timestamp: 1000 + i,
        sequenceNumber: i + 1,
        serverTs: 1000 + i,
        continuous: false,
      })
    }
    const judgeBtn = stage.querySelector('[data-act="judge"]') as HTMLButtonElement
    judgeBtn.click()

    const grid = stage.querySelector('[data-bty-judge-grid]')!
    expect(grid.classList.contains('bty-judge-grid-dense')).toBe(true)
    expect(grid.querySelectorAll('.bty-photo-card')).toHaveLength(8)
    for (const [i, name] of LONG_NAMES.entries()) {
      expect(grid.textContent).toContain(name)
      const chip = stage.querySelectorAll('.bty-roster-chip')[i]!
      expect(chip.querySelector('.bty-chip-name')?.textContent).toBe(name)
      expect(chip.querySelector('.bty-chip-status')?.textContent).toBe('已投稿')
    }

    // 點擊第 1 張啟動評選焦點（bty-has-focus）
    ;(grid.querySelector('[data-pick="p0"]') as HTMLElement).click()
    const judgingWrap = stage.querySelector('[data-bty-judging]')!
    expect(judgingWrap.classList.contains('bty-has-focus')).toBe(true)

    const css = [...document.head.querySelectorAll('style')].find((s) => s.textContent?.includes('.bty-judge-grid'))?.textContent ?? ''

    for (const [w, h, hasFocus] of [
      [1920, 1080, false],
      [1920, 1080, true],
      [1280, 720, false],
      [1280, 720, true],
    ] as const) {
      const at = cssAt(css, w, h)
      expect(at(['.bty-judge-grid', '.bty-judge-grid-dense'], 'grid-template-columns'), `${w}x${h} cols`).toBe('repeat(4, minmax(0, 1fr))')
      const imgH = Number.parseFloat((hasFocus ? at(['.bty-photo-img', '.bty-has-focus .bty-photo-img'], 'height') : at('.bty-photo-img', 'height')) ?? '0')
      const pad = Number.parseFloat(at('.bty-photo-card', 'padding') ?? '0')
      const gap = Number.parseFloat(at('.bty-photo-card', 'gap') ?? '0')
      const toolH = Number.parseFloat(at('.bty-photo-toolbar', 'min-height') ?? '0')
      const rowGap = Number.parseFloat(at('.bty-judge-grid', 'gap') ?? '0')
      const authorH = h <= 760 ? 28 : 44
      const cardH = pad * 2 + 6 + toolH + imgH + authorH + gap * 2
      const twoRowsH = cardH * 2 + rowGap
      const headerAndFooter = h <= 760 ? 48 + 56 + 16 : 64 + 62 + 24
      const titleAndHint = (h <= 760 ? 64 : 104) + (hasFocus ? (h <= 760 ? 64 : 88) : 0)
      const availH = h - headerAndFooter - titleAndHint
      expect(twoRowsH, `${w}x${h} focus=${hasFocus}: ${twoRowsH} <= ${availH}`).toBeLessThanOrEqual(availH)

      const chipMaxW = clampPx(at('.bty-roster-chip', 'max-width'), w, h)
      expect(chipMaxW * 8 + 6 * 7, `${w}x${h} footer width`).toBeLessThanOrEqual(w - 28)
    }

    expect(cssAt(css, 1280, 720)('.bty-photo-name', 'white-space')).toBe('nowrap')
    expect(cssAt(css, 1280, 720)('.bty-photo-name', 'text-overflow')).toBe('ellipsis')

    game.destroy()
  })
})
