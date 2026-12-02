import { describe, expect, it } from 'vitest'
import {
  ROUND_DURATION,
  SETTLE_DURATION,
  SledEdgeLogic,
  TOTAL_ROUNDS,
} from './logic'

const fixedRng = () => 0.5

function advance(logic: SledEdgeLogic, seconds: number, startNow = 0, dt = 0.05) {
  let now = startNow
  const steps = Math.round(seconds / dt)
  const allEvents = []
  for (let i = 0; i < steps; i++) {
    now += dt
    allEvents.push(...logic.step(dt, now))
  }
  return { now, events: allEvents }
}

function advanceUntil(
  logic: SledEdgeLogic,
  predicate: () => boolean,
  startNow = 0,
  maxSec = 10,
  dt = 0.05,
) {
  let now = startNow
  const maxSteps = Math.round(maxSec / dt)
  const allEvents = []
  for (let i = 0; i < maxSteps && !predicate(); i++) {
    now += dt
    allEvents.push(...logic.step(dt, now))
  }
  return { now, events: allEvents }
}

describe('066-sled-edge SledEdgeLogic', () => {
  it('初始化 2～8 人狀態，且未推動搖桿時不會自行滑動', () => {
    const logic = new SledEdgeLogic(['p1', 'p2', 'p3'], 40, fixedRng)
    expect(logic.phase).toBe('racing')
    expect(logic.roundIndex).toBe(0)
    expect(logic.profiles).toHaveLength(TOTAL_ROUNDS)

    advance(logic, 3, 0)
    for (const id of ['p1', 'p2', 'p3']) {
      const p = logic.players.get(id)!
      expect(p.status).toBe('ready')
      expect(p.pos).toBe(0)
      expect(p.vel).toBe(0)
    }
  })

  it('往右加速、放開具滑行慣性、往左煞車停穩並依位置比例計分', () => {
    const logic = new SledEdgeLogic(['p1', 'p2'], 40, fixedRng)

    // p1 往右推 0.9 秒後放開
    logic.setStick('p1', 1, 0)
    let { now } = advance(logic, 0.9, 0)
    const p1 = logic.players.get('p1')!
    expect(p1.status).toBe('sliding')
    const posAtRelease = p1.pos
    expect(posAtRelease).toBeGreaterThan(0.1)

    // 放開搖桿：冰面仍有慣性繼續往前滑一段
    logic.setStick('p1', 0, 0)
    ;({ now } = advance(logic, 0.4, now))
    expect(p1.pos).toBeGreaterThan(posAtRelease + 0.05)

    // 往左拉煞車直到停穩
    logic.setStick('p1', -1, 0)
    ;({ now } = advance(logic, 2.0, now))
    expect(p1.status).toBe('stopped')
    expect(p1.vel).toBe(0)
    expect(p1.pos).toBeGreaterThan(0)
    expect(p1.pos).toBeLessThanOrEqual(1)
    expect(p1.roundScore).toBe(Math.round(p1.pos * 100))
    expect(p1.roundScore).toBeGreaterThan(0)
    expect(p1.roundScore).toBeLessThanOrEqual(100)
  })

  it('持續往右衝過懸崖邊緣（pos > 1）即判定墜崖，本輪 0 分', () => {
    const logic = new SledEdgeLogic(['p1', 'p2'], 40, fixedRng)
    logic.setStick('p1', 1, 0)
    const { events } = advance(logic, 3.0, 0)
    const p1 = logic.players.get('p1')!
    expect(p1.status).toBe('fell')
    expect(p1.roundScore).toBe(0)
    expect(events.some((e) => e.type === 'fell' && e.playerId === 'p1')).toBe(true)
  })

  it('未出發玩家在本輪 12 秒時間到後得 0 分', () => {
    const logic = new SledEdgeLogic(['p1', 'p2'], 40, fixedRng)
    const { events } = advance(logic, ROUND_DURATION + 0.1, 0)
    expect(logic.phase).toBe('settle')
    expect(events.some((e) => e.type === 'roundSettled')).toBe(true)
    expect(logic.players.get('p1')!.status).toBe('timeout')
    expect(logic.players.get('p1')!.totalScore).toBe(0)
    expect(logic.players.get('p2')!.totalScore).toBe(0)
  })

  it('全員停穩或墜崖後進入 1 秒結算，隨即換下一輪並重置位置', () => {
    const logic = new SledEdgeLogic(['p1', 'p2'], 40, fixedRng)

    // p1 停穩，p2 衝落懸崖
    logic.setStick('p1', 0.8, 0)
    logic.setStick('p2', 1, 0)
    let { now } = advance(logic, 0.8, 0)
    logic.setStick('p1', -1, 0)
    const res1 = advanceUntil(logic, () => logic.phase === 'settle', now, 5)
    now = res1.now

    expect(logic.phase).toBe('settle')
    expect(logic.players.get('p1')!.totalScore).toBeGreaterThan(0)
    expect(logic.players.get('p2')!.totalScore).toBe(0)
    expect(logic.players.get('p2')!.fellHistory).toEqual([true])

    // 經過 SETTLE_DURATION（1 秒）後自動切換到第 2 輪
    const res2 = advance(logic, SETTLE_DURATION + 0.1, now)
    expect(res2.events.some((e) => e.type === 'roundStart' && e.roundIndex === 1)).toBe(true)
    expect(logic.roundIndex).toBe(1)
    expect(logic.phase).toBe('racing')
    expect(logic.players.get('p1')!.pos).toBe(0)
    expect(logic.players.get('p1')!.status).toBe('ready')
  })

  it('不同輪次冰面滑度變化：第 3 輪比第 1 輪更滑（相同加速放開滑行更遠）', () => {
    const logic = new SledEdgeLogic(['p1'], 40, fixedRng)

    // 第 1 輪：右推 0.6s 再放開滑 1.0s
    logic.setStick('p1', 0.7, 0)
    let { now } = advance(logic, 0.6, 0)
    logic.setStick('p1', 0, 0)
    ;({ now } = advance(logic, 1.0, now))
    const r1Pos = logic.players.get('p1')!.pos

    // 快轉到第 3 輪
    logic.setStick('p1', -1, 0)
    ;({ now } = advanceUntil(logic, () => logic.phase === 'settle', now, 5))
    ;({ now } = advance(logic, SETTLE_DURATION + 0.1, now)) // 進 r2
    logic.setStick('p1', 1, 0)
    ;({ now } = advanceUntil(logic, () => logic.phase === 'settle', now, 5))
    ;({ now } = advance(logic, SETTLE_DURATION + 0.1, now)) // 進 r3
    expect(logic.roundIndex).toBe(2)

    // 第 3 輪：同樣右推 0.6s 再放開滑 1.0s
    logic.setStick('p1', 0.7, 0)
    ;({ now } = advance(logic, 0.6, now))
    logic.setStick('p1', 0, 0)
    ;({ now } = advance(logic, 1.0, now))
    const r3Pos = logic.players.get('p1')!.pos

    expect(r3Pos).toBeGreaterThan(r1Pos)
  })

  it('完成 3 輪後自動結束並累計總分與明細', () => {
    const logic = new SledEdgeLogic(['p1', 'p2'], 40, fixedRng)
    let now = 0

    for (let r = 0; r < TOTAL_ROUNDS; r++) {
      logic.setStick('p1', 0.9, 0)
      logic.setStick('p2', 0.6, 0)
      ;({ now } = advance(logic, 0.75, now))
      logic.setStick('p1', -1, 0)
      logic.setStick('p2', -1, 0)
      ;({ now } = advanceUntil(logic, () => logic.phase === 'settle', now, 5))
      expect(logic.phase).toBe('settle')
      ;({ now } = advance(logic, SETTLE_DURATION + 0.1, now))
    }

    expect(logic.ended).toBe(true)
    expect(logic.isOver(now)).toBe(true)
    const scores = logic.scores()
    expect(scores.p1).toBeGreaterThan(scores.p2)
    expect(scores.p2).toBeGreaterThan(0)
    expect(logic.players.get('p1')!.roundHistory).toHaveLength(3)
    expect(logic.details().p1).toContain(`${scores.p1} 分`)
  })

  it('斷線時 clearInput 會歸零搖桿輸入，避免繼續加速', () => {
    const logic = new SledEdgeLogic(['p1', 'p2'], 40, fixedRng)
    logic.setStick('p1', 1, 0)
    let { now } = advance(logic, 0.4, 0)
    const velBeforeDc = logic.players.get('p1')!.vel

    // 斷線歸零後不再加速，速度應隨阻力減小
    logic.clearInput('p1')
    ;({ now } = advance(logic, 0.5, now))
    expect(logic.stick.get('p1').x).toBe(0)
    expect(logic.players.get('p1')!.vel).toBeLessThan(velBeforeDc)
  })

  it('同分情況：兩位玩家操作一致時總分相同', () => {
    const logic = new SledEdgeLogic(['p1', 'p2'], 40, fixedRng)
    logic.setStick('p1', 0.8, 0)
    logic.setStick('p2', 0.8, 0)
    let { now } = advance(logic, 0.7, 0)
    logic.setStick('p1', -1, 0)
    logic.setStick('p2', -1, 0)
    ;({ now } = advance(logic, 2.0, now))

    const scores = logic.scores()
    expect(scores.p1).toBe(scores.p2)
    expect(scores.p1).toBeGreaterThan(0)
  })

  it('全場時間到（40 秒）會強制結算當前輪次並結束遊戲', () => {
    const logic = new SledEdgeLogic(['p1', 'p2'], 40, fixedRng)
    // 在第 1 輪滑到一半時直接觸發時間到 40 秒
    logic.setStick('p1', 0.8, 0)
    advance(logic, 0.7, 0)
    const posBeforeEnd = logic.players.get('p1')!.pos

    const events = logic.step(0.05, 40)
    expect(logic.ended).toBe(true)
    expect(logic.isOver(40)).toBe(true)
    expect(events.some((e) => e.type === 'finished')).toBe(true)
    expect(logic.scores().p1).toBe(Math.round(posBeforeEnd * 100))
    expect(logic.scores().p2).toBe(0)
  })
})
