import { describe, expect, it } from 'vitest'
import { ALL_PRESSED_DELAY, describeDiff, INTRO, LATE, MAX_T, MIN_T, MISS, REVEAL, ROUNDS, StopwatchLogic } from './logic'

/** 以 1/60 秒推進到 until（含），模擬每個 frame */
function runTo(g: StopwatchLogic, from: number, until: number) {
  for (let t = from; t < until; t += 1 / 60) g.tick(t)
  g.tick(until)
  return until
}

describe('023 盲停碼錶', () => {
  it('目標秒數在 5～10 秒之間，第一輪照亂數走', () => {
    const g = new StopwatchLogic(['a'], 30, [0.6, 0.6, 0.6])
    expect(g.target).toBe(8)
    expect(new StopwatchLogic(['a'], 30, [0, 0, 0]).target).toBe(MIN_T)
    const hi = new StopwatchLogic(['a'], 30, [1, 1, 1]).target
    expect(hi).toBeLessThanOrEqual(MAX_T)
    expect(hi).toBeGreaterThanOrEqual(MIN_T)
  })

  it('intro 結束才開始計時；誤差 = |按下秒數 − 目標|；每輪只算第一下', () => {
    const g = new StopwatchLogic(['a', 'b'], 30, [0.4, 0.4, 0.4]) // 目標 7
    expect(g.press('a', 0.5, 0.5)).toBeNull() // intro 中
    runTo(g, 0, INTRO)
    expect(g.phase).toBe('run')
    expect(g.runStart).toBeCloseTo(INTRO)
    expect(g.press('a', INTRO + 6.7, INTRO + 6.75)).toBeCloseTo(0.3)
    expect(g.press('a', INTRO + 7, INTRO + 7)).toBeNull()
    expect(g.press('b', INTRO + 7.5, INTRO + 7.6)).toBeCloseTo(0.5)
    expect(g.entries.get('a')![0].diff).toBeCloseTo(-0.3)
    expect(describeDiff(g.entries.get('a')![0])).toBe('早 0.30 秒')
    expect(describeDiff(g.entries.get('b')![0])).toBe('晚 0.50 秒')
    expect(g.press('ghost', INTRO + 7, INTRO + 7)).toBeNull()
  })

  it('全員按完稍等一下就公布，接著進下一輪', () => {
    const g = new StopwatchLogic(['a', 'b'], 30, [0.4, 0.4, 0.4])
    let t = runTo(g, 0, INTRO)
    g.press('a', INTRO + 7, INTRO + 7)
    g.press('b', INTRO + 7.1, INTRO + 7.1)
    t = runTo(g, t, INTRO + 7.1 + ALL_PRESSED_DELAY + 0.02)
    expect(g.phase).toBe('reveal')
    runTo(g, t, t + REVEAL + 0.05)
    expect(g.phase).toBe('intro')
    expect(g.round).toBe(1)
  })

  it('沒按或超過期限才按，該輪誤差 = 5 秒；公布期間才收到但按在期限內的仍補記', () => {
    const g = new StopwatchLogic(['a', 'b', 'c'], 30, [0, 0, 0]) // 目標 5
    let t = runTo(g, 0, INTRO)
    expect(g.press('a', INTRO + 5 + LATE + 0.1, INTRO + 5 + LATE + 0.1)).toBeNull()
    t = runTo(g, t, INTRO + 5 + LATE + 0.02)
    expect(g.phase).toBe('reveal')
    expect(g.entries.get('a')![0].error).toBe(MISS)
    expect(describeDiff(g.entries.get('a')![0])).toContain('沒按')
    // b 在期限前按下，但主畫面在公布時才收到
    expect(g.press('b', INTRO + 5 + 1, t + 0.1)).toBeCloseTo(1)
    expect(g.entries.get('b')![0].error).toBeCloseTo(1)
    expect(g.entries.get('c')![0].error).toBe(MISS)
  })

  it('3 輪即使都沒人按、目標都抽最長，也會在時間內跑完', () => {
    const g = new StopwatchLogic(['a', 'b'], 30, [1, 1, 1])
    runTo(g, 0, 30 - 0.05)
    expect(g.phase).toBe('done')
    expect(g.targets).toHaveLength(ROUNDS)
    g.targets.forEach((x) => expect(x).toBeGreaterThanOrEqual(MIN_T))
    expect(g.scores()).toEqual({ a: MISS * ROUNDS, b: MISS * ROUNDS })
    expect(g.isOver(29)).toBe(true)
  })

  it('總誤差越小越好；同樣誤差同分；時間到強制結束', () => {
    const g = new StopwatchLogic(['a', 'b', 'c'], 30, [0.2, 0.5, 0.8])
    let t = 0
    for (let r = 0; r < ROUNDS; r++) {
      t = runTo(g, t, g.phaseStart + INTRO)
      const s = g.runStart
      const target = g.target
      g.press('a', s + target + 0.1, s + target + 0.1)
      g.press('b', s + target - 0.1, s + target - 0.1)
      g.press('c', s + target + 1, s + target + 1)
      t = runTo(g, t, s + target + 1 + ALL_PRESSED_DELAY + 0.05)
      expect(g.phase).toBe('reveal')
      t = runTo(g, t, g.phaseStart + REVEAL + 0.02)
    }
    expect(g.phase).toBe('done')
    const sc = g.scores()
    expect(sc.a).toBeCloseTo(0.3)
    expect(sc.a).toBe(sc.b)
    expect(sc.c).toBeCloseTo(3)
    expect(g.details().c).toBe('總誤差 3.00 秒')

    const h = new StopwatchLogic(['a'], 30, [0.5, 0.5, 0.5])
    h.tick(30)
    expect(h.isOver(30)).toBe(true)
    expect(h.scores().a).toBe(MISS * ROUNDS)
  })
})
