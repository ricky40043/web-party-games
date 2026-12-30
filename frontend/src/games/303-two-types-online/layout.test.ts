// @vitest-environment jsdom
import { expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { cssAt } from '@/sdk/css-cascade.test-util'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { seededRandom } from '@/sdk/random'
import twoTypes from './index'
import questions from './questions.json'

const LONG_NAMES = ['剛睡醒的星野愛超級無敵長名字選手（Aelynn）', '會發電的超長名字玩家特別限定版', '膨脹的Avatar Sample C', '香噴噴的長名字魔法使', '發光的Victoria Rubin', '軟綿綿的Yuduki', '興奮的長名字忍者（仙人模式）', '香噴噴的Perseus']

it('8 人長名字揭曉時，兩行選項與得分說明都不會被底部名單蓋住', () => {
  ensurePartyStageStyles()
  const stage = document.createElement('div')
  const players = LONG_NAMES.map((name, i) => ({ id: `p${i}`, name, avatar: '', emoji: '⭐', color: 'red', hex: '#ef4444', character: 'bear' }))
  const game = twoTypes.create({
    gameId: '303-two-types-online', roundId: 'r', stage, duration: 420, players, options: {},
    audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
    random: seededRandom('303-layout'), player: (id: string) => players.find((p) => p.id === id),
    now: () => 1000, gameTime: () => 0, inputTime: () => 1000,
    createCanvas: () => ({ canvas: document.createElement('canvas'), g: null, width: 1920, height: 1080 }),
    setTimeout: () => 0, setInterval: () => 0, after: () => {}, addListener() {}, requestFrame: () => 0, sendToPlayers() {}, end() {},
  } as unknown as GameContext)
  game.initialize()
  game.start()
  const cards = [...stage.querySelectorAll('.tt-roster-card')]
  expect(cards).toHaveLength(8)
  expect(cards.map((c) => c.querySelector('.tt-roster-name')!.textContent!.replace('👑 ', '')).sort()).toEqual([...LONG_NAMES].sort())
  for (const card of cards) expect(card.querySelector('.tt-roster-score')).toBeTruthy()

  const css = [...document.querySelectorAll('style'), ...stage.querySelectorAll('style')].map((s) => s.textContent).join('\n')
  const longest = Math.max(...JSON.stringify(questions).match(/"option[AB]":"[^"]+"/g)!.map((s) => [...s].length - '"optionA":""'.length))

  for (const [w, h] of [[1920, 1080], [1600, 900], [1366, 768], [1280, 720], [1180, 680]]) {
    const at = cssAt(css, w, h)
    const size = (selectors: string | string[], prop: string) => {
      const v = at(selectors, prop) ?? ''
      const c = /clamp\(([\d.]+)px,\s*([\d.]+)cqw,\s*([\d.]+)px\)/.exec(v)
      return c ? Math.max(Number(c[1]), Math.min(Number(c[3]), (Number(c[2]) * w) / 100)) : Number.parseFloat(v)
    }
    // 名單：欄數由樣式決定；一張卡是兩行名字＋一行狀態，或頭像左、文字右
    const strip = at(['.ps-roster-strip', '.tt-roster-strip'], 'grid-template-columns')!
    const oneRow = strip === 'none' && at('.tt-roster-strip', 'grid-auto-flow') === 'column'
    const min = Number(/minmax\(([\d.]+)px/.exec(strip)?.[1])
    const gap = size('.tt-roster-strip', 'gap')
    const rows = oneRow ? 1 : Math.ceil(8 / Math.floor((w - 28 + gap) / (min + gap)))
    const cardH = size('.tt-roster-card', 'padding') * 2 + 3 + size('.tt-roster-name', 'font-size') * 1.22 * 2
      + Math.max(size('.tt-roster-status', 'font-size') * 1.5, oneRow ? size('.tt-roster-score', 'font-size') * 1.5 : 0)
    const footer = 16 + 1 + 4 + rows * cardH + (rows - 1) * gap
    if (oneRow) {
      const inner = (w - 28 - gap * 7) / 8 - 14 - 3
      expect(inner, `${w} 狀態與 4 位數分數同一行`).toBeGreaterThanOrEqual('選 B ・ +150'.length * 6.4 + 6 + 40)
    }
    const text = size('.tt-opt-text', 'font-size')
    const optionW = (Math.min(w * 0.956 * 0.94, 1460) - 24) / 2 - 52 - 6
    const lines = Math.ceil((longest * text) / optionW)
    const options = 28 * 2 + 6 + size('.tt-pick-badge', 'font-size') * 1.5 + 8 + size('.tt-opt-key', 'font-size') * 1.5
      + lines * text * 1.24 + size('.tt-opt-stat', 'font-size') * 1.5 + 30
    const summary = 18 + 6 + size('.tt-reveal-summary', 'font-size') * 1.5
    const content = 84 + size('.tt-question', 'font-size') * 1.24 + options + summary + 16 * 3
    // 頂欄 73、內容區上下留白 20
    expect(content + footer, `${w}x${h}：名單 ${rows} 列、選項 ${lines} 行`).toBeLessThanOrEqual(h - 73 - 20)
  }
  game.destroy()
})
