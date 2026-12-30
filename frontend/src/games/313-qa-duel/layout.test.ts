// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import { cssAt } from '@/sdk/css-cascade.test-util'
import qaGame from './index'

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

describe('313-qa-duel footer layout', () => {
  it('8 人最寬名字於 1920x1080 與 1280x720 單排完整顯示，第 7、8 位不被裁掉且手機窄寬維持水平捲動', () => {
    const stage = document.createElement('div')
    const players = LONG_NAMES.map((name, i) => ({
      id: `p${i}`,
      name,
      avatar: '',
      emoji: '⚡',
      color: 'blue',
      hex: '#38bdf8',
      character: 'bear',
    }))
    const game = qaGame.create({
      gameId: '313-qa-duel',
      roundId: 'r',
      stage,
      duration: 180,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('313-layout'),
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
    players.forEach((p, i) => {
      game.onPlayerInput({
        gameId: '313-qa-duel',
        roundId: 'r',
        playerId: p.id,
        inputType: 'answer',
        inputData: { choiceIndex: 0 },
        timestamp: 1000 + i,
        sequenceNumber: i + 1,
        serverTs: 1000 + i,
        continuous: false,
      })
    })

    const strip = stage.querySelector('.qa-roster-strip')!
    const chips = strip.querySelectorAll('.qa-player-chip')
    expect(chips).toHaveLength(8)
    for (const [i, name] of LONG_NAMES.entries()) {
      expect(chips[i]!.querySelector('.qa-chip-name')?.textContent).toBe(name)
      expect(chips[i]!.querySelector('.qa-chip-score')?.textContent).toMatch(/^\d+$/)
    }

    const css = [...document.head.querySelectorAll('style')].find((s) => s.textContent?.includes('.qa-player-chip'))?.textContent ?? ''

    for (const [w, h] of [[1920, 1080], [1280, 720]] as const) {
      const at = cssAt(css, w, h)
      expect(at('.qa-player-chip', 'min-width'), `${w}x${h} min-width`).toBe('0')
      const chipMaxW = clampPx(at('.qa-player-chip', 'max-width'), w, h)
      expect(chipMaxW * 8 + 6 * 7 + 32, `${w}x${h} strip width=${chipMaxW * 8 + 74}`).toBeLessThanOrEqual(w)
      expect(at('.qa-chip-score', 'flex-shrink'), `${w}x${h} score shrink`).toBe('0')
    }

    const at720 = cssAt(css, 1280, 720)
    expect(at720('.qa-player-chip', 'max-width')).toBe('144px')
    expect(at720('.qa-player-chip .pa-avatar', 'width')).toBe('28px')
    expect(at720('.qa-chip-name', 'display')).toBe('block')
    expect(at720('.qa-chip-name', 'white-space')).toBe('nowrap')
    expect(at720('.qa-chip-name', 'text-overflow')).toBe('ellipsis')

    const mobileAt = cssAt(css, 390, 844)
    expect(mobileAt('.qa-player-chip', 'min-width')).toBe('118px')
    expect(mobileAt('.qa-player-chip', 'flex')).toBe('0 0 auto')

    game.destroy()
  })
})
