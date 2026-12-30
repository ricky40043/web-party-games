// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { cssAt } from '@/sdk/css-cascade.test-util'
import { measureApprox } from '@/sdk/draw'
import { seededRandom } from '@/sdk/random'
import memoryFlash from './309-memory-flash'
import triviaKing from './310-trivia-king'
import qaDuel from './313-qa-duel'

const CASES = [
  { game: memoryFlash, id: '309-memory-flash', chip: 'mf-player-chip', head: 'mf-player-head', name: 'mf-player-name', body: 'mf-player-body', status: 'mf-player-status', score: 'mf-player-score', widest: '+150 答對' },
  { game: triviaKing, id: '310-trivia-king', chip: 'tk-player-chip', head: 'tk-player-head', name: 'tk-player-name', body: 'tk-player-body', status: 'tk-player-status', score: 'tk-player-score', widest: '✓ 已作答' },
  { game: qaDuel, id: '313-qa-duel', chip: 'qa-player-chip', head: 'qa-chip-head', name: 'qa-chip-name', body: 'qa-chip-meta', status: 'qa-chip-status', score: 'qa-chip-score', widest: '⚡ +150' },
]

describe('底部名單：8 人在 1280×720 時狀態字不壓到分數', () => {
  it.each(CASES)('$id', ({ game: def, id, chip, head, name, body, status, score, widest }) => {
    const stage = document.createElement('div')
    const players = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, name: `剛睡醒的星野愛超級無敵長名字選手${i}`, avatar: '', emoji: '⚡', color: 'blue', hex: '#38bdf8', character: 'bear' }))
    const game = def.create({
      gameId: id, roundId: 'r', stage, duration: 180, players, options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom(id),
      player: (pid: string) => players.find((p) => p.id === pid),
      now: () => 1000, gameTime: () => 0, inputTime: () => 1000,
      createCanvas: () => ({ canvas: document.createElement('canvas'), g: null, width: 1920, height: 1080 }),
      setTimeout: () => 0, setInterval: () => 0, after: () => {}, addListener() {}, requestFrame: () => 0, sendToPlayers() {}, end() {},
    } as unknown as GameContext)
    game.initialize()
    game.start()

    const chips = [...stage.querySelectorAll(`.${chip}`)]
    expect(chips).toHaveLength(8)
    for (const el of chips) {
      expect(el.querySelector(`.${head} .${name}`)?.textContent).toContain('星野愛')
      expect(el.querySelector(`.${score}`)?.textContent).toMatch(/^\d+$/)
    }

    const css = [...document.head.querySelectorAll('style'), ...stage.querySelectorAll('style')].map((s) => s.textContent ?? '').find((s) => s.includes(`.${chip}`)) ?? ''
    const at = cssAt(css, 1280, 720)
    const px = (v?: string) => Number.parseFloat(v ?? 'NaN')
    // 名字獨佔第一行，狀態與分數同在第二行
    expect(at(`.${chip}`, 'display')).toBe('grid')
    expect(at(`.${body}`, 'display')).toBe('contents')
    expect(at(`.${head}`, 'grid-column')).toBe('2 / 4')
    expect(at(`.${score}`, 'grid-row')).toBe('2')
    const cap = at(`.${chip}`, 'max-width') ?? ''
    const [lo, mid, hi] = cap.startsWith('clamp') ? cap.match(/[\d.]+/g)!.map(Number) : [px(cap), 0, px(cap)]
    const width = Math.max(lo, Math.min(hi, (mid * 1280) / 100))
    expect(width * 8 + 42, '單排寬度').toBeLessThanOrEqual(1244)
    const pad = at(`.${chip}`, 'padding')!.split(' ').map(px)
    const gap = px(at(`.${chip}`, 'column-gap'))
    const room = width - 4 - pad[1] - pad[3] - 28 - gap * 2
    const need = measureApprox(widest, px(at(`.${status}`, 'font-size'))) + measureApprox('9999', px(at(`.${score}`, 'font-size')))
    expect(need, `第二行 ${need.toFixed(1)} / ${room.toFixed(1)}`).toBeLessThanOrEqual(room)

    // 1920 寬度足夠，維持原本一列排法
    expect(cssAt(css, 1920, 1080)(`.${chip}`, 'display')).toBe('flex')
    game.destroy()
  })
})
