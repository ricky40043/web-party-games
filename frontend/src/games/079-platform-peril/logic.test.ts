import { describe, expect, it } from 'vitest'
import {
  CENTER_SAFE_TIME,
  GONE_DURATION,
  JUMP_COOLDOWN,
  JUMP_DURATION,
  MAX_UNSTABLE_PLATFORMS,
  PlatformPerilLogic,
  SURVIVOR_BONUS,
  WARNING_DURATION,
} from './logic'

function fixedRng(val = 0.5) {
  return () => val
}

function advance(logic: PlatformPerilLogic, totalSec: number, startNow = 0, dt = 0.05) {
  let now = startNow
  const steps = Math.round(totalSec / dt)
  for (let i = 0; i < steps; i++) {
    now = Number((now + dt).toFixed(4))
    logic.step(dt, now)
    if (logic.finished) break
  }
  return now
}

describe('PlatformPerilLogic', () => {
  it('支援 2～8 人，全員初始安全出生於中央主平台上且場上有 9 座平台', () => {
    for (const count of [2, 4, 8]) {
      const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`)
      const logic = new PlatformPerilLogic(ids, 50, fixedRng())
      expect(logic.platforms).toHaveLength(9)
      expect(logic.platforms.every((pl) => pl.state === 'solid')).toBe(true)

      const center = logic.platforms[0]
      expect(center.isCenter).toBe(true)
      for (const ps of logic.players) {
        expect(ps.alive).toBe(true)
        const standing = logic.findStandingPlatform(ps.body.x, ps.body.y)
        expect(standing?.id).toBe(center.id)
      }
    }
  })

  it('中央主平台在初期安全時間內不移動也不消失，之後才會開始滑動', () => {
    const logic = new PlatformPerilLogic(['p1', 'p2'], 50, fixedRng())
    const center = logic.platforms[0]
    const initX = center.x
    const initY = center.y

    const t1 = advance(logic, CENTER_SAFE_TIME - 0.5, 0, 0.05)
    expect(center.x).toBe(initX)
    expect(center.y).toBe(initY)
    expect(center.state).toBe('solid')
    expect(logic.aliveCount()).toBe(2)

    advance(logic, 2.0, t1, 0.05)
    expect(Math.hypot(center.x - initX, center.y - initY)).toBeGreaterThan(5)
  })

  it('平台遵循 1.8 秒閃爍預警 -> 3.0 秒消失 -> 重現循環，且同時不穩定數量受上限保護', () => {
    const logic = new PlatformPerilLogic(['p1', 'p2'], 50, fixedRng(0.2))
    const p1 = logic.platforms[1] // initialWait = 2.6

    // 推進到剛進入 warning
    let now = 0
    while (p1.state === 'solid' && now < 5) {
      now = Number((now + 0.05).toFixed(4))
      logic.step(0.05, now)
    }
    expect(p1.state).toBe('warning')
    expect(p1.stateTimer).toBeCloseTo(WARNING_DURATION, 1)

    // 預警 1.8 秒內仍可站立（非 gone）
    now = advance(logic, WARNING_DURATION - 0.15, now, 0.05)
    expect(p1.state).toBe('warning')
    expect(logic.findStandingPlatform(p1.x, p1.y)?.id).toBe(p1.id)

    // 超過預警時間後轉為 gone（3.0 秒）
    now = advance(logic, 0.25, now, 0.05)
    expect(p1.state).toBe('gone')
    expect(p1.stateTimer).toBeLessThanOrEqual(GONE_DURATION)

    // 消失期間持續檢查上限保護，並等待 3 秒後重現
    let maxUnstable = 0
    for (let i = 0; i < 80; i++) {
      now = Number((now + 0.05).toFixed(4))
      logic.step(0.05, now)
      const unstable = logic.platforms.filter((pl) => pl.state !== 'solid').length
      if (unstable > maxUnstable) maxUnstable = unstable
      if (p1.state === 'solid') break
    }
    expect(p1.state).toBe('solid')
    expect(maxUnstable).toBeLessThanOrEqual(MAX_UNSTABLE_PLATFORMS)
  })

  it('跳躍持續 0.55 秒、冷卻 0.7 秒，空中可飛越無平台空隙，落地無平台則墜落淘汰', () => {
    const logic = new PlatformPerilLogic(['p1', 'p2'], 50, fixedRng())
    const p1 = logic.players[0]

    // 把 p1 放到空隙外圍前先起跳
    expect(logic.triggerJump('p1')).toBe(true)
    expect(p1.jumpTimer).toBeCloseTo(JUMP_DURATION, 5)
    expect(p1.jumpCooldown).toBeCloseTo(JUMP_COOLDOWN, 5)
    // 空中不可二段跳
    expect(logic.triggerJump('p1')).toBe(false)

    // 強行移到完全無平台的雲海空隙上空（左上角邊緣）
    p1.body.x = 120
    p1.body.y = 150
    expect(logic.findStandingPlatform(p1.body.x, p1.body.y)).toBeNull()

    // 空中 0.3 秒時仍存活且跳躍高度 > 0
    let now = advance(logic, 0.3, 0, 0.05)
    expect(p1.alive).toBe(true)
    expect(logic.jumpHeight(p1)).toBeGreaterThan(0.5)

    // 再經過 0.3 秒（總計 0.6 秒 > 0.55 秒）落地，因腳下無平台立刻淘汰
    now = advance(logic, 0.3, now, 0.05)
    expect(p1.alive).toBe(false)
    expect(p1.eliminatedAt).not.toBeNull()
    expect(logic.finished).toBe(true)
  })

  it('跳躍冷卻 0.7 秒結束後才能再次起跳', () => {
    const logic = new PlatformPerilLogic(['p1', 'p2'], 50, fixedRng())
    expect(logic.triggerJump('p1')).toBe(true)

    // 0.6 秒時已落地（> 0.55s），但仍在 0.7s 冷卻中，不能再跳
    let now = advance(logic, 0.6, 0, 0.05)
    expect(logic.players[0].jumpTimer).toBe(0)
    expect(logic.players[0].jumpCooldown).toBeGreaterThan(0)
    expect(logic.triggerJump('p1')).toBe(false)

    // 再過 0.15 秒（總計 0.75 秒 > 0.7s）可再次起跳
    advance(logic, 0.15, now, 0.05)
    expect(logic.triggerJump('p1')).toBe(true)
  })

  it('站在移動平台上會被平台平順帶動，且隨時間平台速度加快', () => {
    const logic = new PlatformPerilLogic(['p1', 'p2'], 50, fixedRng())
    expect(logic.speedMultiplier(0)).toBe(1)
    expect(logic.speedMultiplier(25)).toBeCloseTo(1.45, 2)
    expect(logic.speedMultiplier(50)).toBeCloseTo(1.9, 2)

    // 將 p1 放在 P1（上方水平移動平台）中央，不給搖桿輸入
    const plat = logic.platforms[1]
    const p1 = logic.players[0]
    p1.body.x = plat.x
    p1.body.y = plat.y
    p1.standingPlatformId = plat.id

    const beforeX = p1.body.x
    advance(logic, 0.5, 0, 0.05)
    expect(p1.alive).toBe(true)
    expect(Math.abs(p1.body.x - beforeX)).toBeGreaterThan(15)
    expect(Math.abs(p1.body.x - plat.x)).toBeLessThan(15)
  })

  it('地面玩家互撞會產生推擠碰撞事件，空中玩家不會與地面玩家碰撞', () => {
    const logic = new PlatformPerilLogic(['p1', 'p2'], 50, fixedRng())
    const [p1, p2] = logic.players
    p1.body.x = 950
    p1.body.y = 522
    p2.body.x = 970
    p2.body.y = 522

    const evGround = logic.step(0.05, 0.05)
    expect(evGround.collisions.length).toBeGreaterThan(0)

    // 重疊但 p1 在空中跳躍：不應觸發碰撞
    p1.body.x = 960
    p1.body.y = 522
    p2.body.x = 965
    p2.body.y = 522
    logic.triggerJump('p1')
    const evAir = logic.step(0.05, 0.1)
    expect(evAir.collisions).toHaveLength(0)
  })

  it('玩家斷線時 clearInput 會清除搖桿輸入', () => {
    const logic = new PlatformPerilLogic(['p1', 'p2'], 50, fixedRng())
    logic.setInput('p1', 1, 0)
    expect(logic.stick.get('p1').x).toBe(1)
    logic.clearInput('p1')
    expect(logic.stick.get('p1')).toEqual({ x: 0, y: 0 })
  })

  it('多人局剩最後 1 人存活即結束，最後倖存者額外 +10 分', () => {
    const logic = new PlatformPerilLogic(['p1', 'p2', 'p3'], 50, fixedRng())
    // 先推進 2 秒
    let now = advance(logic, 2.0, 0, 0.05)
    // p1 移到空隙淘汰
    logic.players[0].body.x = 100
    logic.players[0].body.y = 130
    now = Number((now + 0.05).toFixed(4))
    logic.step(0.05, now)
    expect(logic.players[0].alive).toBe(false)
    expect(logic.finished).toBe(false)

    // 再推進 1 秒後 p2 淘汰，剩 p3 唯一倖存者
    now = advance(logic, 1.0, now, 0.05)
    logic.players[1].body.x = 100
    logic.players[1].body.y = 130
    now = Number((now + 0.05).toFixed(4))
    const ev = logic.step(0.05, now)

    expect(ev.justFinished).toBe(true)
    expect(logic.finished).toBe(true)
    const scores = logic.scores()
    const details = logic.details()
    expect(scores.p1).toBeCloseTo(2.1, 1)
    expect(scores.p2).toBeCloseTo(3.1, 1)
    expect(scores.p3).toBeCloseTo(3.1 + SURVIVOR_BONUS, 1)
    expect(details.p3).toContain(`+${SURVIVOR_BONUS}`)
  })

  it('兩人同幀墜落（0 人存活）時平手結束且皆無倖存者加分', () => {
    const logic = new PlatformPerilLogic(['p1', 'p2'], 50, fixedRng())
    let now = advance(logic, 1.5, 0, 0.05)
    logic.players[0].body.x = 100
    logic.players[0].body.y = 130
    logic.players[1].body.x = 1800
    logic.players[1].body.y = 130
    now = Number((now + 0.05).toFixed(4))
    const ev = logic.step(0.05, now)

    expect(ev.justFinished).toBe(true)
    expect(logic.aliveCount()).toBe(0)
    const scores = logic.scores()
    expect(scores.p1).toBe(scores.p2)
    expect(scores.p1).toBeCloseTo(1.6, 1)
  })

  it('撐滿 50 秒時所有存活玩家皆獲得 50 + 10 = 60 分', () => {
    const logic = new PlatformPerilLogic(['p1', 'p2'], 50, fixedRng())
    // 模擬兩位玩家全程安全站在最新實體平台上直到時間結束
    let now = 0
    while (!logic.finished && now < 50.5) {
      const safePlat = logic.platforms.find((pl) => pl.state === 'solid')!
      logic.players[0].body.x = safePlat.x - 30
      logic.players[0].body.y = safePlat.y
      logic.players[1].body.x = safePlat.x + 30
      logic.players[1].body.y = safePlat.y
      now = Number((now + 0.05).toFixed(4))
      logic.step(0.05, now)
    }

    expect(logic.finished).toBe(true)
    expect(logic.aliveCount()).toBe(2)
    const scores = logic.scores()
    expect(scores.p1).toBe(50 + SURVIVOR_BONUS)
    expect(scores.p2).toBe(50 + SURVIVOR_BONUS)
  })
})
