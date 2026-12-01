import { describe, expect, it } from 'vitest'
import { BURST, LEAK_PER_SEC, MIN_GAP_MS, SodaShakeLogic, zoneOf } from './logic'

describe('021 搖搖汽水', () => {
  it('每次搖晃壓力 + 2 + power × 4，力道會被夾在 0..1', () => {
    const g = new SodaShakeLogic(['a'], 25)
    expect(g.shake('a', 0.6, 0, 1)).toBe('ok')
    expect(g.bottles.get('a')!.pressure).toBeCloseTo(4.4)
    g.shake('a', 1, 100, 1)
    expect(g.bottles.get('a')!.pressure).toBeCloseTo(10.4)
    g.shake('a', 5, 200, 1) // 異常值當 1
    expect(g.bottles.get('a')!.pressure).toBeCloseTo(16.4)
    g.shake('a', -3, 300, 1)
    expect(g.bottles.get('a')!.pressure).toBeCloseTo(18.4)
    expect(g.shake('ghost', 1, 0, 1)).toBeNull()
  })

  it('太快的重複輸入不算', () => {
    const g = new SodaShakeLogic(['a'], 25)
    g.shake('a', 0, 1000, 1)
    expect(g.shake('a', 0, 1000 + MIN_GAP_MS - 1, 1)).toBeNull()
    expect(g.shake('a', 0, 1000 + MIN_GAP_MS, 1)).toBe('ok')
    expect(g.bottles.get('a')!.shakes).toBe(2)
  })

  it('壓力會自然下降但不低於 0，時間到之後凍結', () => {
    const g = new SodaShakeLogic(['a'], 25)
    for (let i = 0; i < 5; i++) g.shake('a', 1, i * 100, 1) // 30
    g.tick(2, 3)
    expect(g.bottles.get('a')!.pressure).toBeCloseTo(30 - 2 * LEAK_PER_SEC)
    g.tick(100, 103) // 只算到 25 秒為止：3→25 秒共洩 22
    expect(g.bottles.get('a')!.pressure).toBeCloseTo(28 - 22 * LEAK_PER_SEC)
    const z = new SodaShakeLogic(['a'], 100)
    z.shake('a', 0, 0, 0)
    z.tick(50, 50) // 不低於 0
    expect(z.bottles.get('a')!.pressure).toBe(0)
    const h = new SodaShakeLogic(['a'], 25)
    for (let i = 0; i < 5; i++) h.shake('a', 1, i * 100, 1)
    h.tick(1, 25.5) // 24.5→25.5：只有前半秒在時間內
    expect(h.bottles.get('a')!.pressure).toBeCloseTo(29.5)
    h.tick(1, 26.5)
    expect(h.bottles.get('a')!.pressure).toBeCloseTo(29.5)
  })

  it('超過 100 就爆開：分數 0，之後不能再搖', () => {
    const g = new SodaShakeLogic(['a', 'b'], 25)
    let r: string | null = null
    let t = 0
    while (r !== 'burst') r = g.shake('a', 1, (t += 100), 2)
    expect(g.bottles.get('a')!.pressure).toBeGreaterThan(BURST)
    expect(g.bottles.get('a')!.burstAt).toBe(2)
    expect(g.shake('a', 1, (t += 100), 2)).toBeNull()
    expect(g.scores().a).toBe(0)
    expect(g.details().a).toContain('爆')
    expect(zoneOf(g.bottles.get('a')!)).toBe('burst')
  })

  it('剛好 100 不會爆', () => {
    const g = new SodaShakeLogic(['a'], 25)
    for (let i = 0; i < 25; i++) g.shake('a', 0.5, i * 100, 1) // 每次 +4，共 100
    expect(g.bottles.get('a')!.pressure).toBeCloseTo(100)
    expect(g.bottles.get('a')!.burst).toBe(false)
  })

  it('分數就是時間到時的壓力，安全高區排在較低壓力前面', () => {
    const g = new SodaShakeLogic(['a', 'b', 'c'], 25)
    for (let i = 0; i < 15; i++) g.shake('a', 1, i * 100, 1) // 90
    for (let i = 0; i < 10; i++) g.shake('b', 1, i * 100, 1) // 60
    for (let i = 0; i < 17; i++) g.shake('c', 1, i * 100, 1) // 102 → 爆
    const s = g.scores()
    expect(s.a).toBe(90)
    expect(s.b).toBe(60)
    expect(s.c).toBe(0)
    expect(g.details().a).toContain('安全高區')
    expect(zoneOf(g.bottles.get('b')!)).toBe('mid')
  })

  it('全員爆開提早結束；時間到結束；同分（都沒搖）同分數', () => {
    const g = new SodaShakeLogic(['a', 'b'], 25)
    expect(g.isOver(5)).toBe(false)
    expect(g.isOver(25)).toBe(true)
    expect(g.scores()).toEqual({ a: 0, b: 0 })
    expect(g.shake('a', 1, 0, 25)).toBeNull()
    const h = new SodaShakeLogic(['a', 'b'], 25)
    for (const id of ['a', 'b']) for (let i = 0; i < 20; i++) h.shake(id, 1, i * 100, 1)
    expect(h.isOver(1)).toBe(true)
  })
})
