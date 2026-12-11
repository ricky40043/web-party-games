import { describe, expect, it } from 'vitest'
import {
  MASK,
  MIN_REVEAL,
  POINTS,
  REVEAL_TIME,
  ROUND_TIME,
  ROUNDS,
  ScratchLogic,
  THEMES,
  WRONG_LOCK,
  cellAt,
  makeCard,
  revealed,
  scratchLine,
  type Pt,
} from './logic'

const seq = () => {
  let i = 0
  return () => (i++ * 0.618) % 1
}
const center = (cell: number): Pt => ({ x: ((cell % 3) + 0.5) / 3, y: (Math.floor(cell / 3) + 0.5) / 3 })

/** 來回刮滿某一格 */
function scrub(L: ScratchLogic, id: string, cell: number, now: number) {
  const c = center(cell)
  L.tap(id, { x: c.x - 0.15, y: c.y - 0.15 }, now)
  for (let k = 0; k <= 6; k++) {
    const y = c.y - 0.15 + k * 0.05
    L.drag(id, { x: c.x - 0.15, y }, true, now)
    L.drag(id, { x: c.x + 0.15, y }, true, now)
  }
  L.drag(id, { x: c.x + 0.15, y: c.y + 0.15 }, false, now)
}
/** 點一下（按下＋原地放開） */
function click(L: ScratchLogic, id: string, cell: number, now: number) {
  const c = center(cell)
  L.tap(id, c, now)
  return L.drag(id, c, false, now)
}

describe('043 刮刮樂：刮卡', () => {
  it('每張卡恰好一格是目標，其餘是誘餌', () => {
    const rnd = seq()
    for (const t of THEMES) {
      const card = makeCard(t, rnd)
      expect(card.cells.filter((c) => c === t.target).length).toBe(1)
      expect(card.cells[card.target]).toBe(t.target)
      expect(card.mask.length).toBe(MASK * MASK)
    }
  })

  it('稀疏的拖曳點也會刮成連續的線', () => {
    const card = makeCard(THEMES[0], seq())
    scratchLine(card.mask, { x: 0.02, y: 0.5 }, { x: 0.98, y: 0.5 })
    expect(revealed(card.mask, 3)).toBeGreaterThan(0.3)
    expect(revealed(card.mask, 4)).toBeGreaterThan(0.3)
    expect(revealed(card.mask, 5)).toBeGreaterThan(0.3)
    expect(revealed(card.mask, 0)).toBe(0)
    expect(cellAt({ x: 1, y: 1 })).toBe(8)
    expect(cellAt({ x: 0, y: 0.5 })).toBe(3)
  })

  it('每人的卡片圖案位置不同（偷看沒用）', () => {
    const L = new ScratchLogic(['a', 'b', 'c', 'd'], seq(), 30)
    const targets = new Set([...L.players.values()].map((s) => s.card.target))
    expect(targets.size).toBeGreaterThan(1)
    expect(new Set(L.themes.map((t) => t.target)).size).toBe(ROUNDS)
  })
})

describe('043 刮刮樂：確認', () => {
  it('還沒刮開就點不算答（當作在刮）；刮開後點目標得分', () => {
    const L = new ScratchLogic(['a', 'b'], seq(), 30)
    const t = L.players.get('a')!.card.target
    expect(click(L, 'a', t, 1).result).toBe('none')
    scrub(L, 'a', t, 1)
    expect(revealed(L.players.get('a')!.card.mask, t)).toBeGreaterThan(MIN_REVEAL)
    const r = click(L, 'a', t, 1.5)
    expect(r).toEqual({ result: 'correct', rank: 1, points: POINTS[0] })
    expect(L.hasFound('a')).toBe(true)
    // 找到後不再收輸入
    expect(L.tap('a', center(t), 1.6)).toBe(false)
  })

  it('拖曳刮卡的那一筆（按下時會送 tap）不算確認', () => {
    const L = new ScratchLogic(['a'], seq(), 30)
    const t = L.players.get('a')!.card.target
    scrub(L, 'a', t, 1)
    const c = center(t)
    L.tap('a', c, 1.2)
    L.drag('a', { x: c.x + 0.2, y: c.y }, true, 1.2)
    expect(L.drag('a', { x: c.x + 0.2, y: c.y }, false, 1.2).result).toBe('none')
    // 按下後小幅抖動仍算點一下
    L.tap('a', c, 1.3)
    L.drag('a', { x: c.x + 0.02, y: c.y + 0.01 }, true, 1.3)
    expect(L.drag('a', { x: c.x + 0.02, y: c.y + 0.01 }, false, 1.3).result).toBe('correct')
  })

  it('點錯鎖 2 秒，鎖定中刮不動也點不了', () => {
    const L = new ScratchLogic(['a', 'b'], seq(), 30)
    const s = L.players.get('a')!
    const wrong = (s.card.target + 1) % 9
    scrub(L, 'a', wrong, 1)
    expect(click(L, 'a', wrong, 1)).toEqual({ result: 'wrong', cell: wrong })
    expect(L.isLocked('a', 1 + WRONG_LOCK - 0.1)).toBe(true)
    const before = revealed(s.card.mask, s.card.target)
    expect(L.tap('a', center(s.card.target), 2)).toBe(false)
    expect(revealed(s.card.mask, s.card.target)).toBe(before)
    expect(L.isLocked('a', 1 + WRONG_LOCK)).toBe(false)
    expect(L.tap('a', center(s.card.target), 1 + WRONG_LOCK)).toBe(true)
  })

  it('依先後 100 / 80 / 65 分', () => {
    const L = new ScratchLogic(['a', 'b', 'c', 'd'], seq(), 30)
    const order = ['c', 'a', 'd']
    order.forEach((id, k) => {
      const t = L.players.get(id)!.card.target
      scrub(L, id, t, 1 + k * 0.1)
      click(L, id, t, 1 + k * 0.1)
    })
    expect(L.scores()).toEqual({ a: 80, b: 0, c: 100, d: 65 })
  })
})

