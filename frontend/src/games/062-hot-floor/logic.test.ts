import { describe, expect, it } from 'vitest'
import { physics, seededRandom } from '@/sdk'
import {
  BOARD_BOTTOM,
  BOARD_LEFT,
  BOARD_RIGHT,
  BOARD_TOP,
  HotFloorLogic,
  INITIAL_REST,
  LAVA_DURATION,
  MIN_SAFE_TILES,
  PLAYER_RADIUS,
  SURVIVOR_BONUS,
  TILE_COUNT,
  lavaCountForWave,
  pickLavaTiles,
  round1,
  tileIndexAt,
  tileRect,
  warnDurationForWave,
} from './logic'

const zeroStick = () => ({ x: 0, y: 0 })

describe('062-hot-floor logic', () => {
  it('波次難度曲線：預警時間從 2.0s 遞減至 1.0s，安全格保證至少 3 格', () => {
    expect(warnDurationForWave(1)).toBe(2.0)
    expect(warnDurationForWave(5)).toBeLessThan(2.0)
    expect(warnDurationForWave(5)).toBeGreaterThan(1.0)
    expect(warnDurationForWave(15)).toBe(1.0)
    expect(warnDurationForWave(50)).toBe(1.0)

    expect(lavaCountForWave(1)).toBe(6)
    for (let w = 1; w <= 30; w++) {
      const count = lavaCountForWave(w)
      expect(count).toBeLessThanOrEqual(TILE_COUNT - MIN_SAFE_TILES)
      expect(TILE_COUNT - count).toBeGreaterThanOrEqual(MIN_SAFE_TILES)
    }

    const rng = seededRandom(42)
    const picked = pickLavaTiles(21, rng)
    expect(picked.length).toBe(21)
    expect(new Set(picked).size).toBe(21)
    expect(picked.every((i) => i >= 0 && i < TILE_COUNT)).toBe(true)
  })

  it('2～8 人出生點皆在 6×4 地板範圍內，移動不會超出邊界', () => {
    for (const n of [2, 4, 6, 8]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const logic = new HotFloorLogic(ids, 60, seededRandom(1))
      for (const p of logic.players) {
        expect(p.body.x).toBeGreaterThanOrEqual(BOARD_LEFT + PLAYER_RADIUS)
        expect(p.body.x).toBeLessThanOrEqual(BOARD_RIGHT - PLAYER_RADIUS)
        expect(p.body.y).toBeGreaterThanOrEqual(BOARD_TOP + PLAYER_RADIUS)
        expect(p.body.y).toBeLessThanOrEqual(BOARD_BOTTOM - PLAYER_RADIUS)
      }
    }

    const logic = new HotFloorLogic(['p1', 'p2'], 60, seededRandom(2))
    let t = 0
    for (let i = 0; i < 120; i++) {
      t += 0.016
      // 持續往左上方推（stick.y = 1 代表往上）
      logic.step(0.016, t, (id) => (id === 'p1' ? { x: -1, y: 1 } : { x: 1, y: -1 }))
    }
    const p1 = logic.playerMap.get('p1')!
    const p2 = logic.playerMap.get('p2')!
    expect(p1.body.x).toBeGreaterThanOrEqual(BOARD_LEFT + PLAYER_RADIUS - 0.01)
    expect(p1.body.y).toBeGreaterThanOrEqual(BOARD_TOP + PLAYER_RADIUS - 0.01)
    expect(p2.body.x).toBeLessThanOrEqual(BOARD_RIGHT - PLAYER_RADIUS + 0.01)
    expect(p2.body.y).toBeLessThanOrEqual(BOARD_BOTTOM - PLAYER_RADIUS + 0.01)

    // 座標夾值測試
    expect(tileIndexAt(0, 0)).toBe(0)
    expect(tileIndexAt(9999, 9999)).toBe(TILE_COUNT - 1)
  })

  it('玩家互相碰撞會推開，不會重疊穿透', () => {
    const logic = new HotFloorLogic(['a', 'b'], 60, seededRandom(3))
    const a = logic.playerMap.get('a')!
    const b = logic.playerMap.get('b')!
    a.body.x = 820
    a.body.y = 590
    b.body.x = 1020
    b.body.y = 590

    let bumped = false
    let t = 0
    for (let i = 0; i < 30; i++) {
      t += 0.016
      const evs = logic.step(0.016, t, (id) => (id === 'a' ? { x: 1, y: 0 } : { x: -1, y: 0 }))
      if (evs.some((e) => e.type === 'bump')) bumped = true
    }
    const dist = Math.hypot(b.body.x - a.body.x, b.body.y - a.body.y)
    expect(dist).toBeGreaterThanOrEqual(PLAYER_RADIUS * 2 - 1)
    expect(bumped).toBe(true)
  })

  it('階段推進與熔岩淘汰：預警不淘汰，熔岩淘汰，最後倖存者額外 +10 分並提早結束', () => {
    const logic = new HotFloorLogic(['p1', 'p2'], 60, seededRandom(7))
    // 推進到第 1 波 warn
    let t = 0
    while (logic.phase !== 'warn') {
      t += 0.05
      logic.step(0.05, t, zeroStick)
    }
    expect(logic.wave).toBe(1)
    expect(logic.phase).toBe('warn')

    // 找出一個熔岩格與一個安全格
    const lavaIdx = logic.lavaTiles[0]
    const safeIdx = logic.tiles.findIndex((s) => s === 'safe')
    expect(safeIdx).toBeGreaterThanOrEqual(0)

    const lavaPos = tileRect(lavaIdx)
    const safePos = tileRect(safeIdx)
    const p1 = logic.playerMap.get('p1')!
    const p2 = logic.playerMap.get('p2')!
    p1.body.x = safePos.cx
    p1.body.y = safePos.cy
    p2.body.x = lavaPos.cx
    p2.body.y = lavaPos.cy

    // 預警期間兩人都還存活
    t += 0.1
    logic.step(0.1, t, zeroStick)
    expect(p1.alive).toBe(true)
    expect(p2.alive).toBe(true)
    expect(logic.finished).toBe(false)

    // 推進到熔岩噴發
    let elimEvents = 0
    while (!logic.finished && t < 10) {
      t += 0.05
      const evs = logic.step(0.05, t, zeroStick)
      elimEvents += evs.filter((e) => e.type === 'eliminated').length
    }

    expect(logic.phase).toBe('lava')
    expect(elimEvents).toBe(1)
    expect(p1.alive).toBe(true)
    expect(p2.alive).toBe(false)
    expect(logic.finished).toBe(true)

    const scores = logic.scores()
    const details = logic.details()
    expect(Object.keys(scores)).toEqual(['p1', 'p2'])
    expect(scores.p2).toBe(round1(p2.eliminatedAt!))
    expect(scores.p1).toBe(round1(logic.finishTime + SURVIVOR_BONUS))
    expect(details.p1).toContain(`+${SURVIVOR_BONUS}`)
  })

  it('最後兩人同時踩熔岩淘汰（0 人存活）：提早結束且同分、無 +10 加分', () => {
    const logic = new HotFloorLogic(['p1', 'p2'], 60, seededRandom(11))
    let t = 0
    while (logic.phase !== 'warn') {
      t += 0.05
      logic.step(0.05, t, zeroStick)
    }

    const lavaPos0 = tileRect(logic.lavaTiles[0])
    const lavaPos1 = tileRect(logic.lavaTiles[1])
    logic.playerMap.get('p1')!.body.x = lavaPos0.cx
    logic.playerMap.get('p1')!.body.y = lavaPos0.cy
    logic.playerMap.get('p2')!.body.x = lavaPos1.cx
    logic.playerMap.get('p2')!.body.y = lavaPos1.cy

    while (!logic.finished && t < 10) {
      t += 0.05
      logic.step(0.05, t, zeroStick)
    }

    expect(logic.finished).toBe(true)
    expect(logic.aliveCount).toBe(0)
    const scores = logic.scores()
    expect(scores.p1).toBe(scores.p2)
    expect(scores.p1).toBe(round1(logic.finishTime))
  })

  it('時間到（60 秒）多位玩家同時存活：結束且存活者同分（60.0）、無 +10 加分', () => {
    const logic = new HotFloorLogic(['p1', 'p2', 'p3'], 60, seededRandom(99))
    let t = 0
    // 每一幀把 p1 與 p2 放在安全格上，p3 留在原地自然淘汰
    while (!logic.finished && t < 65) {
      t += 0.05
      if (logic.phase === 'warn' || logic.phase === 'lava') {
        const safes = logic.tiles
          .map((s, idx) => (s === 'safe' ? idx : -1))
          .filter((idx) => idx >= 0)
        const s0 = tileRect(safes[0])
        const s1 = tileRect(safes[1])
        const p1 = logic.playerMap.get('p1')!
        const p2 = logic.playerMap.get('p2')!
        if (p1.alive) {
          p1.body.x = s0.cx
          p1.body.y = s0.cy
        }
        if (p2.alive) {
          p2.body.x = s1.cx
          p2.body.y = s1.cy
        }
      }
      logic.step(0.05, t, zeroStick)
    }

    expect(logic.finished).toBe(true)
    expect(logic.finishTime).toBe(60)
    expect(logic.playerMap.get('p1')!.alive).toBe(true)
    expect(logic.playerMap.get('p2')!.alive).toBe(true)

    const scores = logic.scores()
    expect(scores.p1).toBe(60)
    expect(scores.p2).toBe(60)
    expect(scores.p3).toBeLessThanOrEqual(60)
  })

  it('斷線玩家（StickState 歸零）會減速停在原地，不會卡住其他玩家', () => {
    const stick = new physics.StickState()
    stick.set('p1', 1, 0)
    stick.set('p2', -1, 0)
    const logic = new HotFloorLogic(['p1', 'p2'], 60, seededRandom(5))

    let t = 0
    for (let i = 0; i < 15; i++) {
      t += 0.02
      logic.step(0.02, t, (id) => stick.get(id))
    }
    expect(Math.hypot(logic.playerMap.get('p1')!.body.vx, logic.playerMap.get('p1')!.body.vy)).toBeGreaterThan(50)

    // 模擬 p1 斷線：清除搖桿
    stick.clear('p1')
    for (let i = 0; i < 40; i++) {
      t += 0.02
      logic.step(0.02, t, (id) => stick.get(id))
    }
    const p1 = logic.playerMap.get('p1')!
    expect(Math.hypot(p1.body.vx, p1.body.vy)).toBeLessThan(10)
  })

  it('波次完整循環：rest -> warn -> lava (1.1s) -> rest', () => {
    const logic = new HotFloorLogic(['p1'], 60, seededRandom(123))
    let t = 0
    const seen: string[] = [logic.phase]

    // 保護單人不被淘汰
    for (let i = 0; i < 120; i++) {
      t += 0.05
      const safeIdx = logic.tiles.findIndex((s) => s === 'safe')
      if (safeIdx >= 0) {
        const r = tileRect(safeIdx)
        logic.playerMap.get('p1')!.body.x = r.cx
        logic.playerMap.get('p1')!.body.y = r.cy
      }
      const evs = logic.step(0.05, t, zeroStick)
      for (const e of evs) {
        if (e.type === 'phase' && e.phase) seen.push(e.phase)
      }
    }

    expect(seen.slice(0, 4)).toEqual(['rest', 'warn', 'lava', 'rest'])
    expect(INITIAL_REST).toBe(0.8)
    expect(LAVA_DURATION).toBe(1.1)
  })
})
