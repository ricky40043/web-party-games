import { describe, it, expect } from 'vitest'
import { SnowLogic, SNOW_OBSTACLES, range, reload, STUN } from './logic'

const make = (ids = ['a', 'b', 'c'], size = 5) => new SnowLogic(ids, 60, () => 0.5, size)

describe('SnowCraft team battle', () => {
  it('balances odd human rosters and fills both teams', () => {
    for (let n = 1; n <= 8; n++) {
      for (const size of [5, 10]) {
        const l = make(Array.from({ length: n }, (_, i) => String(i)), size)
        expect(l.counts()).toEqual({ red: size, blue: size })
        expect(l.fighters.filter((f) => !f.bot)).toHaveLength(n)
        expect(
          Math.abs(
            l.fighters.filter((f) => !f.bot && f.team === 'red').length -
              l.fighters.filter((f) => !f.bot && f.team === 'blue').length,
          ),
        ).toBeLessThanOrEqual(1)
      }
    }
  })

  it('has no throw cooldown and long range travels farther', () => {
    expect(range(0.2)).toBeLessThan(range(1))
    expect(reload(0.2)).toBe(0)
    expect(reload(1)).toBe(0)
    const l = make()
    expect(l.throw('a', 1, 0, 0.2)).toBe(true)
    // 取消冷卻時間後可立刻連發第二球
    expect(l.throw('a', 1, 0, 1)).toBe(true)
    expect(l.shots).toHaveLength(2)
    expect(l.throw('b', 1, 0, NaN)).toBe(false)
  })

  it('blocks fighters and low snowballs with arena obstacles', () => {
    const l = make(['a', 'b'])
    const center = SNOW_OBSTACLES[0]
    expect(center.x).toBe(0)
    expect(center.y).toBe(0)

    const a = l.fighter('a')!
    const b = l.fighter('b')!
    // 把其他機器人移開避免干擾
    for (const f of l.fighters) {
      if (f.bot) {
        f.x = f.team === 'red' ? -14 : 14
        f.y = 8
        f.thinkAt = 1000
      }
    }

    // 角色往中央雪堡走會被阻擋在碰撞半徑之外
    a.x = -center.r - 0.6
    a.y = 0
    l.axis(a.id, 1, 0)
    l.advance(0.4)
    expect(Math.hypot(a.x - center.x, a.y - center.y)).toBeGreaterThanOrEqual(center.r + 0.5)

    // 低平雪球往中央雪堡射去會被障礙物擋下，不會打中雪堡後的敵人
    a.x = -center.r - 1.2
    a.y = 0
    b.x = center.r + 1.2
    b.y = 0
    expect(l.throw(a.id, 1, 0, 0.2)).toBe(true)
    const hits = l.advance(l.now + 0.5)
    expect(hits.some((h) => h.obstacle && h.id === center.id)).toBe(true)
    expect(b.hp).toBe(3)
  })

  it('three hits eliminate; stun blocks extra hits and action', () => {
    const l = make(['a', 'b'])
    const a = l.fighter('a')!,
      b = l.fighter('b')!
    // 放在無障礙物的空曠處（y = -7.5）
    a.x = -2
    a.y = -7.5
    b.x = 0
    b.y = -7.5
    for (const f of l.fighters) {
      if (f.bot) {
        f.x = f.team === a.team ? -14 : 14
        f.y = 8
        f.thinkAt = 1000
      }
    }
    const fire = () => {
      expect(l.throw(a.id, 1, 0, 0.1)).toBe(true)
      l.advance(l.now + 0.18)
    }
    fire()
    expect(b.hp).toBe(2)
    expect(l.throw(b.id, -1, 0, 0.2)).toBe(false)
    l.axis(b.id, 1, 0)
    expect(b.vx).toBe(0)
    fire()
    expect(b.hp).toBe(2)
    l.advance(l.now + STUN)
    fire()
    expect(b.hp).toBe(1)
    l.advance(l.now + STUN)
    fire()
    expect(b.hp).toBe(0)
    expect(l.throw(b.id, -1, 0, 0.2)).toBe(false)
    expect(a.hp).toBe(3)
  })

  it('friendly fire does not damage teammates', () => {
    const l = make(['a', 'b'])
    const a = l.fighter('a')!
    a.x = -2
    a.y = -7.5
    const ally = l.fighters.find((f) => f.bot && f.team === a.team)!
    ally.bot = false
    ally.x = 0
    ally.y = -7.5
    for (const f of l.fighters) {
      if (f !== a && f !== ally) {
        f.x = -14
        f.y = 8
        f.thinkAt = 1000
      }
    }
    expect(l.throw(a.id, 1, 0, 0.2)).toBe(true)
    l.advance(0.4)
    expect(ally.hp).toBe(3)
  })

  it('bots actually move and throw during play', () => {
    const l = make(['a'])
    const bot = l.fighters.find((f) => f.bot)!
    const start = bot.x
    l.advance(3)
    expect(bot.x).not.toBe(start)
    expect(l.fighters.some((f) => f.bot && f.thrownAt > 0)).toBe(true)
  })

  it('expires stale movement and respects timer', () => {
    const l = make()
    const a = l.fighter('a')!
    a.x = -2
    a.y = -7.5
    l.axis(a.id, 1, 0)
    l.advance(1)
    expect(a.x).toBeLessThan(1.5)
    expect(a.vx).toBe(0)
    l.advance(60)
    expect(l.finished).toBe(true)
  })

  it('scores team survivors correctly despite unequal human counts', () => {
    const l = make()
    l.fighters.find((f) => f.bot && f.team === 'blue')!.hp = 0
    const s = l.scores()
    const t = l.teams()
    const totals = { red: 0, blue: 0 }
    for (const f of l.fighters.filter((f) => !f.bot)) totals[f.team] += s[f.id]
    expect(totals).toEqual({ red: 60, blue: 48 })
    expect(Object.keys(t)).toHaveLength(3)
    expect(l.winner()).toBe('red')
  })

  it('ends on full elimination and freezes results', () => {
    const l = make()
    for (const f of l.fighters) if (f.team === 'red') f.hp = 0
    l.advance(0.1)
    expect(l.finished).toBe(true)
    expect(l.winner()).toBe('blue')
    const c = l.counts()
    l.advance(60)
    expect(l.counts()).toEqual(c)
  })
})
