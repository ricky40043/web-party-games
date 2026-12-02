import { describe, expect, it } from 'vitest'
import {
  ARENA_BOTTOM,
  ARENA_CX,
  ARENA_CY,
  ARENA_LEFT,
  ARENA_RIGHT,
  ARENA_TOP,
  axisForWave,
  BlockSqueezeLogic,
  closeDurationForWave,
  findContainingGap,
  gapRect,
  gapWidthForWave,
  generateGaps,
  INITIAL_REST,
  NOTCH_HALF_DEPTH,
  PLAYER_RADIUS,
  SURVIVOR_BONUS,
  warnDurationForWave,
} from './logic'

function seededRng(seed = 12345): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

describe('065-block-squeeze 磚塊夾擊 logic', () => {
  it('每波方向交替（奇數波左右、偶數波上下），且速度漸快、缺口漸窄', () => {
    expect(axisForWave(1)).toBe('horizontal')
    expect(axisForWave(2)).toBe('vertical')
    expect(axisForWave(3)).toBe('horizontal')
    expect(axisForWave(4)).toBe('vertical')

    expect(warnDurationForWave(1)).toBeGreaterThan(warnDurationForWave(6))
    expect(closeDurationForWave(1)).toBeGreaterThan(closeDurationForWave(6))
    expect(gapWidthForWave(1, 2)).toBeGreaterThan(gapWidthForWave(6, 2))
    expect(gapWidthForWave(1, 1)).toBeGreaterThan(gapWidthForWave(6, 1))
  })

  it('產生的安全缺口位於場地內且彼此不重疊', () => {
    const rng = seededRng(7)
    for (let wave = 1; wave <= 10; wave++) {
      const axis = axisForWave(wave)
      const gaps = generateGaps(axis, wave, rng)
      expect(gaps.length).toBeGreaterThanOrEqual(1)
      expect(gaps.length).toBeLessThanOrEqual(2)
      const minBound = axis === 'horizontal' ? ARENA_TOP : ARENA_LEFT
      const maxBound = axis === 'horizontal' ? ARENA_BOTTOM : ARENA_RIGHT
      for (let i = 0; i < gaps.length; i++) {
        expect(gaps[i].start).toBeGreaterThanOrEqual(minBound)
        expect(gaps[i].end).toBeLessThanOrEqual(maxBound)
        expect(gaps[i].end).toBeGreaterThan(gaps[i].start)
        if (i > 0) {
          expect(gaps[i].start).toBeGreaterThan(gaps[i - 1].end)
        }
      }
    }
  })

  it('支援 2～8 人初始化且出生點皆在競技場邊界內', () => {
    for (const count of [2, 4, 8]) {
      const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`)
      const logic = new BlockSqueezeLogic(ids, 60, seededRng(count))
      expect(logic.players).toHaveLength(count)
      expect(logic.aliveCount).toBe(count)
      for (const p of logic.players) {
        expect(p.body.x - PLAYER_RADIUS).toBeGreaterThanOrEqual(ARENA_LEFT)
        expect(p.body.x + PLAYER_RADIUS).toBeLessThanOrEqual(ARENA_RIGHT)
        expect(p.body.y - PLAYER_RADIUS).toBeGreaterThanOrEqual(ARENA_TOP)
        expect(p.body.y + PLAYER_RADIUS).toBeLessThanOrEqual(ARENA_BOTTOM)
      }
    }
  })

  it('搖桿移動會受競技場邊界限制，且玩家之間可互相碰撞推開', () => {
    const logic = new BlockSqueezeLogic(['p1', 'p2'], 60, seededRng(1))
    const p1 = logic.playerMap.get('p1')!
    const p2 = logic.playerMap.get('p2')!

    // 把兩位玩家排近一點並讓 p1 往右推 p2
    p1.body.x = ARENA_CX - 20
    p1.body.y = ARENA_CY
    p2.body.x = ARENA_CX + 20
    p2.body.y = ARENA_CY

    let now = 0
    for (let i = 0; i < 10; i++) {
      now += 0.05
      logic.step(0.05, now, (id) => (id === 'p1' ? { x: 1, y: 0 } : { x: 0, y: 0 }))
    }
    const dist = Math.hypot(p2.body.x - p1.body.x, p2.body.y - p1.body.y)
    expect(dist).toBeGreaterThanOrEqual(PLAYER_RADIUS * 2 - 1)
    expect(p2.body.x).toBeGreaterThan(ARENA_CX + 20)

    // 持續往上撞牆不會超出 ARENA_TOP
    for (let i = 0; i < 40; i++) {
      now += 0.05
      logic.step(0.05, now, () => ({ x: 0, y: 1 }))
    }
    expect(p1.body.y - PLAYER_RADIUS).toBeGreaterThanOrEqual(ARENA_TOP - 0.1)
  })

  it('合攏瞬間躲進安全缺口存活，沒躲進缺口則被石牆夾扁淘汰並提前結束給最後倖存者 +10 分', () => {
    const logic = new BlockSqueezeLogic(['safe', 'crushed'], 60, seededRng(42))
    let now = 0
    const dt = 0.05

    // 推進直到進入第 1 波 warn
    while (logic.phase !== 'warn') {
      now += dt
      logic.step(dt, now, () => ({ x: 0, y: 0 }))
    }
    expect(logic.wave).toBe(1)
    expect(logic.axis).toBe('horizontal')
    expect(logic.gaps.length).toBeGreaterThanOrEqual(1)

    // 把 safe 放在第 1 個缺口中心，crushed 放在非缺口的實心牆合攏處
    const g0 = logic.gaps[0]
    const safeRect = gapRect(logic.axis, g0)
    const safeP = logic.playerMap.get('safe')!
    const crushedP = logic.playerMap.get('crushed')!
    safeP.body.x = safeRect.x + safeRect.w / 2
    safeP.body.y = safeRect.y + safeRect.h / 2

    // 找一個肯定不在任何缺口內的 y 座標
    const badY = ARENA_TOP + 10
    expect(findContainingGap(logic.axis, logic.gaps, ARENA_CX, badY)).toBeNull()
    crushedP.body.x = ARENA_CX
    crushedP.body.y = badY

    // 推進到合攏瞬間（clamped）
    let eliminatedEvents = 0
    while (!logic.finished && now < 10) {
      now += dt
      const events = logic.step(dt, now, () => ({ x: 0, y: 0 }))
      eliminatedEvents += events.filter((e) => e.type === 'eliminated').length
    }

    expect(eliminatedEvents).toBe(1)
    expect(safeP.alive).toBe(true)
    expect(crushedP.alive).toBe(false)
    expect(logic.finished).toBe(true)

    const scores = logic.scores()
    const details = logic.details()
    expect(Object.keys(scores).sort()).toEqual(['crushed', 'safe'])
    expect(scores.safe).toBeCloseTo(logic.survivalSeconds('safe') + SURVIVOR_BONUS, 1)
    expect(scores.crushed).toBeCloseTo(logic.survivalSeconds('crushed'), 1)
    expect(details.safe).toContain(`+${SURVIVOR_BONUS}`)
  })

  it('若所有人在同一波同時被夾扁（0 人存活），無人獲得倖存加分且同分處理正確', () => {
    const logic = new BlockSqueezeLogic(['p1', 'p2'], 60, seededRng(99))
    let now = 0
    const dt = 0.05

    while (logic.phase !== 'warn') {
      now += dt
      logic.step(dt, now, () => ({ x: 0, y: 0 }))
    }

    // 把兩人都放在實心牆區域
    for (const p of logic.players) {
      p.body.x = ARENA_CX
      p.body.y = ARENA_TOP + 10
    }

    while (!logic.finished && now < 10) {
      now += dt
      logic.step(dt, now, () => ({ x: 0, y: 0 }))
    }

    expect(logic.finished).toBe(true)
    expect(logic.aliveCount).toBe(0)
    const scores = logic.scores()
    expect(scores.p1).toBe(scores.p2)
    expect(scores.p1).toBeLessThan(10)
  })

  it('撐到時間結束時所有存活者皆獲 +10 分並同分', () => {
    // 測試短回合（12 秒），讓兩名玩家每波都待在缺口裡撐到結束
    const logic = new BlockSqueezeLogic(['a', 'b'], 12, seededRng(5))
    let now = 0
    const dt = 0.05

    while (!logic.finished && now < 15) {
      now += dt
      if (logic.gaps.length > 0) {
        const r = gapRect(logic.axis, logic.gaps[0])
        const pa = logic.playerMap.get('a')!
        const pb = logic.playerMap.get('b')!
        pa.body.x = r.x + r.w / 2 - 20
        pa.body.y = r.y + r.h / 2
        pb.body.x = r.x + r.w / 2 + 20
        pb.body.y = r.y + r.h / 2
      }
      logic.step(dt, now, () => ({ x: 0, y: 0 }))
    }

    expect(logic.finished).toBe(true)
    expect(logic.aliveCount).toBe(2)
    const scores = logic.scores()
    expect(scores.a).toBe(12 + SURVIVOR_BONUS)
    expect(scores.b).toBe(12 + SURVIVOR_BONUS)
    expect(logic.details().a).toContain(`+${SURVIVOR_BONUS}`)
    expect(logic.details().b).toContain(`+${SURVIVOR_BONUS}`)
  })

  it('斷線玩家歸零搖桿輸入時不崩潰，且缺口深度判定精確', () => {
    const logic = new BlockSqueezeLogic(['p1', 'p2'], 60, seededRng(11))
    // 初始休息期不會淘汰任何人
    logic.step(INITIAL_REST * 0.5, INITIAL_REST * 0.5, () => ({ x: 0, y: 0 }))
    expect(logic.aliveCount).toBe(2)

    const gap = { start: 400, end: 600 }
    expect(findContainingGap('horizontal', [gap], ARENA_CX + NOTCH_HALF_DEPTH, 500)).not.toBeNull()
    expect(findContainingGap('horizontal', [gap], ARENA_CX + NOTCH_HALF_DEPTH + 1, 500)).toBeNull()
    expect(findContainingGap('vertical', [gap], 500, ARENA_CY - NOTCH_HALF_DEPTH)).not.toBeNull()
    expect(findContainingGap('vertical', [gap], 500, ARENA_CY - NOTCH_HALF_DEPTH - 1)).toBeNull()
  })
})
