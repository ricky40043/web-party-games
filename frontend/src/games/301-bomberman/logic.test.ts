import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  BombermanLogic,
  CELL_CRUSH,
  CELL_EMPTY,
  CELL_HARD,
  CELL_SOFT,
  CRUSH_WARNING,
  FINISH_DELAY,
  MAX_BOMBS,
  MAX_FLAME,
  MAX_SPEED_LEVEL,
  buildSpiralPath,
  getSpawnPoints,
  resolveMapDimensions,
} from './logic'

function makeCleanLogic(playerIds: string[], duration = 90, seed = 'test-seed', softDensity = 0) {
  return new BombermanLogic(playerIds, duration, seededRandom(seed), { softDensity })
}

describe('301-bomberman logic', () => {
  it('generates odd-sized grid with solid borders, alternating pillars, and 8 safe L-shaped spawn zones', () => {
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']
    const logic = new BombermanLogic(ids, 90, seededRandom('map-8p'), { softDensity: 0.95 })

    // 8 人預設自動採用 21×15 大地圖
    expect(logic.cols).toBe(21)
    expect(logic.rows).toBe(15)
    expect(logic.cols % 2).toBe(1)
    expect(logic.rows % 2).toBe(1)

    // 外圍牆壁與內部偶數柱子皆為硬牆
    for (let x = 0; x < logic.cols; x++) {
      expect(logic.cellAt(x, 0)).toBe(CELL_HARD)
      expect(logic.cellAt(x, logic.rows - 1)).toBe(CELL_HARD)
    }
    for (let y = 0; y < logic.rows; y++) {
      expect(logic.cellAt(0, y)).toBe(CELL_HARD)
      expect(logic.cellAt(logic.cols - 1, y)).toBe(CELL_HARD)
    }
    for (let y = 2; y < logic.rows - 1; y += 2) {
      for (let x = 2; x < logic.cols - 1; x += 2) {
        expect(logic.cellAt(x, y)).toBe(CELL_HARD)
      }
    }

    // 8 位玩家出生點與 L 型相鄰兩格皆清空
    const spawns = getSpawnPoints(logic.cols, logic.rows)
    for (let i = 0; i < 8; i++) {
      const sp = spawns[i]
      const dx = sp.gx <= Math.floor(logic.cols / 2) ? 1 : -1
      const dy = sp.gy <= Math.floor(logic.rows / 2) ? 1 : -1
      expect(logic.cellAt(sp.gx, sp.gy)).toBe(CELL_EMPTY)
      expect(logic.cellAt(sp.gx + dx, sp.gy)).toBe(CELL_EMPTY)
      expect(logic.cellAt(sp.gx, sp.gy + dy)).toBe(CELL_EMPTY)
    }

    // 確實生成軟磚
    let softCount = 0
    for (let y = 1; y < logic.rows - 1; y++) {
      for (let x = 1; x < logic.cols - 1; x++) {
        if (logic.cellAt(x, y) === CELL_SOFT) softCount++
      }
    }
    expect(softCount).toBeGreaterThan(40)
  })

  it('scales default map size by player count and allows manual mapSize overrides', () => {
    expect(resolveMapDimensions(2, 0)).toMatchObject({ cols: 15, rows: 11 })
    expect(resolveMapDimensions(4, 0)).toMatchObject({ cols: 15, rows: 13 })
    expect(resolveMapDimensions(6, 0)).toMatchObject({ cols: 19, rows: 13 })
    expect(resolveMapDimensions(8, 0)).toMatchObject({ cols: 21, rows: 15 })

    // 手動指定小／中／大／超大尺寸皆可正常建立且維持 8 人安全出生區
    for (const [preset, cols, rows] of [
      [1, 13, 11],
      [2, 17, 13],
      [3, 21, 15],
      [4, 25, 17],
    ] as const) {
      const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']
      const g = new BombermanLogic(ids, 90, seededRandom(`preset-${preset}`), { mapSize: preset, softDensity: 0.9 })
      expect(g.cols).toBe(cols)
      expect(g.rows).toBe(rows)
      for (const p of g.players) {
        const sx = Math.floor(p.x)
        const sy = Math.floor(p.y)
        expect(sx % 2).toBe(1)
        expect(sy % 2).toBe(1)
        expect(g.cellAt(sx, sy)).toBe(CELL_EMPTY)
      }
    }
  })

  it('adds 3 AI bots in single-player practice mode while scoring only human players', () => {
    const logic = makeCleanLogic(['solo'], 90)
    expect(logic.players.length).toBe(4)
    expect(logic.players.filter((p) => p.isBot).length).toBe(3)
    expect(Object.keys(logic.scores())).toEqual(['solo'])
  })

  it('supports smooth movement and corner sliding around pillars', () => {
    const logic = makeCleanLogic(['p1', 'p2'])
    const p1 = logic.player('p1')!
    // 玩家在 (1,1) 下方略微偏移（y = 1.72），往右移動時 (2,2) 是硬牆柱，(2,1) 是通道
    p1.x = 1.5
    p1.y = 1.72
    logic.setStick('p1', 1, 0)

    let t = 0
    for (let i = 0; i < 20; i++) {
      t += 0.03
      logic.step(0.03, t)
    }

    // 應成功向通道內滑動脫離柱子邊角（y + PLAYER_HALF < 2.0）並順利進入 x > 2.0
    expect(p1.y).toBeLessThan(1.65)
    expect(p1.x).toBeGreaterThan(2.0)
  })

  it('enforces bomb placement limit and makes bomb solid after owner leaves its cell', () => {
    const logic = makeCleanLogic(['p1', 'p2'])
    const p1 = logic.player('p1')!
    p1.x = 1.5
    p1.y = 1.5

    // 放置第 1 顆成功，第 2 顆超過 maxBombs=1 應失敗
    expect(logic.placeBomb('p1')?.type).toBe('bombPlace')
    expect(logic.placeBomb('p1')).toBeNull()
    expect(logic.bombs.length).toBe(1)
    expect(logic.bombs[0].passableBy.has('p1')).toBe(true)

    // 放置者可以向右走出該格
    logic.setStick('p1', 1, 0)
    let t = 0
    for (let i = 0; i < 15; i++) {
      t += 0.03
      logic.step(0.03, t)
    }
    expect(p1.x).toBeGreaterThan(2.4)
    expect(logic.bombs[0].passableBy.has('p1')).toBe(false)

    // 走出後嘗試走回炸彈格 (1,1)，應被炸彈阻擋停在 x >= 2.35
    logic.setStick('p1', -1, 0)
    for (let i = 0; i < 15; i++) {
      t += 0.03
      logic.step(0.03, t)
    }
    expect(p1.x).toBeGreaterThanOrEqual(2.3)
  })

  it('allows kicking a stationary bomb when player has canKick power-up', () => {
    const logic = makeCleanLogic(['p1', 'p2'])
    const p1 = logic.player('p1')!
    p1.canKick = true
    p1.x = 1.5
    p1.y = 1.5

    // 在 (2,1) 放置一顆屬於 p2 的炸彈
    const p2 = logic.player('p2')!
    p2.x = 2.5
    p2.y = 1.5
    logic.placeBomb('p2')
    // 把 p2 移走讓出通道
    p2.x = 15.5
    p2.y = 11.5
    logic.step(0.02, 0.02)

    // p1 往右推炸彈
    logic.setStick('p1', 1, 0)
    let kicked = false
    let t = 0.02
    for (let i = 0; i < 20; i++) {
      t += 0.03
      const evs = logic.step(0.03, t)
      if (evs.some((e) => e.type === 'bombKick')) kicked = true
    }

    expect(kicked).toBe(true)
    expect(logic.bombs[0].gx).toBeGreaterThan(4)
  })

  it('creates cross flame stopped by hard walls and destroys soft bricks', () => {
    const logic = makeCleanLogic(['p1', 'p2'])
    const p1 = logic.player('p1')!
    p1.flameRange = 3
    p1.x = 3.5
    p1.y = 1.5

    // 在 (5,1) 放軟磚，(3,2) 是空地，(4,2) 是硬牆；(3,1) 往上是外圍硬牆 (3,0)
    logic.grid[1][5] = CELL_SOFT
    logic.placeBomb('p1')
    // 移走 p1 避免自爆
    p1.x = 1.5
    p1.y = 3.5

    // 推進到引爆
    let exploded = false
    let t = 0
    while (t < 3.0) {
      t += 0.05
      const evs = logic.step(0.05, t)
      if (evs.some((e) => e.type === 'explode')) {
        exploded = true
        break
      }
    }

    expect(exploded).toBe(true)
    // (5,1) 軟磚應被炸毀且火焰停在 (5,1)，不會延伸到 (6,1)
    expect(logic.cellAt(5, 1)).toBe(CELL_EMPTY)
    expect(p1.bricksBroken).toBe(1)
    expect(logic.flames.some((f) => f.gx === 5 && f.gy === 1)).toBe(true)
    expect(logic.flames.some((f) => f.gx === 6 && f.gy === 1)).toBe(false)
    // 上方 (3,0) 為硬牆不應有火焰
    expect(logic.flames.some((f) => f.gx === 3 && f.gy === 0)).toBe(false)
    // 下方延伸 3 格到 (3,4)
    expect(logic.flames.some((f) => f.gx === 3 && f.gy === 4)).toBe(true)
  })

  it('triggers instant chain reaction when blast reaches another bomb', () => {
    const logic = makeCleanLogic(['p1', 'p2'])
    const p1 = logic.player('p1')!
    const p2 = logic.player('p2')!
    p1.flameRange = 3
    p1.x = 1.5
    p1.y = 1.5
    logic.placeBomb('p1')
    p1.x = 1.5
    p1.y = 5.5

    // 1 秒後 p2 在 (3,1) 放第 2 顆炸彈（引線還剩很久）
    logic.step(1.0, 1.0)
    p2.x = 3.5
    p2.y = 1.5
    logic.placeBomb('p2')
    p2.x = 15.5
    p2.y = 11.5

    // 推進到第 1 顆引爆（約 2.6 秒）
    let explodeEvents = 0
    let chainDetected = false
    let t = 1.0
    while (t < 2.8) {
      t += 0.05
      const evs = logic.step(0.05, t)
      for (const e of evs) {
        if (e.type === 'explode') {
          explodeEvents++
          if (e.chain) chainDetected = true
        }
      }
      if (explodeEvents >= 2) break
    }

    expect(explodeEvents).toBe(2)
    expect(chainDetected).toBe(true)
    expect(logic.bombs.length).toBe(0)
  })

  it('handles power-up pickup effects and caps properly', () => {
    const logic = makeCleanLogic(['p1', 'p2'])
    const p1 = logic.player('p1')!
    p1.x = 1.5
    p1.y = 1.5

    const types: Array<'bomb' | 'flame' | 'speed' | 'kick' | 'shield'> = ['bomb', 'flame', 'speed', 'kick', 'shield']
    for (const type of types) {
      logic.powerUps.push({ id: 1000 + logic.powerUps.length, gx: 1, gy: 1, type, protectedUntil: 0 })
    }

    const evs = logic.step(0.02, 0.02)
    expect(evs.filter((e) => e.type === 'pickup').length).toBe(5)
    expect(p1.maxBombs).toBe(2)
    expect(p1.flameRange).toBe(3)
    expect(p1.speedLevel).toBe(1)
    expect(p1.canKick).toBe(true)
    expect(p1.shield).toBe(true)
    expect(p1.itemsPicked).toBe(5)

    // 驗證上限
    p1.maxBombs = MAX_BOMBS
    p1.flameRange = MAX_FLAME
    p1.speedLevel = MAX_SPEED_LEVEL
    logic.powerUps.push(
      { id: 2001, gx: 1, gy: 1, type: 'bomb', protectedUntil: 0 },
      { id: 2002, gx: 1, gy: 1, type: 'flame', protectedUntil: 0 },
      { id: 2003, gx: 1, gy: 1, type: 'speed', protectedUntil: 0 },
    )
    logic.step(0.02, 0.04)
    expect(p1.maxBombs).toBe(MAX_BOMBS)
    expect(p1.flameRange).toBe(MAX_FLAME)
    expect(p1.speedLevel).toBe(MAX_SPEED_LEVEL)
  })

  it('absorbs one flame hit with shield, awards kill for opponent blast, and denies self-kill', () => {
    const logic = makeCleanLogic(['p1', 'p2', 'p3'])
    const p1 = logic.player('p1')!
    const p2 = logic.player('p2')!
    const p3 = logic.player('p3')!

    // p1 放炸彈在 (5,1)
    p1.x = 5.5
    p1.y = 1.5
    logic.placeBomb('p1')
    p1.x = 1.5
    p1.y = 1.5

    // p2 有護盾站在 (6,1)，p3 無護盾站在 (4,1)
    p2.shield = true
    p2.x = 6.5
    p2.y = 1.5
    p3.x = 4.5
    p3.y = 1.5

    let shieldBroken = false
    let p3ElimKiller: string | null | undefined
    let t = 0
    while (t < 2.8) {
      t += 0.05
      const evs = logic.step(0.05, t)
      for (const e of evs) {
        if (e.type === 'shieldBreak' && e.playerId === 'p2') shieldBroken = true
        if (e.type === 'eliminate' && e.playerId === 'p3') p3ElimKiller = e.killerId
      }
    }

    expect(shieldBroken).toBe(true)
    expect(p2.alive).toBe(true)
    expect(p2.shield).toBe(false)
    expect(p3.alive).toBe(false)
    expect(p3ElimKiller).toBe('p1')
    expect(p1.kills).toBe(1)

    // 驗證自爆不計擊殺
    p1.x = 1.5
    p1.y = 1.5
    logic.placeBomb('p1')
    let selfKiller: string | null | undefined = 'unset'
    while (t < 6.0) {
      t += 0.05
      const evs = logic.step(0.05, t)
      for (const e of evs) {
        if (e.type === 'eliminate' && e.playerId === 'p1') selfKiller = e.killerId
      }
    }
    expect(p1.alive).toBe(false)
    expect(selfKiller).toBeNull()
    expect(p1.kills).toBe(1) // 未因自爆增加
  })

  it('activates Hurry Up spiral crush blocks and crushes players caught under them', () => {
    const logic = makeCleanLogic(['p1', 'p2'], 60)
    const spiral = buildSpiralPath()
    const firstTile = spiral[0] // (1,1)

    // 把 p1 放在第一顆落石位置 (1,1)，p2 放在中央安全區 (8,6)
    const p1 = logic.player('p1')!
    const p2 = logic.player('p2')!
    p1.x = firstTile.gx + 0.5
    p1.y = firstTile.gy + 0.5
    p2.x = 8.5
    p2.y = 6.5

    // 跳到剩餘 24 秒（進入 25 秒 Hurry Up）
    let hurryTriggered = false
    let crushed = false
    let t = 36
    const totalStepTime = CRUSH_WARNING + 0.6
    for (let i = 0; i < Math.ceil(totalStepTime / 0.05); i++) {
      t += 0.05
      const evs = logic.step(0.05, t)
      if (evs.some((e) => e.type === 'hurryUp')) hurryTriggered = true
      if (evs.some((e) => e.type === 'eliminate' && e.playerId === 'p1' && e.cause === 'crush')) crushed = true
    }

    expect(hurryTriggered).toBe(true)
    expect(logic.hurryUpActive).toBe(true)
    expect(logic.cellAt(firstTile.gx, firstTile.gy)).toBe(CELL_CRUSH)
    expect(crushed).toBe(true)
    expect(p1.alive).toBe(false)
    expect(p2.alive).toBe(true)
  })

  it('ends match after finish delay when one survivor remains and ranks scores clearly', () => {
    const logic = makeCleanLogic(['p1', 'p2'], 90)
    const p1 = logic.player('p1')!
    const p2 = logic.player('p2')!

    // p1 放炸彈在 (3,1) 炸死 p2
    p1.x = 3.5
    p1.y = 1.5
    p2.x = 4.5
    p2.y = 1.5
    logic.placeBomb('p1')
    p1.x = 1.5
    p1.y = 3.5

    let t = 0
    while (t < 5.0 && !logic.over) {
      t += 0.05
      logic.step(0.05, t)
    }

    expect(p2.alive).toBe(false)
    expect(p1.alive).toBe(true)
    expect(logic.over).toBe(true)
    expect(t).toBeGreaterThanOrEqual(2.6 + FINISH_DELAY - 0.1)

    const scores = logic.scores()
    const details = logic.details()
    expect(scores.p1).toBeGreaterThan(scores.p2)
    expect(details.p1).toContain('勝出')
    expect(details.p1).toContain('1 擊殺')
    expect(details.p2).toContain('💀')
  })
})
