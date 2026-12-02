import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  CX,
  CY,
  DASH_COOLDOWN,
  DASH_SPEED,
  IcePushLogic,
  KO_BONUS,
  MIN_R,
  PLAYER_R,
  SHRINK_DELAY,
  SPAWN_R,
  START_R,
  SURVIVOR_BONUS,
} from './logic'

const mk = (ids = ['a', 'b'], dur = 60) => new IcePushLogic(ids, dur, seededRandom('t-059'))

function run(g: IcePushLogic, from: number, secs: number, dt = 0.05) {
  const hits = []
  const falls = []
  let t = from
  const steps = Math.round(secs / dt)
  for (let i = 0; i < steps; i++) {
    t += dt
    const r = g.step(dt, t)
    hits.push(...r.hits)
    falls.push(...r.falls)
    if (r.ended) break
  }
  return { hits, falls, t }
}

describe('059 冰原推推樂', () => {
  it('2～8 人開局均勻出生在圓環上，互不重疊且在冰台內', () => {
    for (const n of [2, 4, 8]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const g = mk(ids)
      const list = ids.map((id) => g.players.get(id)!)
      for (const p of list) {
        expect(Math.hypot(p.x - CX, p.y - CY)).toBeCloseTo(SPAWN_R, 1)
        expect(p.alive).toBe(true)
      }
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          expect(Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y)).toBeGreaterThan(PLAYER_R * 2)
        }
      }
    }
  })

  it('搖桿推動且 y 往上為正對應畫面往上；放開搖桿後冰面滑行帶慣性', () => {
    const g = mk(['a', 'b'])
    const a = g.players.get('a')!
    a.x = CX
    a.y = CY
    g.players.get('b')!.x = CX - 200
    g.players.get('b')!.y = CY

    g.setStick('a', 0, 1) // 搖桿往上
    run(g, 0, 0.4, 0.05)
    expect(a.y).toBeLessThan(CY - 30)
    expect(a.vy).toBeLessThan(-100)

    const yAfterPush = a.y
    g.setStick('a', 0, 0) // 放開搖桿，應靠慣性繼續往上滑行
    run(g, 0.4, 0.3, 0.05)
    expect(a.y).toBeLessThan(yAfterPush - 25)
  })

  it('衝撞朝移動方向爆發加速，冷卻 2.5 秒內無法再用，冷卻後可再次衝撞', () => {
    const g = mk(['a', 'b'])
    const a = g.players.get('a')!
    a.x = CX - 200
    a.y = CY
    g.players.get('b')!.x = CX
    g.players.get('b')!.y = CY - 220

    g.setStick('a', 1, 0)
    expect(g.dash('a')).toBe(true)
    expect(a.vx).toBeGreaterThanOrEqual(DASH_SPEED - 1)
    expect(a.dashCd).toBeCloseTo(DASH_COOLDOWN, 2)

    // 冷卻中無法再次衝撞
    expect(g.dash('a')).toBe(false)

    // 推進 0.1 秒驗證高速移動後，將速度歸零並放回中心以測試冷卻倒數
    g.setStick('a', 0, 0)
    run(g, 0, 0.1, 0.05)
    expect(a.x).toBeGreaterThan(CX - 130)
    a.x = CX
    a.y = CY
    a.vx = 0
    a.vy = 0

    // 總共推進到 2.0 秒仍在冷卻中
    run(g, 0.1, 1.9, 0.05)
    expect(g.dash('a')).toBe(false)

    // 再推進 0.6 秒（累計 2.6 秒 > 2.5 秒）即可再次衝撞
    run(g, 2.0, 0.6, 0.05)
    expect(g.dash('a')).toBe(true)
  })

  it('高彈性互撞與衝撞把對手撞落水：記錄擊落加分與提早結束', () => {
    const g = mk(['a', 'b'], 60)
    const a = g.players.get('a')!
    const b = g.players.get('b')!
    // b 在冰台右邊緣附近，a 在左側對準 b 衝撞
    a.x = CX + START_R - 170
    a.y = CY
    b.x = CX + START_R - 70
    b.y = CY

    g.setStick('a', 1, 0)
    expect(g.dash('a')).toBe(true)

    const r = run(g, 0, 2.0, 0.02)
    expect(r.hits.length).toBeGreaterThan(0)
    expect(r.hits[0].dashed).toBe(true)
    expect(r.falls.length).toBe(1)
    expect(r.falls[0].playerId).toBe('b')
    expect(r.falls[0].killerId).toBe('a')

    // 2 人局剩 1 人立即結束
    expect(g.ended).toBe(true)
    expect(g.isOver(r.t)).toBe(true)
    expect(a.alive).toBe(true)
    expect(b.alive).toBe(false)
    expect(a.knockouts).toBe(1)

    // 淘汰後無法再衝撞
    expect(g.dash('b')).toBe(false)

    const sc = g.scores()
    expect(sc.a).toBe(60 + SURVIVOR_BONUS + KO_BONUS)
    expect(sc.b).toBeCloseTo(b.eliminatedAt!, 1)
    expect(sc.a).toBeGreaterThan(sc.b)
    expect(g.details().a).toContain('🏆 存活')
    expect(g.details().a).toContain('💥×1')
    expect(g.details().b).toContain('秒')
  })

  it('冰台半徑在暖身後隨時間縮小至 MIN_R，靜止在邊緣的玩家會被縮小冰台淘汰', () => {
    const g = mk(['a', 'b'], 30)
    expect(g.radiusAt(0)).toBe(START_R)
    expect(g.radiusAt(SHRINK_DELAY)).toBe(START_R)
    expect(g.radiusAt(30)).toBe(MIN_R)
    expect(g.radiusAt(17)).toBeLessThan(START_R)
    expect(g.radiusAt(17)).toBeGreaterThan(MIN_R)

    const a = g.players.get('a')!
    const b = g.players.get('b')!
    a.x = CX
    a.y = CY
    // b 放在離中心 300px 處，等冰台縮小到 < 300 時會落水
    b.x = CX + 300
    b.y = CY

    const r = run(g, 0, 25, 0.1)
    expect(b.alive).toBe(false)
    expect(a.alive).toBe(true)
    expect(r.falls.length).toBe(1)
    expect(r.falls[0].killerId).toBeNull() // 自己沒動被縮冰淘汰，不算任何人撞落
    expect(g.ended).toBe(true)
    expect(g.scores().a).toBe(30 + SURVIVOR_BONUS)
  })

  it('時間到多人同時存活：並列最高分 duration + 10', () => {
    const g = mk(['a', 'b', 'c'], 20)
    // 三人都待在中心附近不互撞不落水
    g.players.get('a')!.x = CX - 50
    g.players.get('a')!.y = CY
    g.players.get('b')!.x = CX + 50
    g.players.get('b')!.y = CY
    g.players.get('c')!.x = CX
    g.players.get('c')!.y = CY - 60

    run(g, 0, 20.1, 0.1)
    expect(g.isOver(20)).toBe(true)
    expect(g.aliveCount()).toBe(3)
    expect(g.scores()).toEqual({
      a: 20 + SURVIVOR_BONUS,
      b: 20 + SURVIVOR_BONUS,
      c: 20 + SURVIVOR_BONUS,
    })
  })

  it('兩人同幀落水（0 人存活）：立即結束且同分', () => {
    const g = mk(['a', 'b'], 60)
    g.players.get('a')!.x = CX + START_R + 5
    g.players.get('a')!.y = CY
    g.players.get('b')!.x = CX - START_R - 5
    g.players.get('b')!.y = CY

    const r = g.step(0.05, 3.24)
    expect(r.falls.length).toBe(2)
    expect(r.ended).toBe(true)
    expect(g.aliveCount()).toBe(0)
    expect(g.scores()).toEqual({ a: 3.2, b: 3.2 })
  })

  it('斷線歸零搖桿輸入，非數字或不存在的玩家輸入安全忽略', () => {
    const g = mk(['a', 'b'])
    const a = g.players.get('a')!
    a.x = CX
    a.y = CY
    g.players.get('b')!.x = CX - 200
    g.players.get('b')!.y = CY

    g.setStick('a', 1, 0)
    g.clearInput('a')
    expect(g.stick.get('a')).toEqual({ x: 0, y: 0 })

    g.setStick('a', NaN, NaN)
    g.setStick('ghost', 1, 1)
    expect(g.dash('ghost')).toBe(false)

    g.step(0.05, 0.05)
    expect(a.x).toBe(CX)
    expect(a.y).toBe(CY)
  })
})
