import { describe, expect, it } from 'vitest'
import {
  BOSS_R,
  DEFEAT_BONUS,
  DIVE_RADIUS,
  END_DELAY,
  FIELD,
  JUMP_TIME,
  REST_TIME,
  STOMP_POINTS,
  STUN_TIME,
  StingerStompLogic,
  bossHp,
  survivalBonus,
} from './logic'

const DT = 0.02

function run(l: StingerStompLogic, from: number, seconds: number, each?: (now: number) => void) {
  let now = from
  const steps = Math.round(seconds / DT)
  for (let i = 0; i < steps; i++) {
    now += DT
    l.step(DT, now)
    each?.(now)
  }
  return now
}

/** 跑到魔王進入指定狀態 */
function runUntil(l: StingerStompLogic, from: number, state: string, limit = 20) {
  let now = from
  while (l.boss.state !== state && now - from < limit) {
    now += DT
    l.step(DT, now)
  }
  return now
}

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)

describe('102-stinger-stomp', () => {
  it('魔王血量依人數縮放，2～8 人都在場內出生', () => {
    for (const n of [2, 5, 8]) {
      const l = new StingerStompLogic(ids(n), 90, () => 0.3)
      expect(l.boss.hp).toBe(bossHp(n))
      for (const h of l.heroes.values()) {
        expect(h.x).toBeGreaterThan(FIELD.left)
        expect(h.x).toBeLessThan(FIELD.right)
        expect(h.y).toBeGreaterThan(FIELD.top)
        expect(h.y).toBeLessThan(FIELD.bottom)
      }
    }
    expect(bossHp(8)).toBeGreaterThan(bossHp(2))
  })

  it('跳躍 0.6 秒、空中不能再跳、落地後可以再跳', () => {
    const l = new StingerStompLogic(ids(2), 90, () => 0.5)
    expect(l.jump('p0', 0)).toBe(true)
    expect(l.jump('p0', 0.1)).toBe(false)
    let now = run(l, 0, JUMP_TIME - 0.1)
    expect(l.heroes.get('p0')!.air).toBeGreaterThan(0)
    now = run(l, now, 0.2)
    expect(l.heroes.get('p0')!.air).toBe(0)
    expect(l.jump('p0', now)).toBe(true)
    expect(l.jump('nobody', now)).toBe(false)
  })

  it('魔王循環：盤旋 → 紅圈預告 1 秒 → 俯衝 → 喘氣 2 秒 → 起飛', () => {
    const l = new StingerStompLogic(ids(3), 90, () => 0.5)
    let now = runUntil(l, 0, 'warn')
    const warnAt = now
    now = runUntil(l, now, 'dive')
    expect(now - warnAt).toBeCloseTo(1.0, 1)
    now = runUntil(l, now, 'rest')
    const restAt = now
    now = runUntil(l, now, 'takeoff')
    expect(now - restAt).toBeCloseTo(REST_TIME, 1)
    now = runUntil(l, now, 'hover')
    expect(l.boss.state).toBe('hover')
  })

  it('站在紅圈內被俯衝壓到會暈 1.5 秒並計一次被擊中；空中的人不會被打', () => {
    const l = new StingerStompLogic(ids(2), 90, () => 0.5)
    let now = runUntil(l, 0, 'dive')
    const b = l.boss
    const p0 = l.heroes.get('p0')!
    const p1 = l.heroes.get('p1')!
    p0.x = b.tx
    p0.y = b.ty
    p0.vx = p0.vy = 0
    p1.x = b.tx + 20
    p1.y = b.ty
    p1.vx = p1.vy = 0
    for (const h of [p0, p1]) {
      h.hits = 0
      h.stun = 0
      h.invuln = 0
      h.air = 0
    }
    l.needles = []
    l.jump('p1', now)
    now = runUntil(l, now, 'rest')
    expect(p0.hits).toBe(1)
    expect(p0.stun).toBeGreaterThan(STUN_TIME - 0.1)
    expect(p1.hits).toBe(0)
    // 暈眩中不能跳
    expect(l.jump('p0', now)).toBe(false)
    // 紅圈外的距離不會被打
    expect(DIVE_RADIUS).toBeLessThan(BOSS_R * 2)
  })

  it('喘氣時落地與魔王重疊 = 踩踏造成 1 點傷害；沒喘氣時落在牠下方不算', () => {
    const l = new StingerStompLogic(ids(2), 90, () => 0.5)
    const p0 = l.heroes.get('p0')!
    // 盤旋中跳到魔王底下：不算
    p0.x = l.boss.x
    p0.y = l.boss.y
    l.jump('p0', 0)
    let now = run(l, 0, JUMP_TIME + 0.05)
    expect(p0.stomps).toBe(0)

    now = runUntil(l, now, 'rest')
    p0.x = l.boss.x + BOSS_R * 0.5
    p0.y = l.boss.y
    p0.vx = p0.vy = 0
    p0.stun = 0
    p0.invuln = 0
    const hp = l.boss.hp
    expect(l.jump('p0', now)).toBe(true)
    now = run(l, now, JUMP_TIME + 0.05)
    expect(p0.stomps).toBe(1)
    expect(l.boss.hp).toBe(hp - 1)
  })

  it('毒針放射直線飛行，命中地面上的玩家會暈', () => {
    const l = new StingerStompLogic(ids(2), 90, () => 0.5)
    let now = 0
    while (l.needles.length === 0 && now < 5) {
      now += DT
      l.step(DT, now)
    }
    expect(l.needles.length).toBeGreaterThanOrEqual(10)
    const n = l.needles[0]
    const p0 = l.heroes.get('p0')!
    p0.x = n.x + n.vx * 0.1
    p0.y = n.y + n.vy * 0.1
    p0.vx = p0.vy = 0
    run(l, now, 0.2)
    expect(p0.hits).toBe(1)
  })

  it('打倒魔王後延遲 1.5 秒結束，全員 +200；分數 = 踩踏×100 + 存活加成', () => {
    const l = new StingerStompLogic(ids(2), 90, () => 0.5)
    let now = runUntil(l, 0, 'rest')
    l.boss.hp = 1
    const p1 = l.heroes.get('p1')!
    p1.x = l.boss.x
    p1.y = l.boss.y
    p1.stun = 0
    p1.invuln = 0
    l.jump('p1', now)
    now = run(l, now, JUMP_TIME + 0.05)
    expect(l.boss.hp).toBe(0)
    expect(l.defeatedAt).not.toBeNull()
    expect(l.isOver(now)).toBe(false)
    expect(l.jump('p0', now)).toBe(false)
    now = run(l, now, END_DELAY + 0.1)
    expect(l.isOver(now)).toBe(true)
    const p0 = l.heroes.get('p0')!
    const s = l.scores()
    expect(s.p1).toBe(STOMP_POINTS * p1.stomps + survivalBonus(p1.hits) + DEFEAT_BONUS)
    expect(s.p0).toBe(STOMP_POINTS * p0.stomps + survivalBonus(p0.hits) + DEFEAT_BONUS)
    expect(s.p1).toBeGreaterThan(s.p0)
  })

  it('存活加成：被擊中越少越多，最低 0；同樣表現同分', () => {
    expect(survivalBonus(0)).toBe(50)
    expect(survivalBonus(2)).toBe(30)
    expect(survivalBonus(9)).toBe(0)
    const l = new StingerStompLogic(ids(3), 90, () => 0.5)
    const s = l.scores()
    expect(s.p0).toBe(s.p1)
    expect(s.p1).toBe(s.p2)
    expect(Object.keys(l.details())).toHaveLength(3)
  })

  it('時間到就結束；斷線歸零搖桿', () => {
    const l = new StingerStompLogic(ids(2), 5, () => 0.5)
    l.setStick('p0', 1, 0)
    l.clearInput('p0')
    expect(l.stick.get('p0')).toEqual({ x: 0, y: 0 })
    const now = run(l, 0, 5.1)
    expect(l.isOver(now)).toBe(true)
    expect(l.ended).toBe(true)
  })

  it('搖桿 y 往上為正：玩家往畫面上方移動', () => {
    const l = new StingerStompLogic(ids(2), 90, () => 0.5)
    const p0 = l.heroes.get('p0')!
    const y0 = p0.y
    l.setStick('p0', 0, 1)
    run(l, 0, 0.3)
    expect(p0.y).toBeLessThan(y0)
  })
})
