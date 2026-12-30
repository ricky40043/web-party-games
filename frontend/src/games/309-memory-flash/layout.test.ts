// @vitest-environment jsdom
import { expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import { cssAt } from '@/sdk/css-cascade.test-util'
import memoryGame from './index'

it('觀察圖依舞台高度縮放，底邊不會被 8 人名單裁掉', () => {
  const stage = document.createElement('div')
  const players = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, name: `玩家${i}`, avatar: '', emoji: '🧠', color: 'red', hex: '#ef4444', character: 'bear' }))
  const game = memoryGame.create({
    gameId: '309-memory-flash', roundId: 'r', stage, duration: 90, players, options: {},
    audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
    random: seededRandom('309-layout'), player: (id: string) => players.find((p) => p.id === id),
    now: () => 1000, gameTime: () => 0, inputTime: () => 1000,
    createCanvas: () => ({ canvas: document.createElement('canvas'), g: null, width: 1920, height: 1080 }),
    setTimeout: () => 0, setInterval: () => 0, after: () => {}, addListener() {}, requestFrame: () => 0, sendToPlayers() {}, end() {},
  } as unknown as GameContext)
  game.initialize()
  game.start()
  game.update(0.05, 1)
  expect(stage.querySelector('[data-mf-obs-frame]')!.classList.contains('mf-observe-scene')).toBe(true)

  const css = [...stage.querySelectorAll('style')].find((s) => s.textContent?.includes('.mf-scene-frame'))?.textContent ?? ''
  for (const [w, h] of [[1920, 1080], [1600, 900], [1366, 768], [1280, 720], [1100, 640], [960, 540]]) {
    const value = cssAt(css, w, h)(['.mf-scene-frame', '.mf-scene-frame.mf-observe-scene'], 'max-width')!
    const tall = /100cqh - (\d+)px/.exec(value)
    const width = Math.min(...[...value.replace(/calc\(.*/, '').matchAll(/([\d.]+)px/g)].map((m) => Number(m[1])), tall ? ((h - Number(tall[1])) * 16) / 9 : Infinity)
    // 頂欄、名單、提示、進度條與間距：實拍 720p 約 265px，矮舞台字級較小約 235px
    expect((width * 9) / 16, `${w}x${h} ${value}`).toBeLessThanOrEqual(h - (h <= 580 ? 235 : 265))
    if (h === 1080) expect(width).toBe(980)
  }
})
