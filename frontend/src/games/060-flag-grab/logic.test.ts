import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  ARENA,
  BASE_MAX_SPEED,
  DASH_COOLDOWN,
  FEVER_TIME,
  FlagGrabLogic,
  GOLDEN_FIRST_AT,
  GOLDEN_LIFETIME,
  GOLDEN_POINTS,
  NORMAL_FLAG_TARGET,
  NORMAL_POINTS,
  PLAYER_R,
} from './logic'

describe('060-flag-grab FlagGrabLogic', () => {
  it('2～8 人皆可公平出生於場內並生成初始普通旗幟', () => {
    for (const count of [2, 4, 8]) {
      const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`)
      const logic = new FlagGrabLogic(ids, 60, seededRandom(100 + count))
      expect(logic.runners.size).toBe(count)
      for (const id of ids) {
        const b = logic.runners.get(id)!.body
        expect(b.x).toBeGreaterThanOrEqual(ARENA.left + PLAYER_R)
        expect(b.x).toBeLessThanOrEqual(ARENA.right - PLAYER_R)
        expect(b.y).toBeGreaterThanOrEqual(ARENA.top + PLAYER_R)
        expect(b.y).toBeLessThanOrEqual(ARENA.bottom - PLAYER_R)
      }
      expect(logic.flags.filter((f) => f.kind === 'normal')).toHaveLength(NORMAL_FLAG_TARGET)
      for (const f of logic.flags) {
        expect(f.x).toBeGreaterThan(ARENA.left)
        expect(f.x).toBeLessThan(ARENA.right)
        expect(f.y).toBeGreaterThan(ARENA.top)
        expect(f.y).toBeLessThan(ARENA.bottom)
      }
    }
  })

  it('搖桿控制移動方向正確（y 往上為正），且不會超出競技場邊界', () => {
    const logic = new FlagGrabLogic(['p1', 'p2'], 60, seededRandom(42))
    const p1 = logic.runners.get('p1')!
    const startY = p1.body.y

    // 搖桿往上推 (0, 1) -> Canvas y 應減小
    logic.setStick('p1', 0, 1)
    for (let i = 1; i <= 10; i++) logic.step(0.05, i * 0.05)
    expect(p1.body.y).toBeLessThan(startY)

    // 持續往左推到底，不能超出 ARENA.left + PLAYER_R
    logic.setStick('p1', -1, 0)
    for (let i = 11; i <= 120; i++) logic.step(0.05, i * 0.05)
    expect(p1.body.x).toBeGreaterThanOrEqual(ARENA.left + PLAYER_R)
    expect(p1.body.x).toBeLessThanOrEqual(ARENA.right - PLAYER_R)
  })

  it('玩家互撞會分開重疊並回報碰撞事件', () => {
    const logic = new FlagGrabLogic(['p1', 'p2'], 60, seededRandom(7))
    const p1 = logic.runners.get('p1')!
    const p2 = logic.runners.get('p2')!
    p1.body.x = 900
    p1.body.y = 500
    p1.body.vx = 400
    p1.body.vy = 0
    p2.body.x = 940 // 距離 40 < 2 * PLAYER_R (64)
    p2.body.y = 500
    p2.body.vx = -400
    p2.body.vy = 0

    const ev = logic.step(0.016, 1)
    expect(ev.hits.length).toBeGreaterThan(0)
    expect(Math.hypot(p2.body.x - p1.body.x, p2.body.y - p1.body.y)).toBeGreaterThanOrEqual(PLAYER_R * 2 - 1)
    expect(p1.body.vx).toBeLessThan(0)
    expect(p2.body.vx).toBeGreaterThan(0)
  })

  it('衝刺提供短暫加速且有 3 秒冷卻限制', () => {
    const logic = new FlagGrabLogic(['p1', 'p2'], 60, seededRandom(9))
    const p1 = logic.runners.get('p1')!
    logic.setStick('p1', 1, 0)

    expect(logic.dash('p1', 1.0)).toBe(true)
    expect(logic.isDashing('p1', 1.1)).toBe(true)
    expect(Math.hypot(p1.body.vx, p1.body.vy)).toBeGreaterThan(BASE_MAX_SPEED)

    // 冷卻中無法再衝刺
    expect(logic.dash('p1', 1.0 + DASH_COOLDOWN - 0.1)).toBe(false)
    expect(logic.dashCooldownRemaining('p1', 2.0)).toBeCloseTo(DASH_COOLDOWN - 1.0, 5)

    // 冷卻完畢可再次衝刺
    expect(logic.dash('p1', 1.0 + DASH_COOLDOWN)).toBe(true)
  })

  it('碰到普通旗幟得 +1 分並於他處再生；多人重疊時由距離最近者搶得', () => {
    const logic = new FlagGrabLogic(['p1', 'p2'], 60, seededRandom(12))
    const targetFlag = logic.flags[0]
    const oldId = targetFlag.id

    // p2 比 p1 更靠近該旗幟
    const p1 = logic.runners.get('p1')!
    const p2 = logic.runners.get('p2')!
    p1.body.x = targetFlag.x - 45
    p1.body.y = targetFlag.y
    p2.body.x = targetFlag.x + 10
    p2.body.y = targetFlag.y

    const ev = logic.step(0.016, 1.0)
    expect(ev.grabs).toHaveLength(1)
    expect(ev.grabs[0].playerId).toBe('p2')
    expect(ev.grabs[0].points).toBe(NORMAL_POINTS)
    expect(logic.runners.get('p2')!.score).toBe(1)
    expect(logic.runners.get('p1')!.score).toBe(0)

    // 場上仍維持 4 面普通旗幟，且舊旗已被替換
    const normals = logic.flags.filter((f) => f.kind === 'normal')
    expect(normals).toHaveLength(NORMAL_FLAG_TARGET)
    expect(normals.some((f) => f.id === oldId)).toBe(false)
  })

  it('金色大旗定時出現、搶到得 +3 分，沒人搶會超時消失', () => {
    const logic = new FlagGrabLogic(['p1', 'p2'], 60, seededRandom(21))
    // 把玩家移到角落避免誤碰
    logic.runners.get('p1')!.body.x = ARENA.left + 40
    logic.runners.get('p1')!.body.y = ARENA.top + 40
    logic.runners.get('p2')!.body.x = ARENA.right - 40
    logic.runners.get('p2')!.body.y = ARENA.bottom - 40

    const evSpawn = logic.step(0.016, GOLDEN_FIRST_AT)
    expect(evSpawn.goldenSpawned).toHaveLength(1)
    const golden = evSpawn.goldenSpawned[0]
    expect(golden.kind).toBe('golden')
    expect(golden.points).toBe(GOLDEN_POINTS)

    // 讓 p1 搶下金色大旗
    const p1 = logic.runners.get('p1')!
    p1.body.x = golden.x
    p1.body.y = golden.y
    const evGrab = logic.step(0.016, GOLDEN_FIRST_AT + 0.5)
    expect(evGrab.grabs.some((g) => g.playerId === 'p1' && g.points === GOLDEN_POINTS)).toBe(true)
    expect(p1.score).toBe(GOLDEN_POINTS)
    expect(p1.goldenCount).toBe(1)

    // 測試另一面金色大旗超時自動消失
    const logic2 = new FlagGrabLogic(['p1', 'p2'], 60, seededRandom(22))
    logic2.runners.get('p1')!.body.x = ARENA.left + 40
    logic2.runners.get('p1')!.body.y = ARENA.top + 40
    logic2.runners.get('p2')!.body.x = ARENA.right - 40
    logic2.runners.get('p2')!.body.y = ARENA.bottom - 40
    const sp2 = logic2.step(0.016, GOLDEN_FIRST_AT)
    const gId = sp2.goldenSpawned[0].id
    expect(logic2.flags.some((f) => f.id === gId)).toBe(true)
    logic2.step(0.016, GOLDEN_FIRST_AT + GOLDEN_LIFETIME + 0.1)
    expect(logic2.flags.some((f) => f.id === gId)).toBe(false)
  })

  it('最後 15 秒進入狂熱搶旗並將普通旗幟翻倍', () => {
    const logic = new FlagGrabLogic(['p1', 'p2'], 60, seededRandom(33))
    const feverStart = 60 - FEVER_TIME
    const before = logic.step(0.016, feverStart - 1)
    expect(before.feverStarted).toBe(false)
    expect(logic.fever).toBe(false)
    expect(logic.flags.filter((f) => f.kind === 'normal')).toHaveLength(NORMAL_FLAG_TARGET)

    const atFever = logic.step(0.016, feverStart)
    expect(atFever.feverStarted).toBe(true)
    expect(logic.fever).toBe(true)
    expect(logic.flags.filter((f) => f.kind === 'normal')).toHaveLength(NORMAL_FLAG_TARGET * 2)
  })

  it('玩家斷線時歸零搖桿輸入並逐漸停下', () => {
    const logic = new FlagGrabLogic(['p1', 'p2'], 60, seededRandom(55))
    logic.setStick('p1', 1, 0)
    for (let i = 1; i <= 15; i++) logic.step(0.05, i * 0.05)
    const speedBefore = Math.hypot(logic.runners.get('p1')!.body.vx, logic.runners.get('p1')!.body.vy)
    expect(speedBefore).toBeGreaterThan(200)

    logic.onDisconnected('p1')
    expect(logic.stick.get('p1')).toEqual({ x: 0, y: 0 })
    for (let i = 16; i <= 60; i++) logic.step(0.05, i * 0.05)
    const speedAfter = Math.hypot(logic.runners.get('p1')!.body.vx, logic.runners.get('p1')!.body.vy)
    expect(speedAfter).toBeLessThan(5)
  })

  it('時間到才結束，同分與結果分數皆涵蓋全部玩家', () => {
    const logic = new FlagGrabLogic(['p1', 'p2', 'p3'], 60, seededRandom(77))
    expect(logic.isOver(59.9)).toBe(false)
    expect(logic.isOver(60)).toBe(true)

    logic.runners.get('p1')!.score = 5
    logic.runners.get('p1')!.normalCount = 5
    logic.runners.get('p2')!.score = 5
    logic.runners.get('p2')!.normalCount = 2
    logic.runners.get('p2')!.goldenCount = 1

    const scores = logic.scores()
    expect(scores).toEqual({ p1: 5, p2: 5, p3: 0 })
    const details = logic.details()
    expect(details.p1).toContain('5 分')
    expect(details.p2).toContain('🏆1')
    expect(details.p3).toContain('0 分')
  })
})
