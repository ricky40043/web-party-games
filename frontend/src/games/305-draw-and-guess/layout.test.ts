// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import { cssAt } from '@/sdk/css-cascade.test-util'
import drawGuessGame from './index'

describe('305-draw-and-guess sidebar layout', () => {
  it('右側猜題動態改整筆顯示不切半、含 720p 緊湊規則，8 人排行完整渲染且雙解析度高度達標', () => {
    const stage = document.createElement('div')
    const players = Array.from({ length: 8 }, (_, i) => ({
      id: `p${i}`,
      name: i === 0 ? '描述者長名字選手' : `玩家_${i}_長名稱`,
      avatar: '',
      emoji: '🎨',
      color: 'blue',
      hex: '#38bdf8',
      character: 'bear',
    }))
    let onClick: (e: unknown) => void = () => {}
    const game = drawGuessGame.create({
      gameId: '305-draw-and-guess',
      roundId: 'r',
      stage,
      duration: 90,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('305-layout'),
      player: (id: string) => players.find((p) => p.id === id),
      now: () => 1000,
      gameTime: () => 0,
      inputTime: () => 1000,
      createCanvas: () => ({ canvas: document.createElement('canvas'), g: null, width: 1920, height: 1080 }),
      setTimeout: () => 0,
      setInterval: () => 0,
      addListener(_el: unknown, type: string, fn: (e: unknown) => void) { if (type === 'click') onClick = fn },
      requestFrame: () => 0,
      sendToPlayers() {},
      end() {},
    } as unknown as GameContext)

    game.initialize()
    game.start()

    for (let i = 1; i <= 7; i++) {
      game.onPlayerInput({
        playerId: `p${i}`,
        inputType: 'guess',
        inputData: { text: `猜測答案_${i}` },
        seq: i,
        clientTime: 1000 + i,
      } as any)
    }
    game.update(0.05, 1)

    const css = document.getElementById('wpg-305-draw-guess-css')?.textContent ?? ''
    expect(css).not.toContain('clamp(130px, 22cqh, 210px)')
    expect(css).toContain('nth-child(n+6)')
    expect(css).toContain('nth-child(n+4)')
    expect(css).toContain('max-height: 1000px')

    expect(stage.querySelectorAll('.dg-rank-row')).toHaveLength(8)

    // 依實際生效的樣式估高；揭曉時上方多一條答案橫幅，仍要放得下
    const px = (v?: string) => Number.parseFloat(v ?? '0')
    const cols = Number(/repeat\((\d)/.exec((stage.querySelector('[data-dg-board-grid]') as HTMLElement).style.gridTemplateColumns)![1])
    for (const [w, h] of [[1920, 1080], [1680, 945], [1536, 864], [1366, 768], [1280, 720]]) {
      const at = cssAt(css, w, h), small = h <= 1000
      const room = h - 118 // 頂欄、底欄、上下留白
      const banner = 2 * px(at('.dg-reveal-banner', 'padding')) + 4 + px(at('.dg-reveal-svg', 'height')) + px(at('.dg-center', 'gap'))
      const tiles = Math.ceil(7 / cols) * (px(at('.dg-canvas', 'max-height')) + 66) + 10
      expect(tiles + banner, `畫布 ${w}x${h}`).toBeLessThanOrEqual(room)
      const card = 2 * px(at('.dg-side .ps-card', 'padding') ?? '12px') + 2 + px(at('.dg-panel-title', 'font-size')) * 1.4 + px(at('.dg-panel-title', 'margin-bottom'))
      const feed = (n: number) => card + n * 29 + (n - 1) * px(at('.dg-feed', 'gap'))
      const rank = card + 8 * (31.2 + 2 * px(at('.dg-rank-row', 'padding'))) + 7 * px(at('.dg-rank-list', 'gap'))
      const spot = px(at('.dg-side .pa-spotlight-hero .pa-spotlight-portrait', 'height')) + (small ? 15 : 98)
      const gaps = 2 * px(at('.dg-side', 'gap'))
      expect(spot + feed(small ? 3 : 5) + rank + gaps, `作畫中 ${w}x${h}`).toBeLessThanOrEqual(room)
      expect(spot + feed(small ? 2 : 5) + rank + gaps + banner, `揭曉 ${w}x${h}`).toBeLessThanOrEqual(room)
    }

    // 揭曉前，大螢幕的文字與屬性都不能出現答案
    const before = stage.innerHTML
    expect(stage.querySelector('.dg-reveal-name')).toBeNull()
    onClick({ target: stage.querySelector('[data-act="reveal"]') })
    game.update(0.05, 1.05)
    const answer = stage.querySelector('.dg-reveal-name')?.textContent ?? ''
    expect(answer.length).toBeGreaterThan(0)
    expect(before).not.toContain(answer)
    expect(stage.querySelector('.dg-revealing')).not.toBeNull()

    game.destroy()
  })
})
