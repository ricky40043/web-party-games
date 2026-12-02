import { describe, expect, it } from 'vitest'
import {
  BIKE_END,
  FINISH,
  SWIM_END,
  TriathlonLogic,
  runPowerFactor,
  stageAt,
  swimRhythm,
} from './logic'

describe('069-mini-triathlon logic', () => {
  it('stageAt 正確切分三段賽道（0~333 游泳、333~666 騎車、666~1000 跑步）', () => {
    expect(stageAt(0)).toBe('swim')
    expect(stageAt(SWIM_END - 0.1)).toBe('swim')
    expect(stageAt(SWIM_END)).toBe('bike')
    expect(stageAt(BIKE_END - 0.1)).toBe('bike')
    expect(stageAt(BIKE_END)).toBe('run')
    expect(stageAt(FINISH)).toBe('run')
  })

  it('游泳段：穩定節奏（0.35~0.75s）比過急嗆水（<0.35s）推進更遠', () => {
    expect(swimRhythm(0.55)).toMatchObject({ factor: 1, tag: 'swim-good', choked: false })
    expect(swimRhythm(0.2)).toMatchObject({ tag: 'swim-choke', choked: true })
    expect(swimRhythm(1.2).tag).toBe('swim-slow')

    const logic = new TriathlonLogic(['steady', 'rush'], 60)
    let tMs = 1000
    // 模擬 6 秒：steady 每 0.55 秒揮一次，rush 每 0.20 秒狂甩
    let nextSteady = 1000
    let nextRush = 1000
    for (let step = 0; step < 120; step++) {
      if (tMs >= nextSteady) {
        logic.swing('steady', tMs, 0.6)
        nextSteady += 550
      }
      if (tMs >= nextRush) {
        logic.swing('rush', tMs, 0.6)
        nextRush += 200
      }
      logic.step(0.05)
      tMs += 50
    }

    const steady = logic.getAthlete('steady')!
    const rush = logic.getAthlete('rush')!
    expect(steady.x).toBeGreaterThan(rush.x * 1.4)
    expect(rush.lastTag).toBe('swim-choke')
  })

  it('防重送：小於 MIN_GAP_MS（100ms）的重複揮動會被忽略', () => {
    const logic = new TriathlonLogic(['p1'], 60)
    expect(logic.swing('p1', 1000, 0.7)).not.toBeNull()
    expect(logic.swing('p1', 1050, 0.7)).toBeNull()
    expect(logic.swing('p1', 1100, 0.7)).not.toBeNull()
    expect(logic.getAthlete('p1')!.swings).toBe(2)
  })

  it('騎車段：跨過 333m 觸發轉場，快速連揮累積動能與距離明顯高於慢揮', () => {
    const logic = new TriathlonLogic(['fast', 'slow'], 60)
    // 直接放到泳池終點前一點，驗證轉場事件
    logic.getAthlete('fast')!.x = SWIM_END - 1
    logic.getAthlete('fast')!.v = 20
    logic.getAthlete('slow')!.x = SWIM_END - 1
    logic.getAthlete('slow')!.v = 20

    const transitionEvents = logic.step(0.1)
    expect(transitionEvents.filter((e) => e.type === 'stage-change' && e.stage === 'bike')).toHaveLength(2)
    expect(logic.getAthlete('fast')!.stage).toBe('bike')

    // 模擬 5 秒騎車：fast 每 0.25s 連揮，slow 每 1.0s 揮一次
    let tMs = 5000
    let nextFast = 5000
    let nextSlow = 5000
    for (let i = 0; i < 100; i++) {
      if (tMs >= nextFast) {
        logic.swing('fast', tMs, 0.5)
        nextFast += 250
      }
      if (tMs >= nextSlow) {
        logic.swing('slow', tMs, 0.5)
        nextSlow += 1000
      }
      logic.step(0.05)
      tMs += 50
    }

    const fast = logic.getAthlete('fast')!
    const slow = logic.getAthlete('slow')!
    expect(fast.cadence).toBeGreaterThan(0.7)
    expect(fast.x).toBeGreaterThan(slow.x + 40)
  })

  it('跑步段：大力揮動（含 fallback 蓄力）推進遠大於輕按，且可順利衝線', () => {
    expect(runPowerFactor(0.95, false).tag).toBe('run-strong')
    expect(runPowerFactor(0.15, false).tag).toBe('run-weak')
    expect(runPowerFactor(0.85, true).factor).toBeGreaterThan(runPowerFactor(0.85, false).factor)

    const logic = new TriathlonLogic(['power', 'weak', 'fallbackBtn'], 60)
    for (const id of ['power', 'weak', 'fallbackBtn']) {
      const a = logic.getAthlete(id)!
      a.x = BIKE_END + 5
      a.stage = 'run'
    }

    let tMs = 10000
    let nextPower = 10000
    let nextWeak = 10000
    let nextFallback = 10000
    for (let i = 0; i < 120; i++) {
      if (tMs >= nextPower) {
        logic.swing('power', tMs, 0.9, false)
        nextPower += 600
      }
      if (tMs >= nextWeak) {
        logic.swing('weak', tMs, 0.15, false)
        nextWeak += 300
      }
      if (tMs >= nextFallback) {
        logic.swing('fallbackBtn', tMs, 0.8, true)
        nextFallback += 750
      }
      logic.step(0.05)
      tMs += 50
    }

    expect(logic.getAthlete('power')!.x).toBeGreaterThan(logic.getAthlete('weak')!.x + 60)
    expect(logic.getAthlete('fallbackBtn')!.x).toBeGreaterThan(logic.getAthlete('weak')!.x + 50)
  })

  it('完賽計分公式為 1000 + Math.round(剩餘秒數 * 10)，全員完賽提早結束', () => {
    const logic = new TriathlonLogic(['p1', 'p2'], 60)
    // p1 離終點 5m、速度 50m/s → 0.1s 完賽；p2 離終點 20m、速度 40m/s → 約 0.5s 完賽
    const p1 = logic.getAthlete('p1')!
    const p2 = logic.getAthlete('p2')!
    p1.x = FINISH - 5
    p1.stage = 'run'
    p1.v = 50
    p2.x = FINISH - 20
    p2.stage = 'run'
    p2.v = 40

    expect(logic.getResult()).toBeNull()

    let finished = 0
    for (let i = 0; i < 30 && !logic.ended; i++) {
      const evs = logic.step(0.05)
      finished += evs.filter((e) => e.type === 'finish').length
    }

    expect(finished).toBe(2)
    expect(logic.ended).toBe(true)
    expect(logic.now).toBeLessThan(60)

    const res = logic.getResult()!
    expect(res).not.toBeNull()
    expect(res.scores.p1).toBe(1000 + Math.round((60 - p1.finishedAt!) * 10))
    expect(res.scores.p2).toBe(1000 + Math.round((60 - p2.finishedAt!) * 10))
    expect(res.scores.p1).toBeGreaterThan(res.scores.p2)
    expect(p1.finishRank).toBe(1)
    expect(p2.finishRank).toBe(2)
  })

  it('時間到結束：未完賽者得 0~999 距離分，斷線者保留已跑距離，同分正確處理', () => {
    const logic = new TriathlonLogic(['winner', 'mid', 'tieA', 'tieB', 'dc'], 60)
    const winner = logic.getAthlete('winner')!
    winner.x = FINISH - 2
    winner.stage = 'run'
    winner.v = 40

    logic.getAthlete('mid')!.x = 512.8
    logic.getAthlete('mid')!.stage = 'bike'

    logic.getAthlete('tieA')!.x = 240.4
    logic.getAthlete('tieB')!.x = 240.9

    const dc = logic.getAthlete('dc')!
    dc.x = 120
    dc.v = 10
    logic.markDisconnected('dc')

    // 推進到時間到
    for (let i = 0; i < 650; i++) {
      logic.step(0.1)
    }

    expect(logic.ended).toBe(true)
    expect(logic.now).toBe(60)
    // 斷線玩家靠慣性自然停下
    expect(dc.v).toBe(0)
    expect(dc.x).toBeGreaterThan(120)

    const res = logic.getResult()!
    expect(Object.keys(res.scores)).toEqual(['winner', 'mid', 'tieA', 'tieB', 'dc'])
    expect(res.scores.winner).toBeGreaterThanOrEqual(1000)
    expect(res.scores.mid).toBe(512)
    expect(res.scores.tieA).toBe(240)
    expect(res.scores.tieB).toBe(240)
    expect(res.scores.dc).toBeGreaterThanOrEqual(120)
    expect(res.scores.dc).toBeLessThan(FINISH)
  })
})
