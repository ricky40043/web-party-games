import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  ConstellationLogic,
  dist,
  FINISH_POINTS,
  makePuzzle,
  makePuzzles,
  QUESTION_TIME,
  QUESTIONS,
  REVEAL_TIME,
  SHAPE_SEP,
  SHAPES,
  STAR_COUNT,
} from './logic'

/** 依序點完某人這一題 */
function solve(g: ConstellationLogic, id: string, t: number) {
  const pz = g.puzzle
  let last
  for (const i of pz.order) last = g.tap(id, pz.stars[i].x, pz.stars[i].y, t)
  return last
}

describe('057 星座連線', () => {
  it('每個星座 5～7 顆星，星與星夠遠（縮到最小也分得開）', () => {
    expect(SHAPES.length).toBeGreaterThanOrEqual(QUESTIONS)
    for (const s of SHAPES) {
      expect(s.points.length).toBeGreaterThanOrEqual(5)
      expect(s.points.length).toBeLessThanOrEqual(7)
      for (let i = 0; i < s.points.length; i++)
        for (let j = i + 1; j < s.points.length; j++) {
          const d = Math.hypot(s.points[i][0] - s.points[j][0], s.points[i][1] - s.points[j][1])
          expect(d * 0.5, `${s.name} ${i}-${j}`).toBeGreaterThanOrEqual(SHAPE_SEP)
        }
    }
  })

  it('產生的星空：座標在 0..1、星與星互相分得開、順序指向星座的星', () => {
    for (let seed = 0; seed < 30; seed++) {
      const pz = makePuzzles(seededRandom(seed))
      expect(pz).toHaveLength(QUESTIONS)
      expect(new Set(pz.map((p) => p.shape.name)).size).toBe(QUESTIONS)
      for (const p of pz) {
        expect(p.stars.length).toBeGreaterThan(p.order.length)
        expect(p.stars.length).toBeLessThanOrEqual(STAR_COUNT)
        expect(new Set(p.order).size).toBe(p.order.length)
        for (const s of p.stars) {
          expect(s.x).toBeGreaterThanOrEqual(0)
          expect(s.x).toBeLessThanOrEqual(1)
          expect(s.y).toBeGreaterThanOrEqual(0)
          expect(s.y).toBeLessThanOrEqual(1)
        }
        for (let i = 0; i < p.stars.length; i++)
          for (let j = i + 1; j < p.stars.length; j++) expect(dist(p.stars[i], p.stars[j])).toBeGreaterThanOrEqual(SHAPE_SEP - 1e-9)
      }
    }
    expect(makePuzzle(SHAPES[0], seededRandom('x'))).toEqual(makePuzzle(SHAPES[0], seededRandom('x')))
  })

  it('依序點對就連線，最後一顆完成並依名次得分', () => {
    const g = new ConstellationLogic(['a', 'b', 'c'], seededRandom(1), 100)
    const pz = g.puzzle
    const first = pz.stars[pz.order[0]]
    expect(g.tap('a', first.x, first.y, 1)).toEqual({ kind: 'next', star: pz.order[0] })
    expect(g.tap('a', first.x, first.y, 1).kind).toBe('repeat') // 重點同一顆不算錯
    expect(g.progress.get('a')).toBe(1)
    expect(solve(g, 'b', 2)).toEqual({ kind: 'done', rank: 1, points: FINISH_POINTS[0] })
    expect(solve(g, 'a', 3)).toEqual({ kind: 'done', rank: 2, points: FINISH_POINTS[1] })
    expect(g.tap('a', first.x, first.y, 3).kind).toBe('ignored') // 完成後不再接受
    expect(g.scores()).toEqual({ a: FINISH_POINTS[1], b: FINISH_POINTS[0], c: 0 })
  })

  it('每題 15 秒，預設 6 題放得進遊戲時間 100 秒', () => {
    expect(QUESTION_TIME).toBe(15)
    expect(QUESTIONS * (QUESTION_TIME + REVEAL_TIME)).toBeLessThanOrEqual(100)
  })

  it('點錯星記一次錯但進度保留；點空白處不算', () => {
    const g = new ConstellationLogic(['a', 'b'], seededRandom(2), 100)
    const pz = g.puzzle
    const s0 = pz.stars[pz.order[0]]
    g.tap('a', s0.x, s0.y, 1)
    const decoy = pz.stars.findIndex((_, i) => !pz.order.includes(i))
    const r = g.tap('a', pz.stars[decoy].x, pz.stars[decoy].y, 1)
    expect(r).toEqual({ kind: 'wrong', star: decoy })
    expect(g.progress.get('a')).toBe(1)
    // 跳號（直接點第 3 顆）也算錯
    const s2 = pz.stars[pz.order[2]]
    expect(g.tap('a', s2.x, s2.y, 1).kind).toBe('wrong')
    // 找一個離所有星星都遠的點
    let empty: [number, number] | null = null
    for (let x = 0; x <= 1 && !empty; x += 0.02)
      for (let y = 0; y <= 1 && !empty; y += 0.02) if (g.starAt(x, y) < 0) empty = [x, y]
    expect(empty).not.toBeNull()
    expect(g.tap('a', empty![0], empty![1], 1).kind).toBe('empty')
    expect(g.mistakes.get('a')).toBe(2)
    // 點錯之後接著點正確的第 2 顆，照樣連下去
    const s1 = pz.stars[pz.order[1]]
    expect(g.tap('a', s1.x, s1.y, 1)).toEqual({ kind: 'next', star: pz.order[1] })
    expect(g.progress.get('a')).toBe(2)
  })

  it('全員完成提前公布；公布後換題、進度歸零；最後一題後結束', () => {
    const g = new ConstellationLogic(['a', 'b'], seededRandom(3), 1000)
    solve(g, 'a', 1)
    expect(g.advance(1)).toBe(null)
    solve(g, 'b', 2)
    expect(g.advance(2)).toBe('reveal')
    expect(g.tap('a', 0.5, 0.5, 2.1).kind).toBe('ignored')
    expect(g.advance(2 + REVEAL_TIME - 0.01)).toBe(null)
    expect(g.advance(2 + REVEAL_TIME)).toBe('next')
    expect(g.round).toBe(1)
    expect(g.progress.get('a')).toBe(0)
    let t = 10
    for (let q = 1; q < QUESTIONS; q++) {
      expect(g.advance(t + QUESTION_TIME)).toBe('reveal')
      const ev = g.advance(t + QUESTION_TIME + REVEAL_TIME)
      expect(ev).toBe(q === QUESTIONS - 1 ? 'over' : 'next')
      t += 20
    }
    expect(g.isOver(t)).toBe(true)
    expect(g.details().a).toBe(`連成 1 個星座・${g.scores().a} 分`)
  })

  it('離線的人不擋提前公布；時間到直接結束；沒人完成全部 0 分同分', () => {
    const g = new ConstellationLogic(['a', 'b'], seededRandom(4), 30)
    g.connected.delete('b')
    solve(g, 'a', 1)
    expect(g.advance(1)).toBe('reveal')
    const h = new ConstellationLogic(['a', 'b'], seededRandom(5), 30)
    expect(h.advance(30)).toBe('over')
    expect(h.isOver(30)).toBe(true)
    expect(h.scores()).toEqual({ a: 0, b: 0 })
  })

  it('8 人依完成順序拿 10/8/6/5/4/3/2/1 分', () => {
    const ids = Array.from({ length: 8 }, (_, i) => `p${i}`)
    const g = new ConstellationLogic(ids, seededRandom(6), 100)
    ids.forEach((id, i) => expect((solve(g, id, 1 + i) as { points: number }).points).toBe(FINISH_POINTS[i]))
    expect(g.finishes[0]).toEqual(ids)
  })
})
