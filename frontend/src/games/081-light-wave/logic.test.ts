import { describe, expect, it } from 'vitest'
import {
  CX,
  CY,
  HIT_FLASH_DURATION,
  KO_BONUS,
  LightWaveLogic,
  MIN_R,
  PLAYER_R,
  SHRINK_DELAY,
  SPAWN_R,
  START_R,
  SURVIVOR_BONUS,
  WAVE_COOLDOWN,
  WAVE_KNOCKBACK,
} from './logic'

describe('081-light-wave logic', () => {
  it('2～8 人於圓環上均勻出生且皆朝向圓心', () => {
    for (const count of [2, 4, 8]) {
      const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`)
      const logic = new LightWaveLogic(ids, 60)
      expect(logic.aliveCount()).toBe(count)
      for (const id of ids) {
        const p = logic.players.get(id)!
        const dist = Math.hypot(p.x - CX, p.y - CY)
        expect(dist).toBeCloseTo(SPAWN_R, 1)
        expect(dist).toBeLessThan(START_R)
        // 向量點積應指向圓心
        const toCenterX = (CX - p.x) / dist
        const toCenterY = (CY - p.y) / dist
        expect(p.dirX * toCenterX + p.dirY * toCenterY).toBeCloseTo(1, 4)
      }
    }
  })

  it('搖桿控制移動與面朝方向（y 往上為正會正確翻轉為 Canvas 向上）', () => {
    const logic = new LightWaveLogic(['p1', 'p2'], 60)
    const p1 = logic.players.get('p1')!
    const y0 = p1.y

    logic.setStick('p1', 0, 1) // 搖桿往上推
    expect(p1.dirX).toBeCloseTo(0, 4)
    expect(p1.dirY).toBeCloseTo(-1, 4)

    for (let i = 1; i <= 10; i++) {
      logic.step(0.05, i * 0.05)
    }
    expect(p1.y).toBeLessThan(y0)
    expect(p1.vy).toBeLessThan(0)
  })

  it('發射光波遵守 0.85 秒冷卻，且不會打中自己', () => {
    const logic = new LightWaveLogic(['p1', 'p2'], 60)
    const p1 = logic.players.get('p1')!
    const p2 = logic.players.get('p2')!
    // 把 p2 放遠一點避免馬上命中
    p2.x = CX + 300
    p2.y = CY + 200
    p1.x = CX
    p1.y = CY
    p1.dirX = 1
    p1.dirY = 0

    const w1 = logic.fireWave('p1')
    expect(w1).not.toBeNull()
    expect(p1.waveCd).toBeCloseTo(WAVE_COOLDOWN, 4)
    // 冷卻中無法再次發射
    expect(logic.fireWave('p1')).toBeNull()

    // 推進 0.5 秒：光波飛出，不會打中發射者自己
    for (let i = 1; i <= 10; i++) {
      const res = logic.step(0.05, i * 0.05)
      expect(res.waveHits.length).toBe(0)
    }
    expect(p1.hitFlashTimer).toBe(0)
    expect(logic.fireWave('p1')).toBeNull()

    // 再推進 0.4 秒（總計 0.9 秒 > 0.85 秒），冷卻結束可再次發射
    for (let i = 11; i <= 18; i++) {
      logic.step(0.05, i * 0.05)
    }
    expect(p1.waveCd).toBe(0)
    expect(logic.fireWave('p1')).not.toBeNull()
  })

  it('光波擊中對手施加強力擊退、閃光並消耗光波', () => {
    const logic = new LightWaveLogic(['p1', 'p2', 'p3'], 60)
    const p1 = logic.players.get('p1')!
    const p2 = logic.players.get('p2')!
    const p3 = logic.players.get('p3')!

    p1.x = CX - 120
    p1.y = CY
    p1.dirX = 1
    p1.dirY = 0

    p2.x = CX + 40
    p2.y = CY
    p2.vx = 0
    p2.vy = 0

    p3.x = CX
    p3.y = CY - 260

    const w = logic.fireWave('p1')
    expect(w).not.toBeNull()

    let hitCount = 0
    for (let i = 1; i <= 15; i++) {
      const res = logic.step(0.02, i * 0.02)
      hitCount += res.waveHits.length
      if (res.waveHits.length > 0) {
        expect(res.waveHits[0].attackerId).toBe('p1')
        expect(res.waveHits[0].victimId).toBe('p2')
        break
      }
    }

    expect(hitCount).toBe(1)
    expect(p2.vx).toBeGreaterThan(WAVE_KNOCKBACK * 0.7)
    expect(p2.hitFlashTimer).toBeCloseTo(HIT_FLASH_DURATION, 2)
    expect(p2.lastWaveHitBy).toBe('p1')
    // 光波命中後已消耗
    expect(logic.waves.length).toBe(0)
  })

  it('玩家間互撞（collideAll）會彈開並記錄碰撞事件', () => {
    const logic = new LightWaveLogic(['p1', 'p2', 'p3'], 60)
    const p1 = logic.players.get('p1')!
    const p2 = logic.players.get('p2')!
    const p3 = logic.players.get('p3')!

    p1.x = CX - PLAYER_R + 2
    p1.y = CY
    p1.vx = 250
    p1.vy = 0

    p2.x = CX + PLAYER_R - 2
    p2.y = CY
    p2.vx = -250
    p2.vy = 0

    p3.x = CX
    p3.y = CY - 260

    const res = logic.step(0.02, 0.02)
    expect(res.collisions.length).toBeGreaterThan(0)
    expect(p1.vx).toBeLessThan(0)
    expect(p2.vx).toBeGreaterThan(0)
  })

  it('舞台半徑在前 SHRINK_DELAY 秒維持 START_R，之後隨時間線性縮小至 MIN_R', () => {
    const logic = new LightWaveLogic(['p1', 'p2'], 60)
    expect(logic.radiusAt(0)).toBe(START_R)
    expect(logic.radiusAt(SHRINK_DELAY)).toBe(START_R)
    const mid = logic.radiusAt(SHRINK_DELAY + (60 - SHRINK_DELAY) / 2)
    expect(mid).toBeCloseTo((START_R + MIN_R) / 2, 2)
    expect(logic.radiusAt(60)).toBeCloseTo(MIN_R, 2)
  })

  it('光波擊飛對手出界即淘汰，發射者獲 +3 分，最後唯一倖存者獲 +10 分並提早結束', () => {
    const logic = new LightWaveLogic(['p1', 'p2'], 60)
    const p1 = logic.players.get('p1')!
    const p2 = logic.players.get('p2')!

    p1.x = CX + START_R - 170
    p1.y = CY
    p1.dirX = 1
    p1.dirY = 0

    p2.x = CX + START_R - 55
    p2.y = CY

    expect(logic.fireWave('p1')).not.toBeNull()

    let now = 10
    let eliminated = false
    for (let i = 0; i < 40; i++) {
      now += 0.02
      const res = logic.step(0.02, now)
      if (res.eliminations.length > 0) {
        eliminated = true
        expect(res.eliminations[0].playerId).toBe('p2')
        expect(res.eliminations[0].killerId).toBe('p1')
        break
      }
    }

    expect(eliminated).toBe(true)
    expect(p2.alive).toBe(false)
    expect(p1.waveKOs).toBe(1)
    expect(logic.ended).toBe(true)
    expect(logic.isOver(now)).toBe(true)

    const scores = logic.scores()
    const endRounded = Math.round(now * 10) / 10
    expect(scores.p2).toBeCloseTo(p2.eliminatedAt!, 1)
    expect(scores.p1).toBeCloseTo(endRounded + SURVIVOR_BONUS + KO_BONUS, 1)
    expect(scores.p1).toBeGreaterThan(scores.p2)

    // 淘汰後無法發射光波
    expect(logic.fireWave('p2')).toBeNull()
  })

  it('自行走出場外淘汰不會誤給其他玩家光波擊落加分', () => {
    const logic = new LightWaveLogic(['p1', 'p2', 'p3'], 60)
    const p3 = logic.players.get('p3')!
    p3.x = CX + START_R + 5
    p3.y = CY

    const res = logic.step(0.02, 12.34)
    expect(res.eliminations.length).toBe(1)
    expect(res.eliminations[0].playerId).toBe('p3')
    expect(res.eliminations[0].killerId).toBeNull()
    expect(p3.alive).toBe(false)
    expect(p3.eliminatedAt).toBe(12.3)
    expect(logic.players.get('p1')!.waveKOs).toBe(0)
    expect(logic.players.get('p2')!.waveKOs).toBe(0)
    expect(logic.ended).toBe(false) // 還有 2 人存活，繼續進行
  })

  it('撐滿 60 秒時間到結束，所有存活者同分各得 60 + 10（加上各自擊落分）', () => {
    const logic = new LightWaveLogic(['p1', 'p2', 'p3'], 60)
    // p1 與 p2 都在中央存活至 60 秒，p3 在 20 秒淘汰
    logic.players.get('p1')!.x = CX - 40
    logic.players.get('p1')!.y = CY
    logic.players.get('p2')!.x = CX + 40
    logic.players.get('p2')!.y = CY
    logic.players.get('p3')!.x = CX + START_R + 20
    logic.players.get('p3')!.y = CY

    logic.step(0.02, 20.0)
    expect(logic.players.get('p3')!.alive).toBe(false)
    expect(logic.ended).toBe(false)

    const res = logic.step(0.02, 60.0)
    expect(res.ended).toBe(true)
    expect(logic.isOver(60.0)).toBe(true)

    const scores = logic.scores()
    expect(scores.p1).toBe(60 + SURVIVOR_BONUS)
    expect(scores.p2).toBe(60 + SURVIVOR_BONUS)
    expect(scores.p3).toBe(20)

    const details = logic.details()
    expect(details.p1).toContain('存活')
    expect(details.p3).toContain('20.0秒')
  })

  it('斷線時 clearInput 立刻歸零該玩家搖桿輸入', () => {
    const logic = new LightWaveLogic(['p1', 'p2'], 60)
    logic.setStick('p1', 0.8, -0.6)
    expect(logic.stick.get('p1').x).not.toBe(0)

    logic.clearInput('p1')
    expect(logic.stick.get('p1')).toEqual({ x: 0, y: 0 })
  })
})
