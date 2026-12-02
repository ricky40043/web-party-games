import { describe, expect, it } from 'vitest'
import {
  CHEST_VALUE,
  CROWN_LIFETIME,
  CROWN_VALUE,
  DEEP_LINE,
  DIVER_RADIUS,
  JELLY_OXYGEN_LOSS,
  OXYGEN_DRAIN_DEEP,
  OXYGEN_DRAIN_SHALLOW,
  OXYGEN_EMPTY_PENALTY,
  OXYGEN_MAX,
  SEA,
  SHELL_VALUE,
  SURFACE_LINE,
  TreasureDiveLogic,
  getDepthZone,
} from './logic'

function seeded(seed = 42) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

describe('077-treasure-dive logic', () => {
  it('2～8 人初始化均勻出生在水面氧氣補給區，並生成珍珠貝、寶箱與水母', () => {
    for (const count of [2, 5, 8]) {
      const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`)
      const logic = new TreasureDiveLogic(ids, 50, seeded(10 + count))
      expect(logic.divers.size).toBe(count)
      expect(logic.treasures.filter((t) => t.kind === 'shell').length).toBeGreaterThanOrEqual(6)
      expect(logic.treasures.filter((t) => t.kind === 'chest').length).toBeGreaterThanOrEqual(3)
      expect(logic.jellies.length).toBeGreaterThanOrEqual(4)

      for (const id of ids) {
        const d = logic.divers.get(id)!
        expect(d.score).toBe(0)
        expect(d.oxygen).toBe(OXYGEN_MAX)
        expect(getDepthZone(d.body.y)).toBe('surface')
        expect(d.body.x).toBeGreaterThan(SEA.left)
        expect(d.body.x).toBeLessThan(SEA.right)
      }
    }
  })

  it('搖桿可自由上下左右潛水，並限制在海域邊界內', () => {
    const logic = new TreasureDiveLogic(['p1', 'p2'], 50, seeded(2))
    logic.jellies = []
    const d1 = logic.divers.get('p1')!
    const startY = d1.body.y

    // 搖桿 y 往上為正，所以 y = -1 代表向下潛水
    logic.setStick('p1', 0, -1)
    for (let i = 1; i <= 20; i++) {
      logic.step(0.05, i * 0.05)
    }
    expect(d1.body.y).toBeGreaterThan(startY + 120)

    // 持續往左下方推也不會超出海域邊界
    logic.setStick('p1', -1, -1)
    for (let i = 21; i <= 140; i++) {
      logic.step(0.05, i * 0.05)
    }
    expect(d1.body.x).toBeGreaterThanOrEqual(SEA.left + DIVER_RADIUS)
    expect(d1.body.y).toBeLessThanOrEqual(SEA.bottom - DIVER_RADIUS)
  })

  it('深海耗氧比淺海快，游回水面立即快速補滿氧氣', () => {
    const logic = new TreasureDiveLogic(['p1', 'p2'], 50, seeded(3))
    logic.jellies = []
    logic.treasures = []
    const d1 = logic.divers.get('p1')!
    const d2 = logic.divers.get('p2')!

    // p1 放淺海區，p2 放深海區
    d1.body.y = SURFACE_LINE + 150
    d2.body.y = DEEP_LINE + 180
    expect(getDepthZone(d1.body.y)).toBe('shallow')
    expect(getDepthZone(d2.body.y)).toBe('deep')

    logic.step(0.1, 0.1)
    expect(d1.oxygen).toBeCloseTo(OXYGEN_MAX - OXYGEN_DRAIN_SHALLOW * 0.1, 4)
    expect(d2.oxygen).toBeCloseTo(OXYGEN_MAX - OXYGEN_DRAIN_DEEP * 0.1, 4)
    expect(d2.oxygen).toBeLessThan(d1.oxygen)

    // p2 回到水面，快速補滿至 100%
    d2.oxygen = 40
    d2.body.y = SURFACE_LINE - 30
    for (let i = 1; i <= 10; i++) {
      logic.step(0.05, 0.1 + i * 0.05)
    }
    expect(d2.oxygen).toBe(OXYGEN_MAX)
  })

  it('收集珍珠貝 (+15)、寶箱 (+35) 與黃金皇冠 (+60) 正確計分，限時皇冠過期會消失', () => {
    const logic = new TreasureDiveLogic(['p1', 'p2'], 50, seeded(4))
    logic.jellies = []
    logic.treasures = [
      { id: 101, kind: 'shell', x: 500, y: 400, r: 26, value: SHELL_VALUE, spawnedAt: 0, expiresAt: null },
      { id: 102, kind: 'chest', x: 700, y: 760, r: 31, value: CHEST_VALUE, spawnedAt: 0, expiresAt: null },
      { id: 103, kind: 'crown', x: 900, y: 850, r: 34, value: CROWN_VALUE, spawnedAt: 0, expiresAt: CROWN_LIFETIME },
      { id: 104, kind: 'crown', x: 1400, y: 880, r: 34, value: CROWN_VALUE, spawnedAt: 0, expiresAt: 1.5 },
    ]
    const d1 = logic.divers.get('p1')!

    d1.body.x = 500
    d1.body.y = 400
    const ev1 = logic.step(0.05, 0.05)
    expect(ev1.collected.map((c) => c.treasure.kind)).toContain('shell')
    expect(d1.score).toBe(SHELL_VALUE)

    d1.body.x = 700
    d1.body.y = 760
    const ev2 = logic.step(0.05, 0.1)
    expect(ev2.collected.map((c) => c.treasure.kind)).toContain('chest')
    expect(d1.score).toBe(SHELL_VALUE + CHEST_VALUE)

    d1.body.x = 900
    d1.body.y = 850
    const ev3 = logic.step(0.05, 0.15)
    expect(ev3.collected.map((c) => c.treasure.kind)).toContain('crown')
    expect(d1.score).toBe(SHELL_VALUE + CHEST_VALUE + CROWN_VALUE)
    expect(d1.shells).toBe(1)
    expect(d1.chests).toBe(1)
    expect(d1.crowns).toBe(1)

    // 過期皇冠（id 104, expiresAt = 1.5）在 now = 1.6 時被移除
    logic.step(0.05, 1.6)
    expect(logic.treasures.find((t) => t.id === 104)).toBeUndefined()
  })

  it('氧氣歸零觸發緊急上浮並扣 20 分（最低 0），上浮回水面後補滿氧氣恢復控制', () => {
    const logic = new TreasureDiveLogic(['p1', 'p2'], 50, seeded(5))
    logic.jellies = []
    logic.treasures = []
    const d1 = logic.divers.get('p1')!
    const d2 = logic.divers.get('p2')!

    // p1 已有 35 分，在深海即將耗盡氧氣
    d1.score = 35
    d1.oxygen = 0.5
    d1.body.x = 600
    d1.body.y = 850

    // p2 只有 10 分，扣 20 分後最低應為 0
    d2.score = 10
    d2.oxygen = 0.5
    d2.body.x = 1200
    d2.body.y = 850

    const ev = logic.step(0.1, 0.1)
    expect(ev.emergencies.length).toBe(2)
    expect(d1.surfacing).toBe(true)
    expect(d1.score).toBe(35 - OXYGEN_EMPTY_PENALTY)
    expect(d2.surfacing).toBe(true)
    expect(d2.score).toBe(0)

    // 上浮期間即使往下推搖桿，仍會持續上浮，並最終回到水面補滿氧氣
    logic.setStick('p1', 0, -1)
    let recovered = false
    for (let i = 1; i <= 40; i++) {
      const stepEv = logic.step(0.05, 0.1 + i * 0.05)
      if (stepEv.recovered.some((r) => r.playerId === 'p1')) {
        recovered = true
        break
      }
    }
    expect(recovered).toBe(true)
    expect(d1.surfacing).toBe(false)
    expect(d1.oxygen).toBe(OXYGEN_MAX)
    expect(d1.body.y).toBeLessThanOrEqual(SURFACE_LINE)
  })

  it('碰到發光水母會扣 18% 氧氣並震退，且短暫無敵避免連扣；若因此歸零則觸發緊急上浮', () => {
    const logic = new TreasureDiveLogic(['p1', 'p2'], 50, seeded(6))
    logic.treasures = []
    const d1 = logic.divers.get('p1')!
    d1.body.x = 620
    d1.body.y = 500
    d1.oxygen = 80
    logic.jellies = [
      { id: 1, x: 600, y: 500, baseY: 500, vx: 0, r: 34, phase: 0, bobAmp: 0, bobFreq: 1 },
    ]

    const ev1 = logic.step(0.05, 1.0)
    expect(ev1.jellyHits.length).toBe(1)
    expect(ev1.jellyHits[0].playerId).toBe('p1')
    expect(d1.oxygen).toBeLessThan(80 - JELLY_OXYGEN_LOSS + 0.01)
    expect(d1.body.vx).toBeGreaterThan(200) // 向右震退
    expect(logic.isStunned('p1', 1.1)).toBe(true)
    expect(logic.isInvuln('p1', 1.2)).toBe(true)

    // 無敵期間再次重疊不會重複扣氧氣
    const oxyAfterHit = d1.oxygen
    d1.body.x = 605
    d1.body.y = 500
    const ev2 = logic.step(0.05, 1.2)
    expect(ev2.jellyHits.length).toBe(0)
    expect(d1.oxygen).toBeGreaterThan(oxyAfterHit - 2)

    // 低氧碰到水母導致氧氣歸零，應立即觸發緊急上浮並扣 20 分
    const d2 = logic.divers.get('p2')!
    d2.score = 50
    d2.oxygen = 12
    d2.body.x = 610
    d2.body.y = 500
    const ev3 = logic.step(0.05, 2.5)
    expect(ev3.jellyHits.some((h) => h.playerId === 'p2')).toBe(true)
    expect(ev3.emergencies.some((e) => e.playerId === 'p2')).toBe(true)
    expect(d2.surfacing).toBe(true)
    expect(d2.score).toBe(50 - OXYGEN_EMPTY_PENALTY)
  })

  it('玩家之間會輕微互撞彈開，斷線時搖桿歸零', () => {
    const logic = new TreasureDiveLogic(['p1', 'p2'], 50, seeded(7))
    logic.jellies = []
    logic.treasures = []
    const d1 = logic.divers.get('p1')!
    const d2 = logic.divers.get('p2')!

    // 相向高速撞擊
    d1.body.x = 800
    d1.body.y = 420
    d1.body.vx = 220
    d2.body.x = 840
    d2.body.y = 420
    d2.body.vx = -220

    const ev = logic.step(0.02, 0.02)
    expect(ev.playerHits.length).toBe(1)
    expect(d1.body.vx).toBeLessThan(0)
    expect(d2.body.vx).toBeGreaterThan(0)

    // 斷線歸零搖桿
    logic.setStick('p1', 1, 0)
    expect(logic.stick.get('p1').x).toBe(1)
    logic.onDisconnected('p1')
    expect(logic.stick.get('p1')).toEqual({ x: 0, y: 0 })
  })

  it('時間到結束、支援同分且 scores/details 涵蓋全部玩家', () => {
    const logic = new TreasureDiveLogic(['p1', 'p2', 'p3'], 50, seeded(8))
    expect(logic.isOver(49.9)).toBe(false)
    expect(logic.isOver(50)).toBe(true)

    logic.divers.get('p1')!.score = 90
    logic.divers.get('p2')!.score = 90
    logic.divers.get('p3')!.score = 45

    const scores = logic.scores()
    expect(scores).toEqual({ p1: 90, p2: 90, p3: 45 })

    const details = logic.details()
    expect(Object.keys(details)).toEqual(['p1', 'p2', 'p3'])
    expect(details.p1).toContain('90 分')
  })
})
