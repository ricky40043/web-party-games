import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  BASE_SCROLL_SPEED,
  BOULDER_CY,
  BOULDER_RADIUS,
  BoulderEscapeLogic,
  LANE_COUNT,
  LANE_H,
  MAX_SCROLL_SPEED,
  MUD_SPEED_FACTOR,
  PLAYER_MAX_SPEED,
  PLAYER_RADIUS,
  SURVIVOR_BONUS,
  TRACK_BOTTOM,
  TRACK_RIGHT,
  TRACK_TOP,
} from './logic'

describe('075-boulder-escape logic', () => {
  it('2~8 人初始化皆位於跑道內、遠離左側巨石且互不重疊', () => {
    for (const count of [2, 4, 6, 8]) {
      const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`)
      const logic = new BoulderEscapeLogic(ids, 50, seededRandom(100 + count))
      expect(logic.players).toHaveLength(count)
      expect(logic.items.length).toBeGreaterThan(0)

      for (const p of logic.players) {
        expect(p.alive).toBe(true)
        expect(p.body.x).toBeGreaterThan(logic.boulderFrontX + 200)
        expect(p.body.x).toBeLessThan(TRACK_RIGHT)
        expect(p.body.y).toBeGreaterThanOrEqual(TRACK_TOP + PLAYER_RADIUS)
        expect(p.body.y).toBeLessThanOrEqual(TRACK_BOTTOM - PLAYER_RADIUS)
      }

      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          const a = logic.players[i].body
          const b = logic.players[j].body
          const dist = Math.hypot(a.x - b.x, a.y - b.y)
          expect(dist).toBeGreaterThanOrEqual(PLAYER_RADIUS * 2)
        }
      }
    }
  })

  it('滾石速度與逼近位置隨時間推進遞增', () => {
    const logic = new BoulderEscapeLogic(['p1', 'p2'], 50, seededRandom(1))
    expect(logic.scrollSpeed(0)).toBeCloseTo(BASE_SCROLL_SPEED, 5)
    expect(logic.scrollSpeed(50)).toBeCloseTo(MAX_SCROLL_SPEED, 5)
    expect(logic.scrollSpeed(25)).toBeGreaterThan(logic.scrollSpeed(0))
    expect(logic.scrollSpeed(25)).toBeLessThan(logic.scrollSpeed(50))

    expect(logic.computeBoulderFrontX(45)).toBeGreaterThan(logic.computeBoulderFrontX(0))
  })

  it('往右推搖桿可對抗捲動往前跑，且受上下右邊界限制', () => {
    const logic = new BoulderEscapeLogic(['p1', 'p2'], 50, seededRandom(7))
    logic.items.length = 0 // 清空障礙純測移動與邊界
    logic.players[0].body.x = 1780
    logic.players[0].body.y = TRACK_TOP + 30
    logic.setInput('p1', 1, 1) // 右 + 上（搖桿 y 往上為正）

    let now = 0
    for (let i = 0; i < 40; i++) {
      now += 0.025
      logic.step(0.025, now)
    }

    const b = logic.players[0].body
    expect(b.x).toBeLessThanOrEqual(TRACK_RIGHT - PLAYER_RADIUS + 0.01)
    expect(b.y).toBeGreaterThanOrEqual(TRACK_TOP + PLAYER_RADIUS - 0.01)
    expect(logic.players[0].alive).toBe(true)
  })

  it('斷線時清除輸入，玩家停止推進並被捲動向左側巨石漂移', () => {
    const logic = new BoulderEscapeLogic(['p1', 'p2'], 50, seededRandom(9))
    logic.items.length = 0
    logic.setInput('p1', 1, 0)
    logic.setInput('p2', 1, 0)

    logic.step(0.02, 0.02)
    logic.clearInput('p1')
    expect(logic.stick.get('p1')).toEqual({ x: 0, y: 0 })

    const xBefore = logic.players[0].body.x
    let now = 0.02
    for (let i = 0; i < 30; i++) {
      now += 0.02
      logic.step(0.02, now)
    }
    expect(logic.players[0].body.x).toBeLessThan(xBefore)
    expect(logic.players[1].body.x).toBeGreaterThan(logic.players[0].body.x)
  })

  it('木箱障礙會阻擋玩家前進且不可穿透', () => {
    const logic = new BoulderEscapeLogic(['p1', 'p2'], 50, seededRandom(12))
    logic.items.length = 0
    const p1 = logic.players[0]
    p1.body.x = 900
    p1.body.y = BOULDER_CY
    logic.players[1].body.x = 1300
    logic.players[1].body.y = TRACK_TOP + 80

    const crate = {
      id: 99,
      kind: 'crate' as const,
      x: 935,
      y: BOULDER_CY - 50,
      w: 100,
      h: 100,
      triggeredBy: new Set<string>(),
    }
    logic.items.push(crate)
    logic.setInput('p1', 1, 0)
    logic.setInput('p2', 1, 0)

    let hitCount = 0
    let now = 0
    for (let i = 0; i < 20; i++) {
      now += 0.02
      const ev = logic.step(0.02, now)
      hitCount += ev.crateHits.filter((h) => h.playerId === 'p1').length
      // 玩家圓心不得穿入木箱左緣內側
      expect(p1.body.x).toBeLessThanOrEqual(crate.x - PLAYER_RADIUS + 0.5)
    }
    expect(hitCount).toBeGreaterThan(0)
  })

  it('踩中泥潭會觸發減速 45%（最高速降為 55%）', () => {
    const logic = new BoulderEscapeLogic(['p1', 'p2'], 50, seededRandom(15))
    logic.items.length = 0
    const p1 = logic.players[0]
    p1.body.x = 1000
    p1.body.y = BOULDER_CY
    logic.players[1].body.x = 1000
    logic.players[1].body.y = TRACK_TOP + 80

    logic.items.push({
      id: 101,
      kind: 'mud',
      x: 900,
      y: BOULDER_CY - 60,
      w: 420,
      h: 120,
      triggeredBy: new Set<string>(),
    })

    logic.setInput('p1', 1, 0)
    logic.setInput('p2', 1, 0)

    let enteredMud = false
    let now = 0
    for (let i = 0; i < 25; i++) {
      now += 0.02
      const ev = logic.step(0.02, now)
      if (ev.mudEntered.some((m) => m.playerId === 'p1')) enteredMud = true
    }

    expect(enteredMud).toBe(true)
    expect(p1.inMud).toBe(true)
    expect(Math.hypot(p1.body.vx, p1.body.vy)).toBeLessThanOrEqual(
      PLAYER_MAX_SPEED * MUD_SPEED_FACTOR + 1,
    )
    // 在泥潭中前進明顯落後正常地面上的 p2
    expect(p1.body.x).toBeLessThan(logic.players[1].body.x - 40)
  })

  it('踩中金色加速箭頭會獲得加速推進且同墊不重複觸發', () => {
    const logic = new BoulderEscapeLogic(['p1', 'p2'], 50, seededRandom(20))
    logic.items.length = 0
    const p1 = logic.players[0]
    p1.body.x = 900
    p1.body.y = BOULDER_CY
    logic.players[1].body.x = 900
    logic.players[1].body.y = TRACK_TOP + 80

    logic.items.push({
      id: 202,
      kind: 'boost',
      x: 880,
      y: BOULDER_CY - 42,
      w: 140,
      h: 84,
      triggeredBy: new Set<string>(),
    })

    logic.setInput('p1', 1, 0)
    logic.setInput('p2', 1, 0)

    let boostCount = 0
    let now = 0
    for (let i = 0; i < 20; i++) {
      now += 0.02
      const ev = logic.step(0.02, now)
      boostCount += ev.boosted.filter((b) => b.playerId === 'p1').length
    }

    expect(boostCount).toBe(1)
    expect(p1.boostTimer).toBeGreaterThan(0)
    expect(p1.body.x).toBeGreaterThan(logic.players[1].body.x + 40)
  })

  it('存活玩家重疊時會觸發輕微互擠分離', () => {
    const logic = new BoulderEscapeLogic(['p1', 'p2'], 50, seededRandom(33))
    logic.items.length = 0
    logic.players[0].body.x = 950
    logic.players[0].body.y = BOULDER_CY
    logic.players[1].body.x = 970
    logic.players[1].body.y = BOULDER_CY

    const ev = logic.step(0.02, 0.02)
    expect(ev.collisions.length).toBeGreaterThan(0)
    const dist = Math.hypot(
      logic.players[1].body.x - logic.players[0].body.x,
      logic.players[1].body.y - logic.players[0].body.y,
    )
    expect(dist).toBeGreaterThanOrEqual(PLAYER_RADIUS * 2 - 1)
  })

  it('多人局落後被巨石碾壓淘汰，只剩 1 人時提早結束並給倖存者 +10 分', () => {
    const logic = new BoulderEscapeLogic(['p1', 'p2'], 50, seededRandom(42))
    logic.items.length = 0
    // p1 持續右跑，p2 站在原地等巨石碾過
    logic.setInput('p1', 1, 0)
    logic.setInput('p2', 0, 0)

    let now = 0
    let finishedEv = false
    for (let i = 0; i < 400; i++) {
      now += 0.025
      const ev = logic.step(0.025, now)
      if (ev.justFinished) {
        finishedEv = true
        break
      }
    }

    expect(finishedEv).toBe(true)
    expect(logic.finished).toBe(true)
    expect(logic.finishedAt).toBeLessThan(50)
    expect(logic.players[0].alive).toBe(true)
    expect(logic.players[1].alive).toBe(false)

    const scores = logic.scores()
    const details = logic.details()
    expect(scores.p1).toBeCloseTo(
      Math.round((logic.finishedAt + SURVIVOR_BONUS) * 10) / 10,
      5,
    )
    expect(scores.p2).toBeCloseTo(Math.round(logic.finishedAt * 10) / 10, 5)
    expect(scores.p1).toBeGreaterThan(scores.p2)
    expect(details.p1).toContain(`(+${SURVIVOR_BONUS})`)
    expect(details.p2).not.toContain(`(+${SURVIVOR_BONUS})`)
  })

  it('同幀同時被巨石碾壓淘汰時無人拿加分且分數同分', () => {
    const logic = new BoulderEscapeLogic(['p1', 'p2'], 50, seededRandom(55))
    logic.items.length = 0
    const crushX = logic.boulderCenterX() + BOULDER_RADIUS - 30
    logic.players[0].body.x = crushX
    logic.players[0].body.y = BOULDER_CY - 40
    logic.players[1].body.x = crushX
    logic.players[1].body.y = BOULDER_CY + 40

    const ev = logic.step(0.02, 12.34)
    expect(ev.eliminated).toEqual(['p1', 'p2'])
    expect(ev.justFinished).toBe(true)

    const scores = logic.scores()
    expect(scores.p1).toBe(12.3)
    expect(scores.p2).toBe(12.3)
  })

  it('撐滿 50 秒時間到結束，所有存活者皆獲 50 + 10 = 60 分', () => {
    const logic = new BoulderEscapeLogic(['p1', 'p2'], 50, seededRandom(77))
    logic.items.length = 0
    logic.setInput('p1', 1, 0)
    logic.setInput('p2', 1, 0)

    const ev = logic.step(0.02, 50)
    expect(ev.justFinished).toBe(true)
    expect(logic.finished).toBe(true)
    expect(logic.finishedAt).toBe(50)

    const scores = logic.scores()
    expect(scores.p1).toBe(60)
    expect(scores.p2).toBe(60)
  })

  it('單人局只有在玩家被淘汰或時間到才結束，不會開局即結束', () => {
    const logic = new BoulderEscapeLogic(['solo'], 50, seededRandom(88))
    logic.items.length = 0
    logic.setInput('solo', 1, 0)

    const ev1 = logic.step(0.02, 1.0)
    expect(ev1.justFinished).toBe(false)
    expect(logic.finished).toBe(false)

    // 強制移到巨石後方觸發淘汰
    logic.players[0].body.x = logic.boulderCenterX() - 10
    const ev2 = logic.step(0.02, 5.2)
    expect(ev2.justFinished).toBe(true)
    expect(logic.players[0].alive).toBe(false)
    expect(logic.scores().solo).toBe(5.2)
  })

  it('每一波障礙生成都至少保留 2 條無木箱通道，避免形成無法通過的死牆', () => {
    const logic = new BoulderEscapeLogic(['p1', 'p2'], 50, seededRandom(999))
    for (let wave = 0; wave < 40; wave++) {
      logic.items.length = 0
      const t = (wave / 40) * 50
      logic.spawnWaveAt(1980, t)
      const crateLanes = new Set<number>()
      for (const item of logic.items) {
        if (item.kind === 'crate') {
          const cy = item.y + item.h / 2
          const lane = Math.floor((cy - TRACK_TOP) / LANE_H)
          crateLanes.add(lane)
        }
      }
      expect(crateLanes.size).toBeLessThanOrEqual(LANE_COUNT - 2)
    }
  })
})
