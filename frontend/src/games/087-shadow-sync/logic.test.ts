import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import type { Team } from '@/sdk/teams'
import { ANSWER_SEC, buildTeams, judge, pickQuestions, POINTS_PER_Q, REVEAL_SEC, REVEAL_LABEL, revealSpot, ROUND_SIZE, ShadowSyncLogic } from './logic'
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
  it('3:1 → 6 對裡 3 對相同；2:2 → 2 對相同，並列兩邊都算多數', () => {
    expect(judge(m, new Map([['x', 0], ['y', 0], ['z', 0], ['w', 1]])).sync).toBeCloseTo(3 / 6)
    const tie = judge(m, new Map([['x', 0], ['y', 0], ['z', 1], ['w', 1]]))
    expect(tie.sync).toBeCloseTo(2 / 6)
    expect(tie.majority).toHaveLength(4)
  })
  it('沒作答的人拉低同步率且不算多數', () => {
    const r = judge(m, new Map([['x', 0], ['y', 0]]))
    expect(r.sync).toBeCloseTo(1 / 6)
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
    // 紅隊：一半題 100%、一半題 3 對裡 1 對相同
    expect(red).toBe(3 * POINTS_PER_Q + POINTS_PER_Q)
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
    expect(g.teamPoints('red')).toBe(Math.round(POINTS_PER_Q / 3))
    expect(g.tick(61)).toBe(null)
  })

  it('斷線且沒作答的人不算進人數，也不擋提早公布', () => {
    const g = make()
    g.setActive('b2', false)
    ;['a1', 'a2', 'a3', 'b1'].forEach((id) => g.choose(id, 2))
    expect(g.tick(1)).toBe('reveal')
    // 藍隊只剩一人，沒有隊友可以比對
    expect(g.lastReveal.get('blue')).toMatchObject({ size: 1, pairs: 0, sync: 0, majority: [] })
    expect(g.lastReveal.get('red')!.sync).toBe(1)
  })

  it('只剩一人的題目不列入平均：不會白拿滿分，也不會把先前的默契沖掉', () => {
    const g = make()
    let t = 0
    for (let q = 0; q < ROUND_SIZE; q++) {
      if (q === 2) g.setActive('b2', false)
      const picks: Record<string, number> = { a1: 0, a2: 0, a3: q % 2, b1: 1, b2: q === 0 ? 1 : 2 }
      ALL.filter((id) => g.active.has(id)).forEach((id) => g.choose(id, picks[id]))
      expect(g.tick(t + 1)).toBe('reveal')
      t += 1 + REVEAL_SEC
      g.tick(t)
    }
    // 藍隊兩人都在時 1 題相同、1 題不同；紅隊 3 題全同、3 題 1/3 相同
    expect(g.syncRate('blue')).toBeCloseTo(0.5)
    expect(g.teamPoints('blue')).toBe(ROUND_SIZE * POINTS_PER_Q * 0.5)
    expect(g.syncRate('red')).toBeCloseTo(2 / 3)
    const s = g.scores()
    expect(s.b1 + s.b2).toBe(g.teamPoints('blue'))
    expect(s.a1 + s.a2 + s.a3).toBe(g.teamPoints('red'))
  })

  it('三人平分除不盡時，全隊加總仍等於隊伍總分，同分不會被拆開', () => {
    const g = new ShadowSyncLogic(ALL, TWO, QUESTIONS.slice(0, 1), 60)
    g.tick(0)
    ALL.forEach((id) => g.choose(id, 0))
    g.tick(1)
    const s = g.scores()
    expect(s.a1 + s.a2 + s.a3).toBe(POINTS_PER_Q)
    expect(s.b1 + s.b2).toBe(POINTS_PER_Q)
  })

  it('沒有人達成多數時個人平分（都是 0）', () => {
    const g = make(60)
    expect(g.tick(60)).toBe('end')
    expect(Object.values(g.scores()).every((v) => v === 0)).toBe(true)
  })
})

describe('087 人數公平', () => {
  // 每個人獨立作答；weights 是大家對四個選項的偏好
  const simulate = (n: number, weights: number[], rounds = 4000) => {
    const rnd = seededRandom(`087-${n}-${weights}`)
    const draw = () => {
      let r = rnd() * weights.reduce((a, b) => a + b)
      return Math.max(0, weights.findIndex((w) => (r -= w) < 0))
    }
    let small = 0, big = 0, rate = 0
    for (let k = 0; k < rounds; k++) {
      const teams = buildTeams(ids(n), rnd).sort((a, b) => a.members.length - b.members.length)
      const g = new ShadowSyncLogic(ids(n), teams, QUESTIONS.slice(0, ROUND_SIZE), 60)
      for (let q = 0, t = 0; q < ROUND_SIZE; q++, t += REVEAL_SEC) {
        g.tick(t)
        ids(n).forEach((id) => g.choose(id, draw()))
        g.tick(t)
      }
      const [a, b] = teams.map((t) => g.teamPoints(t.id))
      rate += teams.reduce((s, t) => s + g.syncRate(t.id), 0) / teams.length
      if (teams.length === 2) { if (a < b) big++; else if (a > b) small++ }
    }
    return { small: small / rounds, big: big / rounds, rate: rate / rounds }
  }

  it.each([2, 3, 4, 5, 6, 7, 8])('%i 人：平均同步率不受人數影響，兩隊勝率接近', (n) => {
    for (const weights of [[1, 1, 1, 1], [4, 3, 2, 1]]) {
      const r = simulate(n, weights)
      const total = weights.reduce((a, b) => a + b)
      expect(r.rate).toBeCloseTo(weights.reduce((s, w) => s + (w / total) ** 2, 0), 1)
      expect(Math.abs(r.small - r.big)).toBeLessThan(0.08)
    }
  })
})

it('公布時人數標籤不會和站在同一選項的隊友重疊，4 人同選也不超出選項寬度', () => {
  const halfBody = 30
  expect(revealSpot(0) - halfBody).toBeGreaterThan(REVEAL_LABEL.left + REVEAL_LABEL.width)
  expect(revealSpot(3) + halfBody).toBeLessThanOrEqual(430 / 2 + 4)
  expect(REVEAL_LABEL.left).toBeGreaterThanOrEqual(-430 / 2)
})
