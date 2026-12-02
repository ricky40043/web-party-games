import { describe, expect, it } from 'vitest'
import {
  BOSS_R,
  CX,
  CY,
  END_DELAY,
  INVULN_TIME,
  OUT_PENALTY,
  PLAYER_R,
  RESPAWN_DELAY,
  RESPAWN_INSET,
  RING_R,
  SumoBossLogic,
  WIN_BONUS,
  WINDUP_TIME,
  bossMass,
} from './logic'

const DT = 1 / 60
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)

function lcg(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

/** 合作策略：繞到魔王左側，一起往右推 */
function teamSticks(l: SumoBossLogic) {
  const b = l.boss
  for (const id of l.ids) {
    const w = l.wrestlers.get(id)!
    let tx = b.x
    let ty = b.y
    if (w.x > b.x - BOSS_R * 0.5) {
      const side = w.y >= b.y ? 1 : -1
      tx = b.x - BOSS_R - PLAYER_R - 30
      ty = b.y + side * (BOSS_R + PLAYER_R + 20)
    }
    const dx = tx - w.x
    const dy = ty - w.y
    const d = Math.hypot(dx, dy) || 1
    l.setStick(id, dx / d, -dy / d)
  }
}

function run(l: SumoBossLogic, from: number, seconds: number, each?: () => void) {
  let now = from
  const steps = Math.round(seconds / DT)
  for (let i = 0; i < steps && !l.isOver(now); i++) {
    each?.()
    now += DT
    l.step(DT, now)
  }
  return now
}

describe('104-sumo-boss', () => {
  it('魔王質量依人數縮放，2～8 人都在土俵內出生', () => {
    for (const n of [2, 5, 8]) {
      const l = new SumoBossLogic(ids(n), 90, () => 0.5)
      expect(l.boss.m).toBe(bossMass(n))
      for (const w of l.wrestlers.values()) expect(Math.hypot(w.x - CX, w.y - CY)).toBeLessThan(RING_R)
    }
    expect(bossMass(8)).toBeGreaterThan(bossMass(2))
  })

  it('全員從同一邊合作推，2／4／8 人都能在時限內把魔王推出圈外', () => {
    for (const n of [2, 4, 8]) {
      const l = new SumoBossLogic(ids(n), 90, lcg(7))
      run(l, 0, 90, () => teamSticks(l))
      expect(l.wonAt, `n=${n}`).not.toBeNull()
      // 推得動但不會秒殺
      expect(l.wonAt!, `n=${n}`).toBeGreaterThan(15)
    }
  })

  it('只有一個人推推不出去（4 人局）', () => {
    const l = new SumoBossLogic(ids(4), 40, lcg(3))
    run(l, 0, 40, () => {
      teamSticks(l)
      for (const id of ['p1', 'p2', 'p3']) l.setStick(id, 0, 0)
    })
    expect(l.wonAt).toBeNull()
  })

  it('推魔王會累計推力貢獻；沒碰魔王的人是 0', () => {
    const l = new SumoBossLogic(ids(2), 90, () => 0.5)
    l.boss.dur = 1e9
    const p0 = l.wrestlers.get('p0')!
    p0.x = CX - BOSS_R - PLAYER_R - 5
    p0.y = CY
    const p1 = l.wrestlers.get('p1')!
    p1.x = CX + 300
    p1.y = CY + 250
    l.setStick('p0', 1, 0)
    run(l, 0, 2)
    expect(p0.push).toBeGreaterThan(0)
    expect(l.pushPoints('p0')).toBeGreaterThan(0)
    expect(p1.push).toBe(0)
    expect(l.boss.x).toBeGreaterThan(CX)
  })

  it('魔王預告 0.8 秒後衝撞，把箭頭方向上的玩家撞飛', () => {
    const l = new SumoBossLogic(ids(2), 90, () => 0.0)
    l.boss.dur = 0.01
    const p0 = l.wrestlers.get('p0')!
    p0.x = CX + 250
    p0.y = CY
    const p1 = l.wrestlers.get('p1')!
    p1.x = CX - 300
    p1.y = CY + 200
    let now = run(l, 0, 0.05)
    expect(l.boss.state).toBe('windup')
    expect(l.boss.targetId).toBe('p0')
    expect(l.boss.dirX).toBeGreaterThan(0.9)
    let slammed = false
    let t = 0
    while (t < WINDUP_TIME + 0.6) {
      now += DT
      t += DT
      const ev = l.step(DT, now)
      if (ev.slams.some((s) => s.id === 'p0')) slammed = true
    }
    expect(slammed).toBe(true)
    expect(p0.vx).toBeGreaterThan(0)
  })

  it('玩家出圈：計一次、2 秒後在出圈處的邊緣重生並短暫無敵', () => {
    const l = new SumoBossLogic(ids(2), 90, () => 0.5)
    l.boss.dur = 1e9
    const p0 = l.wrestlers.get('p0')!
    p0.x = CX + RING_R - 5
    p0.y = CY
    l.setStick('p0', 1, 0)
    let now = 0
    for (let i = 0; i < 60 && !p0.out; i++) {
      now += DT
      l.step(DT, now)
    }
    expect(p0.out).toBe(true)
    expect(p0.outs).toBe(1)
    l.setStick('p0', 0, 0)
    now = run(l, now, RESPAWN_DELAY + 0.05)
    expect(p0.out).toBe(false)
    expect(Math.hypot(p0.x - CX, p0.y - CY)).toBeCloseTo(RING_R - RESPAWN_INSET, 0)
    expect(p0.x).toBeGreaterThan(CX)
    expect(p0.invuln).toBeGreaterThan(INVULN_TIME - 0.2)
  })

  it('魔王出圈 = 勝利，1.5 秒後結束；分數 = 推力 − 出圈 × 20 + 勝利獎勵', () => {
    const l = new SumoBossLogic(ids(2), 90, () => 0.5)
    l.wrestlers.get('p1')!.outs = 2
    l.wrestlers.get('p0')!.push = 5000
    l.boss.x = CX + RING_R + 1
    let now = run(l, 0, 0.05)
    expect(l.wonAt).not.toBeNull()
    expect(l.isOver(now)).toBe(false)
    now = run(l, now, END_DELAY + 0.1)
    expect(l.isOver(now)).toBe(true)
    const s = l.scores()
    expect(s.p0).toBe(l.pushPoints('p0') + WIN_BONUS)
    expect(s.p1).toBe(l.pushPoints('p1') - 2 * OUT_PENALTY + WIN_BONUS)
    expect(s.p0).toBeGreaterThan(s.p1)
    expect(l.details().p0).toContain('推出魔王')
  })

  it('時間到結束（沒推出去沒有獎勵）；體力隨時間下降；斷線歸零', () => {
    const l = new SumoBossLogic(ids(3), 5, () => 0.5)
    expect(l.stamina(0)).toBe(1)
    expect(l.stamina(5)).toBeCloseTo(0.6)
    l.setStick('p0', 1, 0)
    l.clearInput('p0')
    expect(l.stick.get('p0')).toEqual({ x: 0, y: 0 })
    const now = run(l, 0, 5.2)
    l.step(DT, now + DT)
    expect(l.isOver(now + DT)).toBe(true)
    const s = l.scores()
    expect(s.p0).toBe(s.p1)
    expect(Object.keys(s)).toHaveLength(3)
  })
})
