import { describe, expect, it } from 'vitest'
import {
  ARENA_LEFT,
  ARENA_RIGHT,
  FLOOR_Y,
  INVULN_DURATION,
  PLATFORMS,
  PLAYER_RADIUS,
  STOMP_BASE_POINTS,
  STOMP_BOUNCE_SPEED,
  STOMP_COMBO_BONUS,
  STUN_DURATION,
  StompBattleLogic,
} from './logic'

function stepFor(logic: StompBattleLogic, seconds: number, dt = 1 / 60) {
  const steps = Math.round(seconds / dt)
  const events = []
  for (let i = 0; i < steps; i++) {
    events.push(...logic.step(dt))
  }
  return events
}

describe('080-stomp-battle logic', () => {
  it('建立 1 底層地板 + 3 中層跳台 + 1 高空跳台，並支援 2～8 人公平出生', () => {
    expect(PLATFORMS.filter((p) => p.tier === 'floor')).toHaveLength(1)
    expect(PLATFORMS.filter((p) => p.tier === 'mid')).toHaveLength(3)
    expect(PLATFORMS.filter((p) => p.tier === 'high')).toHaveLength(1)

    const logic = new StompBattleLogic(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'], 60)
    expect(logic.fighters).toHaveLength(8)
    for (let i = 0; i < logic.fighters.length; i++) {
      const f = logic.fighters[i]
      expect(f.y).toBe(FLOOR_Y - PLAYER_RADIUS)
      expect(f.onGround).toBe(true)
      if (i > 0) {
        expect(f.x - logic.fighters[i - 1].x).toBeGreaterThan(PLAYER_RADIUS * 2)
      }
    }
  })

  it('搖桿左右移動且不會超出左右邊界', () => {
    const logic = new StompBattleLogic(['p1', 'p2'], 60)
    const p1 = logic.getFighter('p1')!
    const startX = p1.x

    logic.setAxis('p1', 1, 0)
    stepFor(logic, 0.4)
    expect(p1.x).toBeGreaterThan(startX + 100)

    // 持續向右不超出右牆
    stepFor(logic, 4)
    expect(p1.x).toBeLessThanOrEqual(ARENA_RIGHT - PLAYER_RADIUS)

    // 持續向左不超出左牆
    logic.setAxis('p1', -1, 0)
    stepFor(logic, 6)
    expect(p1.x).toBeGreaterThanOrEqual(ARENA_LEFT + PLAYER_RADIUS)
  })

  it('按「跳！」與搖桿 y > 0.7 皆可起跳，並可著陸於中層單向跳台', () => {
    const logic = new StompBattleLogic(['p1', 'p2'], 60)
    const p1 = logic.getFighter('p1')!
    const p2 = logic.getFighter('p2')!

    // 把 p1 放在左中層跳台正下方
    const midLeft = PLATFORMS.find((p) => p.id === 'mid-left')!
    p1.x = midLeft.x + midLeft.w / 2

    logic.pressJump('p1')
    const jumpEvs = logic.step(1 / 60)
    expect(jumpEvs.some((e) => e.type === 'jump' && e.playerId === 'p1')).toBe(true)
    expect(p1.vy).toBeLessThan(0)

    // 跳起穿過單向跳台後回落，應落在 mid-left 上
    stepFor(logic, 0.9)
    expect(p1.onGround).toBe(true)
    expect(p1.groundPlatformId).toBe('mid-left')
    expect(p1.y).toBeCloseTo(midLeft.y - PLAYER_RADIUS, 1)

    // p2 使用搖桿 y > 0.7 輔助起跳
    logic.setAxis('p2', 0, 0.85)
    const p2Evs = logic.step(1 / 60)
    expect(p2Evs.some((e) => e.type === 'jump' && e.playerId === 'p2')).toBe(true)
    expect(p2.onGround).toBe(false)
    expect(p2.vy).toBeLessThan(0)
  })

  it('下落踩中對手頭頂獲得 +25 分並高高彈起，被踩者暈眩 1.0 秒且無敵 1.6 秒', () => {
    const logic = new StompBattleLogic(['a', 'v'], 60)
    const a = logic.getFighter('a')!
    const v = logic.getFighter('v')!

    // 設定 a 在 v 頭頂正上方下落
    v.x = 600
    v.y = FLOOR_Y - PLAYER_RADIUS
    a.x = 600
    a.y = v.y - PLAYER_RADIUS * 2 - 4
    a.prevY = a.y - 12
    a.vy = 320
    a.onGround = false

    const events = logic.step(1 / 60)
    const stompEv = events.find((e) => e.type === 'stomp')
    expect(stompEv).toBeDefined()
    expect(stompEv?.type === 'stomp' && stompEv.attackerId).toBe('a')
    expect(stompEv?.type === 'stomp' && stompEv.victimId).toBe('v')
    expect(stompEv?.type === 'stomp' && stompEv.points).toBe(STOMP_BASE_POINTS)
    expect(stompEv?.type === 'stomp' && stompEv.isCombo).toBe(false)

    // 攻擊者得分 +25 並高高彈起
    expect(a.score).toBe(STOMP_BASE_POINTS)
    expect(a.stomps).toBe(1)
    expect(a.vy).toBe(-STOMP_BOUNCE_SPEED)
    expect(a.airCombo).toBe(1)

    // 受害者暈眩 1.0s + 無敵 1.6s
    expect(v.stunTimer).toBeCloseTo(STUN_DURATION, 2)
    expect(v.invulnTimer).toBeCloseTo(INVULN_DURATION, 2)
    expect(v.stompedCount).toBe(1)

    // 暈眩期間無法主動跳躍或加速
    logic.setAxis('v', 1, 0)
    logic.pressJump('v')
    stepFor(logic, 0.2)
    expect(v.onGround).toBe(true)
    expect(v.vy).toBe(0)
  })

  it('受害者處於無敵狀態時不會被再次踩中；攻擊者上升中也不判定踩頭', () => {
    const logic = new StompBattleLogic(['a', 'v'], 60)
    const a = logic.getFighter('a')!
    const v = logic.getFighter('v')!

    v.x = 700
    v.y = FLOOR_Y - PLAYER_RADIUS
    v.invulnTimer = 1.2

    a.x = 700
    a.y = v.y - PLAYER_RADIUS * 2 - 2
    a.prevY = a.y - 10
    a.vy = 350
    a.onGround = false

    const ev1 = logic.step(1 / 60)
    expect(ev1.some((e) => e.type === 'stomp')).toBe(false)
    expect(a.score).toBe(0)

    // 解除無敵但攻擊者正在上升（vy < 0）→ 不判定踩頭
    v.invulnTimer = 0
    a.y = v.y - PLAYER_RADIUS * 2
    a.prevY = a.y + 8
    a.vy = -400
    const ev2 = logic.step(1 / 60)
    expect(ev2.some((e) => e.type === 'stomp')).toBe(false)
    expect(a.score).toBe(0)
  })

  it('落地前連續踩中不同人觸發連踩 Combo 額外 +15 分，落地後重置連踩', () => {
    const logic = new StompBattleLogic(['a', 'v1', 'v2'], 60)
    const a = logic.getFighter('a')!
    const v1 = logic.getFighter('v1')!
    const v2 = logic.getFighter('v2')!

    // 第 1 次踩 v1
    v1.x = 500
    v1.y = FLOOR_Y - PLAYER_RADIUS
    a.x = 500
    a.y = v1.y - PLAYER_RADIUS * 2 - 4
    a.prevY = a.y - 10
    a.vy = 320
    a.onGround = false

    const ev1 = logic.step(1 / 60)
    expect(ev1.some((e) => e.type === 'stomp' && !e.isCombo && e.points === STOMP_BASE_POINTS)).toBe(true)
    expect(a.score).toBe(25)
    expect(a.airCombo).toBe(1)

    // 尚未落地直接落下踩中不同人 v2 → 觸發 Combo (+25 +15 = +40)
    v2.x = 800
    v2.y = FLOOR_Y - PLAYER_RADIUS
    a.x = 800
    a.y = v2.y - PLAYER_RADIUS * 2 - 4
    a.prevY = a.y - 10
    a.vy = 340
    a.onGround = false

    const ev2 = logic.step(1 / 60)
    const comboEv = ev2.find((e) => e.type === 'stomp')
    expect(comboEv?.type === 'stomp' && comboEv.isCombo).toBe(true)
    expect(comboEv?.type === 'stomp' && comboEv.points).toBe(STOMP_BASE_POINTS + STOMP_COMBO_BONUS)
    expect(comboEv?.type === 'stomp' && comboEv.comboCount).toBe(2)
    expect(a.score).toBe(65)
    expect(a.maxCombo).toBe(2)

    // 讓 a 落地後 airCombo 歸零
    a.x = 1200
    stepFor(logic, 1.5)
    expect(a.onGround).toBe(true)
    expect(a.airCombo).toBe(0)
    expect(a.airStompedIds.size).toBe(0)
  })

  it('斷線時搖桿立即歸零並停止控制，重連後恢復', () => {
    const logic = new StompBattleLogic(['p1', 'p2'], 60)
    const p1 = logic.getFighter('p1')!

    logic.setAxis('p1', 1, 0)
    stepFor(logic, 0.25)
    expect(p1.vx).toBeGreaterThan(200)

    logic.setDisconnected('p1')
    expect(logic.sticks.get('p1')).toEqual({ x: 0, y: 0 })
    expect(p1.disconnected).toBe(true)

    // 斷線後即使經過一段時間也會因摩擦停下來，且跳躍無效
    logic.pressJump('p1')
    stepFor(logic, 0.8)
    expect(p1.vx).toBe(0)
    expect(p1.onGround).toBe(true)

    logic.setReconnected('p1')
    logic.setAxis('p1', -1, 0)
    stepFor(logic, 0.2)
    expect(p1.vx).toBeLessThan(-100)
  })

  it('時間未到 getResult 為 null；60 秒結束後回傳全部玩家分數（含同分）', () => {
    const logic = new StompBattleLogic(['p1', 'p2', 'p3'], 60)
    expect(logic.getResult()).toBeNull()

    // 讓 p1 與 p2 同分 25，p3 為 0
    logic.getFighter('p1')!.score = 25
    logic.getFighter('p1')!.stomps = 1
    logic.getFighter('p2')!.score = 25
    logic.getFighter('p2')!.stomps = 1

    stepFor(logic, 60.05)
    expect(logic.ended).toBe(true)

    const result = logic.getResult()
    expect(result).not.toBeNull()
    expect(result?.scores).toEqual({ p1: 25, p2: 25, p3: 0 })
    expect(Object.keys(result?.details ?? {})).toEqual(['p1', 'p2', 'p3'])
    for (const id of ['p1', 'p2', 'p3']) expect(result!.details![id]).toContain(`${result!.scores[id]} 分`)
  })
})
