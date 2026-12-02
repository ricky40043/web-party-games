import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  CoinCorralLogic,
  FIELD,
  FIELD_MIN_COINS,
  PENS,
  PUSHER_R,
  SPAWN_INTERVAL,
  START_COINS,
  inRect,
  pushOutOfRect,
} from './logic'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`)

function run(logic: CoinCorralLogic, seconds: number, from = 0, dt = 1 / 60) {
  let now = from
  for (let t = 0; t < seconds; t += dt) {
    now += dt
    logic.step(dt, now)
  }
  return now
}

describe('091-coin-corral 基本', () => {
  it('2～8 人分兩隊，推板在場內，金幣不在圍欄裡', () => {
    for (let n = 2; n <= 8; n++) {
      const logic = new CoinCorralLogic(ids(n), 60, seededRandom(n))
      expect(logic.teams).toHaveLength(2)
      expect(logic.pushers.size).toBe(n)
      for (const p of logic.pushers.values()) {
        expect(p.body.x).toBeGreaterThan(FIELD.left + PUSHER_R)
        expect(p.body.x).toBeLessThan(FIELD.right - PUSHER_R)
      }
      expect(logic.coins).toHaveLength(START_COINS)
      for (const c of logic.coins) for (const pen of PENS) expect(inRect(c.body.x, c.body.y, pen.inner)).toBe(false)
    }
  })

  it('紅隊圍欄在左、藍隊在右，各兩道欄', () => {
    expect(PENS[0].inner.x).toBe(FIELD.left)
    expect(PENS[1].inner.x + PENS[1].inner.w).toBe(FIELD.right)
    expect(PENS[0].fences).toHaveLength(2)
  })

  it('pushOutOfRect 把圓推出矩形並反彈', () => {
    const b = { x: 50, y: 95, vx: 0, vy: 100, r: 10 }
    expect(pushOutOfRect(b, { x: 0, y: 100, w: 100, h: 20 })).toBe(true)
    expect(b.y).toBeCloseTo(90)
    expect(b.vy).toBeLessThan(0)
  })
})

describe('091-coin-corral 移動', () => {
  it('傾斜（含替代搖桿的同格式輸入）會移動推板，且不出界', () => {
    const logic = new CoinCorralLogic(ids(2), 60, seededRandom(1))
    const p = logic.pushers.get('p1')!
    const y0 = p.body.y
    logic.setTilt('p1', 0, 1) // 往前傾 = 畫面往上
    run(logic, 0.4)
    expect(p.body.y).toBeLessThan(y0 - 30)
    run(logic, 5, 0.4)
    expect(p.body.y).toBeGreaterThanOrEqual(FIELD.top + PUSHER_R - 0.01)
  })

  it('斷線時傾斜歸零', () => {
    const logic = new CoinCorralLogic(ids(2), 60, seededRandom(1))
    logic.setTilt('p1', 1, 1)
    logic.onDisconnected('p1')
    expect(logic.stick.get('p1')).toEqual({ x: 0, y: 0 })
  })

  it('推板碰到金幣會把它推走並記下最後碰的人', () => {
    const logic = new CoinCorralLogic(ids(2), 60, seededRandom(2))
    const p = logic.pushers.get('p1')!
    logic.coins = []
    const c = logic.addCoin(p.body.x + PUSHER_R + 20, p.body.y, 0, 0, 0)
    logic.setTilt('p1', 1, 0)
    run(logic, 0.3)
    expect(c.body.vx).toBeGreaterThan(0)
    expect(c.lastToucher).toBe('p1')
    expect(c.lastByTeam[p.team]).toBe('p1')
  })
})

describe('091-coin-corral 進欄與計分', () => {
  function teamIds(logic: CoinCorralLogic, ti: number) {
    return logic.teams[ti].members
  }

  it('金幣進欄就鎖定，記給該隊最後碰到的隊員', () => {
    const logic = new CoinCorralLogic(ids(4), 60, seededRandom(3))
    const [a, b] = teamIds(logic, 0)
    const [x] = teamIds(logic, 1)
    logic.coins = []
    const pen = PENS[0]
    const c = logic.addCoin(pen.inner.x + pen.inner.w - 5, pen.inner.y + 100, 0, 0, 0)
    c.value = 1
    logic.touch(c, logic.pushers.get(a)!)
    logic.touch(c, logic.pushers.get(b)!)
    logic.touch(c, logic.pushers.get(x)!) // 對手最後碰到也不影響紅隊的功勞
    const ev = logic.step(1 / 600, 1)
    expect(ev.locks).toHaveLength(1)
    expect(ev.locks[0].team).toBe(0)
    expect(ev.locks[0].creditTo).toBe(b)
    expect(logic.coins).toHaveLength(0)
    expect(logic.pushers.get(b)!.credited).toBe(1)
    expect(logic.pushers.get(a)!.credited).toBe(0)
    expect(logic.rawTeamScores()).toEqual([1, 0])
    const s = logic.scores()
    expect(s[b]).toBe(1)
    expect(s[x]).toBe(0)
  })

  it('對手的金幣被推進我方圍欄也算我隊；沒人碰過的由全隊平分', () => {
    const logic = new CoinCorralLogic(ids(4), 60, seededRandom(3))
    const [a, b] = teamIds(logic, 1)
    logic.coins = []
    const pen = PENS[1]
    const c = logic.addCoin(pen.inner.x + 5, pen.inner.y + 100, 0, 0, 0)
    c.value = 2
    logic.step(1 / 600, 1)
    expect(logic.rawTeamScores()).toEqual([0, 2])
    const s = logic.scores()
    expect(s[a]).toBe(1)
    expect(s[b]).toBe(1)
  })

  it('人少的隊伍套用補正：每人表現相同時隊伍總分相同', () => {
    const logic = new CoinCorralLogic(ids(5), 60, seededRandom(5))
    for (const p of logic.pushers.values()) p.credited = 2
    const s = logic.scores()
    const totals = logic.teams.map((t) => t.members.reduce((acc, id) => acc + s[id], 0))
    expect(totals[0]).toBeCloseTo(totals[1])
    const small = logic.teams.find((t) => t.members.length === 2)!
    expect(s[small.members[0]]).toBeCloseTo(3)
    expect(logic.details()[small.members[0]]).toContain('補正')
    expect(Object.keys(s).sort()).toEqual(ids(5).sort())
  })

  it('場上金幣少於下限時中央會補金幣', () => {
    const logic = new CoinCorralLogic(ids(2), 60, seededRandom(6))
    logic.coins = []
    const ev = logic.step(1 / 60, SPAWN_INTERVAL + 0.01)
    expect(ev.spawned).toHaveLength(1)
    expect(logic.coins.length).toBeLessThanOrEqual(FIELD_MIN_COINS)
  })

  it('金幣不會被推出場外或穿過圍欄側邊', () => {
    const logic = new CoinCorralLogic(ids(8), 60, seededRandom(7))
    const rnd = seededRandom(70)
    let now = 0
    for (let k = 0; k < 40; k++) {
      for (const id of ids(8)) logic.setTilt(id, rnd() * 2 - 1, rnd() * 2 - 1)
      now = run(logic, 0.5, now)
    }
    for (const c of logic.coins) {
      expect(c.body.x).toBeGreaterThanOrEqual(FIELD.left + c.body.r - 0.5)
      expect(c.body.x).toBeLessThanOrEqual(FIELD.right - c.body.r + 0.5)
      expect(c.body.y).toBeGreaterThanOrEqual(FIELD.top + c.body.r - 0.5)
      expect(c.body.y).toBeLessThanOrEqual(FIELD.bottom - c.body.r + 0.5)
    }
    const raw = logic.rawTeamScores()
    const s = logic.scores()
    // 隊伍總分（伺服器相加）= 圈到的金幣 × 補正
    logic.teams.forEach((t, i) => {
      const sum = t.members.reduce((acc, id) => acc + s[id], 0)
      const h = Math.max(...logic.teams.map((x) => x.members.length)) / t.members.length
      expect(sum).toBeCloseTo(raw[i] * h)
    })
  })

  it('時間到才結束', () => {
    const logic = new CoinCorralLogic(ids(3), 60, seededRandom(1))
    expect(logic.isOver(59.9)).toBe(false)
    expect(logic.isOver(60)).toBe(true)
  })
})
