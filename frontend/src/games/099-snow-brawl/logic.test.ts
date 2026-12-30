import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { CH_HP, COOLDOWN_MS, KING_R, MAX_TURNS, PREP, SnowBrawlLogic, kingHpFor } from './logic'

const DT = 1 / 60

function run(g: SnowBrawlLogic, from: number, to: number) {
  const ev = []
  for (let t = from; t < to; t += DT) ev.push(...g.step(DT, t))
  return ev
}

/** 把射手放在目標正左方、面向右，丟一顆一定會中的雪球 */
function aimAt(g: SnowBrawlLogic, shooter: string, target: string) {
  const s = g.fighter(shooter)!
  const t = g.fighter(target)!
  s.x = t.x - 300
  s.y = t.y
  s.vx = s.vy = 0
  t.vx = t.vy = 0
  s.faceX = 1
  s.faceY = 0
}

describe('099 雪球大亂鬥', () => {
  it('每段一位雪人王，血量依挑戰方人數，體型較大', () => {
    for (let n = 2; n <= 8; n++) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const g = new SnowBrawlLogic(ids, 60, seededRandom(n))
      expect(g.turns).toBe(Math.min(n, MAX_TURNS))
      expect(new Set(g.order).size).toBe(g.turns)
      const king = g.fighter(g.king)!
      expect(king.king).toBe(true)
      expect(king.r).toBe(KING_R)
      expect(king.hp).toBe(kingHpFor(n - 1))
      expect(g.fighters.filter((f) => !f.king).every((f) => f.hp === CH_HP)).toBe(true)
    }
  })

  it('準備期不能丟；丟雪球有 1 秒冷卻（以伺服器時間判斷）', () => {
    const g = new SnowBrawlLogic(['a', 'b'], 60, seededRandom(1))
    expect(g.throwBall('a', 0, 0.5)).toBeNull()
    run(g, 0, PREP + 0.1)
    expect(g.throwBall('a', 5000, PREP + 0.1)).not.toBeNull()
    expect(g.throwBall('a', 5000 + COOLDOWN_MS - 1, PREP + 0.2)).toBeNull()
    expect(g.throwBall('a', 5000 + COOLDOWN_MS, PREP + 0.2)).not.toBeNull()
    expect(g.throwBall('ghost', 9000, PREP + 0.2)).toBeNull()
  })

  it('搖桿決定面向，雪球朝面向飛；同陣營不會互相打中', () => {
    const g = new SnowBrawlLogic(['a', 'b', 'c'], 60, seededRandom(2))
    const ch = g.fighters.filter((f) => !f.king)
    run(g, 0, PREP)
    g.setStick(ch[0].id, 0, 1) // 往上推 → 面向畫面上方
    run(g, PREP, PREP + 0.1)
    expect(ch[0].faceY).toBeLessThan(-0.9)
    // 挑戰者打挑戰者：不扣血
    g.setStick(ch[0].id, 0, 0)
    aimAt(g, ch[0].id, ch[1].id)
    g.throwBall(ch[0].id, 10000, PREP + 0.1)
    run(g, PREP + 0.1, PREP + 1)
    expect(ch[1].hp).toBe(CH_HP)
  })

  it('雪人王打中挑戰者 3 次出局；全部出局雪人王贏、提早換段', () => {
    const g = new SnowBrawlLogic(['a', 'b'], 60, seededRandom(3))
    const king = g.king
    const ch = g.fighters.find((f) => !f.king)!
    run(g, 0, PREP)
    let t = PREP
    const events = []
    for (let i = 0; i < CH_HP; i++) {
      aimAt(g, king, ch.id)
      expect(g.throwBall(king, 10000 + i * 2000, t)).not.toBeNull()
      events.push(...run(g, t, t + 0.9))
      t += 0.9
    }
    expect(events.filter((e) => e.type === 'hit').length).toBe(CH_HP)
    expect(events.some((e) => e.type === 'segmentEnd' && e.kingWon === true)).toBe(true)
    expect(g.segIndex).toBe(1)
    const s = g.tally.get(king)!
    // 命中 3/3 → 60，存活滿 → 40
    expect(s.points).toBeCloseTo(100)
    expect(s.kingHits).toBe(3)
    // 挑戰者 0 命中、存活比例 < 1
    expect(g.tally.get(ch.id)!.points).toBeGreaterThan(0)
    expect(g.tally.get(ch.id)!.points).toBeLessThan(40)
  })

  it('雪人王被打到 0 血挑戰方贏，挑戰者存活滿分＋命中分（最多 90）', () => {
    const g = new SnowBrawlLogic(['a', 'b'], 60, seededRandom(4))
    const king = g.fighter(g.king)!
    const ch = g.fighters.find((f) => !f.king)!
    run(g, 0, PREP)
    king.hp = 1
    aimAt(g, ch.id, king.id)
    g.throwBall(ch.id, 10000, PREP)
    const ev = run(g, PREP, PREP + 1)
    expect(ev.some((e) => e.type === 'segmentEnd' && e.kingWon === false)).toBe(true)
    const p = g.tally.get(ch.id)!
    expect(p.hitsOnKing).toBe(1)
    // 1 次命中 ÷ 分攤量 6 × 60 = 10，存活 40
    expect(p.points).toBeCloseTo(50)
  })

  it('時間到結束；沒人互打時每人分數 = 存活分相加，雪人王與挑戰方一樣尺度', () => {
    const g = new SnowBrawlLogic(['a', 'b', 'c'], 60, seededRandom(5))
    run(g, 0, 60.05)
    expect(g.isOver(60.05)).toBe(true)
    expect(g.scores()).toEqual({ a: 120, b: 120, c: 120 })
    expect(g.details().a).toContain('打中雪人王 0 次・120 分')
  })

  it('斷線放開搖桿；名單外輸入被忽略', () => {
    const g = new SnowBrawlLogic(['a', 'b'], 60, seededRandom(6))
    g.setStick('a', 1, 0)
    expect(g.sticks.get('a').x).toBe(1)
    g.release('a')
    expect(g.sticks.get('a').x).toBe(0)
    g.setStick('ghost', 1, 0)
    expect(g.sticks.get('ghost').x).toBe(0)
  })
})
