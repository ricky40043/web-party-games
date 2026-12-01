import { describe, expect, it } from 'vitest'
import { DRAW_WINDOW, fallbackHoldMs, makeWaits, MAX_WAIT, MIN_WAIT, QuickDrawLogic, RESULT_SHOW, ROUNDS, WAIT_BUDGET } from './logic'

/** 把遊戲推進到某一輪的「拔槍！」：回傳信號的伺服器時間 */
function toSignal(g: QuickDrawLogic, t: number, serverMs: number) {
  g.tick(t, serverMs)
  return g.signalMs
}

describe('012 西部快槍手', () => {
  it('等待秒數在 2～5 秒之間，總和不超過預算（30 秒內比得完）', () => {
    for (let seed = 0; seed < 50; seed++) {
      let x = seed * 9301 + 49297
      const rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280)
      const w = makeWaits(rnd)
      expect(w).toHaveLength(ROUNDS)
      w.forEach((v) => {
        expect(v).toBeGreaterThanOrEqual(MIN_WAIT)
        expect(v).toBeLessThanOrEqual(MAX_WAIT)
      })
      expect(w.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(WAIT_BUDGET + 1e-9)
      expect(WAIT_BUDGET + ROUNDS * (DRAW_WINDOW + RESULT_SHOW)).toBeLessThanOrEqual(30)
    }
    // 全部取最大也會被壓回預算
    expect(makeWaits(() => 0.999).reduce((a, b) => a + b, 0)).toBeCloseTo(WAIT_BUDGET)
  })

  it('信號前揮動 = 偷跑；信號後依反應時間給 3/2/1 分', () => {
    const g = new QuickDrawLogic(['a', 'b', 'c', 'd', 'e'], [2, 2, 2, 2, 2], 30)
    expect(g.phase).toBe('wait')
    expect(g.swing('e', 500)).toBe('false-start')
    expect(g.swing('e', 600)).toBeNull() // 出局後不再算
    g.tick(1.9, 1900)
    expect(g.phase).toBe('wait')
    expect(toSignal(g, 2, 2000)).toBe(2000)
    expect(g.phase).toBe('draw')
    expect(g.swing('b', 2300)).toBe('react')
    expect(g.swing('a', 2250)).toBe('react') // 封包晚到但實際比較早：以輸入時間為準
    expect(g.swing('a', 2260)).toBeNull() // 每輪只算第一槍
    expect(g.swing('c', 2400)).toBe('react')
    // d 沒反應 → 視窗結束
    g.tick(2 + DRAW_WINDOW, 3500)
    expect(g.phase).toBe('result')
    expect(g.lastResults.a).toEqual({ kind: 'react', ms: 250, rank: 1, points: 3 })
    expect(g.lastResults.b).toMatchObject({ rank: 2, points: 2 })
    expect(g.lastResults.c).toMatchObject({ rank: 3, points: 1 })
    expect(g.lastResults.d).toEqual({ kind: 'miss' })
    expect(g.lastResults.e).toEqual({ kind: 'false-start' })
    const s = g.scores()
    expect(Math.floor(s.a)).toBe(3)
    expect(Math.floor(s.b)).toBe(2)
    expect(Math.floor(s.c)).toBe(1)
    expect(Math.floor(s.d)).toBe(0)
    expect(Math.floor(s.e)).toBe(0)
  })

  it('封包在信號後才到、但輸入時間早於信號，也算偷跑', () => {
    const g = new QuickDrawLogic(['a', 'b'], [2, 2, 2, 2, 2], 30)
    toSignal(g, 2, 10_000)
    expect(g.swing('a', 9_990)).toBe('false-start')
    expect(g.swing('b', 10_200)).toBe('react')
  })

  it('替代操作：信號前就先按住、信號後才放開，算偷跑', () => {
    expect(fallbackHoldMs({ power: 0.5, fallback: true })).toBe(450)
    expect(fallbackHoldMs({ power: 0.5 })).toBe(0)
    const g = new QuickDrawLogic(['a', 'b'], [2, 2, 2, 2, 2], 30)
    toSignal(g, 2, 10_000)
    // a 按住 900ms，在信號後 300ms 放開 → 按下時間在信號前
    expect(g.swing('a', 10_300, 900)).toBe('false-start')
    // b 信號後 250ms 按下、按住 100ms 放開
    expect(g.swing('b', 10_350, 100)).toBe('react')
  })

  it('所有人都反應或出局就提早結束該輪，5 輪後遊戲結束', () => {
    const g = new QuickDrawLogic(['a', 'b'], [2, 2, 2, 2, 2], 30)
    let t = 0
    let ms = 0
    for (let r = 0; r < ROUNDS; r++) {
      t += 2.001
      ms = t * 1000
      g.tick(t, ms)
      expect(g.phase).toBe('draw')
      g.swing('a', ms + 200)
      g.swing('b', ms + 300)
      t += 0.05
      g.tick(t, t * 1000)
      expect(g.phase).toBe('result')
      t += RESULT_SHOW + 0.001
      g.tick(t, t * 1000)
    }
    expect(g.isOver()).toBe(true)
    const s = g.scores()
    expect(Math.floor(s.a)).toBe(15)
    expect(Math.floor(s.b)).toBe(10)
    expect(g.details().a).toContain('15 分')
    expect(g.details().a).toContain('1.00 秒')
  })

  it('同分時總反應時間短的分數較高；完全相同反應時間同名次', () => {
    const g = new QuickDrawLogic(['a', 'b', 'c'], [2, 2, 2, 2, 2], 30)
    toSignal(g, 2, 2000)
    g.swing('a', 2200)
    g.swing('b', 2200)
    g.swing('c', 2500)
    g.tick(2.1, 2100)
    expect(g.lastResults.a).toMatchObject({ rank: 1, points: 3 })
    expect(g.lastResults.b).toMatchObject({ rank: 1, points: 3 })
    expect(g.lastResults.c).toMatchObject({ rank: 3, points: 1 })
    expect(g.scores().a).toBe(g.scores().b)

    const h = new QuickDrawLogic(['a', 'b'], [2, 2, 2, 2, 2], 30)
    // 第 1 輪 a 快，第 2 輪 b 快但 a 比較慢很多 → 同分比時間
    toSignal(h, 2, 2000)
    h.swing('a', 2200)
    h.swing('b', 2300)
    h.tick(2.1, 0)
    h.tick(2.1 + RESULT_SHOW + 0.001, 0)
    toSignal(h, 2.1 + RESULT_SHOW + 2.01, 10_000)
    h.swing('b', 10_200)
    h.swing('a', 10_900)
    h.tick(10, 0)
    const s = h.scores()
    expect(Math.floor(s.a)).toBe(Math.floor(s.b))
    expect(s.b).toBeGreaterThan(s.a)
  })

  it('時間到就結束；沒人動的人 0 分；不在名單的人不算', () => {
    const g = new QuickDrawLogic(['a', 'b'], [2, 2, 2, 2, 2], 30)
    expect(g.swing('ghost', 0)).toBeNull()
    toSignal(g, 2, 2000)
    g.swing('a', 2100)
    g.tick(30, 30_000)
    expect(g.isOver()).toBe(true)
    expect(g.swing('b', 30_100)).toBeNull()
    const s = g.scores()
    expect(Math.floor(s.a)).toBe(3)
    expect(Math.floor(s.b)).toBe(0)
    expect(s.a).toBeGreaterThan(s.b)
  })

  it('結果階段揮動不算偷跑', () => {
    const g = new QuickDrawLogic(['a', 'b'], [2, 2, 2, 2, 2], 30)
    toSignal(g, 2, 2000)
    g.tick(2 + DRAW_WINDOW, 3500)
    expect(g.phase).toBe('result')
    expect(g.swing('a', 3600)).toBeNull()
    g.tick(2 + DRAW_WINDOW + RESULT_SHOW + 0.001, 4700)
    expect(g.phase).toBe('wait')
    expect(g.players.get('a')!.falseStart).toBe(false)
  })
})
