import { describe, expect, it } from 'vitest'
import {
  DEFAULT_GRID_SIZE,
  FOOD_SCORE,
  OnlineSnakeLogic,
  buildInitialBody,
  consumeDirection,
  enqueueDirection,
  getSpawnConfigs,
  type SnakePlayerInit,
} from './logic'

function makeRng(seed = 42): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

function makePlayers(count: number): SnakePlayerInit[] {
  const colors = ['#22c55e', '#3b82f6', '#f97316', '#a855f7', '#eab308', '#ef4444', '#06b6d4', '#ec4899']
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    color: colors[i % colors.length]!,
  }))
}

describe('300-online-snake logic', () => {
  it('2–8 人出生位置不重疊、都在地圖內且起始長度為 3', () => {
    for (let n = 2; n <= 8; n++) {
      const logic = new OnlineSnakeLogic(makePlayers(n), makeRng(n), { gridSize: DEFAULT_GRID_SIZE })
      const occupied = new Set<string>()
      const snakes = logic.getAllSnakes()
      expect(snakes).toHaveLength(n)

      for (const s of snakes) {
        expect(s.alive).toBe(true)
        expect(s.body).toHaveLength(3)
        for (const seg of s.body) {
          expect(seg.x).toBeGreaterThanOrEqual(0)
          expect(seg.x).toBeLessThan(DEFAULT_GRID_SIZE)
          expect(seg.y).toBeGreaterThanOrEqual(0)
          expect(seg.y).toBeLessThan(DEFAULT_GRID_SIZE)
          const key = `${seg.x},${seg.y}`
          expect(occupied.has(key)).toBe(false)
          occupied.add(key)
        }
      }

      // 預設生成 3 個一般食物，且不與任何蛇身重疊
      expect(logic.food).toHaveLength(3)
      for (const f of logic.food) {
        expect(f.type).toBe('regular')
        expect(occupied.has(`${f.x},${f.y}`)).toBe(false)
      }
    }
  })

  it('方向輸入緩衝支援 2 步連轉，且禁止 180° 掉頭、重複方向與超額佇列', () => {
    const logic = new OnlineSnakeLogic(makePlayers(2), makeRng(1))
    const p1 = logic.getSnake('p1')!
    expect(p1.direction).toBe('RIGHT')

    // 禁止 180° 直接掉頭
    expect(enqueueDirection(p1, 'LEFT')).toEqual({ accepted: false, reason: 'opposite_direction' })
    // 禁止重複同向
    expect(enqueueDirection(p1, 'RIGHT')).toEqual({ accepted: false, reason: 'same_direction' })

    // 連續直角轉彎 DOWN -> LEFT（相對於 DOWN，LEFT 是合法直角）
    expect(enqueueDirection(p1, 'DOWN')).toEqual({ accepted: true, queued: 1, direction: 'DOWN' })
    expect(enqueueDirection(p1, 'LEFT')).toEqual({ accepted: true, queued: 2, direction: 'LEFT' })
    // 佇列滿（最多 2 筆）
    expect(enqueueDirection(p1, 'UP')).toEqual({ accepted: false, reason: 'queue_full' })

    // 逐 tick 套用
    expect(consumeDirection(p1)).toBe('DOWN')
    expect(p1.direction).toBe('DOWN')
    expect(p1.nextDirection).toBe('LEFT')

    expect(consumeDirection(p1)).toBe('LEFT')
    expect(p1.direction).toBe('LEFT')
    expect(p1.directionQueue).toEqual([])
  })

  it('正常移動與 advance 依 tickSec 推進', () => {
    const logic = new OnlineSnakeLogic(makePlayers(2), makeRng(2), { tickSec: 0.1 })
    const p1 = logic.getSnake('p1')!
    const startHead = { ...p1.body[0]! }

    // 尚未滿 1 tick 不移動
    logic.advance(0.05, 0.05)
    expect(p1.body[0]).toEqual(startHead)

    // 滿 1 tick 往右走 1 格
    logic.advance(0.05, 0.1)
    expect(p1.body[0]).toEqual({ x: startHead.x + 1, y: startHead.y })
    expect(p1.body).toHaveLength(3)
  })

  it('吃一般食物會長大 1 格、加 10 分並自動補新食物', () => {
    const logic = new OnlineSnakeLogic(makePlayers(2), makeRng(3), { foodCount: 3 })
    const p1 = logic.getSnake('p1')!
    const head = p1.body[0]!

    // 將第一顆食物放到 p1 正前方
    logic.food = [
      { x: head.x + 1, y: head.y, type: 'regular' },
      { x: 10, y: 10, type: 'regular' },
      { x: 11, y: 10, type: 'regular' },
    ]

    const events = logic.stepTick()
    expect(events.some((e) => e.type === 'eat' && e.playerId === 'p1')).toBe(true)
    expect(p1.body).toHaveLength(4)
    expect(p1.score).toBe(FOOD_SCORE)
    // 一般食物維持 3 顆
    expect(logic.food.filter((f) => f.type === 'regular')).toHaveLength(3)
  })

  it('撞牆死亡（wallDeath: true）時屍體轉為金色食物，且最後存活者獲勝', () => {
    const logic = new OnlineSnakeLogic(makePlayers(2), makeRng(4), {
      gridSize: 20,
      wallDeath: true,
      mode: 'classic',
    })
    const p1 = logic.getSnake('p1')!
    // 將 p1 移到右牆邊緣，下一步撞牆
    p1.body = [
      { x: 19, y: 5 },
      { x: 18, y: 5 },
      { x: 17, y: 5 },
    ]
    p1.direction = 'RIGHT'
    p1.directionQueue = []

    const events = logic.stepTick()
    expect(p1.alive).toBe(false)
    expect(p1.deathCause?.type).toBe('wall')
    expect(p1.body).toEqual([])
    expect(events.some((e) => e.type === 'death' && e.playerId === 'p1')).toBe(true)

    // 屍體應轉為 corpse 食物（界內 3 格）
    const corpses = logic.food.filter((f) => f.type === 'corpse' && f.ownerId === 'p1')
    expect(corpses.length).toBeGreaterThan(0)

    // classic 模式只剩 p2 存活 → 立刻結束且 p2 分數高於 p1
    expect(logic.finished).toBe(true)
    const scores = logic.getHumanScores()
    expect(scores.p2!).toBeGreaterThan(scores.p1!)
  })

  it('撞牆反彈模式（wallDeath: false）撞邊界會自動轉向且不死亡', () => {
    const logic = new OnlineSnakeLogic(makePlayers(2), makeRng(5), {
      gridSize: 20,
      wallDeath: false,
      mode: 'classic',
    })
    const p1 = logic.getSnake('p1')!
    p1.body = [
      { x: 19, y: 10 },
      { x: 18, y: 10 },
      { x: 17, y: 10 },
    ]
    p1.direction = 'RIGHT'
    p1.directionQueue = []

    const events = logic.stepTick()
    expect(p1.alive).toBe(true)
    expect(['UP', 'DOWN']).toContain(p1.direction)
    expect(p1.body[0]!.x).toBe(19)
    expect(events.some((e) => e.type === 'bounce' && e.playerId === 'p1')).toBe(true)
  })

  it('撞到自己身體死亡（self）', () => {
    const logic = new OnlineSnakeLogic(makePlayers(2), makeRng(6), { mode: 'classic' })
    const p1 = logic.getSnake('p1')!
    // 構造一條向上走一步就會撞到自己身體的蛇
    p1.body = [
      { x: 10, y: 10 },
      { x: 11, y: 10 },
      { x: 11, y: 9 },
      { x: 10, y: 9 },
      { x: 9, y: 9 },
      { x: 9, y: 10 },
    ]
    p1.direction = 'UP'
    p1.directionQueue = []

    logic.stepTick()
    expect(p1.alive).toBe(false)
    expect(p1.deathCause?.type).toBe('self')
    expect(logic.finished).toBe(true)
  })

  it('撞到別人身體死亡（body），被撞者存活並獲勝', () => {
    const logic = new OnlineSnakeLogic(makePlayers(2), makeRng(7), { mode: 'classic' })
    const p1 = logic.getSnake('p1')!
    const p2 = logic.getSnake('p2')!

    // p1 往右走將撞上 p2 的身體 (10, 10)
    p1.body = [
      { x: 9, y: 10 },
      { x: 8, y: 10 },
      { x: 7, y: 10 },
    ]
    p1.direction = 'RIGHT'
    p1.directionQueue = []

    p2.body = [
      { x: 10, y: 8 },
      { x: 10, y: 9 },
      { x: 10, y: 10 },
      { x: 10, y: 11 },
    ]
    p2.direction = 'UP'
    p2.directionQueue = []

    logic.stepTick()
    expect(p1.alive).toBe(false)
    expect(p1.deathCause?.type).toBe('body')
    expect(p1.deathCause?.killerId).toBe('p2')
    expect(p2.alive).toBe(true)
    expect(logic.finished).toBe(true)
  })

  it('正面碰頭同歸於盡（head_collision），雙方長度分數相同時平手', () => {
    const logic = new OnlineSnakeLogic(makePlayers(2), makeRng(8), { mode: 'classic' })
    const p1 = logic.getSnake('p1')!
    const p2 = logic.getSnake('p2')!

    // 兩條蛇隔一格相對前進，下一個 tick 同時進入 (10, 10)
    p1.body = [
      { x: 9, y: 10 },
      { x: 8, y: 10 },
      { x: 7, y: 10 },
    ]
    p1.direction = 'RIGHT'
    p1.directionQueue = []

    p2.body = [
      { x: 11, y: 10 },
      { x: 12, y: 10 },
      { x: 13, y: 10 },
    ]
    p2.direction = 'LEFT'
    p2.directionQueue = []

    logic.stepTick()
    expect(p1.alive).toBe(false)
    expect(p2.alive).toBe(false)
    expect(p1.deathCause?.type).toBe('head_collision')
    expect(p2.deathCause?.type).toBe('head_collision')
    expect(logic.finished).toBe(true)

    const scores = logic.getHumanScores()
    expect(scores.p1).toBe(scores.p2)
  })

  it('斷線立即死亡、屍體掉落並觸發勝負結算', () => {
    const logic = new OnlineSnakeLogic(makePlayers(2), makeRng(9), { mode: 'classic' })
    const ev = logic.disconnectPlayer('p1')
    expect(ev?.type).toBe('death')
    expect(ev?.cause?.type).toBe('disconnect')

    const p1 = logic.getSnake('p1')!
    expect(p1.alive).toBe(false)
    expect(p1.body).toEqual([])
    expect(logic.food.some((f) => f.type === 'corpse' && f.ownerId === 'p1')).toBe(true)
    expect(logic.finished).toBe(true)

    const scores = logic.getHumanScores()
    expect(scores.p2!).toBeGreaterThan(scores.p1!)
  })

  it('屍體食物 10 秒後過期消失', () => {
    const logic = new OnlineSnakeLogic(makePlayers(3), makeRng(10), {
      mode: 'classic',
      corpseExpireSec: 10,
    })
    logic.now = 1
    logic.disconnectPlayer('p1')
    expect(logic.food.some((f) => f.type === 'corpse')).toBe(true)

    // 推進到 11.5 秒（超過 1 + 10）
    logic.now = 11.5
    logic.stepTick()
    expect(logic.food.some((f) => f.type === 'corpse')).toBe(false)
  })

  it('時間到仍有多人存活時依長度與分數排名', () => {
    const logic = new OnlineSnakeLogic(makePlayers(2), makeRng(11), {
      mode: 'classic',
      duration: 30,
    })
    const p1 = logic.getSnake('p1')!
    const p2 = logic.getSnake('p2')!
    p1.body.push({ x: 0, y: 2 }, { x: 0, y: 3 })
    p1.score = 20

    logic.advance(0.1, 30)
    expect(logic.finished).toBe(true)
    const scores = logic.getHumanScores()
    expect(scores.p1!).toBeGreaterThan(scores.p2!)
    expect(p2.alive).toBe(true)
  })

  it('timed 模式死亡後會復活並獲得無敵保護', () => {
    const logic = new OnlineSnakeLogic(makePlayers(2), makeRng(12), {
      mode: 'timed',
      duration: 60,
      respawnDelaySec: 4,
      invincibleSec: 5,
    })
    const p1 = logic.getSnake('p1')!
    p1.body = [
      { x: 19, y: 5 },
      { x: 18, y: 5 },
      { x: 17, y: 5 },
    ]
    p1.direction = 'RIGHT'
    p1.directionQueue = []

    logic.now = 1
    logic.stepTick()
    expect(p1.alive).toBe(false)
    expect(logic.finished).toBe(false)
    expect(logic.getRespawnRemainingSec('p1')).toBeCloseTo(4, 1)

    // 推進到復活時間 5.1 秒
    logic.now = 5.1
    const events = logic.stepTick()
    expect(events.some((e) => e.type === 'respawn' && e.playerId === 'p1')).toBe(true)
    expect(p1.alive).toBe(true)
    expect(p1.body).toHaveLength(3)
    expect(logic.isInvincible(p1)).toBe(true)
  })

  it('單人配電腦蛇時，getHumanScores 只回傳真人玩家分數', () => {
    const players: SnakePlayerInit[] = [
      { id: 'human-1', name: '玩家', color: '#22c55e', isBot: false },
      { id: 'bot-1', name: '電腦蛇 A', color: '#38bdf8', isBot: true },
      { id: 'bot-2', name: '電腦蛇 B', color: '#f97316', isBot: true },
    ]
    const logic = new OnlineSnakeLogic(players, makeRng(13), { duration: 20 })
    for (let i = 1; i <= 5; i++) {
      logic.advance(0.1, i * 0.1)
    }
    const scores = logic.getHumanScores()
    expect(Object.keys(scores)).toEqual(['human-1'])
  })

  it('getSpawnConfigs 與 buildInitialBody 在 20x20 產出合法初始身體', () => {
    const spawns = getSpawnConfigs(20)
    expect(spawns.length).toBeGreaterThanOrEqual(8)
    for (const sp of spawns.slice(0, 8)) {
      const body = buildInitialBody(sp.startX, sp.startY, sp.dir)
      expect(body).toHaveLength(3)
      for (const seg of body) {
        expect(seg.x).toBeGreaterThanOrEqual(0)
        expect(seg.x).toBeLessThan(20)
        expect(seg.y).toBeGreaterThanOrEqual(0)
        expect(seg.y).toBeLessThan(20)
      }
    }
  })
})
