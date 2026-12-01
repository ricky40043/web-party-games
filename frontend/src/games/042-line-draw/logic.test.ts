import { describe, expect, it } from 'vitest'
import {
  DRAW_TIME,
  LineDrawLogic,
  REVEAL_TIME,
  ROUNDS,
  SHAPES,
  STALE_SEC,
  resample,
  similarityScore,
  type Pt,
  type ShapeDef,
} from './logic'

const byId = (id: string) => SHAPES.find((s) => s.id === id)!
const outline = (s: ShapeDef) => (s.closed ? [...s.points, s.points[0]] : s.points)
/** 模擬手機：稀疏（25Hz）、壓扁成直式觸控板的長寬比、加一點抖動 */
function phoneStroke(s: ShapeDef, n = 22, jitter = 0.03, seed = 7): Pt[] {
  let x = seed
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647
  return resample(outline(s), n).map((p) => ({
    x: 0.15 + p.x * 0.7 + (rnd() - 0.5) * jitter,
    y: 0.2 + p.y * 0.45 + (rnd() - 0.5) * jitter,
  }))
}
const seq = () => {
  let i = 0
  return () => ((i++ * 0.37) % 1)
}

describe('042 一筆畫：相似度', () => {
  it('照著畫（稀疏、抖動、長寬比不同）分數高', () => {
    for (const s of SHAPES) expect(similarityScore(phoneStroke(s), s)).toBeGreaterThanOrEqual(75)
  })

  it('完全相同滿分；反方向、封閉圖形從別的起點畫也一樣高分', () => {
    const star = byId('star')
    expect(similarityScore(outline(star), star)).toBe(100)
    const rev = [...phoneStroke(star)].reverse()
    expect(similarityScore(rev, star)).toBeGreaterThanOrEqual(85)
    const loop = star.points
    const shifted = [...loop.slice(3), ...loop.slice(0, 4)]
    expect(similarityScore(shifted, star)).toBeGreaterThanOrEqual(90)
    const bolt = byId('bolt')
    expect(similarityScore([...outline(bolt)].reverse(), bolt)).toBe(100)
  })

  it('畫錯圖形分數低、直線幾乎 0 分', () => {
    const line = [
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.9 },
    ]
    for (const s of SHAPES) expect(similarityScore(line, s)).toBeLessThanOrEqual(15)
    expect(similarityScore(phoneStroke(byId('spiral')), byId('mountain'))).toBeLessThan(20)
    expect(similarityScore(phoneStroke(byId('wave')), byId('star'))).toBeLessThan(20)
    // 照著畫的分數一定高過畫成別的
    expect(similarityScore(phoneStroke(byId('heart')), byId('heart'))).toBeGreaterThan(
      similarityScore(phoneStroke(byId('circle')), byId('heart')),
    )
  })

  it('點太少或太短（誤觸）0 分', () => {
    expect(similarityScore([{ x: 0.5, y: 0.5 }], byId('star'))).toBe(0)
    expect(
      similarityScore(
        [
          { x: 0.5, y: 0.5 },
          { x: 0.51, y: 0.5 },
        ],
        byId('star'),
      ),
    ).toBe(0)
  })
})

