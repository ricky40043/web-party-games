import { describe, expect, it } from 'vitest'
import {
  BRIDGE_H,
  BRIDGE_W,
  BRIDGE_X,
  BRIDGE_Y,
  BurningBridgeLogic,
  CENTER_COLS,
  COLS,
  EDGE_WARN_DURATION,
  EDGE_WAVE_TIMES,
  MIN_CENTER_SAFE,
  PLANK_H,
  PLANK_W,
  PLAYER_RADIUS,
  ROWS,
  SPARK_WARN_DURATION,
  SURVIVOR_BONUS,
} from './logic'

function makeRng(seed = 42) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

describe('BurningBridgeLogic', () => {
  it('初始化 14×4 木板與 2~8 人不重疊出生點且皆在橋內', () => {
    for (const count of [2, 4, 6, 8]) {
      const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`)
      const logic = new BurningBridgeLogic(ids, 60, makeRng(1))
      expect(logic.planks).toHaveLength(COLS * ROWS)
      expect(logic.planks.every((p) => p.state === 'intact')).toBe(true)

      for (let i = 0; i < logic.players.length; i++) {
        const a = logic.players[i]
        expect(logic.plankAtPos(a.body.x, a.body.y)).not.toBeNull()
        for (let j = i + 1; j < logic.players.length; j++) {
          const b = logic.players[j]
          const dist = Math.hypot(a.body.x - b.body.x, a.body.y - b.body.y)
          expect(dist).toBeGreaterThanOrEqual(PLAYER_RADIUS * 2)
        }
      }
    }
  })

  it('火焰會從左右兩端逐列對稱預警 1.4 秒後燒斷', () => {
    const logic = new BurningBridgeLogic(['p1', 'p2'], 60, makeRng(7))
    // 把 nextSparkAt 推後，專心驗證邊緣蔓延
    logic.nextSparkAt = 999

    const wave0Time = EDGE_WAVE_TIMES[0]
    const evTrigger = logic.step(0.05, wave0Time)
    expect(evTrigger.edgeWaveTriggered).toEqual([0])

    for (let row = 0; row < ROWS; row++) {
      expect(logic.plankAt(0, row)?.state).toBe('warning')
      expect(logic.plankAt(0, row)?.warnDuration).toBeCloseTo(EDGE_WARN_DURATION, 5)
      expect(logic.plankAt(COLS - 1, row)?.state).toBe('warning')
      expect(logic.plankAt(1, row)?.state).toBe('intact')
    }

    // 經過 1.0 秒（未滿 1.4 秒）仍處於 warning
    let now = wave0Time
    for (let i = 0; i < 20; i++) {
      now += 0.05
      logic.step(0.05, now)
    }
    expect(logic.plankAt(0, 0)?.state).toBe('warning')

    // 再經過 0.5 秒（總計 1.5 秒 > 1.4 秒）應已燒斷
    for (let i = 0; i < 10; i++) {
      now += 0.05
      logic.step(0.05, now)
    }
    for (let row = 0; row < ROWS; row++) {
      expect(logic.plankAt(0, row)?.state).toBe('burned')
      expect(logic.plankAt(COLS - 1, row)?.state).toBe('burned')
    }
  })

  it('隨機火星預警 1.3 秒後燒出破洞，且最後衝刺前中央兩列始終保有安全空間', () => {
    const logic = new BurningBridgeLogic(['p1', 'p2'], 60, makeRng(123))
    // 先把玩家移到不會被火星燒到的安全邏輯檢驗區（先檢驗火星機制）
    const p1 = logic.players[0]
    const p2 = logic.players[1]

    // 觸發一次火星
    const ev = logic.step(0.05, logic.nextSparkAt)
    expect(ev.sparkIgnited.length).toBe(1)
    const target = ev.sparkIgnited[0]
    expect(target.state).toBe('warning')
    expect(target.warnSource).toBe('spark')
    expect(target.warnDuration).toBeCloseTo(SPARK_WARN_DURATION, 5)

    // 推進 1.4 秒後該木板應燒成破洞
    let now = logic.nextSparkAt
    for (let i = 0; i < 28; i++) {
      now += 0.05
      // 讓兩位玩家都站在尚未燒毀的中央木板以免遊戲提早結束
      const safeCenter = logic.planks.find((pl) => CENTER_COLS.includes(pl.col as 6 | 7) && pl.state === 'intact')!
      p1.body.x = BRIDGE_X + (safeCenter.col + 0.5) * PLANK_W
      p1.body.y = BRIDGE_Y + (safeCenter.row + 0.5) * PLANK_H
      p2.body.x = p1.body.x
      p2.body.y = p1.body.y + 80
      logic.step(0.05, now)
    }
    expect(target.state).toBe('burned')

    // 持續推進到第 50 秒（最後衝刺前），確認中央兩列始終保留至少 MIN_CENTER_SAFE 塊完整木板
    while (now < 50) {
      now += 0.1
      const safeCenters = logic.planks.filter(
        (pl) => (pl.col === CENTER_COLS[0] || pl.col === CENTER_COLS[1]) && pl.state === 'intact',
      )
      expect(safeCenters.length).toBeGreaterThanOrEqual(MIN_CENTER_SAFE)
      // 保持玩家存活在安全木板上
      p1.body.x = BRIDGE_X + (safeCenters[0].col + 0.5) * PLANK_W
      p1.body.y = BRIDGE_Y + (safeCenters[0].row + 0.5) * PLANK_H
      p2.body.x = BRIDGE_X + (safeCenters[1].col + 0.5) * PLANK_W
      p2.body.y = BRIDGE_Y + (safeCenters[1].row + 0.5) * PLANK_H
      logic.step(0.1, now)
    }
  })

  it('站在預警中木板不會立刻淘汰，踩上已燒斷破洞或掉出橋外即淘汰並結束', () => {
    const logic = new BurningBridgeLogic(['p1', 'p2'], 60, makeRng(5))
    logic.nextSparkAt = 999

    const p1 = logic.players[0]
    const p2 = logic.players[1]
    // p1 站到 (6, 1) 並將該木板設為 warning
    const pl = logic.plankAt(6, 1)!
    p1.body.x = BRIDGE_X + 6.5 * PLANK_W
    p1.body.y = BRIDGE_Y + 1.5 * PLANK_H
    p2.body.x = BRIDGE_X + 7.5 * PLANK_W
    p2.body.y = BRIDGE_Y + 2.5 * PLANK_H

    pl.state = 'warning'
    pl.warnSource = 'spark'
    pl.warnTimer = 0.5
    pl.warnDuration = SPARK_WARN_DURATION

    const evWarn = logic.step(0.05, 1.0)
    expect(evWarn.eliminated).toEqual([])
    expect(p1.alive).toBe(true)

    // 木板燒斷後 p1 應立刻淘汰，且 2 人局剩 1 人立即結束
    pl.warnTimer = 0.02
    const evBurn = logic.step(0.05, 2.34)
    expect(evBurn.eliminated).toEqual(['p1'])
    expect(p1.alive).toBe(false)
    expect(p1.eliminatedReason).toBe('hole')
    expect(logic.finished).toBe(true)

    const scores = logic.scores()
    expect(scores.p1).toBe(2.3)
    expect(scores.p2).toBe(2.3 + SURVIVOR_BONUS)
  })

  it('掉出橋外邊界即淘汰', () => {
    const logic = new BurningBridgeLogic(['p1', 'p2'], 60, makeRng(2))
    logic.nextSparkAt = 999
    const p1 = logic.players[0]
    p1.body.x = BRIDGE_X - 5
    p1.body.y = BRIDGE_Y + BRIDGE_H / 2

    const ev = logic.step(0.05, 3.6)
    expect(ev.eliminated).toEqual(['p1'])
    expect(p1.eliminatedReason).toBe('edge')
    expect(logic.finished).toBe(true)
    expect(logic.scores().p1).toBe(3.6)
    expect(logic.scores().p2).toBe(13.6)
  })

  it('玩家互相碰撞會產生推開速度與碰撞事件', () => {
    const logic = new BurningBridgeLogic(['p1', 'p2'], 60, makeRng(3))
    logic.nextSparkAt = 999
    const p1 = logic.players[0]
    const p2 = logic.players[1]

    p1.body.x = BRIDGE_X + BRIDGE_W / 2 - 20
    p1.body.y = BRIDGE_Y + BRIDGE_H / 2
    p2.body.x = BRIDGE_X + BRIDGE_W / 2 + 20
    p2.body.y = BRIDGE_Y + BRIDGE_H / 2

    logic.setInput('p1', 1, 0)
    logic.setInput('p2', -1, 0)

    const ev = logic.step(0.05, 0.5)
    expect(ev.collisions.length).toBeGreaterThan(0)
    // 碰撞後兩人距離應至少 >= 2 * PLAYER_RADIUS
    const dist = Math.hypot(p2.body.x - p1.body.x, p2.body.y - p1.body.y)
    expect(dist).toBeGreaterThanOrEqual(PLAYER_RADIUS * 2 - 1e-6)
  })

  it('斷線呼叫 clearInput 會清除搖桿輸入並讓玩家減速停下', () => {
    const logic = new BurningBridgeLogic(['p1', 'p2'], 60, makeRng(4))
    logic.nextSparkAt = 999
    logic.setInput('p1', 1, 0)
    logic.step(0.1, 0.1)
    const speedBefore = Math.hypot(logic.players[0].body.vx, logic.players[0].body.vy)
    expect(speedBefore).toBeGreaterThan(50)

    logic.clearInput('p1')
    expect(logic.stick.get('p1')).toEqual({ x: 0, y: 0 })

    for (let i = 0; i < 15; i++) {
      logic.step(0.1, 0.2 + i * 0.1)
    }
    const speedAfter = Math.hypot(logic.players[0].body.vx, logic.players[0].body.vy)
    expect(speedAfter).toBeLessThan(1)
  })

  it('時間到多位存活者同分且皆獲 +10 分；同時淘汰則同分且無 +10 分', () => {
    // 時間到同分
    const logicTime = new BurningBridgeLogic(['p1', 'p2'], 60, makeRng(9))
    logicTime.nextSparkAt = 999
    const evTime = logicTime.step(0.05, 60)
    expect(evTime.justFinished).toBe(true)
    expect(logicTime.scores()).toEqual({ p1: 70, p2: 70 })
    expect(logicTime.details().p1).toContain(`+${SURVIVOR_BONUS}`)

    // 同時出界同分
    const logicTie = new BurningBridgeLogic(['p1', 'p2'], 60, makeRng(10))
    logicTie.nextSparkAt = 999
    logicTie.players[0].body.y = BRIDGE_Y - 20
    logicTie.players[1].body.y = BRIDGE_Y + BRIDGE_H + 20
    const evTie = logicTie.step(0.05, 12.4)
    expect(evTie.eliminated).toEqual(['p1', 'p2'])
    expect(evTie.justFinished).toBe(true)
    expect(logicTie.scores()).toEqual({ p1: 12.4, p2: 12.4 })
  })

  it('單人模式不會在存活時提早結束，掉出橋外才結束', () => {
    const logic = new BurningBridgeLogic(['solo'], 60, makeRng(11))
    logic.nextSparkAt = 999
    logic.step(0.05, 1.0)
    expect(logic.finished).toBe(false)

    logic.players[0].body.y = BRIDGE_Y - 30
    const ev = logic.step(0.05, 5.2)
    expect(ev.justFinished).toBe(true)
    expect(logic.finished).toBe(true)
    expect(logic.scores()).toEqual({ solo: 5.2 })
  })
})
