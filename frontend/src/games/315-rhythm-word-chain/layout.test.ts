// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import { cssAt } from '@/sdk/css-cascade.test-util'
import rhythmGame from './index'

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

describe('315-rhythm-word-chain sidebar layout', () => {
  it('8 人最寬名字啟用 rc-standing-dense，1080p 與 720p 移除限高且緊湊規則真正生效', () => {
    const stage = document.createElement('div')
    const players = LONG_NAMES.map((name, i) => ({
      id: `p${i}`,
      name,
      avatar: '',
      emoji: '🥁',
      color: 'orange',
      hex: '#f97316',
      character: 'bear',
    }))
    const game = rhythmGame.create({
      gameId: '315-rhythm-word-chain',
      roundId: 'r',
      stage,
      duration: 90,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('315-layout'),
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
      sendToPlayers() {},
      end() {},
    } as unknown as GameContext)

    game.initialize()
    game.start()
    game.update(0.05, 1)

    const list = stage.querySelector('[data-rc-standing-list]')!
    expect(list.classList.contains('rc-standing-dense')).toBe(true)
    expect(list.querySelectorAll('.rc-standing-card')).toHaveLength(8)

    const css = [...document.head.querySelectorAll('style')].find((s) => s.textContent?.includes('.rc-standing-list'))?.textContent ?? ''
    for (const [w, h, avatarH, overheadH] of [[1920, 1080, 36, 290], [1280, 720, 26, 240]] as const) {
      const at = cssAt(css, w, h)
      const px = (v?: string) => Number.parseFloat(v ?? '0')
      expect(at('.rc-standing-list', 'max-height'), `${w}x${h} max-height`).toBe('none')
      const padV = px(at(['.rc-standing-card', '.rc-standing-dense .rc-standing-card'], 'padding'))
      const gap = px(at(['.rc-standing-list', '.rc-standing-dense'], 'gap'))
      const cardH = padV * 2 + avatarH + 2
      const listH = 8 * cardH + 7 * gap
      expect(listH, `${w}x${h} list=${listH}`).toBeLessThanOrEqual(h - overheadH)

      const chipMaxW = clampPx(at('.rc-roster-chip', 'max-width'), w, h)
      expect(chipMaxW * 8 + 6 * 7, `${w}x${h} footer width`).toBeLessThanOrEqual(w - 28)
    }

    const at720 = cssAt(css, 1280, 720)
    expect(at720(['.rc-standing-card', '.rc-standing-dense .rc-standing-card'], 'padding')).toBe('4px 8px')
    expect(at720(['.rc-standing-list', '.rc-standing-dense'], 'gap')).toBe('3px')
    expect(at720('.rc-standing-dense .pa-avatar', 'width')).toBe('26px')
    expect(at720('.rc-standing-dense .rc-standing-name', 'white-space')).toBe('nowrap')
    expect(at720('.rc-roster-score', 'flex-shrink')).toBe('0')

    game.destroy()
  })
})
