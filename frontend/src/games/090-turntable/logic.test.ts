import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  BASE_ANGLES,
  CARRY_MAX,
  CX,
  CY,
  DISC_R,
  DROP_LOCK,
  PLAYER_R,
  TurntableLogic,
  angleDiff,
  omegaAt,
  rotateAround,
} from './logic'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`)
const dist = (x: number, y: number) => Math.hypot(x - CX, y - CY)

function run(logic: TurntableLogic, seconds: number, from = 0, dt = 1 / 60) {
  let now = from
  for (let t = 0; t < seconds; t += dt) {
    now += dt
    logic.step(dt, now)
  }
  return now
}

describe('090-turntable 基本', () => {
  it('2～8 人分成兩隊，所有人都在盤上，寶物數量正確', () => {
    for (let n = 2; n <= 8; n++) {
      const logic = new TurntableLogic(ids(n), 60, seededRandom(n))
      expect(logic.teams).toHaveLength(2)
      const sizes = logic.teams.map((t) => t.members.length)
      expect(Math.abs(sizes[0] - sizes[1])).toBeLessThanOrEqual(1)
      for (const r of logic.runners.values()) expect(dist(r.body.x, r.body.y)).toBeLessThan(DISC_R)
      expect(logic.items).toHaveLength(3 + n)
      for (const it of logic.items) expect(dist(it.x, it.y)).toBeLessThan(DISC_R - 50)
    }
  })

  it('角速度會變化而且會反轉方向', () => {
    const vals = Array.from({ length: 61 }, (_, t) => omegaAt(t, 0))
    expect(Math.max(...vals)).toBeGreaterThan(0.4)
    expect(Math.min(...vals)).toBeLessThan(0)
  })

  it('angleDiff 與 rotateAround', () => {
    expect(angleDiff(0.1, Math.PI * 2 - 0.1)).toBeCloseTo(0.2)
    expect(angleDiff(Math.PI, -Math.PI)).toBeCloseTo(0)
    const p = { x: CX + 100, y: CY }
    rotateAround(p, Math.PI / 2)
    expect(p.x).toBeCloseTo(CX)
    expect(p.y).toBeCloseTo(CY + 100)
  })
})

describe('090-turntable 圓盤旋轉', () => {
  it('不動的玩家與寶物會被盤子帶著轉，距離盤心不變', () => {
    const logic = new TurntableLogic(ids(2), 60, seededRandom(3))
    const r = [...logic.runners.values()][0]
    const it = logic.items[0]
    const r0 = { x: r.body.x, y: r.body.y }
    const d0 = dist(r.body.x, r.body.y)
    const di = dist(it.x, it.y)
    run(logic, 1, 5)
    expect(Math.hypot(r.body.x - r0.x, r.body.y - r0.y)).toBeGreaterThan(30)
    expect(dist(r.body.x, r.body.y)).toBeCloseTo(d0, 0)
    if (logic.items.includes(it)) expect(dist(it.x, it.y)).toBeCloseTo(di, 3)
    expect(logic.angle).not.toBe(0)
  })

  it('搖桿可以移動，而且不會掉出盤子', () => {
    const logic = new TurntableLogic(ids(2), 60, seededRandom(3))
    const [id] = ids(2)
    logic.setStick(id, 0, 1)
    run(logic, 5)
    const r = logic.runners.get(id)!
    expect(dist(r.body.x, r.body.y)).toBeLessThanOrEqual(DISC_R - PLAYER_R + 0.01)
  })
})

describe('090-turntable 撿寶物與送回', () => {
  it('碰到寶物撿起，最多拿 3 個', () => {
    const logic = new TurntableLogic(ids(2), 60, seededRandom(5))
    const r = logic.runners.get('p1')!
    logic.items = []
    for (let k = 0; k < 5; k++) {
      const it = logic.spawnItem(0)
      it.x = r.body.x
      it.y = r.body.y
    }
    const ev = logic.step(1 / 60, 1)
    expect(r.carry).toHaveLength(CARRY_MAX)
    expect(ev.picks.filter((p) => p.playerId === 'p1')).toHaveLength(CARRY_MAX)
  })

  it('拿著寶物到自己隊基地才算分；到對方基地不算', () => {
    const logic = new TurntableLogic(ids(2), 60, seededRandom(5))
    const r = logic.runners.get('p1')!
    const other = BASE_ANGLES[1 - r.team]
    const mine = BASE_ANGLES[r.team]
    logic.items = []
    const it = logic.spawnItem(0)
    r.carry.push(...logic.items.splice(0))
    // 對方基地
    r.body.x = CX + Math.cos(other) * (DISC_R - PLAYER_R)
    r.body.y = CY + Math.sin(other) * (DISC_R - PLAYER_R)
    logic.step(1 / 600, 1)
    expect(r.delivered).toBe(0)
    expect(r.carry).toHaveLength(1)
    // 自己基地
    r.body.x = CX + Math.cos(mine) * (DISC_R - PLAYER_R)
    r.body.y = CY + Math.sin(mine) * (DISC_R - PLAYER_R)
    const ev = logic.step(1 / 600, 1.01)
    expect(ev.delivers).toHaveLength(1)
    expect(r.delivered).toBe(it.value)
    expect(logic.teamScore[r.team]).toBe(it.value)
    expect(r.carry).toHaveLength(0)
  })

  it('手上的 + 場上的寶物總數維持固定', () => {
    const logic = new TurntableLogic(ids(4), 60, seededRandom(8))
    const r = logic.runners.get('p1')!
    const it = logic.items[0]
    r.body.x = it.x
    r.body.y = it.y
    logic.step(1 / 60, 1)
    const carried = [...logic.runners.values()].reduce((s, x) => s + x.carry.length, 0)
    expect(logic.items.length + carried).toBe(logic.itemTarget())
  })
})

describe('090-turntable 碰撞掉寶', () => {
  function setupCrash() {
    const logic = new TurntableLogic(ids(2), 60, seededRandom(9))
    const a = logic.runners.get('p1')!
    const b = logic.runners.get('p2')!
    logic.items = []
    logic.spawnItem(0)
    a.carry.push(...logic.items.splice(0))
    a.body.x = CX - 40
    a.body.y = CY
    b.body.x = CX + 28
    b.body.y = CY
    a.body.vx = 400
    b.body.vx = -400
    return { logic, a, b }
  }

  it('高速撞到人，手上的寶物掉出來，原主人短時間撿不回', () => {
    const { logic, a } = setupCrash()
    const ev = logic.step(1 / 60, 2)
    expect(ev.drops.map((d) => d.playerId)).toEqual(['p1'])
    expect(a.carry).toHaveLength(0)
    const dropped = logic.items.find((it) => it.lockOwner === 'p1')!
    expect(dropped).toBeTruthy()
    expect(dropped.lockUntil).toBeCloseTo(2 + DROP_LOCK)
    // 原主人站在寶物上也撿不起來
    a.body.x = dropped.x
    a.body.y = dropped.y
    a.body.vx = a.body.vy = 0
    logic.step(1 / 600, 2.1)
    expect(a.carry).toHaveLength(0)
  })

  it('輕輕碰到不會掉寶物', () => {
    const { logic, a, b } = setupCrash()
    a.body.vx = 30
    b.body.vx = -30
    const ev = logic.step(1 / 60, 2)
    expect(ev.drops).toHaveLength(0)
    expect(a.carry).toHaveLength(1)
  })

  it('斷線時搖桿歸零', () => {
    const logic = new TurntableLogic(ids(2), 60, seededRandom(9))
    logic.setStick('p1', 1, 0)
    logic.onDisconnected('p1')
    expect(logic.stick.get('p1')).toEqual({ x: 0, y: 0 })
  })
})

describe('090-turntable 計分', () => {
  it('個人分數 = 自己送回的分數，人少的隊伍有補正', () => {
    const logic = new TurntableLogic(ids(5), 60, seededRandom(11))
    const big = logic.teams.findIndex((t) => t.members.length === 3)
    const small = 1 - big
    const bigIds = logic.teams[big].members
    const smallIds = logic.teams[small].members
    for (const id of [...bigIds, ...smallIds]) logic.runners.get(id)!.delivered = 2
    const s = logic.scores()
    expect(Object.keys(s).sort()).toEqual(ids(5).sort())
    const bigTotal = bigIds.reduce((a, id) => a + s[id], 0)
    const smallTotal = smallIds.reduce((a, id) => a + s[id], 0)
    expect(bigTotal).toBeCloseTo(smallTotal) // 每人表現相同 → 隊伍總分相同
    expect(s[smallIds[0]]).toBeCloseTo(3)
    const tm = logic.teamMap()
    expect(tm[bigIds[0]]).toBe(logic.teams[big].id)
    expect(logic.details()[smallIds[0]]).toContain('補正')
  })

  it('人數相同不補正；時間到才結束', () => {
    const logic = new TurntableLogic(ids(4), 60, seededRandom(11))
    logic.runners.get('p1')!.delivered = 4
    expect(logic.scores().p1).toBe(4)
    expect(logic.isOver(59.99)).toBe(false)
    expect(logic.isOver(60)).toBe(true)
  })
})
