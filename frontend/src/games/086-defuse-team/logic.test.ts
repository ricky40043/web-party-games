import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  BOMB_COUNT,
  buildTeams,
  DefuseLogic,
  distribute,
  DISTRACTORS,
  evalCond,
  makePuzzle,
  NECESSARY,
  PENALTY_SEC,
  solve,
  type Puzzle,
  type WireId,
} from './logic'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)
const puzzles = (seed = 1) => {
  const r = seededRandom(seed)
  return Array.from({ length: BOMB_COUNT }, () => makePuzzle(r))
}
const wrongOf = (p: Puzzle) => ([0, 1, 2, 3] as WireId[]).find((w) => w !== p.answer)!

describe('086 拆彈小組 題目產生', () => {
  it('500 顆炸彈：綜合全部線索答案唯一，且等於正解', () => {
    const r = seededRandom(42)
    for (let i = 0; i < 500; i++) {
      const p = makePuzzle(r)
      expect(p.rules).toHaveLength(NECESSARY + DISTRACTORS)
      expect(solve(p.bomb, p.rules)).toEqual([p.answer])
      expect(new Set(p.bomb.order).size).toBe(4)
      expect(p.bomb.serial).toBeGreaterThanOrEqual(10)
      expect(p.bomb.serial).toBeLessThan(100)
    }
  })

  it('必要線索條件成立、干擾線索條件不成立', () => {
    const r = seededRandom(7)
    for (let i = 0; i < 200; i++) {
      const p = makePuzzle(r)
      p.rules.forEach((rule) => expect(evalCond(rule.cond, p.bomb)).toBe(rule.necessary))
    }
  })

  it('少任何一條必要線索就無法唯一決定（缺一不可）', () => {
    const r = seededRandom(9)
    for (let i = 0; i < 200; i++) {
      const p = makePuzzle(r)
      p.rules.forEach((rule, k) => {
        if (!rule.necessary) return
        const rest = p.rules.filter((_, j) => j !== k)
        expect(solve(p.bomb, rest).length).toBeGreaterThan(1)
      })
    }
  })

  it('任何一位隊員（握有必要線索的人）不在，答案就不唯一（2～4 人隊）', () => {
    const r = seededRandom(11)
    for (const k of [2, 3, 4]) {
      for (let i = 0; i < 100; i++) {
        const p = makePuzzle(r)
        const d = distribute(p.rules, ids(k), r)
        d.forEach((idx) => {
          if (!idx.some((x) => p.rules[x].necessary)) return
          const rest = p.rules.filter((_, j) => !idx.includes(j))
          expect(solve(p.bomb, rest).length).toBeGreaterThan(1)
        })
      }
    }
  })

  it('同一個種子產生相同題目', () => {
    expect(puzzles(5)).toEqual(puzzles(5))
  })
})

describe('086 線索分配', () => {
  it.each([1, 2, 3, 4])('%i 人隊：全部規則都發出去、每人至少 1 條、必要線索盡量分散', (k) => {
    const p = puzzles(3)[0]
    const d = distribute(p.rules, ids(k), seededRandom(1))
    const all = [...d.values()].flat().sort()
    expect(all).toEqual([0, 1, 2, 3, 4, 5])
    d.forEach((v) => expect(v.length).toBeGreaterThanOrEqual(1))
    const holders = [...d.values()].filter((v) => v.some((i) => p.rules[i].necessary)).length
    expect(holders).toBe(Math.min(k, NECESSARY))
  })
})

describe('086 分隊', () => {
  it('2 人同一隊', () => {
    const t = buildTeams(ids(2), seededRandom(1))
    expect(t).toHaveLength(1)
    expect(t[0].members).toHaveLength(2)
  })
  it.each([3, 5, 8])('%i 人分 2 隊，人數差 ≤ 1', (n) => {
    const t = buildTeams(ids(n), seededRandom(1))
    expect(t).toHaveLength(2)
    expect(Math.abs(t[0].members.length - t[1].members.length)).toBeLessThanOrEqual(1)
  })
})

