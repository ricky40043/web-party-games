import { describe, expect, it } from 'vitest'
import { CRUSH_BONUS, FALLBACK_POWER, GROWTH, makeRocks, MIN_GAP_SEC, SnowballLogic, START_R, stepOf } from './logic'

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648
    return s / 2147483648
  }
}

describe('022 雪球滾滾', () => {
  it('每搖一下前進 3 + power×5、半徑 +0.4%', () => {
    const g = new SnowballLogic(['a'], 25, [])
    expect(g.shake('a', 1, false, 0).ok).toBe(true)
    const p = g.players.get('a')!
    expect(p.x).toBeCloseTo(8)
    expect(p.r).toBeCloseTo(START_R * GROWTH)
    g.shake('a', 0, false, 1)
    expect(p.x).toBeCloseTo(11)
    // 力道超出範圍會被夾住
    g.shake('a', 5, false, 2)
    expect(p.x).toBeCloseTo(19)
    g.shake('a', NaN, false, 3)
    expect(p.x).toBeCloseTo(22)
  })

  it('替代操作力道固定 0.6', () => {
    const g = new SnowballLogic(['a'], 25, [])
    g.shake('a', 1, true, 0)
    expect(g.players.get('a')!.x).toBeCloseTo(stepOf(FALLBACK_POWER))
  })

  it('太快的重送不算、未知玩家不算、時間到不算', () => {
    const g = new SnowballLogic(['a'], 25, [])
    expect(g.shake('a', 0.5, false, 1).ok).toBe(true)
    expect(g.shake('a', 0.5, false, 1 + MIN_GAP_SEC / 2).ok).toBe(false)
    expect(g.shake('ghost', 0.5, false, 2).ok).toBe(false)
    expect(g.shake('a', 0.5, false, 25, 25).ok).toBe(false)
    expect(g.players.get('a')!.shakes).toBe(1)
  })

  it('平均力道不超過石頭硬度就壓過去並沾更多雪', () => {
    const g = new SnowballLogic(['a'], 25, [{ x: 40, hardness: 0.5 }])
    for (let i = 0; i < 10; i++) g.shake('a', 0.4, false, i) // 每下 5，第 8 下到 40
    const p = g.players.get('a')!
    expect(p.crushes).toBe(1)
    expect(p.smashes).toBe(0)
    expect(p.r).toBeCloseTo(START_R * GROWTH ** 10 * CRUSH_BONUS)
  })

  it('太用力（雪球太小）撞到石頭碎掉一半累積的雪', () => {
    const g = new SnowballLogic(['a'], 25, [{ x: 40, hardness: 0.5 }])
    const res = [0, 1, 2, 3, 4].map((i) => g.shake('a', 1, false, i)) // 每下 8，第 5 下到 40
    const last = res[4]
    expect(last.ok && last.smashed.length).toBe(1)
    const p = g.players.get('a')!
    expect(p.r).toBeCloseTo(START_R + (START_R * GROWTH ** 5 - START_R) / 2)
    expect(p.smashes).toBe(1)
    // 每顆石頭只算一次
    const after = g.shake('a', 1, false, 5)
    expect(after.ok && after.smashed.length + after.crushed.length).toBe(0)
  })

  it('門檻以上一顆石頭時的大小為基準：撞碎一次後還能壓過下一顆', () => {
    const g = new SnowballLogic(['a'], 25, [
      { x: 40, hardness: 0.5 },
      { x: 80, hardness: 0.5 },
    ])
    for (let i = 0; i < 5; i++) g.shake('a', 1, false, i) // x=40 撞碎
    for (let i = 5; i < 13; i++) g.shake('a', 0.4, false, i) // 再走 40 到 80，力道 0.4 < 0.5
    const p = g.players.get('a')!
    expect(p.smashes).toBe(1)
    expect(p.crushes).toBe(1)
  })

  it('同種子石頭相同；輕輕搖比一直用力搖最後更大', () => {
    const rocks = makeRocks(seeded(3))
    expect(rocks.length).toBeGreaterThan(10)
    expect(makeRocks(seeded(3))).toEqual(rocks)
    expect(rocks.every((r) => r.hardness >= 0.45 && r.hardness <= 1)).toBe(true)
    const g = new SnowballLogic(['soft', 'hard'], 25, rocks)
    for (let i = 0; i < 150; i++) {
      g.shake('soft', 0.3, false, i * 0.1)
      g.shake('hard', 1, false, i * 0.1)
    }
    expect(g.players.get('hard')!.x).toBeGreaterThan(g.players.get('soft')!.x)
    expect(g.diameter('soft')).toBeGreaterThan(g.diameter('hard'))
  })

  it('分數 = 直徑（cm），沒搖的人同分', () => {
    const g = new SnowballLogic(['a', 'b', 'c'], 25, [])
    for (let i = 0; i < 10; i++) g.shake('a', 0.5, false, i)
    const s = g.scores()
    expect(s.a).toBeCloseTo(Math.round(START_R * GROWTH ** 10 * 20) / 10)
    expect(s.b).toBe(START_R * 2)
    expect(s.b).toBe(s.c)
    expect(g.details().a).toContain('cm')
    expect(g.isOver(24.9)).toBe(false)
    expect(g.isOver(25)).toBe(true)
  })
})
