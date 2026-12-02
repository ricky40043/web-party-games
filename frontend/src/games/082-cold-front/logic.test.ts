import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  ARENA_BOTTOM,
  ARENA_LEFT,
  ARENA_RIGHT,
  ARENA_TOP,
  BLIZZARD_DURATION,
  ColdFrontLogic,
  FREEZE_LIMIT,
  INITIAL_CALM,
  PLAYER_R,
  SURVIVOR_BONUS,
  heaterCountForWave,
  warningDurationForWave,
} from './logic'

function advance(logic: ColdFrontLogic, startNow: number, seconds: number, stepDt = 0.05) {
  let now = startNow
  const steps = Math.round(seconds / stepDt)
  for (let i = 0; i < steps; i++) {
    now += stepDt
    logic.step(stepDt, now)
  }
  return now
}

describe('082-cold-front logic', () => {
  it('2～8 人皆均勻出生於雪原場地內且初始狀態正確', () => {
    for (const count of [2, 4, 8]) {
      const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`)
      const logic = new ColdFrontLogic(ids, 60, seededRandom(42))
      expect(logic.aliveCount()).toBe(count)
      for (const id of ids) {
        const p = logic.players.get(id)!
        expect(p.alive).toBe(true)
        expect(p.frozen).toBe(false)
        expect(p.x).toBeGreaterThanOrEqual(ARENA_LEFT + PLAYER_R)
        expect(p.x).toBeLessThanOrEqual(ARENA_RIGHT - PLAYER_R)
        expect(p.y).toBeGreaterThanOrEqual(ARENA_TOP + PLAYER_R)
        expect(p.y).toBeLessThanOrEqual(ARENA_BOTTOM - PLAYER_R)
      }
    }
  })

  it('搖桿控制移動且不會超出雪原矩形邊界', () => {
    const logic = new ColdFrontLogic(['p1', 'p2'], 60, seededRandom(1))
    // 搖桿向右上方持續推（y 往上為正 → Canvas y 往小）
    logic.setStick('p1', 1, 1)
    advance(logic, 0, 4, 0.05)
    const p1 = logic.players.get('p1')!
    expect(p1.x).toBeLessThanOrEqual(ARENA_RIGHT - PLAYER_R + 1e-6)
    expect(p1.y).toBeGreaterThanOrEqual(ARENA_TOP + PLAYER_R - 1e-6)
    expect(p1.x).toBeGreaterThan(ARENA_RIGHT - PLAYER_R - 30)
    expect(p1.y).toBeLessThan(ARENA_TOP + PLAYER_R + 30)
  })

  it('玩家互相碰撞會推開並觸發碰撞事件', () => {
    const logic = new ColdFrontLogic(['p1', 'p2'], 60, seededRandom(7))
    const p1 = logic.players.get('p1')!
    const p2 = logic.players.get('p2')!
    p1.x = 900
    p1.y = 550
    p1.vx = 400
    p1.vy = 0
    p2.x = 960
    p2.y = 550
    p2.vx = -400
    p2.vy = 0

    const res = logic.step(0.05, 0.05)
    expect(res.hits.length).toBeGreaterThan(0)
    expect(Math.hypot(p2.x - p1.x, p2.y - p1.y)).toBeGreaterThanOrEqual(PLAYER_R * 2 - 1e-3)
    expect(p1.vx).toBeLessThan(0)
    expect(p2.vx).toBeGreaterThan(0)
  })

  it('預警時間隨波次由 2.8 秒縮短至 1.6 秒，暖爐數量後期縮減', () => {
    expect(warningDurationForWave(1)).toBe(2.8)
    expect(warningDurationForWave(2)).toBe(2.6)
    expect(warningDurationForWave(4)).toBe(2.2)
    expect(warningDurationForWave(7)).toBe(1.6)
    expect(warningDurationForWave(12)).toBe(1.6)

    expect(heaterCountForWave(1, 4)).toBe(3)
    expect(heaterCountForWave(3, 4)).toBe(2)
    expect(heaterCountForWave(6, 4)).toBe(1)
  })

  it('波次依序進入 warning → blizzard → calm，暖爐完整落在場地內', () => {
    const logic = new ColdFrontLogic(['p1', 'p2', 'p3'], 60, seededRandom(99))
    expect(logic.phase).toBe('calm')
    let now = advance(logic, 0, INITIAL_CALM + 0.05, 0.05)
    expect(logic.phase).toBe('warning')
    expect(logic.wave).toBe(1)
    expect(logic.heaters.length).toBe(3)
    for (const h of logic.heaters) {
      expect(h.x - h.radius).toBeGreaterThanOrEqual(ARENA_LEFT)
      expect(h.x + h.radius).toBeLessThanOrEqual(ARENA_RIGHT)
      expect(h.y - h.radius).toBeGreaterThanOrEqual(ARENA_TOP)
      expect(h.y + h.radius).toBeLessThanOrEqual(ARENA_BOTTOM)
    }

    // 讓所有玩家站到第一座暖爐內以撐過暴風雪
    const safe = logic.heaters[0]
    for (const p of logic.players.values()) {
      p.x = safe.x
      p.y = safe.y
    }

    now = advance(logic, now, warningDurationForWave(1) + 0.05, 0.05)
    expect(logic.phase).toBe('blizzard')
    expect(logic.aliveCount()).toBe(3)

    now = advance(logic, now, BLIZZARD_DURATION + 0.05, 0.05)
    expect(logic.phase).toBe('calm')
    expect(logic.aliveCount()).toBe(3)
    expect(logic.players.get('p1')!.wavesSurvived).toBe(1)
  })

  it('暴風雪期間在安全圈外未超過 0.35 秒回到暖圈可回溫存活，超過 0.35 秒則結成冰塊淘汰', () => {
    const logic = new ColdFrontLogic(['p1', 'p2', 'p3'], 60, seededRandom(12))
    let now = advance(logic, 0, INITIAL_CALM + 0.05, 0.05)
    const h = logic.heaters[0]

    // p1 與 p2 先待在暖圈，p3 放在離所有暖爐很遠的角落
    const p1 = logic.players.get('p1')!
    const p2 = logic.players.get('p2')!
    const p3 = logic.players.get('p3')!
    p1.x = h.x - 20
    p1.y = h.y
    p2.x = h.x + 20
    p2.y = h.y

    // 進入暴風雪
    now = advance(logic, now, warningDurationForWave(1) + 0.05, 0.05)
    expect(logic.phase).toBe('blizzard')

    // 把 p2 暫時移出暖圈 0.25 秒（< 0.35 秒容錯），再放回暖圈
    p2.x = ARENA_LEFT + PLAYER_R + 5
    p2.y = ARENA_TOP + PLAYER_R + 5
    p2.vx = 0
    p2.vy = 0
    // 確保 p2 座標真的不在任何暖爐內
    if (logic.isInAnyWarmZone(p2.x, p2.y)) {
      p2.x = ARENA_RIGHT - PLAYER_R - 5
      p2.y = ARENA_BOTTOM - PLAYER_R - 5
    }
    now = advance(logic, now, 0.25, 0.05)
    expect(p2.alive).toBe(true)
    expect(p2.chillTime).toBeGreaterThan(0.15)
    expect(p2.chillTime).toBeLessThanOrEqual(FREEZE_LIMIT)

    // 移回暖圈後應快速回溫且存活
    p2.x = h.x + 15
    p2.y = h.y
    now = advance(logic, now, 0.2, 0.05)
    expect(p2.alive).toBe(true)
    expect(p2.chillTime).toBe(0)

    // 把 p3 移到所有暖圈外並超過 0.35 秒 → 結冰淘汰
    const spots: [number, number][] = [
      [ARENA_LEFT + PLAYER_R + 4, ARENA_TOP + PLAYER_R + 4],
      [ARENA_RIGHT - PLAYER_R - 4, ARENA_TOP + PLAYER_R + 4],
      [ARENA_LEFT + PLAYER_R + 4, ARENA_BOTTOM - PLAYER_R - 4],
      [ARENA_RIGHT - PLAYER_R - 4, ARENA_BOTTOM - PLAYER_R - 4],
    ]
    const coldSpot = spots.find(([x, y]) => !logic.isInAnyWarmZone(x, y))!
    p3.x = coldSpot[0]
    p3.y = coldSpot[1]
    p3.vx = 0
    p3.vy = 0
    now = advance(logic, now, FREEZE_LIMIT + 0.15, 0.05)
    expect(p3.alive).toBe(false)
    expect(p3.frozen).toBe(true)
    expect(p3.eliminatedAt).not.toBeNull()
    expect(p1.alive).toBe(true)
    expect(p2.alive).toBe(true)
  })

  it('多人局只剩 1 人存活時提早結束，唯一倖存者獲存活秒數 +10 分', () => {
    const logic = new ColdFrontLogic(['p1', 'p2'], 60, seededRandom(21))
    let now = advance(logic, 0, INITIAL_CALM + 0.05, 0.05)
    const h = logic.heaters[0]
    const p1 = logic.players.get('p1')!
    const p2 = logic.players.get('p2')!
    p1.x = h.x
    p1.y = h.y

    const corners: [number, number][] = [
      [ARENA_LEFT + PLAYER_R + 4, ARENA_TOP + PLAYER_R + 4],
      [ARENA_RIGHT - PLAYER_R - 4, ARENA_BOTTOM - PLAYER_R - 4],
    ]
    const coldSpot = corners.find(([x, y]) => !logic.isInAnyWarmZone(x, y))!
    p2.x = coldSpot[0]
    p2.y = coldSpot[1]

    now = advance(logic, now, warningDurationForWave(1) + 0.05, 0.05)
    now = advance(logic, now, FREEZE_LIMIT + 0.2, 0.05)

    expect(logic.ended).toBe(true)
    expect(logic.isOver(now)).toBe(true)
    expect(p1.alive).toBe(true)
    expect(p2.alive).toBe(false)

    const scores = logic.scores()
    const details = logic.details()
    expect(Object.keys(scores).sort()).toEqual(['p1', 'p2'])
    expect(scores.p1).toBeCloseTo(scores.p2 + SURVIVOR_BONUS, 1)
    expect(details.p1).toContain('唯一倖存')
    expect(details.p2).toContain('結冰淘汰')
  })

  it('多人同時在同一刻全滅時同分並列且無人拿倖存加分', () => {
    const logic = new ColdFrontLogic(['p1', 'p2'], 60, seededRandom(33))
    let now = advance(logic, 0, INITIAL_CALM + 0.05, 0.05)
    const corners: [number, number][] = [
      [ARENA_LEFT + PLAYER_R + 4, ARENA_TOP + PLAYER_R + 4],
      [ARENA_RIGHT - PLAYER_R - 4, ARENA_TOP + PLAYER_R + 4],
      [ARENA_LEFT + PLAYER_R + 4, ARENA_BOTTOM - PLAYER_R - 4],
      [ARENA_RIGHT - PLAYER_R - 4, ARENA_BOTTOM - PLAYER_R - 4],
    ]
    const coldSpots = corners.filter(([x, y]) => !logic.isInAnyWarmZone(x, y))
    const p1 = logic.players.get('p1')!
    const p2 = logic.players.get('p2')!
    p1.x = coldSpots[0][0]
    p1.y = coldSpots[0][1]
    p2.x = coldSpots[1][0]
    p2.y = coldSpots[1][1]

    now = advance(logic, now, warningDurationForWave(1) + FREEZE_LIMIT + 0.25, 0.05)
    expect(logic.ended).toBe(true)
    expect(logic.aliveCount()).toBe(0)
    const scores = logic.scores()
    expect(scores.p1).toBe(scores.p2)
    expect(scores.p1).toBeLessThan(10)
  })

  it('時間到仍有多人存活時結束，撐滿 60 秒者皆獲 60 + 10 分', () => {
    const logic = new ColdFrontLogic(['p1', 'p2'], 10, seededRandom(55))
    let now = 0
    for (let i = 0; i < 200; i++) {
      now += 0.05
      if (logic.heaters.length > 0) {
        const h = logic.heaters[0]
        logic.players.get('p1')!.x = h.x - 40
        logic.players.get('p1')!.y = h.y
        logic.players.get('p2')!.x = h.x + 40
        logic.players.get('p2')!.y = h.y
      }
      logic.step(0.05, now)
    }
    expect(logic.isOver(now)).toBe(true)
    const scores = logic.scores()
    expect(scores.p1).toBe(10 + SURVIVOR_BONUS)
    expect(scores.p2).toBe(10 + SURVIVOR_BONUS)
  })

  it('玩家斷線時歸零搖桿輸入並逐漸減速停止', () => {
    const logic = new ColdFrontLogic(['p1', 'p2'], 60, seededRandom(8))
    logic.setStick('p1', 1, 0)
    let now = advance(logic, 0, 0.3, 0.05)
    expect(logic.players.get('p1')!.vx).toBeGreaterThan(200)

    logic.clearInput('p1')
    expect(logic.stick.get('p1')).toEqual({ x: 0, y: 0 })
    advance(logic, now, 1.0, 0.05)
    expect(Math.abs(logic.players.get('p1')!.vx)).toBeLessThan(15)
  })
})