describe('042 一筆畫：流程', () => {
  function drawShape(L: LineDrawLogic, id: string, pts: Pt[], t: number) {
    L.penDown(id, pts[0], t)
    pts.slice(1).forEach((p) => L.penMove(id, p, true, t))
    return L.penMove(id, pts[pts.length - 1], false, t)
  }

  it('題目不重複，一筆從按下到放開，放開時評分', () => {
    const L = new LineDrawLogic(['a', 'b'], seq(), 40)
    expect(new Set(L.shapes.map((s) => s.id)).size).toBe(ROUNDS)
    const score = drawShape(L, 'a', phoneStroke(L.shape), 1)
    expect(score).toBeGreaterThanOrEqual(85)
    expect(L.drawers.get('a')!.current).toBeNull()
    expect(L.drawers.get('a')!.roundScore).toBe(score)
    expect(L.penDown('ghost', { x: 0, y: 0 }, 1)).toBe(false)
  })

  it('可重畫，以最後一筆為準；誤觸的短筆畫不取代', () => {
    const L = new LineDrawLogic(['a'], seq(), 40)
    drawShape(L, 'a', phoneStroke(L.shape), 1)
    const good = L.drawers.get('a')!.roundScore!
    drawShape(L, 'a', [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.95 }], 2)
    expect(L.drawers.get('a')!.roundScore!).toBeLessThan(good)
    const worse = L.drawers.get('a')!.roundScore
    // 輕點一下（tap + 放開）不算
    L.penDown('a', { x: 0.5, y: 0.5 }, 3)
    expect(L.penMove('a', { x: 0.5, y: 0.5 }, false, 3)).toBeNull()
    expect(L.drawers.get('a')!.roundScore).toBe(worse)
  })

  it('沒收到 tap 也能從 drag down=1 開始；心跳重送同一點不重複加點', () => {
    const L = new LineDrawLogic(['a'], seq(), 40)
    L.penMove('a', { x: 0.2, y: 0.2 }, true, 1)
    L.penMove('a', { x: 0.2, y: 0.2 }, true, 1.25)
    L.penMove('a', { x: 0.4, y: 0.2 }, true, 1.3)
    expect(L.drawers.get('a')!.current!.length).toBe(2)
  })

  it('按著太久沒輸入視為放開；斷線也結束筆畫', () => {
    const L = new LineDrawLogic(['a', 'b'], seq(), 40)
    const pts = phoneStroke(L.shape)
    L.penDown('a', pts[0], 1)
    pts.forEach((p) => L.penMove('a', p, true, 1))
    expect(L.advance(1 + STALE_SEC / 2).stale).toEqual([])
    expect(L.advance(1 + STALE_SEC + 0.01).stale).toEqual(['a'])
    expect(L.drawers.get('a')!.roundScore).toBeGreaterThan(80)
    L.penDown('b', pts[0], 2)
    pts.forEach((p) => L.penMove('b', p, true, 2))
    L.release('b')
    expect(L.drawers.get('b')!.current).toBeNull()
    expect(L.drawers.get('b')!.roundScore).toBeGreaterThan(80)
  })

  it('時間到收題：畫到一半的也算，沒畫的 0 分；公布後換下一題、清空筆畫', () => {
    const L = new LineDrawLogic(['a', 'b'], seq(), 40)
    const pts = phoneStroke(L.shape)
    L.penDown('a', pts[0], 1)
    pts.forEach((p) => L.penMove('a', p, true, DRAW_TIME - 0.5))
    expect(L.advance(DRAW_TIME).ev).toBe('reveal')
    expect(L.drawers.get('a')!.history[0]).toBeGreaterThan(80)
    expect(L.drawers.get('b')!.history[0]).toBe(0)
    // 公布中不收輸入
    expect(L.penDown('b', pts[0], DRAW_TIME + 0.1)).toBe(false)
    expect(L.advance(DRAW_TIME + REVEAL_TIME).ev).toBe('next')
    expect(L.round).toBe(1)
    expect(L.drawers.get('a')!.last).toBeNull()
    expect(L.drawers.get('a')!.roundScore).toBeNull()
  })

  it('4 題後結束，總分 = 各題相加；總時長 38 秒內', () => {
    const L = new LineDrawLogic(['a', 'b'], seq(), 40)
    let t = 0
    for (let r = 0; r < ROUNDS; r++) {
      drawShape(L, 'a', phoneStroke(L.shape), t + 1)
      drawShape(L, 'b', [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.2 }], t + 1)
      t += DRAW_TIME
      expect(L.advance(t).ev).toBe('reveal')
      t += REVEAL_TIME
      expect(L.advance(t).ev).toBe(r === ROUNDS - 1 ? 'over' : 'next')
    }
    expect(t).toBeLessThanOrEqual(40)
    expect(L.isOver()).toBe(true)
    const s = L.scores()
    expect(s.a).toBe(L.drawers.get('a')!.history.reduce((x, y) => x + y, 0))
    expect(s.a).toBeGreaterThan(s.b)
    expect(L.details().a).toContain('分')
  })

  it('總時間到強制結束；同分（都沒畫）同分數', () => {
    const L = new LineDrawLogic(['a', 'b'], seq(), 5)
    expect(L.advance(5).ev).toBe('over')
    expect(L.isOver()).toBe(true)
    expect(L.scores()).toEqual({ a: 0, b: 0 })
  })
})
