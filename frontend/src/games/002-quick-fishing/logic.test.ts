import { describe, expect, it } from 'vitest'
import { GRACE_SEC, QuickFishingLogic, RESULT_SEC, ROUNDS, WAIT_MAX, WAIT_MIN, WINDOW_MS } from './logic'

const fixed = (v: number) => () => v

/** 推進到「！」出現；回傳信號的遊戲時間（秒）與伺服器時間（ms） */
function toBite(g: QuickFishingLogic, t: number, serverMs = 100000) {
  const at = t + g.currentWait
  expect(g.tick(at, serverMs)).toBe('bite')
  expect(g.signalMs).toBe(serverMs)
  return at
}

describe('002 快手釣魚', () => {
  it('等待時間介於 2～6 秒，所有輪由 random 決定', () => {
    expect(new QuickFishingLogic(['a'], 45, fixed(0)).waits).toEqual(Array(ROUNDS).fill(WAIT_MIN))
    const g = new QuickFishingLogic(['a'], 45, fixed(0.999))
    g.waits.forEach((w) => {
      expect(w).toBeGreaterThanOrEqual(WAIT_MIN)
      expect(w).toBeLessThan(WAIT_MAX)
    })
  })

  it('等待中不會提早出現「！」', () => {
    const g = new QuickFishingLogic(['a', 'b'], 45, fixed(0.5))
    g.start(0)
    expect(g.tick(g.currentWait - 0.01, 0)).toBeNull()
    expect(g.phase).toBe('wait')
    expect(g.tick(g.currentWait, 5000)).toBe('bite')
  })

  it('依反應時間排名給 5 / 3 / 1 分，超過 1.5 秒沒釣到', () => {
    const g = new QuickFishingLogic(['a', 'b', 'c', 'd', 'e'], 45, fixed(0))
    g.start(0)
    toBite(g, 0, 10000)
    expect(g.press('b', 10250)).toBe('caught')
    expect(g.press('a', 10200)).toBe('caught') // 輸入時間較早，即使較晚送到也是第一
    expect(g.press('c', 10900)).toBe('caught')
    expect(g.press('d', 10000 + WINDOW_MS + 1)).toBe('late')
    expect(g.press('a', 10300)).toBe('ignored') // 同一輪只算第一下
    expect(g.tick(2 + WINDOW_MS / 1000 + GRACE_SEC, 0)).toBe('result')
    expect(g.entries.get('a')!.points).toBe(5)
    expect(g.entries.get('b')!.points).toBe(3)
    expect(g.entries.get('c')!.points).toBe(1)
    expect(g.entries.get('d')!.points).toBe(0)
    expect(g.entries.get('e')!.status).toBe('miss')
    expect(g.fastest()).toEqual({ id: 'a', reaction: 200 })
  })

  it('「！」之前按、或反應 < 100ms 都算偷跑，本輪 0 分且不能再按', () => {
    const g = new QuickFishingLogic(['a', 'b', 'c'], 45, fixed(0))
    g.start(0)
    expect(g.press('a', 500)).toBe('early')
    toBite(g, 0, 10000)
    expect(g.press('a', 10300)).toBe('ignored')
    expect(g.press('b', 10099)).toBe('early')
    expect(g.press('c', 10100)).toBe('caught')
    // 全員都有結果就直接結算
    expect(g.tick(2.2, 0)).toBe('result')
    expect(g.entries.get('a')!.points).toBe(0)
    expect(g.entries.get('b')!.points).toBe(0)
    expect(g.entries.get('c')!.points).toBe(5)
  })

  it('全員都偷跑時跳過「！」直接結算', () => {
    const g = new QuickFishingLogic(['a', 'b'], 45, fixed(0))
    g.start(0)
    g.press('a', 1)
    g.press('b', 2)
    expect(g.tick(0.5, 0)).toBe('result')
  })

  it('反應時間相同給同分', () => {
    const g = new QuickFishingLogic(['a', 'b', 'c'], 45, fixed(0))
    g.start(0)
    toBite(g, 0, 0)
    g.press('a', 300)
    g.press('b', 300)
    g.press('c', 400)
    g.tick(2.1, 0)
    expect(g.entries.get('a')!.points).toBe(5)
    expect(g.entries.get('b')!.points).toBe(5)
    expect(g.entries.get('c')!.points).toBe(1)
  })

  it('跑完 5 輪結束，總分相同時總反應時間小者略高', () => {
    const g = new QuickFishingLogic(['a', 'b', 'c'], 999, fixed(0))
    g.start(0)
    let t = 0
    for (let r = 0; r < ROUNDS; r++) {
      expect(g.round).toBe(r)
      t = toBite(g, t, 0)
      // a、b 輪流拿第一：a 總共 3 次第一（5+5+5+3+3=21），b 2 次（5+5+3+3+3=19）
      const aFirst = r % 2 === 0
      g.press('a', aFirst ? 200 : 300)
      g.press('b', aFirst ? 300 : 200)
      t += WINDOW_MS / 1000 + GRACE_SEC + 0.001
      expect(g.tick(t, 0)).toBe('result')
      t += RESULT_SEC + 0.001
      expect(g.tick(t, 0)).toBe(r === ROUNDS - 1 ? 'done' : 'next')
    }
    expect(g.isOver()).toBe(true)
    const s = g.scores()
    expect(s.a).toBeGreaterThan(s.b)
    expect(s.b).toBeGreaterThan(s.c)
    expect(Math.round(s.a)).toBe(21)
    expect(s.c).toBe(0)
    expect(g.details().a).toBe('5 條魚・平均 240 ms')
    expect(g.details().c).toBe('0 條魚')

    // 同分比總反應時間
    const h = new QuickFishingLogic(['x', 'y'], 45, fixed(0))
    h.totals.set('x', { points: 10, fish: 3, totalReaction: 900 })
    h.totals.set('y', { points: 10, fish: 3, totalReaction: 1200 })
    const hs = h.scores()
    expect(hs.x).toBeGreaterThan(hs.y)
    expect(hs.y).toBeGreaterThan(9.9)
  })

  it('時間到就結束，進行中的「！」那輪照樣結算已釣到的人', () => {
    const g = new QuickFishingLogic(['a', 'b'], 10, fixed(0))
    g.start(0)
    toBite(g, 0, 0)
    g.press('a', 400)
    expect(g.tick(10, 0)).toBe('done')
    expect(g.isOver()).toBe(true)
    expect(g.totals.get('a')!.points).toBe(5)
    expect(g.press('b', 500)).toBe('ignored')
    expect(g.tick(11, 0)).toBeNull()
  })

  it('不在名單的人輸入無效', () => {
    const g = new QuickFishingLogic(['a'], 45, fixed(0))
    g.start(0)
    expect(g.press('ghost', 0)).toBe('ignored')
    expect(Object.keys(g.scores())).toEqual(['a'])
  })
})
