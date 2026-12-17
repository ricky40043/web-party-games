import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  ACT_SEC,
  BOMB_FUSE,
  GROW_SEC,
  ITEM_FIRST_SEC,
  ITEM_LIFE,
  FLING_MAX_SEC,
  MAX_SPEED,
  QUAKE_SEC,
  SHRINK_SEC,
  BOSS_SCALE,
  BREAK_SEC,
  CX,
  CY,
  PLAYER_R,
  SPOT_R,
  ITEM_R,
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

  it('角色一直自轉；按住前進時停止自轉、朝面向方向直線移動，放開後繼續轉', () => {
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
    run(L, 0.5)
    expect(p.facing).toBe(0)
    expect(p.body.x).toBeGreaterThan(CX + 50)
    expect(p.body.y).toBeCloseTo(CY, 5)
    L.setHolding(p.id, false)
    L.step(0.1)
    expect(Math.abs(p.facing)).toBeCloseTo(SPIN_SPEED * 0.1, 5)
  })

  it('按下立刻全速起步，方向補償成按下那一刻看到的方向；剛被撞時不能靠狂按抵消擊退', () => {
    const L = new StageStarLogic(ids(2), seededRandom(2), undefined, false)
    park(L)
    run(L, 1)
    const p = L.players[0]
    const seen = p.facing
    run(L, 0.3)
    L.setHolding(p.id, true, 0.3)
    expect(Math.cos(p.facing - seen)).toBeCloseTo(1, 3)
    expect(Math.hypot(p.body.vx, p.body.vy)).toBeCloseTo(MAX_SPEED, 5)
    // 放開後只轉了 0.1 秒，最多退回 0.1 秒
    L.setHolding(p.id, false)
    const f = p.facing
    run(L, 0.1)
    L.setHolding(p.id, true, 0.5)
    expect(Math.cos(p.facing - f)).toBeCloseTo(1, 3)
    L.setHolding(p.id, false)
    p.body.vx = 200
    p.body.vy = 0
    p.lastHitAt = L.now
    L.setHolding(p.id, true)
    expect(p.body.vx).toBe(200)
  })

  it('出局時還按著，回場就直接往中央走', () => {
    const L = new StageStarLogic(ids(2), seededRandom(6), undefined, false)
    park(L)
    const p = L.players[0]
    L.setHolding(p.id, true)
    p.body.x = CX + L.radius + 1
    p.body.y = CY
    L.step(1 / 60)
    expect(p.onStage).toBe(false)
    run(L, RESPAWN_SEC + 0.5)
    expect(p.onStage).toBe(true)
    expect(p.body.x).toBeLessThan(CX + L.radius - PLAYER_R - 30)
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

  it('放大角色、聚光燈、四種道具的圈，圈邊接觸即生效', () => {
    expect(PLAYER_R).toBeGreaterThan(34)
    expect(SPOT_R).toBeGreaterThan(62)
    expect(ITEM_R).toBeGreaterThan(30)
    const L = new StageStarLogic(ids(2), seededRandom(31), undefined, false)
    park(L)
    const [a, b] = L.players
    L.spotX = CX
    L.spotY = CY
    a.body.x = CX + SPOT_R + PLAYER_R + 1
    a.body.y = CY
    expect(L.step(0.05).some(e => e.type === 'grab')).toBe(false)
    a.body.x -= 2
    expect(L.step(0.05)).toContainEqual({ type: 'grab', playerId: a.id })
    b.body.x = a.body.x + PLAYER_R * 2 - 1
    b.body.y = CY
    expect(L.step(0.05)).toContainEqual({ type: 'steal', playerId: b.id, from: a.id })
    for (const kind of ['bomb', 'megaphone', 'grow', 'shrink'] as const) {
      const M = new StageStarLogic(ids(2), seededRandom(32))
      park(M)
      const p = M.players[0]
      M.items = [{ id: 99, kind, x: CX, y: CY, bornAt: 0 }]
      p.body.x = CX + ITEM_R + PLAYER_R + 1
      p.body.y = CY
      expect(M.step(0.05).some(e => e.type === 'item-pick')).toBe(false)
      p.body.x -= 2
      expect(M.step(0.05)).toContainEqual({ type: 'item-pick', playerId: p.id, kind, itemId: 99 })
    }
  })

  it('不同局的聚光燈起始位置不同（隨機）', () => {
    const spots = new Set([1, 2, 3, 4, 5].map((s) => {
      const L = new StageStarLogic(ids(4), seededRandom(s))
      return `${Math.round(L.spotX)},${Math.round(L.spotY)}`
    }))
    expect(spots.size).toBeGreaterThan(3)
  })

  it('任何新接觸立即搶燈，不必撞落，持續接觸不反覆交換，其他玩家可立即搶走', () => {
    const L = new StageStarLogic(ids(3), seededRandom(4), undefined, false)
    park(L)
    const [a, b, c] = L.players
    L.holder = a.id
    a.body.x = CX
    a.body.y = CY
    b.body.x = CX + PLAYER_R * 2 - 1
    b.body.y = CY
    const first = L.step(0.05)
    expect(first).toContainEqual({ type: 'steal', playerId: b.id, from: a.id })
    expect(a.onStage && b.onStage).toBe(true)
    expect(L.holder).toBe(b.id)
    expect(a.score).toBe(0)
    expect(b.score).toBeGreaterThan(0)
    for (let i = 0; i < 20; i++) {
      a.body.x = CX
      b.body.x = CX + PLAYER_R * 2 - 1
      expect(L.step(0.05).filter(e => e.type === 'steal')).toHaveLength(0)
    }
    c.body.x = b.body.x + PLAYER_R * 2 - 1
    c.body.y = CY
    expect(L.step(0.05)).toContainEqual({ type: 'steal', playerId: c.id, from: b.id })
    expect(L.holder).toBe(c.id)
  })

  it('撞開後很快又碰上並貼住時，冷卻一過就搶得回來；原本就貼著的人拿到燈也會被搶', () => {
    const L = new StageStarLogic(ids(3), seededRandom(4), undefined, false)
    park(L)
    const [a, b] = L.players
    const put = (gap: number) => {
      a.body.x = CX
      b.body.x = CX + PLAYER_R * 2 + gap
      a.body.y = b.body.y = CY
      a.body.vx = a.body.vy = b.body.vx = b.body.vy = 0
    }
    L.holder = null
    L.spotX = CX
    L.spotY = CY - L.radius * 0.9
    put(-1)
    L.step(0.05)
    L.holder = a.id
    put(-1)
    expect(L.step(0.05)).toContainEqual({ type: 'steal', playerId: b.id, from: a.id })
    put(20)
    L.step(0.05)
    const got: StarEvent[] = []
    for (let i = 0; i < 12; i++) {
      put(-1)
      got.push(...L.step(0.05))
    }
    expect(got.filter((e) => e.type === 'steal')).toEqual([{ type: 'steal', playerId: a.id, from: b.id }])
  })

  it('復活保護中的玩家不觸發搶燈', () => {
    const L = new StageStarLogic(ids(2), seededRandom(4), undefined, false)
    const [a, b] = L.players
    L.holder = a.id
    a.body.x = CX
    a.body.y = b.body.y = CY
    b.body.x = CX + PLAYER_R * 2 - 1
    b.guardLeft = 0.8
    expect(L.step(0.05).filter(e => e.type === 'steal')).toHaveLength(0)
    expect(L.holder).toBe(a.id)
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

  it('舞台大小預設 1.2 倍，0.5～2 倍都能開局且 8 人不重疊、都在舞台上', () => {
    expect(new StageStarLogic(ids(4), seededRandom(1)).radius).toBeCloseTo((330 + 44) * 1.3 * 1.2, 5)
    for (const size of [0.5, 1, 2]) {
      for (const n of [2, 8]) {
        const L = new StageStarLogic(ids(n), seededRandom(n), undefined, true, size)
        expect(L.radius).toBeCloseTo((330 + (n - 2) * 22) * 1.3 * size, 5)
        L.players.forEach((p, i) => {
          expect(Math.hypot(p.body.x - L.spotX, p.body.y - L.spotY)).toBeGreaterThan(L.spotR + p.body.r)
          expect(Math.hypot(p.body.x - CX, p.body.y - CY)).toBeLessThan(L.radius - PLAYER_R)
          for (const q of L.players.slice(i + 1)) expect(Math.hypot(p.body.x - q.body.x, p.body.y - q.body.y)).toBeGreaterThan(PLAYER_R * 2)
        })
        run(L, TOTAL_SEC + 0.5, 0.05)
        expect(L.ended).toBe(true)
      }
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

  describe('道具', () => {
    it('每幕開演後定時出現在舞台上，沒人撿會消失，關掉道具就不出現', () => {
      const L = new StageStarLogic(ids(4), seededRandom(20))
      park(L)
      const ev = run(L, ITEM_FIRST_SEC + 0.1)
      const spawn = ev.find((e) => e.type === 'item-spawn')
      expect(spawn).toBeTruthy()
      expect(L.items).toHaveLength(1)
      const it = L.items[0]
      expect(Math.hypot(it.x - CX, it.y - CY)).toBeLessThan(L.radius)
      const later = run(L, ITEM_LIFE)
      expect(later).toContainEqual({ type: 'item-gone', itemId: it.id })
      const off = new StageStarLogic(ids(4), seededRandom(20), undefined, false)
      run(off, 20, 0.05)
      expect(off.items).toHaveLength(0)
    })

    it('走過去碰到就撿起並立刻發動', () => {
      const L = new StageStarLogic(ids(3), seededRandom(21))
      park(L)
      run(L, ITEM_FIRST_SEC + 0.1)
      const it = L.items[0]
      const p = L.players[0]
      p.body.x = it.x
      p.body.y = it.y
      const ev = L.step(1 / 60)
      expect(ev).toContainEqual({ type: 'item-pick', playerId: p.id, kind: it.kind, itemId: it.id })
      expect(L.items.find((i) => i.id === it.id)).toBeUndefined()
    })

    it('定時炸彈：10 秒後只有拿著的人出局，旁邊的人沒事；拿燈的人被炸掉時聚光燈落回舞台', () => {
      expect(BOMB_FUSE).toBe(10)
      const L = new StageStarLogic(ids(3), seededRandom(22), undefined, false)
      park(L)
      const [a, b] = L.players
      a.body.x = CX
      a.body.y = CY
      b.body.x = CX + 120
      b.body.y = CY
      L.holder = a.id
      L.applyItem(a, 'bomb')
      run(L, 5)
      // 再撿一顆不會重新倒數
      L.applyItem(a, 'bomb')
      run(L, 4.8)
      expect(a.onStage).toBe(true)
      const ev = run(L, 0.3)
      expect(ev).toContainEqual(expect.objectContaining({ type: 'bomb', playerId: a.id }))
      expect(ev).toContainEqual(expect.objectContaining({ type: 'fall', playerId: a.id, by: null, bombed: true }))
      expect(ev).toContainEqual(expect.objectContaining({ type: 'drop', from: a.id }))
      expect(a.onStage).toBe(false)
      expect(b.onStage).toBe(true)
      expect(b.body.vx).toBe(0)
      expect(run(L, RESPAWN_SEC + 0.1)).toContainEqual({ type: 'respawn', playerId: a.id })
    })

    it('定時炸彈：撞到別人就傳過去，倒數接著算，0.6 秒內不會馬上傳回來', () => {
      const L = new StageStarLogic(ids(3), seededRandom(28), undefined, false)
      const [a, b, c] = L.players
      c.body.x = CX
      c.body.y = CY + L.radius * 0.8
      L.applyItem(a, 'bomb')
      const ram = () => {
        a.body.x = CX - PLAYER_R + 1
        b.body.x = CX + PLAYER_R - 1
        a.body.y = b.body.y = CY
        a.body.vx = 300
        b.body.vx = 0
        return L.step(1 / 120)
      }
      run(L, 3)
      expect(ram()).toContainEqual({ type: 'bomb-pass', from: a.id, to: b.id })
      expect(a.bombLeft).toBe(0)
      expect(b.bombLeft).toBeCloseTo(BOMB_FUSE - 3, 1)
      run(L, 0.3)
      expect(ram().some((e) => e.type === 'bump')).toBe(true)
      expect(b.bombLeft).toBeGreaterThan(0)
      run(L, 0.5)
      expect(ram()).toContainEqual({ type: 'bomb-pass', from: b.id, to: a.id })
    })

    it('大聲公：全場其他人震動後全部飛出舞台（含魔王），持燈者被震飛時使用者接手聚光燈', () => {
      for (const size of [0.5, 1.2, 2]) {
        const L = new StageStarLogic(ids(4), seededRandom(23), undefined, false, size)
        const [a, b, c, d] = L.players
        a.body.x = CX - L.radius * 0.8
        a.body.y = CY
        b.body.x = CX + L.radius * 0.8
        b.body.y = CY
        c.body.x = CX - L.radius * 0.5
        c.body.y = CY + L.radius * 0.5
        d.body.x = CX
        d.body.y = CY - L.radius * 0.1
        L.boss = d.id
        L.holder = b.id
        const ev = L.applyItem(a, 'megaphone')
        expect(ev).toContainEqual(expect.objectContaining({ type: 'megaphone', hits: [b.id, c.id, d.id] }))
        // 震動期間在原地，按前進也沒用
        const x = d.body.x
        L.setHolding(d.id, true)
        run(L, QUAKE_SEC - 0.1)
        expect(d.body.x).toBe(x)
        const out = run(L, FLING_MAX_SEC + 0.3)
        for (const q of [b, c, d]) expect(out).toContainEqual(expect.objectContaining({ type: 'fall', playerId: q.id, by: a.id }))
        expect(a.onStage).toBe(true)
        expect(L.holder).toBe(a.id)
      }
    })

    it('變大：6 秒內體型 2 倍、撞人 2 倍、被撞減半，時間到恢復', () => {
      const L = new StageStarLogic(ids(2), seededRandom(24), undefined, false)
      park(L)
      const p = L.players[0]
      L.applyItem(p, 'grow')
      expect(p.body.r).toBe(PLAYER_R * 2)
      expect(L.attack(p.id)).toBe(2)
      expect(L.defense(p.id)).toBe(0.5)
      const ev = run(L, GROW_SEC + 0.1)
      expect(ev).toContainEqual({ type: 'effect-end', playerId: p.id, kind: 'grow' })
      expect(p.body.r).toBe(PLAYER_R)
      expect(L.attack(p.id)).toBe(1)
    })

    it('變小：只有撿到的人自己縮小一半、撞人力量減半，其他人不變', () => {
      const L = new StageStarLogic(ids(3), seededRandom(25), undefined, false)
      park(L)
      const [a, b, c] = L.players
      L.applyItem(a, 'shrink')
      expect(a.body.r).toBe(PLAYER_R / 2)
      expect(b.body.r).toBe(PLAYER_R)
      expect(c.body.r).toBe(PLAYER_R)
      expect(L.attack(a.id)).toBe(0.5)
      expect(L.attack(b.id)).toBe(1)
      run(L, SHRINK_SEC + 0.1)
      expect(a.body.r).toBe(PLAYER_R)
    })

    it('魔王吃到變小時仍是魔王，體型回到 1 倍、撞力 1 倍', () => {
      const L = new StageStarLogic(ids(2), seededRandom(26), undefined, false)
      park(L)
      L.boss = L.players[1].id
      L.applyItem(L.players[1], 'shrink')
      expect(L.scale(L.players[1].id)).toBe(1)
      expect(L.attack(L.players[1].id)).toBe(1)
    })

    it('下一幕開演會清掉舞台道具與身上效果', () => {
      const L = new StageStarLogic(ids(3), seededRandom(27))
      park(L)
      run(L, ITEM_FIRST_SEC + 0.1)
      L.applyItem(L.players[0], 'grow')
      run(L, ACT_SEC + BREAK_SEC - ITEM_FIRST_SEC, 0.05)
      expect(L.act).toBe(2)
      expect(L.items).toHaveLength(0)
      expect(L.players[0].growLeft).toBe(0)
      expect(L.players[0].body.r).toBe(PLAYER_R)
    })
  })
})