describe('043 刮刮樂：流程', () => {
  it('全員找到提早公布；時間到也公布；公布後換新卡', () => {
    const L = new ScratchLogic(['a', 'b'], seq(), 30)
    for (const id of ['a', 'b']) {
      const t = L.players.get(id)!.card.target
      scrub(L, id, t, 1)
      click(L, id, t, 1)
    }
    expect(L.advance(1.1)).toBe('reveal')
    expect(L.advance(1.1 + REVEAL_TIME)).toBe('next')
    const s = L.players.get('a')!
    expect(s.foundRank).toBeNull()
    expect(s.card.mask.every((v) => v === 1)).toBe(true)
    expect(L.advance(1.1 + REVEAL_TIME + ROUND_TIME - 0.01)).toBe('none')
    expect(L.advance(1.1 + REVEAL_TIME + ROUND_TIME)).toBe('reveal')
  })

  it('斷線的人不擋全員找到，且放開手指', () => {
    const L = new ScratchLogic(['a', 'b'], seq(), 30)
    L.tap('b', { x: 0.5, y: 0.5 }, 0.5)
    L.release('b')
    expect(L.players.get('b')!.last).toBeNull()
    const t = L.players.get('a')!.card.target
    scrub(L, 'a', t, 1)
    click(L, 'a', t, 1)
    expect(L.advance(1.1)).toBe('reveal')
  })

  it(`${ROUNDS} 題在 30 秒內跑完，總分相加；同分同分數`, () => {
    const L = new ScratchLogic(['a', 'b'], seq(), 30)
    let t = 0
    for (let r = 0; r < ROUNDS; r++) {
      const tg = L.players.get('a')!.card.target
      scrub(L, 'a', tg, t + 1)
      click(L, 'a', tg, t + 1)
      t += ROUND_TIME
      expect(L.advance(t)).toBe('reveal')
      t += REVEAL_TIME
      expect(L.advance(t)).toBe(r === ROUNDS - 1 ? 'over' : 'next')
    }
    expect(t).toBeLessThanOrEqual(30)
    expect(L.isOver()).toBe(true)
    expect(L.scores()).toEqual({ a: POINTS[0] * ROUNDS, b: 0 })
    expect(L.details().a).toContain(`找到 ${ROUNDS} 張`)
    const M = new ScratchLogic(['a', 'b'], seq(), 30)
    expect(M.advance(30)).toBe('over')
    expect(M.scores()).toEqual({ a: 0, b: 0 })
  })
})

describe('043-scratch-card: ranked by when the player tapped', () => {
  it('a find that arrives later but was tapped earlier takes first place', () => {
    const L = new ScratchLogic(['a', 'b'], seq(), 30)
    const ta = L.players.get('a')!.card.target, tb = L.players.get('b')!.card.target
    scrub(L, 'a', ta, 1); scrub(L, 'b', tb, 1)
    // b's tap at 2.0 s arrives first, a's tap at 1.9 s arrives afterwards
    expect(click(L, 'b', tb, 2.0)).toMatchObject({ result: 'correct', rank: 1, points: POINTS[0] })
    expect(click(L, 'a', ta, 1.9)).toMatchObject({ result: 'correct', rank: 1, points: POINTS[0] })
    expect(L.players.get('b')!.foundRank).toBe(2)
    expect(L.scores().b).toBe(POINTS[1]); expect(L.scores().a).toBe(POINTS[0])
  })
})
