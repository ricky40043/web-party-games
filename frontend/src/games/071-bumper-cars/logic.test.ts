import { describe, expect, it } from 'vitest'
import {
  ARENA_R,
  BumperCarsLogic,
  CAR_R,
  CX,
  CY,
  DASH_COOLDOWN,
  DASH_DURATION,
  FALL_PENALTY,
  HIT_PAIR_COOLDOWN,
  HIT_SCORE,
  INVINCIBLE_DURATION,
  KO_SCORE,
  RESPAWN_DELAY,
  RESPAWN_SPREAD,
  SPAWN_R,
} from './logic'

function stepFor(logic: BumperCarsLogic, seconds: number, startNow: number, dt = 0.05) {
  let now = startNow
  const steps = Math.round(seconds / dt)
  let last = logic.step(0, now)
  for (let i = 0; i < steps; i++) {
    now += dt
    last = logic.step(dt, now)
  }
  return { now, last }
}

describe('071-bumper-cars BumperCarsLogic', () => {
  it('2～8 人皆能以 spawnRing 均勻出生在舞台內且彼此不重疊', () => {
    for (const count of [2, 4, 6, 8]) {
      const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`)
      const logic = new BumperCarsLogic(ids, 60, () => 0.5)
      const list = ids.map((id) => logic.cars.get(id)!)
      expect(list).toHaveLength(count)

      for (const c of list) {
        const d = Math.hypot(c.x - CX, c.y - CY)
        expect(d).toBeCloseTo(SPAWN_R, 4)
        expect(d).toBeLessThan(ARENA_R)
        expect(c.score).toBe(0)
        expect(c.state).toBe('active')
      }

      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const dist = Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y)
          expect(dist).toBeGreaterThan(CAR_R * 2)
        }
      }
    }
  })

  it('搖桿 y 往上為正會讓車往 Canvas 上方移動，斷線 clearInput 後會減速', () => {
    const logic = new BumperCarsLogic(['p1', 'p2'], 60)
    const p1 = logic.cars.get('p1')!
    const y0 = p1.y

    logic.setStick('p1', 0, 1)
    const { now } = stepFor(logic, 0.3, 0, 0.05)
    expect(p1.y).toBeLessThan(y0)
    expect(p1.vy).toBeLessThan(-100)

    // 斷線歸零輸入，車速應逐漸衰減
    const speedBefore = Math.hypot(p1.vx, p1.vy)
    logic.clearInput('p1')
    stepFor(logic, 0.5, now, 0.05)
    const speedAfter = Math.hypot(p1.vx, p1.vy)
    expect(speedAfter).toBeLessThan(speedBefore * 0.4)
  })

  it('衝刺持續 0.45 秒且冷卻 2.5 秒，冷卻期間不可重複觸發', () => {
    const logic = new BumperCarsLogic(['p1', 'p2'], 60)
    const p1 = logic.cars.get('p1')!
    logic.setStick('p1', 1, 0)

    expect(logic.dash('p1')).toBe(true)
    expect(p1.dashTimer).toBeCloseTo(DASH_DURATION, 5)
    expect(p1.dashCd).toBeCloseTo(DASH_COOLDOWN, 5)
    expect(p1.vx).toBeGreaterThan(700)

    // 冷卻中無法再衝刺
    expect(logic.dash('p1')).toBe(false)

    // 推進 0.5 秒後衝刺狀態結束但仍在冷卻中
    const r1 = stepFor(logic, 0.5, 0, 0.05)
    expect(p1.dashTimer).toBe(0)
    expect(p1.m).toBe(1)
    expect(p1.dashCd).toBeGreaterThan(1.5)
    expect(logic.dash('p1')).toBe(false)

    // 再推進 2.1 秒（總計 2.6 秒 > 2.5 秒）後可再次衝刺
    stepFor(logic, 2.1, r1.now, 0.05)
    expect(p1.dashCd).toBe(0)
    expect(logic.dash('p1')).toBe(true)
  })

  it('高速撞擊對手時較快者得 +15 分，並有 0.6 秒同對手防連刷冷卻', () => {
    const logic = new BumperCarsLogic(['p1', 'p2', 'p3'], 60)
    const p1 = logic.cars.get('p1')!
    const p2 = logic.cars.get('p2')!
    const p3 = logic.cars.get('p3')!

    // 把 p3 放遠一點避免干擾
    p3.x = CX
    p3.y = CY - 260

    // p1 高速朝靜止的 p2 撞過去
    p1.x = CX - CAR_R * 1.9
    p1.y = CY
    p1.vx = 620
    p1.vy = 0

    p2.x = CX
    p2.y = CY
    p2.vx = 0
    p2.vy = 0

    const res1 = logic.step(0.02, 1.0)
    expect(res1.collisions.length).toBeGreaterThanOrEqual(1)
    expect(res1.collisions[0].scorerId).toBe('p1')
    expect(p1.score).toBe(HIT_SCORE)
    expect(p2.score).toBe(0)

    // 0.3 秒後（< 0.6 秒冷卻）再對同一對手 p2 高速撞擊，不應重複得分
    p1.x = CX - CAR_R * 1.9
    p1.y = CY
    p1.vx = 620
    p1.vy = 0
    p2.x = CX
    p2.y = CY
    p2.vx = 0
    p2.vy = 0
    const res2 = logic.step(0.02, 1.0 + HIT_PAIR_COOLDOWN * 0.5)
    expect(res2.collisions[0].scorerId).toBeNull()
    expect(p1.score).toBe(HIT_SCORE)

    // 但同時間對不同對手 p3 高速撞擊，應立刻得分
    p1.x = p3.x - CAR_R * 1.9
    p1.y = p3.y
    p1.vx = 620
    p1.vy = 0
    p3.vx = 0
    p3.vy = 0
    const res3 = logic.step(0.02, 1.0 + HIT_PAIR_COOLDOWN * 0.55)
    expect(res3.collisions.some((c) => c.scorerId === 'p1' && c.victimId === 'p3')).toBe(true)
    expect(p1.score).toBe(HIT_SCORE * 2)

    // 超過 0.6 秒後再撞 p2，應可再次得分
    p1.x = CX - CAR_R * 1.9
    p1.y = CY
    p1.vx = 620
    p1.vy = 0
    p2.x = CX
    p2.y = CY
    p2.vx = 0
    p2.vy = 0
    const res4 = logic.step(0.02, 1.0 + HIT_PAIR_COOLDOWN + 0.05)
    expect(res4.collisions.some((c) => c.scorerId === 'p1' && c.victimId === 'p2')).toBe(true)
    expect(p1.score).toBe(HIT_SCORE * 3)
  })

  it('低速輕碰或雙方完全同速對撞不會觸發 +15 分', () => {
    const logic = new BumperCarsLogic(['p1', 'p2'], 60)
    const p1 = logic.cars.get('p1')!
    const p2 = logic.cars.get('p2')!

    // 低速輕碰
    p1.x = CX - CAR_R * 1.9
    p1.y = CY
    p1.vx = 80
    p2.x = CX
    p2.y = CY
    p2.vx = 0
    logic.step(0.02, 1.0)
    expect(p1.score).toBe(0)
    expect(p2.score).toBe(0)

    // 雙方完全同速正面對撞
    p1.x = CX - CAR_R * 1.9
    p1.y = CY
    p1.vx = 400
    p1.vy = 0
    p2.x = CX
    p2.y = CY
    p2.vx = -400
    p2.vy = 0
    logic.step(0.02, 2.0)
    expect(p1.score).toBe(0)
    expect(p2.score).toBe(0)
  })

  it('撞出舞台邊界：最後撞擊者 +40 分，被撞出場者扣 20 分（最低 0 分）並 1.5 秒後無敵閃爍重生 1.2 秒', () => {
    const logic = new BumperCarsLogic(['p1', 'p2'], 60, () => 0.25)
    const p1 = logic.cars.get('p1')!
    const p2 = logic.cars.get('p2')!

    // 先給 p2 10 分，驗證扣 20 分後最低停在 0 分（不變負數）
    p2.score = 10

    // 讓 p1 在舞台邊緣高速撞飛 p2
    p2.x = CX + ARENA_R - 15
    p2.y = CY
    p2.vx = 0
    p2.vy = 0

    p1.x = p2.x - CAR_R * 1.9
    p1.y = CY
    p1.vx = 750
    p1.vy = 0

    // 推進數幀直到 p2 飛出舞台
    let now = 1.0
    let ringOutTriggered = false
    for (let i = 0; i < 15; i++) {
      now += 0.03
      const res = logic.step(0.03, now)
      if (res.ringOuts.length > 0) {
        ringOutTriggered = true
        expect(res.ringOuts[0].playerId).toBe('p2')
        expect(res.ringOuts[0].killerId).toBe('p1')
        expect(res.ringOuts[0].penaltyApplied).toBe(10)
        break
      }
    }

    expect(ringOutTriggered).toBe(true)
    expect(p2.state).toBe('respawning')
    expect(p2.score).toBe(0)
    // p1 獲得高速撞擊 +15 與擊飛 +40
    expect(p1.score).toBe(HIT_SCORE + KO_SCORE)
    expect(p1.knockouts).toBe(1)
    // 重生期間不能衝刺
    expect(logic.dash('p2')).toBe(false)

    // 1.0 秒後（< 1.5 秒）仍在重生等待中
    const mid = stepFor(logic, 1.0, now, 0.05)
    expect(p2.state).toBe('respawning')

    // 再推進 0.55 秒（總計 1.55 秒 >= 1.5 秒），p2 在中央重生且帶 1.2 秒無敵
    const afterRespawn = stepFor(logic, 0.55, mid.now, 0.05)
    expect(p2.state).toBe('active')
    expect(Math.hypot(p2.x - CX, p2.y - CY)).toBeLessThanOrEqual(RESPAWN_SPREAD + 1)
    expect(p2.invincibleTimer).toBeGreaterThan(INVINCIBLE_DURATION - 0.15)

    // 無敵期間 p1 即使貼近高速衝過去也不會碰撞計分
    const scoreBefore = p1.score
    p1.x = p2.x - CAR_R * 1.5
    p1.y = p2.y
    p1.vx = 700
    p1.vy = 0
    const invRes = logic.step(0.02, afterRespawn.now + 0.02)
    expect(invRes.collisions).toHaveLength(0)
    expect(p1.score).toBe(scoreBefore)

    // 再過 1.3 秒無敵結束後，恢復正常碰撞
    const afterInv = stepFor(logic, 1.3, afterRespawn.now + 0.02, 0.05)
    expect(p2.invincibleTimer).toBe(0)
    p1.x = p2.x - CAR_R * 1.8
    p1.y = p2.y
    p1.vx = 700
    p1.vy = 0
    p2.vx = 0
    p2.vy = 0
    const normalRes = logic.step(0.02, afterInv.now + 0.02)
    expect(normalRes.collisions.length).toBeGreaterThan(0)
    expect(p1.score).toBe(scoreBefore + HIT_SCORE)
  })

  it('高分玩家被撞出場會精確扣除 20 分', () => {
    const logic = new BumperCarsLogic(['p1', 'p2'], 60)
    const p2 = logic.cars.get('p2')!
    p2.score = 55
    p2.x = CX + ARENA_R + 10
    p2.y = CY

    const res = logic.step(0.02, 5.0)
    expect(res.ringOuts).toHaveLength(1)
    expect(res.ringOuts[0].killerId).toBeNull()
    expect(res.ringOuts[0].penaltyApplied).toBe(FALL_PENALTY)
    expect(p2.score).toBe(35)
    expect(p2.respawnTimer).toBeCloseTo(RESPAWN_DELAY, 5)
  })

  it('不會因出界提早結束，60 秒時間到才結束並回傳完整同分與明細', () => {
    const logic = new BumperCarsLogic(['p1', 'p2', 'p3'], 60)
    expect(logic.isOver(59.9)).toBe(false)

    // 即使有人出界仍不提早結束
    logic.cars.get('p1')!.x = CX + ARENA_R + 50
    const midRes = logic.step(0.05, 30)
    expect(midRes.ended).toBe(false)
    expect(logic.isOver(30)).toBe(false)

    // 設同分驗證
    logic.cars.get('p1')!.score = 30
    logic.cars.get('p2')!.score = 30
    logic.cars.get('p3')!.score = 15

    const endRes = logic.step(0.05, 60)
    expect(endRes.ended).toBe(true)
    expect(logic.isOver(60)).toBe(true)
    expect(logic.scores()).toEqual({ p1: 30, p2: 30, p3: 15 })
    const details = logic.details()
    expect(Object.keys(details)).toEqual(['p1', 'p2', 'p3'])
    expect(details.p1).toContain('撞擊')
    expect(details.p1).toContain('擊飛')
  })
})
