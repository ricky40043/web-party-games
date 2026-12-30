// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import drawGuessGame, { DG_SIDEBAR_BUDGET } from './index'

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
      addListener() {},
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
    expect(css).toContain('max-height: 760px')

    expect(stage.querySelectorAll('.dg-rank-row')).toHaveLength(8)

    const h1080 = DG_SIDEBAR_BUDGET.hd1080
    expect(h1080.spotH + h1080.feedH + h1080.rankH + h1080.gapTotal).toBeLessThan(h1080.availableH)
    const h720 = DG_SIDEBAR_BUDGET.hd720
    expect(h720.spotH + h720.feedH + h720.rankH + h720.gapTotal).toBeLessThan(h720.availableH)

    game.destroy()
  })
})
