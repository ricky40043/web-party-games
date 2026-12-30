// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import { cssAt } from '@/sdk/css-cascade.test-util'
import bombGame from './index'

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

describe('314-time-bomb-topic sidebar layout', () => {
  it('8 人最寬名字啟用 tb-standing-dense，1080p 與 720p 移除限高且 720p 強制單行', () => {
    const stage = document.createElement('div')
    const players = LONG_NAMES.map((name, i) => ({
      id: `p${i}`,
      name,
      avatar: '',
      emoji: '💣',
      color: 'red',
      hex: '#ef4444',
      character: 'bear',
    }))
    const game = bombGame.create({
      gameId: '314-time-bomb-topic',
      roundId: 'r',
      stage,
      duration: 90,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('314-layout'),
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

    const list = stage.querySelector('[data-tb-standing-list]')!
    expect(list.classList.contains('tb-standing-dense')).toBe(true)
    expect(list.querySelectorAll('.tb-standing-card')).toHaveLength(8)

    const css = [...document.head.querySelectorAll('style')].find((s) => s.textContent?.includes('.tb-standing-list'))?.textContent ?? ''
    for (const [w, h, avatarH, overheadH] of [[1920, 1080, 36, 305], [1280, 720, 26, 255]] as const) {
      const at = cssAt(css, w, h)
      const px = (v?: string) => Number.parseFloat(v ?? '0')
      expect(at('.tb-standing-list', 'max-height'), `${w}x${h} max-height`).toBe('none')
      const padV = px(at(['.tb-standing-card', '.tb-standing-dense .tb-standing-card'], 'padding'))
      const gap = px(at(['.tb-standing-list', '.tb-standing-dense'], 'gap'))
      const cardH = padV * 2 + avatarH + 2
      const listH = 8 * cardH + 7 * gap
      expect(listH, `${w}x${h} list=${listH}`).toBeLessThanOrEqual(h - overheadH)

      const chipMaxW = clampPx(at('.tb-roster-chip', 'max-width'), w, h)
      expect(chipMaxW * 8 + 6 * 7, `${w}x${h} footer width`).toBeLessThanOrEqual(w - 28)
    }

    const at720 = cssAt(css, 1280, 720)
    expect(at720(['.tb-standing-card', '.tb-standing-dense .tb-standing-card'], 'padding')).toBe('4px 8px')
    expect(at720(['.tb-standing-list', '.tb-standing-dense'], 'gap')).toBe('3px')
    expect(at720('.tb-standing-dense .pa-avatar', 'width')).toBe('26px')
    expect(at720(['.tb-standing-name', '.tb-standing-dense .tb-standing-name'], 'display')).toBe('block')
    expect(at720(['.tb-standing-name', '.tb-standing-dense .tb-standing-name'], 'white-space')).toBe('nowrap')
    expect(at720('.tb-roster-score', 'flex-shrink')).toBe('0')

    game.destroy()
  })
})
