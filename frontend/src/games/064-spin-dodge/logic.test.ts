import { describe, expect, it } from 'vitest'
import {
  ARENA_CX,
  ARENA_CY,
  ARENA_R,
  ARM_WARMUP,
  BASE_ARM1_SPEED,
  JUMP_COOLDOWN,
  JUMP_DURATION,
  PLAYER_R,
  SECOND_ARM_TIME,
  SECOND_ARM_WARN,
  SpinDodgeLogic,
  SURVIVOR_BONUS,
  TOWER_R,
} from './logic'

const fixedRng = () => 0.2 // dir1 = +1 (順時針)

function stepFor(logic: SpinDodgeLogic, seconds: number, dt = 0.02) {
  const steps = Math.round(seconds / dt)
  const allEvents = []
  for (let i = 0; i < steps; i++) {
    allEvents.push(...logic.step(dt))
    if (logic.ended) break
  }
  return allEvents
}

describe('064-spin-dodge logic', () => {
  it('spawns 2 to 8 players evenly inside the circular arena outside the tower', () => {
    for (const n of [2, 4, 8]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const logic = new SpinDodgeLogic(ids, 60, fixedRng)
      expect(logic.players).toHaveLength(n)
      for (const p of logic.players) {
        const dist = Math.hypot(p.body.x - ARENA_CX, p.body.y - ARENA_CY)
        expect(dist).toBeGreaterThan(TOWER_R + PLAYER_R)
        expect(dist).toBeLessThan(ARENA_R - PLAYER_R)
        expect(p.alive).toBe(true)
      }
    }
  })

  it('constrains moving players between the central tower and outer arena wall', () => {
    const logic = new SpinDodgeLogic(['p1', 'p2'], 60, fixedRng)
    // p1 持續往外推
    logic.setStick('p1', 1, 0)
    // 暫時不讓橫臂淘汰，只測前 1 秒預熱期移動
    stepFor(logic, 1.0, 0.02)
    const p1 = logic.getPlayer('p1')!
    const d1 = Math.hypot(p1.body.x - ARENA_CX, p1.body.y - ARENA_CY)
    expect(d1).toBeLessThanOrEqual(ARENA_R - PLAYER_R + 0.01)

    // 把 p2 移到塔座旁並往圓心推
    const p2 = logic.getPlayer('p2')!
    p2.body.x = ARENA_CX + TOWER_R + PLAYER_R + 5
    p2.body.y = ARENA_CY
    logic.setStick('p2', -1, 0)
    logic.step(0.05)
    const d2 = Math.hypot(p2.body.x - ARENA_CX, p2.body.y - ARENA_CY)
    expect(d2).toBeGreaterThanOrEqual(TOWER_R + PLAYER_R - 0.01)
  })

  it('enforces jump duration (0.55s) and jump cooldown (0.85s)', () => {
    const logic = new SpinDodgeLogic(['p1', 'p2'], 60, fixedRng)
    expect(logic.tryJump('p1')).toBe(true)
    const p1 = logic.getPlayer('p1')!
    expect(p1.jumpLeft).toBeCloseTo(JUMP_DURATION, 5)
    expect(p1.jumpCooldown).toBeCloseTo(JUMP_COOLDOWN, 5)

    // 跳躍期間不能再跳
    expect(logic.tryJump('p1')).toBe(false)

    // 經過 0.56 秒：已落地但仍在冷卻中（還剩 ~0.29 秒）
    stepFor(logic, 0.56, 0.02)
    expect(p1.jumpLeft).toBe(0)
    expect(p1.jumpCooldown).toBeGreaterThan(0)
    expect(logic.tryJump('p1')).toBe(false)

    // 再過 0.32 秒（總計 0.88 秒 > 0.85 秒）：冷卻完成可再跳
    stepFor(logic, 0.32, 0.02)
    expect(p1.jumpCooldown).toBe(0)
    expect(logic.tryJump('p1')).toBe(true)
  })

  it('does not eliminate during warmup, eliminates grounded player when hit, and lets jumping player dodge', () => {
    const logic = new SpinDodgeLogic(['p1', 'p2'], 60, fixedRng)
    const p1 = logic.getPlayer('p1')!
    const p2 = logic.getPlayer('p2')!

    // 預熱期間把 p1 放在橫臂正上方也不會被淘汰
    const a0 = logic.arms[0].angle
    p1.body.x = ARENA_CX + Math.cos(a0) * 250
    p1.body.y = ARENA_CY + Math.sin(a0) * 250
    logic.step(0.05)
    expect(logic.arms[0].active).toBe(false)
    expect(p1.alive).toBe(true)

    // 推進到橫臂通電啟動（剛過 ARM_WARMUP）
    stepFor(logic, ARM_WARMUP, 0.02)
    expect(logic.arms[0].active).toBe(true)

    // 把 p1 放在橫臂正前方一點點且起跳 → 應該閃避成功不淘汰
    const a1 = logic.arms[0].angle
    p1.body.x = ARENA_CX + Math.cos(a1) * 240
    p1.body.y = ARENA_CY + Math.sin(a1) * 240
    expect(logic.tryJump('p1')).toBe(true)

    // 把 p2 放在橫臂正上方且未跳起 → 應該被淘汰
    p2.body.x = ARENA_CX + Math.cos(a1) * 320
    p2.body.y = ARENA_CY + Math.sin(a1) * 320

    const events = logic.step(0.02)
    expect(p1.alive).toBe(true)
    expect(p1.dodges).toBe(1)
    expect(events.some((e) => e.type === 'dodged' && e.playerId === 'p1')).toBe(true)

    expect(p2.alive).toBe(false)
    expect(events.some((e) => e.type === 'eliminated' && e.playerId === 'p2')).toBe(true)

    // 2 人局淘汰 1 人只剩 1 人 → 遊戲立刻結束，p1 拿存活秒數 + 10 分
    expect(logic.ended).toBe(true)
    const res = logic.getResult()!
    expect(res).not.toBeNull()
    expect(res.scores.p1).toBeCloseTo(res.scores.p2 + SURVIVOR_BONUS, 1)
    // 淘汰後不能再跳
    expect(logic.tryJump('p2')).toBe(false)
  })

  it('activates the second counter-rotating arm at 25s and speeds up over time', () => {
    const logic = new SpinDodgeLogic(['p1', 'p2'], 60, fixedRng)
    const p1 = logic.getPlayer('p1')!
    const p2 = logic.getPlayer('p2')!

    let warned = false
    let activated = false

    // 模擬到 26 秒，每步把兩位玩家維持在跳躍狀態避免被淘汰
    for (let i = 0; i < 1300; i++) {
      p1.jumpLeft = 0.2
      p2.jumpLeft = 0.2
      const evs = logic.step(0.02)
      for (const e of evs) {
        if (e.type === 'arm2-warn') warned = true
        if (e.type === 'arm2-active') activated = true
      }
      if (logic.now >= SECOND_ARM_WARN + 0.1 && logic.now < SECOND_ARM_TIME - 0.1) {
        expect(logic.arms[1].warning).toBe(true)
        expect(logic.arms[1].active).toBe(false)
      }
    }

    expect(warned).toBe(true)
    expect(activated).toBe(true)
    expect(logic.arms[1].active).toBe(true)
    expect(logic.arms[1].dir).toBe(-logic.arms[0].dir)
    expect(logic.arms[0].speed).toBeGreaterThan(BASE_ARM1_SPEED + 0.5)
  })

  it('clears stick input on player disconnect so the player decelerates to a stop', () => {
    const logic = new SpinDodgeLogic(['p1', 'p2'], 60, fixedRng)
    logic.setStick('p1', 1, 0)
    stepFor(logic, 0.3, 0.02)
    const speedBefore = Math.hypot(logic.getPlayer('p1')!.body.vx, logic.getPlayer('p1')!.body.vy)
    expect(speedBefore).toBeGreaterThan(100)

    logic.clearStick('p1')
    stepFor(logic, 0.8, 0.02)
    const speedAfter = Math.hypot(logic.getPlayer('p1')!.body.vx, logic.getPlayer('p1')!.body.vy)
    expect(speedAfter).toBeLessThan(15)
  })

  it('handles simultaneous elimination (tie) and full duration timeout scoring', () => {
    // 情境 1：2 人同幀被橫臂掃中（0 人存活）→ 同分且無倖存加分
    const tieLogic = new SpinDodgeLogic(['a', 'b'], 60, fixedRng)
    stepFor(tieLogic, ARM_WARMUP + 0.04, 0.02)
    const ang = tieLogic.arms[0].angle
    tieLogic.getPlayer('a')!.body.x = ARENA_CX + Math.cos(ang) * 200
    tieLogic.getPlayer('a')!.body.y = ARENA_CY + Math.sin(ang) * 200
    tieLogic.getPlayer('b')!.body.x = ARENA_CX + Math.cos(ang) * 340
    tieLogic.getPlayer('b')!.body.y = ARENA_CY + Math.sin(ang) * 340
    tieLogic.step(0.02)
    expect(tieLogic.ended).toBe(true)
    const tieRes = tieLogic.getResult()!
    expect(tieRes.scores.a).toBe(tieRes.scores.b)
    expect(tieRes.scores.a).toBeLessThan(5)

    // 情境 2：撐滿 60 秒時間到 → 存活者皆獲得 60.0 + 10 = 70.0 分
    const timeoutLogic = new SpinDodgeLogic(['a', 'b'], 60, fixedRng)
    for (let i = 0; i < 3100 && !timeoutLogic.ended; i++) {
      timeoutLogic.getPlayer('a')!.jumpLeft = 0.2
      timeoutLogic.getPlayer('b')!.jumpLeft = 0.2
      timeoutLogic.step(0.02)
    }
    expect(timeoutLogic.ended).toBe(true)
    const timeoutRes = timeoutLogic.getResult()!
    expect(timeoutRes.scores.a).toBe(70)
    expect(timeoutRes.scores.b).toBe(70)
  })
})