describe('086 拆彈流程與計分', () => {
  it('剪對進下一顆，剪錯罰停 5 秒，罰停中按鈕無效', () => {
    const ps = puzzles()
    const g = new DefuseLogic(ids(2), ps, 90, seededRandom(1))
    const t = g.teams[0]
    expect(g.cut('p0', wrongOf(ps[0]), 1)).toBe('wrong')
    expect(g.cut('p1', ps[0].answer, 1 + PENALTY_SEC - 0.1)).toBe('locked')
    expect(g.cut('p1', ps[0].answer, 1 + PENALTY_SEC)).toBe('correct')
    expect(t.bomb).toBe(1)
    expect(t.wrongCuts).toEqual([])
    expect(t.wrongTotal).toBe(1)
  })

  it('同一條已剪錯的線再按不算；不合法的線號不算；局外人不算', () => {
    const ps = puzzles()
    const g = new DefuseLogic(ids(2), ps, 90, seededRandom(1))
    const w = wrongOf(ps[0])
    g.cut('p0', w, 0)
    expect(g.cut('p0', w, 10)).toBe('ignored')
    expect(g.cut('p0', 7, 10)).toBe('ignored')
    expect(g.cut('x', ps[0].answer, 10)).toBe('ignored')
  })

  it('3 顆全拆完提早結束；個人貢獻：剪的人 +1、必要線索持有人平分 1，總和 = 隊伍分', () => {
    const ps = puzzles()
    const g = new DefuseLogic(ids(2), ps, 90, seededRandom(1))
    ps.forEach((p, i) => expect(g.cut('p0', p.answer, 10 * (i + 1))).toBe('correct'))
    expect(g.isOver(30)).toBe(true)
    const s = g.scores()
    const total = s.p0 + s.p1
    expect(total).toBeCloseTo(g.teamScore(g.teams[0]), 2)
    expect(g.teamScore(g.teams[0])).toBeCloseTo(6 + ((90 - 30) / 90) * 0.99, 5)
    expect(s.p0).toBeGreaterThan(s.p1) // p0 剪了 3 次
    expect(g.isOver(31)).toBe(true)
    expect(g.cut('p1', 0, 31)).toBe('ignored')
  })

  it('兩隊同一組炸彈：拆得多的隊伍總分高；同數比速度', () => {
    const ps = puzzles()
    const g = new DefuseLogic(ids(4), ps, 90, seededRandom(2))
    const [a, b] = g.teams
    const am = a.team.members[0]
    const bm = b.team.members[0]
    g.cut(am, ps[0].answer, 5)
    g.cut(bm, ps[0].answer, 8)
    expect(a.bomb).toBe(1)
    expect(b.bomb).toBe(1)
    expect(g.teamScore(a)).toBeGreaterThan(g.teamScore(b))
    g.cut(bm, ps[1].answer, 9)
    expect(g.teamScore(b)).toBeGreaterThan(g.teamScore(a))
    const s = g.scores()
    const sum = (m: string[]) => m.reduce((x, id) => x + s[id], 0)
    expect(sum(b.team.members)).toBeCloseTo(g.teamScore(b), 2)
    expect(sum(a.team.members)).toBeCloseTo(g.teamScore(a), 2)
  })

  it('時間到結束；沒拆的人 0 分', () => {
    const g = new DefuseLogic(ids(3), puzzles(), 90, seededRandom(1))
    expect(g.isOver(89.9)).toBe(false)
    expect(g.isOver(90)).toBe(true)
    expect(Object.values(g.scores())).toEqual([0, 0, 0])
    expect(Object.keys(g.details())).toHaveLength(3)
  })

  it('每位隊員都拿到線索；斷線後線索重新分給在線隊友，重連再分回來', () => {
    const g = new DefuseLogic(ids(2), puzzles(), 90, seededRandom(1))
    expect(g.cluesFor('p0').length).toBeGreaterThan(0)
    expect(g.cluesFor('p1').length).toBeGreaterThan(0)
    g.setActive('p1', false)
    expect(g.cluesFor('p0')).toHaveLength(6)
    expect(g.cluesFor('p1')).toHaveLength(0)
    g.setActive('p1', true)
    expect(g.cluesFor('p1').length).toBeGreaterThan(0)
  })
})
