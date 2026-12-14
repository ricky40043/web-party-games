import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  ACT_SEC,
  BOSS_SCALE,
  BREAK_SEC,
  CX,
  CY,
  HOLD_SPIN_FACTOR,
  PLAYER_R,
  RESPAWN_SEC,
  SPIN_SPEED,
  StageStarLogic,
  TOTAL_SEC,
  type StarEvent,
} from './logic'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`)

function run(L: StageStarLogic, sec: number, dt = 1 / 60) {
  const out: StarEvent[] = []
  for (let t = 0; t < sec - 1e-9; t += dt) out.push(...L.step(dt))
  return out
}

/** 把所有人移開，避免測試互相干擾 */
function park(L: StageStarLogic, except: string[] = []) {
  L.players.forEach((p, i) => {
    if (except.includes(p.id)) return
    const a = (i / L.players.length) * Math.PI * 2
    p.body.x = CX + Math.cos(a) * L.radius * 0.8
    p.body.y = CY + Math.sin(a) * L.radius * 0.8
    p.body.vx = 0
    p.body.vy = 0
  })
}

describe('298 舞台搶鏡王', () => {
  it('總長三幕＋兩次休息，結束後回傳每個人的秒數', () => {
    expect(TOTAL_SEC).toBe(ACT_SEC * 3 + BREAK_SEC * 2)
    const L = new StageStarLogic(ids(4), seededRandom(1))
    const ev = run(L, TOTAL_SEC + 0.5, 0.05)
    expect(L.ended).toBe(true)
    expect(ev.filter((e) => e.type === 'break')).toHaveLength(2)
    expect(ev.filter((e) => e.type === 'act-start').map((e) => (e as { act: number }).act)).toEqual([2, 3])
    expect(Object.keys(L.getResult().scores).sort()).toEqual(ids(4))
  })

  it('角色一直自轉；按住前進時轉速放慢並朝面向方向移動', () => {
    const L = new StageStarLogic(ids(2), seededRandom(2))
    park(L)
    const p = L.players[0]
    const f0 = p.facing
    L.step(0.1)
    expect(Math.abs(p.facing - f0)).toBeCloseTo(SPIN_SPEED * 0.1, 5)
    p.body.x = CX
    p.body.y = CY
    p.facing = 0
    L.setHolding(p.id, true)
    const f1 = p.facing
    L.step(0.1)
    expect(Math.abs(p.facing - f1)).toBeCloseTo(SPIN_SPEED * HOLD_SPIN_FACTOR * 0.1, 5)
    expect(p.body.x).toBeGreaterThan(CX)
  })

  it('聚光燈開場在隨機位置，第一個走進去的人搶到後燈就跟著他並累積分數', () => {
    const L = new StageStarLogic(ids(3), seededRandom(3))
    expect(L.holder).toBeNull()
    park(L)
    const p = L.players[1]
    p.body.x = L.spotX
    p.body.y = L.spotY
    const ev = L.step(0.05)
    expect(ev).toContainEqual({ type: 'grab', playerId: p.id })
    expect(L.holder).toBe(p.id)
    p.body.x += 100
    run(L, 1, 0.05)
    expect(L.spotX).toBeCloseTo(p.body.x, 5)
    expect(p.score).toBeGreaterThan(0.9)
    expect(L.players[0].score).toBe(0)
  })

  it('不同局的聚光燈起始位置不同（隨機）', () => {
    const spots = new Set([1, 2, 3, 4, 5].map((s) => {
      const L = new StageStarLogic(ids(4), seededRandom(s))
      return `${Math.round(L.spotX)},${Math.round(L.spotY)}`
    }))
    expect(spots.size).toBeGreaterThan(3)
  })

  it('把持燈者撞下舞台的人接手聚光燈，被撞的人要等復活才回場', () => {
    const L = new StageStarLogic(ids(2), seededRandom(4))
    const [a, b] = L.players
    L.holder = b.id
    b.body.x = CX + L.radius - PLAYER_R - 2
    b.body.y = CY
    a.body.x = b.body.x - PLAYER_R * 2 - 30
    a.body.y = CY
    a.facing = 0
    b.facing = Math.PI / 2
    a.body.vx = 330
    L.setHolding(a.id, true)
    const ev: StarEvent[] = []
    for (let i = 0; i < 60 && b.onStage; i++) {
      a.facing = 0
      ev.push(...L.step(1 / 60))
    }
    expect(b.onStage).toBe(false)
    expect(ev).toContainEqual(expect.objectContaining({ type: 'fall', playerId: b.id, by: a.id }))
    expect(ev).toContainEqual({ type: 'steal', playerId: a.id, from: b.id })
    expect(L.holder).toBe(a.id)
    expect(a.knockouts).toBe(1)
    L.setHolding(a.id, false)
    run(L, RESPAWN_SEC - 0.2)
    expect(b.onStage).toBe(false)
    const back = run(L, 0.4)
    expect(back).toContainEqual({ type: 'respawn', playerId: b.id })
    expect(Math.hypot(b.body.x - CX, b.body.y - CY)).toBeLessThan(L.radius)
  })

  it('持燈者自己走下舞台時，聚光燈留在舞台上的隨機位置', () => {
    const L = new StageStarLogic(ids(3), seededRandom(5))
    park(L)
    const p = L.players[0]
    L.holder = p.id
    p.body.x = CX + L.radius + 1
    p.body.y = CY
    const ev = L.step(1 / 60)
    expect(ev).toContainEqual(expect.objectContaining({ type: 'fall', playerId: p.id, by: null }))
    expect(ev).toContainEqual(expect.objectContaining({ type: 'drop', from: p.id }))
    expect(L.holder).toBeNull()
    expect(Math.hypot(L.spotX - CX, L.spotY - CY)).toBeLessThan(L.radius)
  })

  it('掉下舞台期間不累積分數', () => {
    const L = new StageStarLogic(ids(2), seededRandom(6))
    park(L)
    const p = L.players[0]
    L.holder = p.id
    p.onStage = false
    p.respawnLeft = 5
    run(L, 1)
    expect(p.score).toBe(0)
  })

  it('休息時大家停住；下一幕重新排位、聚光燈重新隨機', () => {
    const L = new StageStarLogic(ids(4), seededRandom(7))
    L.holder = L.players[0].id
    run(L, ACT_SEC + 0.5, 0.05)
    expect(L.phase).toBe('break')
    const x = L.players[1].body.x
    L.setHolding(L.players[1].id, true)
    run(L, 1, 0.05)
    expect(L.players[1].body.x).toBe(x)
    run(L, BREAK_SEC, 0.05)
    expect(L.phase).toBe('act')
    expect(L.act).toBe(2)
    expect(L.holder).toBeNull()
  })

  it('前兩幕沒有魔王；第三幕分數最低者變魔王，體型 2 倍', () => {
    const L = new StageStarLogic(ids(4), seededRandom(8))
    L.players.forEach((p, i) => (p.score = [5, 3, 1, 4][i]))
    run(L, ACT_SEC * 2 + BREAK_SEC * 2 - 0.5, 0.05)
    expect(L.boss).toBeNull()
    const ev = run(L, 1, 0.05)
    expect(L.act).toBe(3)
    expect(L.boss).toBe('p3')
    expect(ev).toContainEqual({ type: 'boss', playerId: 'p3', prev: null })
    expect(L.getPlayer('p3')!.body.r).toBe(PLAYER_R * BOSS_SCALE)
  })

  it('魔王一直當到別人分數比他更低才換人，換人時舊魔王恢復原尺寸', () => {
    const L = new StageStarLogic(ids(3), seededRandom(9))
    L.players.forEach((p, i) => (p.score = [5, 2, 4][i]))
    run(L, ACT_SEC * 2 + BREAK_SEC * 2 + 0.1, 0.05)
    expect(L.boss).toBe('p2')
    park(L)
    L.holder = 'p2'
    // 魔王拿到聚光燈追上第三名（同分仍是魔王）
    L.getPlayer('p2')!.score = 4
    run(L, 0.05, 0.05)
    expect(L.boss).toBe('p2')
    L.holder = null
    L.getPlayer('p2')!.score = 4.5
    const ev = run(L, 0.05, 0.05)
    expect(L.boss).toBe('p3')
    expect(ev).toContainEqual({ type: 'boss', playerId: 'p3', prev: 'p2' })
    expect(L.getPlayer('p2')!.body.r).toBe(PLAYER_R)
  })

  it('魔王撞人擊飛 2 倍、被撞擊飛減半', () => {
    const bump = (bossId: string | null) => {
      const L = new StageStarLogic(ids(2), seededRandom(10))
      const [a, b] = L.players
      L.boss = bossId
      a.body.r = PLAYER_R * (bossId === a.id ? BOSS_SCALE : 1)
      b.body.r = PLAYER_R * (bossId === b.id ? BOSS_SCALE : 1)
      a.body.x = CX - a.body.r - 1
      b.body.x = CX + b.body.r - 1
      a.body.y = b.body.y = CY
      a.body.vx = 300
      b.body.vx = 0
      L.step(1 / 120)
      return { a: Math.abs(a.body.vx), b: Math.abs(b.body.vx) }
    }
    const normal = bump(null)
    const bossAttacks = bump('p1')
    const bossDefends = bump('p2')
    expect(bossAttacks.b / normal.b).toBeGreaterThan(1.8)
    expect(bossDefends.b / normal.b).toBeLessThan(0.6)
  })

  it('2～8 人都能開局，人越多舞台越大且開場都站在舞台上', () => {
    let prev = 0
    for (let n = 2; n <= 8; n++) {
      const L = new StageStarLogic(ids(n), seededRandom(n))
      expect(L.radius).toBeGreaterThanOrEqual(prev)
      prev = L.radius
      for (const p of L.players) expect(Math.hypot(p.body.x - CX, p.body.y - CY)).toBeLessThan(L.radius - PLAYER_R)
    }
  })

  it('8 人亂衝整局不會產生 NaN，分數總和不超過幕的總秒數', () => {
    const rnd = seededRandom(11)
    const L = new StageStarLogic(ids(8), seededRandom(12))
    for (let t = 0; t < TOTAL_SEC + 1; t += 1 / 30) {
      for (const p of L.players) if (rnd() < 0.05) L.setHolding(p.id, rnd() < 0.6)
      L.step(1 / 30)
    }
    const total = L.players.reduce((s, p) => s + p.score, 0)
    expect(total).toBeLessThanOrEqual(ACT_SEC * 3 + 0.1)
    for (const p of L.players) {
      expect(Number.isFinite(p.body.x) && Number.isFinite(p.body.y)).toBe(true)
    }
    expect(L.players.some((p) => p.falls > 0)).toBe(true)
  })
})
