import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import type { Team } from '@/sdk/teams'
import { ANSWER_SEC, buildTeams, judge, pickQuestions, POINTS_PER_Q, REVEAL_SEC, ROUND_SIZE, ShadowSyncLogic } from './logic'
import { QUESTIONS } from './questions'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)
const TWO: Team[] = [
  { id: 'red', name: '紅隊', color: '#f00', members: ['a1', 'a2', 'a3'] },
  { id: 'blue', name: '藍隊', color: '#00f', members: ['b1', 'b2'] },
]
const ALL = ['a1', 'a2', 'a3', 'b1', 'b2']
const make = (duration = 60) => {
  const g = new ShadowSyncLogic(ALL, TWO, QUESTIONS.slice(0, ROUND_SIZE), duration)
  expect(g.tick(0)).toBe('next')
  return g
}

describe('087 題庫', () => {
  it('至少 20 題、每題 4 個不重複選項、題目不重複', () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(20)
    QUESTIONS.forEach((q) => {
      expect(q.options).toHaveLength(4)
      expect(new Set(q.options).size).toBe(4)
    })
    expect(new Set(QUESTIONS.map((q) => q.q)).size).toBe(QUESTIONS.length)
  })
  it('抽 6 題不重複、同種子結果相同', () => {
    const a = pickQuestions(QUESTIONS, seededRandom(1))
    expect(a).toHaveLength(ROUND_SIZE)
    expect(new Set(a).size).toBe(ROUND_SIZE)
    expect(pickQuestions(QUESTIONS, seededRandom(1))).toEqual(a)
  })
  it('6 題最長時間放得進 60 秒', () => {
    expect(ROUND_SIZE * (ANSWER_SEC + REVEAL_SEC)).toBeLessThanOrEqual(60)
  })
})

describe('087 分隊', () => {
  it.each([2, 3])('%i 人全員同隊', (n) => expect(buildTeams(ids(n), seededRandom(1))).toHaveLength(1))
  it.each([4, 5, 8])('%i 人分 2 隊', (n) => {
    const t = buildTeams(ids(n), seededRandom(1))
    expect(t).toHaveLength(2)
    expect(Math.abs(t[0].members.length - t[1].members.length)).toBeLessThanOrEqual(1)
  })
})

describe('087 同步率判定', () => {
  const m = ['x', 'y', 'z', 'w']
  it('全員一致 = 100%，全員都在多數', () => {
    const r = judge(m, new Map(m.map((id) => [id, 2])))
    expect(r.sync).toBe(1)
    expect(r.majority).toEqual(m)
  })
  it('全部不同 = 0%，沒有人算多數', () => {
    const r = judge(m, new Map(m.map((id, i) => [id, i])))
    expect(r.sync).toBe(0)
    expect(r.majority).toEqual([])
  })
  it('3:1 → 2/3；2:2 並列兩邊都算多數', () => {
    expect(judge(m, new Map([['x', 0], ['y', 0], ['z', 0], ['w', 1]])).sync).toBeCloseTo(2 / 3)
    const tie = judge(m, new Map([['x', 0], ['y', 0], ['z', 1], ['w', 1]]))
    expect(tie.sync).toBeCloseTo(1 / 3)
    expect(tie.majority).toHaveLength(4)
  })
  it('沒作答的人拉低同步率且不算多數', () => {
    const r = judge(m, new Map([['x', 0], ['y', 0]]))
    expect(r.sync).toBeCloseTo(1 / 3)
    expect(r.majority).toEqual(['x', 'y'])
    expect(judge(m, new Map()).sync).toBe(0)
  })
})

describe('087 流程與計分', () => {
  it('每人每題只能選一次、不合法選項與局外人無效、公布時不能選', () => {
    const g = make()
    expect(g.choose('a1', 0)).toBe(true)
    expect(g.choose('a1', 1)).toBe(false)
    expect(g.choose('a2', 4)).toBe(false)
    expect(g.choose('zz', 0)).toBe(false)
    expect(g.tick(ANSWER_SEC)).toBe('reveal')
    expect(g.choose('a2', 0)).toBe(false)
  })

  it('全員作答就提早公布；公布後 REVEAL_SEC 進下一題', () => {
    const g = make()
    ALL.forEach((id) => g.choose(id, 0))
    expect(g.tick(1)).toBe('reveal')
    expect(g.tick(1 + REVEAL_SEC - 0.1)).toBe(null)
    expect(g.tick(1 + REVEAL_SEC)).toBe('next')
    expect(g.index).toBe(1)
  })

  it('同步率高的隊伍總分高；個人分數加總 = 隊伍分數、多數次數多的人分數高', () => {
    const g = make()
    let t = 0
    for (let q = 0; q < ROUND_SIZE; q++) {
      // 紅隊：a1、a2 一致，a3 亂選；藍隊：b1、b2 每題不同
      g.choose('a1', 1)
      g.choose('a2', 1)
      g.choose('a3', q % 2 === 0 ? 1 : 3)
      g.choose('b1', 0)
      g.choose('b2', 2)
      expect(g.tick(t + 1)).toBe('reveal')
      t += 1 + REVEAL_SEC
      expect(g.tick(t)).toBe(q === ROUND_SIZE - 1 ? 'end' : 'next')
    }
    expect(g.isOver()).toBe(true)
    const s = g.scores()
    const red = s.a1 + s.a2 + s.a3
    const blue = s.b1 + s.b2
    // 紅隊：一半題 100%、一半題 50%
    expect(red).toBeCloseTo(3 * POINTS_PER_Q + 3 * POINTS_PER_Q * 0.5, 2)
    expect(blue).toBe(0)
    expect(s.a1).toBeGreaterThan(s.a3)
    expect(g.majorityCount.get('a1')).toBe(6)
    expect(g.majorityCount.get('a3')).toBe(3)
    expect(Object.keys(g.details())).toHaveLength(5)
  })

  it('時間到在作答中結束：當題照算並結束', () => {
    const g = make(60)
    g.choose('a1', 0)
    g.choose('a2', 0)
    expect(g.tick(60)).toBe('end')
    expect(g.isOver()).toBe(true)
    expect(g.teamPoints.get('red')).toBeCloseTo(POINTS_PER_Q * 0.5)
    expect(g.tick(61)).toBe(null)
  })

  it('斷線且沒作答的人不算進人數，也不擋提早公布', () => {
    const g = make()
    g.setActive('b2', false)
    ;['a1', 'a2', 'a3', 'b1'].forEach((id) => g.choose(id, 2))
    expect(g.tick(1)).toBe('reveal')
    expect(g.lastReveal.get('blue')!.sync).toBe(1)
  })

  it('沒有人達成多數時個人平分（都是 0）', () => {
    const g = make(60)
    expect(g.tick(60)).toBe('end')
    expect(Object.values(g.scores()).every((v) => v === 0)).toBe(true)
  })
})
