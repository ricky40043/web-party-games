// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import { cssAt } from '@/sdk/css-cascade.test-util'
import bopomofoGame from './index'

describe('316-bopomofo-blitz sidebar layout', () => {
  it('8 人局啟用 bp-standing-dense 並移除 290px 限高，1080p 與 720p 完整顯示 8 張玩家卡', () => {
    const stage = document.createElement('div')
    const players = Array.from({ length: 8 }, (_, i) => ({
      id: `p${i}`,
      name: `注音選手_${i}`,
      avatar: '',
      emoji: '🔤',
      color: 'blue',
      hex: '#38bdf8',
      character: 'bear',
    }))
    const game = bopomofoGame.create({
      gameId: '316-bopomofo-blitz',
      roundId: 'r',
      stage,
      duration: 90,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('316-layout'),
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

    const list = stage.querySelector('[data-bp-standing-list]')!
    expect(list.classList.contains('bp-standing-dense')).toBe(true)
    expect(list.querySelectorAll('[data-player-card]')).toHaveLength(8)

    const css = [...document.head.querySelectorAll('style')].find((s) => s.textContent?.includes('.bp-standing-list'))?.textContent ?? ''
    expect(css).toContain('.bp-standing-list')
    expect(css).not.toContain('max-height: 290px')
    expect(css).toContain('max-height: 860px')

    // 依實際生效的樣式估高：標題 + 8 張卡片（名字 20、副標、內距、2px 邊框）+ 提示兩行
    for (const [w, h, sub] of [[1920, 1080, 15], [1280, 720, 12]]) {
      const at = cssAt(css, w, h), px = (v?: string) => Number.parseFloat(v ?? '0')
      const rows = ['.bp-standing-list', '.bp-standing-dense']
      expect(at('.bp-standing-list', 'max-height')).toBe('none')
      const card = 21 + sub + 4 + 2 * px(at('.bp-standing-dense .bp-player-card-dense', 'padding'))
      const list = 8 * card + 7 * px(at(rows, 'gap'))
      expect(list + 160, `${w}x${h}`).toBeLessThanOrEqual(h - 142) // 頂欄、底欄、上下留白
    }

    // 底部名單：8 人單排放得下（左右留白 36、7 個 6px 間隔），只截名字、分數完整
    for (const [w, h] of [[1920, 1080], [1280, 720]]) {
      const at = cssAt(css, w, h)
      const [lo, mid, hi] = (at('.bp-roster-chip', 'max-width') ?? '').match(/[\d.]+/g)?.map(Number) ?? [NaN, NaN, NaN]
      expect(Math.max(lo, Math.min(hi, (mid * w) / 100)) * 8 + 42, `${w}x${h} 名單寬度`).toBeLessThanOrEqual(w - 36)
      expect(at('.bp-roster-chip', 'min-width')).toBe('0')
      expect(at('.bp-roster-name', 'text-overflow')).toBe('ellipsis')
      expect(at('.bp-roster-score', 'flex-shrink')).toBe('0')
    }
    expect(stage.querySelectorAll('.bp-roster-chip .bp-roster-name')).toHaveLength(8)
    expect(stage.querySelectorAll('.bp-roster-chip .bp-roster-score')).toHaveLength(8)

    game.destroy()
  })
})
