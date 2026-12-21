import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  CHARGE_SEC,
  CLEAR_SEC,
  FIRST_ENEMIES,
  GREEN_HP,
  MAX_ENEMIES,
  MIN_ALLIES,
  RED_HP,
  STUN,
  SnowLogic,
  enemiesFor,
  powerOf,
  range,
} from './logic'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`)
const make = (n = 1, duration = 120) => new SnowLogic(ids(n), duration, seededRandom(n + 7))

/** 讓綠衣電腦先不動作，方便測試 */
function freezeGreens(l: SnowLogic) {
  for (const g of l.greens()) {
    g.thinkAt = 1e9
    g.bot = false
  }
}

describe('299 雪球大亂鬥（Snowcraft 闖關合作）', () => {
  it('真人全在紅隊、各控一個小孩；不到 3 人由電腦補到 3 人，1～8 人都能開局', () => {
    for (let n = 1; n <= 8; n++) {
      const l = make(n)
      const reds = l.reds()
      expect(reds.filter((f) => !f.bot).map((f) => f.id)).toEqual(ids(n))
      expect(reds).toHaveLength(Math.max(MIN_ALLIES, n))
      expect(l.greens()).toHaveLength(FIRST_ENEMIES)
      for (const f of reds) expect(f.hp).toBe(RED_HP)
      for (const f of l.greens()) expect(f.hp).toBe(GREEN_HP)
    }
  })

  it('每關多一個綠衣，最多 14 個', () => {
    expect(enemiesFor(1)).toBe(3)
    expect(enemiesFor(2)).toBe(4)
    expect(enemiesFor(40)).toBe(MAX_ENEMIES)
  })

  it('按越久丟越遠；蓄力不到 0.15 秒丟不出去', () => {
    expect(powerOf(CHARGE_SEC)).toBe(1)
    expect(powerOf(CHARGE_SEC * 3)).toBe(1)
    expect(range(powerOf(0.3))).toBeLessThan(range(powerOf(1.2)))
    const l = make(1)
    expect(l.throw('p1', 1, 0, 0.05)).toBe(false)
    expect(l.throw('p1', 1, 0, 0.5)).toBe(true)
    expect(l.shots[0].distance).toBeCloseTo(range(0.5), 6)
  })

  it('蓄力時站定：搖桿推不動，瞄準方向跟著手指', () => {
    const l = make(1)
    freezeGreens(l)
    const p = l.fighter('p1')!
    const x0 = p.x
    l.aim('p1', 0, 1)
    l.axis('p1', 1, 0)
    l.advance(0.5)
    expect(p.x).toBe(x0)
    expect(p.aimY).toBeCloseTo(1, 6)
    expect(l.charge(p)).toBeGreaterThan(0.3)
    l.cancelAim('p1')
    l.axis('p1', 1, 0)
    l.advance(0.8)
    expect(p.x).toBeGreaterThan(x0 + 0.5)
  })

  it('紅隊不能越過中線', () => {
    const l = make(1)
    freezeGreens(l)
    for (let t = 0.1; t < 8; t += 0.1) {
      l.axis('p1', 1, 0)
      l.advance(t)
    }
    expect(l.fighter('p1')!.x).toBeLessThan(0)
  })

  it('綠衣中 3 次倒下、紅衣中 2 次倒下；暈的時候不會再被打', () => {
    const l = make(1)
    freezeGreens(l)
    const p = l.fighter('p1')!
    const g = l.greens()[0]
    p.x = -2
    p.y = 0
    g.x = 4
    g.y = 0
    const hitG = () => {
      l.fighter('p1')!.stunUntil = 0
      l.throw('p1', 1, 0, (6 - 3) / 15)
      l.advance(l.now + 0.6)
    }
    hitG()
    expect(g.hp).toBe(GREEN_HP - 1)
    // 暈眩中再丟一球，不扣血
    l.throw('p1', 1, 0, (6 - 3) / 15)
    l.advance(l.now + 0.5)
    expect(g.hp).toBe(GREEN_HP - 1)
    l.advance(l.now + STUN)
    hitG()
    l.advance(l.now + STUN)
    hitG()
    expect(g.hp).toBe(0)
    expect(l.fighter('p1')!.hits).toBe(3)
    // 紅衣中 2 次
    const ev = []
    for (let k = 0; k < 2; k++) {
      p.stunUntil = 0
      g.hp = 1
      g.stunUntil = 0
      g.x = 4
      l.throw(g.id, -1, 0, (6 - 3) / 15)
      ev.push(...l.advance(l.now + 0.6))
      l.advance(l.now + STUN)
    }
    expect(p.hp).toBe(0)
  })

  it('綠衣全倒就過關：倒下的紅隊在下一關復活補滿血，下一關多一個綠衣', () => {
    const l = make(2)
    freezeGreens(l)
    l.fighter('p2')!.hp = 0
    for (const g of l.greens()) g.hp = 0
    const ev = l.advance(0.1)
    expect(ev).toContainEqual({ type: 'clear', level: 1 })
    expect(l.phase).toBe('clear')
    const next = l.advance(0.1 + CLEAR_SEC + 0.1)
    expect(next).toContainEqual({ type: 'level', level: 2 })
    expect(l.level).toBe(2)
    expect(l.greens()).toHaveLength(FIRST_ENEMIES + 1)
    for (const f of l.reds()) expect(f.hp).toBe(RED_HP)
    expect(l.cleared).toBe(1)
  })

  it('紅隊全倒或時間到就結束；分數＝過關數×100＋自己命中×10', () => {
    const l = make(2)
    l.cleared = 2
    l.fighter('p1')!.hits = 3
    for (const f of l.reds()) f.hp = 0
    expect(l.advance(0.1)).toContainEqual({ type: 'over', level: 1 })
    expect(l.finished).toBe(true)
    expect(l.scores()).toEqual({ p1: 230, p2: 200 })
    const t = make(1, 5)
    t.advance(6)
    expect(t.finished).toBe(true)
  })

  it('電腦自己打一整局：會丟球、有人被打中，不會出現 NaN，也不會越過中線', () => {
    for (const n of [1, 4, 8]) {
      const l = make(n, 120)
      let hits = 0
      for (let t = 0.05; t <= 120 && !l.finished; t += 0.05) {
        hits += l.advance(t).filter((e) => e.type === 'hit').length
        for (const f of l.fighters) {
          expect(Number.isFinite(f.x) && Number.isFinite(f.y)).toBe(true)
          if (f.hp > 0) expect(f.team === 'red' ? f.x < 0 : f.x > 0).toBe(true)
        }
      }
      expect(hits).toBeGreaterThan(3)
    }
  })
  it('房主可以設定從第幾關開始，綠衣人數跟著關卡', () => {
    const L = new SnowLogic(['a'], 120, () => 0.5, 3)
    expect(L.level).toBe(3)
    expect(L.fighters.filter(f => f.team === 'green').length).toBe(enemiesFor(3))
  })
})

it('重複放開不會連發，滿足最短蓄力間隔後可再投',()=>{
 const l=make(2)
 expect(l.throw('p1',1,0,1)).toBe(true)
 expect(l.throw('p1',1,0,1)).toBe(false)
 expect(l.throw('p2',1,0,1)).toBe(true)
 l.advance(.1)
 expect(l.throw('p1',1,0,.2)).toBe(false)
 l.advance(.3)
 expect(l.throw('p1',1,0,.2)).toBe(true)
})
