import { describe, expect, it } from 'vitest'
import {
  ACTION_DURATION,
  BASE_SPEED,
  COMBO_SPEED_STEP,
  DODGE_SCORE,
  FIRST_OBSTACLE_DIST,
  MAX_COMBO_SPEED_BONUS,
  ObstacleRunLogic,
  PERFECT_DODGE_SCORE,
  STUMBLE_DURATION,
  STUMBLE_SPEED_FACTOR,
} from './logic'

/** 確定性線性同餘 RNG，便於測試重現 */
function makeRng(seed = 42) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

describe('068-obstacle-run logic', () => {
  it('初始化時產生共享障礙序列且遊戲尚未結束', () => {
    const logic = new ObstacleRunLogic(['p1', 'p2', 'p3'], 50, makeRng(1))
    expect(logic.players).toHaveLength(3)
    expect(logic.obstacles.length).toBeGreaterThan(0)
    expect(logic.obstacles[0].dist).toBe(FIRST_OBSTACLE_DIST)
    expect(logic.ended).toBe(false)
    expect(logic.getResult()).toBeNull()

    // 確保不會出現連續超過 3 個相同類型的障礙
    logic.ensureObstacles(500)
    let streak = 1
    for (let i = 1; i < logic.obstacles.length; i++) {
      expect(logic.obstacles[i].dist).toBeGreaterThan(logic.obstacles[i - 1].dist)
      if (logic.obstacles[i].kind === logic.obstacles[i - 1].kind) {
        streak += 1
        expect(streak).toBeLessThanOrEqual(3)
      } else {
        streak = 1
      }
    }
  })

  it('低障礙按跳躍、高障礙按滑行可成功閃避並獲得連擊加速與分數', () => {
    const logic = new ObstacleRunLogic(['p1', 'p2'], 50, makeRng(7))
    // 強制前兩個障礙為 low 與 high 以便精確驗證
    logic.obstacles[0].kind = 'low'
    logic.obstacles[1].kind = 'high'

    const p1 = logic.getPlayer('p1')!
    const obs0 = logic.obstacles[0]

    // 跑至第一個障礙前方約 2m
    while (p1.distance < obs0.dist - 2.0) {
      logic.step(0.05)
    }

    // p1 按跳躍，p2 不按
    expect(logic.triggerAction('p1', 'jump')).toBe(true)
    expect(p1.action).toBe('jump')
    expect(p1.actionLeft).toBeCloseTo(ACTION_DURATION, 5)

    // 推進跨過第一個障礙
    const events = []
    for (let i = 0; i < 10; i++) {
      events.push(...logic.step(0.05))
    }

    const p1Dodge = events.find((e) => e.playerId === 'p1' && e.type === 'dodge')
    const p2Hit = events.find((e) => e.playerId === 'p2' && e.type === 'hit')

    expect(p1Dodge).toBeDefined()
    expect(p1Dodge?.points).toBe(PERFECT_DODGE_SCORE)
    expect(p1.combo).toBe(1)
    expect(p1.dodgedCount).toBe(1)
    expect(p1.perfectCount).toBe(1)
    expect(p1.speed).toBeCloseTo(BASE_SPEED + COMBO_SPEED_STEP, 5)

    // p2 沒跳應該絆倒
    expect(p2Hit).toBeDefined()
    const p2 = logic.getPlayer('p2')!
    expect(p2.combo).toBe(0)
    expect(p2.hitCount).toBe(1)
    expect(p2.stumbleLeft).toBeGreaterThan(0)
    expect(p2.speed).toBeCloseTo(BASE_SPEED * STUMBLE_SPEED_FACTOR, 5)

    // 繼續跑至第二個高障礙前方，p1 按滑行越過
    const obs1 = logic.obstacles[1]
    while (p1.distance < obs1.dist - 2.2) {
      logic.step(0.05)
    }
    expect(logic.triggerAction('p1', 'slide')).toBe(true)

    const events2 = []
    for (let i = 0; i < 10; i++) {
      events2.push(...logic.step(0.05))
    }
    const p1Dodge2 = events2.find((e) => e.playerId === 'p1' && e.type === 'dodge')
    expect(p1Dodge2).toBeDefined()
    expect(p1.combo).toBe(2)
    expect(p1.dodgedCount).toBe(2)
    expect(logic.getScore(p1)).toBeGreaterThan(logic.getScore(p2))
  })

  it('太早按動作擦邊閃避給予一般閃避分數而非完美閃避分數', () => {
    const logic = new ObstacleRunLogic(['p1'], 50, makeRng(12))
    logic.obstacles[0].kind = 'low'
    const p1 = logic.getPlayer('p1')!
    const obs0 = logic.obstacles[0]

    // 距離障礙還很遠就起跳（讓接觸障礙前沿時 actionLeft 只剩極少比例）
    while (p1.distance < obs0.dist - obs0.halfWidth - BASE_SPEED * (ACTION_DURATION * 0.82)) {
      logic.step(0.01)
    }
    expect(logic.triggerAction('p1', 'jump')).toBe(true)

    const events = []
    for (let i = 0; i < 60; i++) {
      events.push(...logic.step(0.01))
    }
    const dodge = events.find((e) => e.type === 'dodge')
    expect(dodge).toBeDefined()
    expect(dodge?.perfect).toBe(false)
    expect(dodge?.points).toBe(DODGE_SCORE)
    expect(p1.perfectCount).toBe(0)
    expect(p1.dodgedCount).toBe(1)
  })

  it('按錯動作（低障礙按滑行）一樣會撞上絆倒且連擊歸零', () => {
    const logic = new ObstacleRunLogic(['p1'], 50, makeRng(99))
    logic.obstacles[0].kind = 'low'
    const p1 = logic.getPlayer('p1')!
    p1.combo = 5

    while (p1.distance < logic.obstacles[0].dist - 1.5) {
      logic.step(0.05)
    }
    expect(logic.triggerAction('p1', 'slide')).toBe(true)

    const events = []
    for (let i = 0; i < 10; i++) {
      events.push(...logic.step(0.05))
    }
    expect(events.some((e) => e.type === 'hit')).toBe(true)
    expect(p1.combo).toBe(0)
    expect(p1.stumbleLeft).toBeGreaterThan(0)
    expect(p1.stumbleLeft).toBeLessThanOrEqual(STUMBLE_DURATION)
    // 絆倒期間無法再觸發跳躍或滑行
    expect(logic.triggerAction('p1', 'jump')).toBe(false)
    expect(logic.triggerAction('p1', 'slide')).toBe(false)

    // 經過 STUMBLE_DURATION 後恢復速度與操作權
    const steps = Math.ceil(STUMBLE_DURATION / 0.05) + 2
    for (let i = 0; i < steps; i++) {
      logic.step(0.05)
    }
    expect(p1.stumbleLeft).toBe(0)
    expect(p1.speed).toBeCloseTo(BASE_SPEED, 5)
    expect(logic.triggerAction('p1', 'jump')).toBe(true)
  })

  it('同動作進行中不可重複刷新，但跳躍與滑行可即時互相切換', () => {
    const logic = new ObstacleRunLogic(['p1'], 50, makeRng(3))
    expect(logic.triggerAction('p1', 'jump')).toBe(true)
    logic.step(0.2)
    // 跳躍中再按跳躍應被拒絕（防止空中無限連跳）
    expect(logic.triggerAction('p1', 'jump')).toBe(false)
    // 跳躍中切換滑行應立即允許
    expect(logic.triggerAction('p1', 'slide')).toBe(true)
    const p1 = logic.getPlayer('p1')!
    expect(p1.action).toBe('slide')
    expect(p1.actionLeft).toBeCloseTo(ACTION_DURATION, 5)

    // 經過 0.55 秒動作自動結束回到奔跑
    for (let i = 0; i < 12; i++) {
      logic.step(0.05)
    }
    expect(p1.action).toBe('run')
    expect(p1.actionLeft).toBe(0)
  })

  it('連擊加速有最高上限', () => {
    const logic = new ObstacleRunLogic(['p1'], 50, makeRng(5))
    const p1 = logic.getPlayer('p1')!
    p1.combo = 50
    expect(logic.computeSpeed(p1)).toBeCloseTo(BASE_SPEED + MAX_COMBO_SPEED_BONUS, 5)
  })

  it('玩家斷線後忽略操作但仍正常結算，重連後恢復操作', () => {
    const logic = new ObstacleRunLogic(['p1', 'p2'], 50, makeRng(11))
    logic.setDisconnected('p1')
    expect(logic.triggerAction('p1', 'jump')).toBe(false)
    expect(logic.triggerAction('p2', 'jump')).toBe(true)

    logic.setReconnected('p1')
    expect(logic.triggerAction('p1', 'jump')).toBe(true)
  })

  it('所有玩家未操作時同分，時間到（50 秒）準時結束並回傳完整成績', () => {
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']
    const logic = new ObstacleRunLogic(ids, 50, makeRng(2026))

    // 模擬 50 秒（500 步 * 0.1s）
    for (let i = 0; i < 499; i++) {
      logic.step(0.1)
    }
    expect(logic.ended).toBe(false)
    expect(logic.getResult()).toBeNull()

    logic.step(0.1)
    expect(logic.ended).toBe(true)
    expect(logic.now).toBe(50)

    const res = logic.getResult()
    expect(res).not.toBeNull()
    expect(Object.keys(res!.scores)).toEqual(ids)
    expect(Object.keys(res!.details)).toEqual(ids)

    // 距離與計分一樣捨去小數，不能同樣顯示 525m 卻差一分
    for (const [id, distance] of [['p1', 524.6], ['p2', 525.4]] as const) logic.players.find((p) => p.id === id)!.distance = distance
    const close = logic.getResult()!
    expect(close.scores.p2 - close.scores.p1).toBe(1)
    expect(close.details.p1).not.toBe(close.details.p2)

    // 所有人皆無輸入且面對相同障礙序列，分數必完全相同
    const firstScore = res!.scores['p1']
    expect(firstScore).toBeGreaterThan(0)
    for (const id of ids) {
      expect(res!.scores[id]).toBe(firstScore)
      expect(res!.details[id]).toContain('m')
    }

    // 結束後再輸入無效
    expect(logic.triggerAction('p1', 'jump')).toBe(false)
  })
})

describe('068-obstacle-run: a jump pressed in time but delivered late still dodges', () => {
  it('undoes the hit when the late press covers it, otherwise keeps the hit', async () => {
    const { ObstacleRunLogic } = await import('./logic')
    const run = (lag: number) => {
      const logic = new ObstacleRunLogic(['p1'], 50, () => 0.1)
      const p = logic.players[0]
      for (let i = 0; i < 2000 && p.hitCount === 0; i++) logic.step(0.02)
      const obs = logic.obstacles[p.nextObstacleIdx - 1]
      const action = obs.kind === 'low' ? 'jump' : 'slide'
      logic.step(0.05)
      return { ok: logic.triggerAction('p1', action, lag), p }
    }
    const late = run(0.3)
    expect(late.ok).toBe(true); expect(late.p.hitCount).toBe(0); expect(late.p.stumbleLeft).toBe(0); expect(late.p.dodgedCount).toBe(1)
    const tooLate = run(0)
    expect(tooLate.p.hitCount).toBe(1)
  })
})
