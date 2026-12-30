import { describe, it, expect } from 'vitest'
import { Logic } from './logic'
import { buildCustomTrackBeats, CUSTOM_MP3_TRACKS } from '@/sdk/custom-tracks'
import { playableBeat } from '@/sdk/beat-evidence'
import type { GameContext } from '@/sdk'
import game from './index'

const make = () => {
  let seed = 42
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  return new Logic(['a', 'b'], rng, 36)
}

describe('250-tablecloth-pull', () => {
  it('核心規則：高密度節拍、方向加分、推反翻桌與陷阱扣分', () => {
    const g = make()
    // 新版全場至少有 25 個以上抽布拍點（不再 3 秒才一次）
    expect(g.cues.length).toBeGreaterThanOrEqual(25)

    // 第一拍準時抽布＋推對方向得高分，且不可同拍連按
    const first = g.cues[0]
    if (first.dir === 'left') g.axis('a', -1, 0)
    else if (first.dir === 'right') g.axis('a', 1, 0)
    else g.axis('a', 0, 1)
    expect(g.press('a', first.at)).toBe(true)
    expect(g.players.a.score).toBeGreaterThanOrEqual(4)
    expect(g.outcome.a).toBe('perfect')
    expect(g.press('a', first.at + 0.05)).toBe(false)

    // 推錯反方向抽布會翻桌 0 分並斷連擊
    const second = g.cues.find((c, i) => i > 0 && c.kind === 'normal' && c.dir !== 'down')!
    g.axis('a', second.dir === 'left' ? 1 : -1, 0)
    const beforeWrong = g.players.a.score
    expect(g.press('a', second.at)).toBe(true)
    expect(g.players.a.score).toBe(beforeWrong)
    expect(g.outcome.a).toBe('wrong-dir')
    expect(g.combo.a).toBe(0)

    // 抽到陷阱紅布會扣分並斷連擊
    const trap = g.cues.find((c) => c.kind === 'trap')
    expect(trap).toBeDefined()
    const beforeTrap = g.players.a.score
    expect(g.press('a', trap!.at)).toBe(true)
    expect(g.players.a.score).toBe(Math.max(0, beforeTrap - 2))
    expect(g.outcome.a).toBe('trap')
  })

  it.each([2, 3, 5, 8])('%i 人有效結算', (n) => {
    const ids = Array.from({ length: n }, (_, i) => String(i))
    let seed = 17
    const g = new Logic(ids, () => ((seed = (seed * 16807) % 2147483647) / 2147483647), 36)
    for (let i = 0; i <= 36 * 20 && !g.over(); i++) {
      const t = i / 20
      for (const id of ids) {
        g.axis(id, Math.sin(t + Number(id)), Math.cos(t))
        if (i % 13 === 0) g.press(id, t)
      }
      g.step(0.05, t)
    }
    expect(g.over()).toBe(true)
    expect(Object.keys(g.scores())).toEqual(ids)
    expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)
  })

  it('非法輸入與斷線', () => {
    const g = make()
    const before = g.scores()
    g.axis('missing', Infinity, NaN)
    g.press('missing', 0)
    expect(g.scores()).toEqual(before)
    g.axis('a', 1, -1)
    g.disconnect('a')
    expect(g.players.a.dx).toBe(0)
    expect(g.players.a.dz).toBe(0)
    g.axis('b', NaN, Infinity)
    g.step(0.05, 0.05)
    expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)
  })
})

it.each([...CUSTOM_MP3_TRACKS, null])('保留主拍，連拍須有敲擊 %s', spec => {
  const grid = spec ? buildCustomTrackBeats(spec, 36) : Array.from({length:72}, (_,i) => i/2)
  const g = new Logic(['a'], () => .42, 36, undefined, undefined, grid)
  const times = g.cues.filter(c => c.kind !== 'trap').map(c => c.at)
  const ms = grid.map(t => Math.round(t*1000))
  const actual = times.map(t => Math.round(t*1000))
  ms.forEach((t,i) => {
    if (i%2===0 && t>=1300 && t<=35400) expect(actual).toContain(t)
  })
  for (const t of actual) expect(playableBeat(grid, ms.indexOf(t))).toBe(true)
})

it('往上或搖桿置中都不能代替向下抽布', () => {
  const game = make()
  const down = game.cues.find(c => c.dir === 'down' && c.kind === 'normal')!
  game.axis('a', 0, -1)
  for (const id of ['a','b']) {
    game.press(id, down.at)
    expect(game.outcome[id]).toBe('wrong-dir')
    expect(game.players[id].score).toBe(0)
  }
})

it.each([180, 230, 280, 330])('疏拍可使用完整 %i ms 判定範圍', timingMs => {
  const stage = game.create({gameId: game.gameId, players: [], duration: 36, random: () => .42,
    options: { timingMs }} as unknown as GameContext) as unknown as {setup():void; logic:Logic}
  stage.setup()
  expect(stage.logic.timingMs).toBeCloseTo(timingMs / 1000)
})
it('密拍以中點分界，畫面與判定一致，不會拿同一個輸入算兩拍', () => {
  const g = new Logic(['a'], () => .42, 36, undefined, .33)
  g.cues.splice(0, g.cues.length, {at: 1, kind: 'normal', dir: 'left'}, {at: 1.4, kind: 'normal', dir: 'right'})
  g.axis('a', -1, 0)
  g.step(.01, 1.19)
  expect(g.currentCue()?.dir).toBe('left')
  expect(g.press('a', 1.19)).toBe(true)
  expect([...g.used.a]).toEqual([0])
  g.step(.02, 1.21)
  expect(g.currentCue()?.dir).toBe('right')
  expect(g.nearest(1.21)).toBe(1)
})

it.each([180, 230, 280, 330])('疏拍前後剛好 %i ms 有效，超出 1 ms 無效', ms => {
  for (const side of [-1, 1]) {
    const g = new Logic(['a','b'], () => .42, 36, undefined, ms / 1000)
    g.cues.splice(0, g.cues.length, {at: 2, kind: 'normal', dir: 'left'}, {at: 3, kind: 'normal', dir: 'right'})
    g.axis('a', -1, 0)
    g.axis('b', -1, 0)
    expect(g.press('a', 2 + side * ms / 1000)).toBe(true)
    expect(g.scores().a).toBe(2)
    expect(g.press('b', 2 + side * (ms + 1) / 1000)).toBe(false)
    expect(g.scores().b).toBe(0)
  }
})

it('密拍中點只算第一拍，不能用重複輸入補算第二拍', () => {
  const g = new Logic(['a'], () => .42, 36, undefined, .33)
  g.cues.splice(0, g.cues.length, {at: 2, kind: 'normal', dir: 'left'}, {at: 2.5, kind: 'normal', dir: 'right'})
  g.axis('a', -1, 0)
  expect(g.press('a', 2)).toBe(true)
  expect(g.press('a', 2.25)).toBe(false)
  expect([...g.used.a]).toEqual([0])
  expect(g.nearest(2.251)).toBe(1)
})

it('未指定選項時，抽布判定與目錄的 280 毫秒相同', () => {
  const stage = game.create({
    gameId: game.gameId, players: [], duration: 36, random: () => .42,
  } as unknown as GameContext) as unknown as {setup(): void; logic: Logic}
  stage.setup()
  expect(game.meta.options?.find(o => o.key === 'timingMs')?.default).toBe(280)
  expect(stage.logic.timingMs).toBe(.28)
  expect(make().timingMs).toBe(.28)
})
