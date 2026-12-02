import { describe, expect, it } from 'vitest'
import {
  BOARD_H,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
  COLS,
  CRACK_DURATION,
  FallingFloorLogic,
  PLAYER_RADIUS,
  ROWS,
  SURVIVOR_BONUS,
  TILE_SIZE,
  round1,
} from './logic'

function advance(logic: FallingFloorLogic, totalSec: number, startNow = 0, dt = 0.05) {
  let now = startNow
  const steps = Math.round(totalSec / dt)
  let lastEvents = logic.step(0, now)
  for (let i = 1; i <= steps; i++) {
    now = startNow + i * dt
    lastEvents = logic.step(dt, now)
    if (logic.finished) break
  }
  return { now, lastEvents }
}

describe('FallingFloorLogic (063-falling-floor)', () => {
  it('初始化為 9×6 塊完整方格，2～8 人出生點皆在棋盤內且互不重疊', () => {
    for (const n of [2, 4, 6, 8]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`)
      const logic = new FallingFloorLogic(ids, 60)
      expect(logic.tiles).toHaveLength(COLS * ROWS)
      expect(logic.tiles).toHaveLength(54)
      expect(logic.tiles.every((t) => t.state === 'intact')).toBe(true)

      for (let i = 0; i < logic.players.length; i++) {
        const a = logic.players[i]
        expect(logic.tileIndexAt(a.body.x, a.body.y)).toBeGreaterThanOrEqual(0)
        for (let j = i + 1; j < logic.players.length; j++) {
          const b = logic.players[j]
          const dist = Math.hypot(a.body.x - b.body.x, a.body.y - b.body.y)
          expect(dist).toBeGreaterThan(PLAYER_RADIUS * 2)
        }
      }
    }
  })

  it('踩上完整方格會觸發 0.75 秒倒數，到期後掉落消失並淘汰原地不動的玩家', () => {
    const logic = new FallingFloorLogic(['p1', 'p2'], 60)
    // p1 移到 (1,1) 原地不動；p2 移到 (7,4) 且等下往左跑
    const c1 = logic.tileCenter(1, 1)
    const c2 = logic.tileCenter(7, 4)
    logic.players[0].body.x = c1.x
    logic.players[0].body.y = c1.y
    logic.players[1].body.x = c2.x
    logic.players[1].body.y = c2.y

    // 第一幀觸發兩格開始龜裂
    const ev0 = logic.step(0.05, 0.05)
    const idx1 = logic.tileIndexAt(c1.x, c1.y)
    expect(ev0.cracked).toContain(idx1)
    expect(logic.tiles[idx1].state).toBe('cracking')
    expect(logic.tiles[idx1].crackTimer).toBeCloseTo(CRACK_DURATION, 5)

    // p2 往左移動逃生，p1 原地不動
    logic.setInput('p2', -1, 0)
    advance(logic, 0.8, 0.05, 0.05)

    expect(logic.tiles[idx1].state).toBe('gone')
    expect(logic.players[0].alive).toBe(false)
    expect(logic.players[1].alive).toBe(true)
    expect(logic.finished).toBe(true)

    const scores = logic.scores()
    expect(scores.p1).toBe(round1(logic.players[0].eliminatedAt!))
    expect(scores.p2).toBe(round1(logic.finishedAt + SURVIVOR_BONUS))
    expect(scores.p2).toBeGreaterThan(scores.p1)
  })

  it('玩家跑出棋盤邊界立即墜落淘汰', () => {
    const logic = new FallingFloorLogic(['p1', 'p2'], 60)
    // 把 p1 放到最左邊界內側並持續往左推
    logic.players[0].body.x = BOARD_X + 20
    logic.players[0].body.y = BOARD_Y + BOARD_H / 2
    logic.setInput('p1', -1, 0)

    // p2 放在右側中央並往右慢跑保命
    logic.players[1].body.x = BOARD_X + BOARD_W / 2
    logic.players[1].body.y = BOARD_Y + BOARD_H / 2
    logic.setInput('p2', 0.6, 0)

    advance(logic, 0.5, 0, 0.05)
    expect(logic.players[0].alive).toBe(false)
    expect(logic.players[1].alive).toBe(true)
    expect(logic.finished).toBe(true)
  })

  it('玩家之間會透過 collideAll 碰撞彈開卡位', () => {
    const logic = new FallingFloorLogic(['p1', 'p2'], 60)
    const center = logic.tileCenter(4, 2)
    logic.players[0].body.x = center.x - 40
    logic.players[0].body.y = center.y
    logic.players[1].body.x = center.x + 40
    logic.players[1].body.y = center.y

    logic.setInput('p1', 1, 0)
    logic.setInput('p2', -1, 0)

    let hitCount = 0
    for (let i = 1; i <= 10; i++) {
      const ev = logic.step(0.04, i * 0.04)
      hitCount += ev.collisions.length
    }
    expect(hitCount).toBeGreaterThan(0)
    // 不應互相穿透（距離 >= 2 * r - 容許極小浮點誤差）
    const dist = Math.hypot(
      logic.players[0].body.x - logic.players[1].body.x,
      logic.players[0].body.y - logic.players[1].body.y,
    )
    expect(dist).toBeGreaterThanOrEqual(PLAYER_RADIUS * 2 - 1)
  })

  it('斷線呼叫 clearInput 會將搖桿輸入歸零，玩家停止移動並最終掉落淘汰', () => {
    const logic = new FallingFloorLogic(['p1', 'p2'], 60)
    logic.setInput('p1', 1, 0)
    logic.step(0.05, 0.05)
    expect(logic.stick.get('p1').x).toBe(1)

    logic.clearInput('p1')
    expect(logic.stick.get('p1')).toEqual({ x: 0, y: 0 })

    // 持續跑讓 p2 活著（放在第 5 列避開原出生點），p1 因斷線停下後腳下崩塌而淘汰
    logic.players[0].body.x = logic.tileCenter(1, 1).x
    logic.players[0].body.y = logic.tileCenter(1, 1).y
    logic.players[0].body.vx = 0
    logic.players[0].body.vy = 0
    logic.players[1].body.x = logic.tileCenter(1, 5).x
    logic.players[1].body.y = logic.tileCenter(1, 5).y
    logic.setInput('p2', 1, 0)

    advance(logic, 1.0, 0.05, 0.05)
    expect(logic.players[0].alive).toBe(false)
    expect(logic.players[1].alive).toBe(true)
  })

  it('最後兩人同一幀同時掉落淘汰時，兩人都無 +10 獎勵且同分並列', () => {
    const logic = new FallingFloorLogic(['p1', 'p2'], 60)
    // 兩人皆原地不動，會在同一時間點腳下方格同時消失
    advance(logic, 1.0, 0, 0.05)

    expect(logic.finished).toBe(true)
    expect(logic.aliveCount()).toBe(0)
    const scores = logic.scores()
    expect(scores.p1).toBe(scores.p2)
    expect(scores.p1).toBeLessThan(2) // 沒有 +10 獎勵分
  })

  it('時間到仍有複數玩家存活時，所有存活者皆得 duration + 10 分並同分並列', () => {
    const logic = new FallingFloorLogic(['p1', 'p2', 'p3'], 1.2)
    // p3 在開局跑出界淘汰；p1、p2 在棋盤不同列橫向奔跑撐到 1.2 秒結束
    logic.players[0].body.x = BOARD_X + TILE_SIZE * 0.5
    logic.players[0].body.y = BOARD_Y + TILE_SIZE * 0.5
    logic.setInput('p1', 1, 0)

    logic.players[1].body.x = BOARD_X + TILE_SIZE * 0.5
    logic.players[1].body.y = BOARD_Y + TILE_SIZE * 4.5
    logic.setInput('p2', 1, 0)

    logic.players[2].body.x = BOARD_X + 10
    logic.players[2].body.y = BOARD_Y + TILE_SIZE * 2.5
    logic.setInput('p3', -1, 0)

    advance(logic, 1.5, 0, 0.05)

    expect(logic.finished).toBe(true)
    expect(logic.finishedAt).toBeCloseTo(1.2, 5)
    expect(logic.players[0].alive).toBe(true)
    expect(logic.players[1].alive).toBe(true)
    expect(logic.players[2].alive).toBe(false)

    const scores = logic.scores()
    expect(Object.keys(scores).sort()).toEqual(['p1', 'p2', 'p3'])
    expect(scores.p1).toBe(round1(1.2 + SURVIVOR_BONUS))
    expect(scores.p2).toBe(round1(1.2 + SURVIVOR_BONUS))
    expect(scores.p3).toBeLessThan(1.2)

    // 結束後再呼叫 step 不應再改動狀態或分數
    const before = { ...scores }
    logic.step(0.5, 5.0)
    expect(logic.scores()).toEqual(before)
  })
})
