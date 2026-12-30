// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import { cssAt } from '@/sdk/css-cascade.test-util'
import bingoGame from './index'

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
    expect(css).toContain('max-height: 900px')

    // 依實際生效的樣式估高：標題與領先者卡 90、結算橫幅，加上 8 列（名字、副標 15、進度條 7、3px 邊框）
    for (const [w, h] of [[1920, 1080], [1280, 720]]) {
      const at = cssAt(css, w, h), px = (v?: string) => Number.parseFloat(v ?? '0')
      const oneLine = at('.pb-rank-dense .pb-rank-name', 'white-space') === 'nowrap'
      const row = (oneLine ? 16 : 34) + 25 + px(at(['.pb-rank-row', '.pb-rank-dense .pb-rank-row'], 'gap')) + 2 * px(at('.pb-rank-dense .pb-rank-row', 'padding'))
      const list = 8 * row + 7 * px(at(['.pb-rank-list', '.pb-rank-dense'], 'gap'))
      const banner = 2 * px(at('.pb-banner', 'padding')) + 42
      expect(at('.pb-rank-list', 'max-height')).toBe('none')
      expect(list + 90 + 2 * px(at('.pb-rank-card', 'padding')) + banner, `${w}x${h}`).toBeLessThanOrEqual(h - 137)
    }
    expect(list.querySelectorAll('.pb-rank-name')).toHaveLength(8)

    game.destroy()
  })
})
