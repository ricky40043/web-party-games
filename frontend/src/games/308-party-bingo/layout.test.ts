// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import bingoGame, { PB_SIDEBAR_BUDGET } from './index'

describe('308-party-bingo sidebar layout', () => {
  it('8 人局改用緊湊橫向領先卡與 pb-rank-dense，移除 440px 鎖高並完整顯示 8 位玩家', () => {
    const stage = document.createElement('div')
    const players = Array.from({ length: 8 }, (_, i) => ({
      id: `p${i}`,
      name: `賓果選手_${i}`,
      avatar: '',
      emoji: '🎱',
      color: 'blue',
      hex: '#38bdf8',
      character: 'bear',
    }))
    const game = bingoGame.create({
      gameId: '308-party-bingo',
      roundId: 'r',
      stage,
      duration: 90,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('308-layout'),
      player: (id: string) => players.find((p) => p.id === id),
      now: () => 1000,
      gameTime: () => 0,
      inputTime: () => 1000,
      createCanvas: () => ({ canvas: document.createElement('canvas'), g: null, width: 1920, height: 1080 }),
      setTimeout: () => 0,
      setInterval: () => 0,
      addListener() {},
      requestFrame: () => 0,
      sendToPlayers() {},
      end() {},
    } as unknown as GameContext)

    game.initialize()
    game.start()
    game.update(0.05, 1)

    expect(stage.querySelector('.pa-spotlight-row')).not.toBeNull()
    const list = stage.querySelector('.pb-rank-list')!
    expect(list.classList.contains('pb-rank-dense')).toBe(true)
    expect(list.querySelectorAll('.pb-rank-row')).toHaveLength(8)

    const css = [...document.head.querySelectorAll('style'), ...stage.querySelectorAll('style')]
      .find((s) => s.textContent?.includes('.pb-rank-list'))?.textContent ?? ''
    expect(css).toContain('.pb-rank-list')
    expect(css).not.toContain('clamp(230px, 44cqh, 440px)')
    expect(css).toContain('max-height: 760px')

    for (const b of [PB_SIDEBAR_BUDGET.hd1080, PB_SIDEBAR_BUDGET.hd720]) {
      expect(b.rows * b.rowH + (b.rows - 1) * b.gap).toBeLessThanOrEqual(b.availableH)
    }

    game.destroy()
  })
})
