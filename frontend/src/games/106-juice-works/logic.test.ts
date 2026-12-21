import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import { assignStations, choice, JuiceLogic, ORDER_GAP, ORDER_TIME, TEAM_BONUS } from './logic'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)
const mk = (n: number, seed = 's') => new JuiceLogic(ids(n), 90, seededRandom(seed))
/** 找負責某站的人 */
const who = (g: JuiceLogic, st: number) => g.ids.find((id) => g.stationsOf(id).includes(st as 0 | 1 | 2))!
/** 做完目前這張單（三站都按對） */
function serve(g: JuiceLogic, t: number) {
  const o = g.current(t)!
  for (let s = 0; s < 3; s++) g.press(who(g, s), o.need[s], t)
  return o
}

describe('106 果汁工廠', () => {
  it('斷線時補齊工站，保留半成品與貢獻，換班與重連後仍能出貨', () => {
    const g = mk(3)
    const o = g.current(0)!
    g.press('p0', o.need[0], 0)
    g.setConnected('p1', false)
    expect(g.stationsOf('p1')).toEqual([])
    g.press('p2', o.need[1], 1)
    g.press('p0', o.need[2], 2)
    expect(g.completed).toBe(1)
    expect(g.ops.get('p0')).toBe(2)
    g.setConnected('p0', false)
    g.tick(46)
    expect(g.stationsOf('p2')).toEqual([0, 1, 2])
    g.setConnected('p0', true)
    g.setConnected('p1', true)
    expect(g.stations).toEqual(assignStations(ids(3), 1))
  })

  it('分站：2 人一人兼兩站；3～8 人每站都有人，人數差 ≤1；換班後每人換站', () => {
    const two = assignStations(['a', 'b'], 0)
    expect(two.get('a')).toEqual([0, 2])
    expect(two.get('b')).toEqual([1])
    expect(assignStations(['a', 'b'], 1).get('b')).toEqual([0, 2])
    for (let n = 3; n <= 8; n++) {
      const m = assignStations(ids(n), 0)
      const count = [0, 1, 2].map((s) => [...m.values()].filter((x) => x.includes(s as 0)).length)
      expect(Math.min(...count)).toBeGreaterThanOrEqual(1)
      expect(Math.max(...count) - Math.min(...count)).toBeLessThanOrEqual(1)
      const m2 = assignStations(ids(n), 1)
      ids(n).forEach((id) => expect(m2.get(id)).not.toEqual(m.get(id)))
    }
  })

  it('三站依序做對才完成；個人只算完成單裡的正確操作', () => {
    const g = mk(3)
    const o = g.current(0)!
    expect(g.press(who(g, 1), o.need[1], 0).kind).toBe('wait') // 還沒輪到裝瓶
    expect(g.press(who(g, 0), o.need[0], 0)).toMatchObject({ kind: 'ok', completed: false })
    expect(g.ops.get(who(g, 0))).toBe(0) // 還沒完成不計
    g.press(who(g, 1), o.need[1], 0.5)
    expect(g.press(who(g, 2), o.need[2], 1)).toMatchObject({ kind: 'ok', completed: true })
    expect(g.completed).toBe(1)
    expect(g.scores()).toEqual({ p0: 1 + TEAM_BONUS, p1: 1 + TEAM_BONUS, p2: 1 + TEAM_BONUS })
    // 下一張在間隔後才開始
    expect(g.current(1 + ORDER_GAP / 2)).toBeNull()
    expect(g.current(1 + ORDER_GAP)!.no).toBe(2)
  })

  it('目前這一站按錯，整單作廢，已做的正確操作不計', () => {
    const g = mk(3)
    const o = g.current(0)!
    g.press(who(g, 0), o.need[0], 0)
    const wrong = o.need[1] === 'big' ? 'small' : 'big'
    expect(g.press(who(g, 1), wrong, 0.3).kind).toBe('wrong')
    expect(o.scrapReason).toBe('wrong')
    expect(g.scrapped).toBe(1)
    expect(g.completed).toBe(0)
    expect(g.scores()).toEqual({ p0: 0, p1: 0, p2: 0 })
  })

  it('不是自己站的按鈕、不在名單、未知按鈕都不算', () => {
    const g = mk(3)
    const o = g.current(0)!
    expect(g.press(who(g, 1), o.need[0], 0).kind).toBe('ignored')
    expect(g.press('ghost', o.need[0], 0).kind).toBe('ignored')
    expect(g.press(who(g, 0), 'banana', 0).kind).toBe('ignored')
    expect(choice('orange')!.station).toBe(0)
  })

  it('2 人時兼兩站的人一單算 2 次', () => {
    const g = mk(2)
    serve(g, 0)
    expect(g.ops.get('p0')).toBe(2)
    expect(g.ops.get('p1')).toBe(1)
  })

  it('同站多人搶按：誰先按對算誰', () => {
    const g = mk(6)
    const o = g.current(0)!
    const juicers = g.ids.filter((id) => g.stationsOf(id).includes(0))
    expect(juicers.length).toBe(2)
    g.press(juicers[1], o.need[0], 0)
    expect(g.press(juicers[0], o.need[0], 0.1).kind).toBe('wait')
    g.press(who(g, 1), o.need[1], 0.2)
    g.press(who(g, 2), o.need[2], 0.3)
    expect(g.ops.get(juicers[1])).toBe(1)
    expect(g.ops.get(juicers[0])).toBe(0)
  })

  it('訂單逾時作廢；過半換班；時間到結束', () => {
    const g = mk(4)
    expect(g.tick(ORDER_TIME - 0.1).timeout).toBe(false)
    expect(g.tick(ORDER_TIME).timeout).toBe(true)
    expect(g.scrapped).toBe(1)
    const before = g.stationsOf('p0')
    expect(g.tick(45).shifted).toBe(true)
    expect(g.stationsOf('p0')).not.toEqual(before)
    expect(g.tick(46).shifted).toBe(false)
    expect(g.isOver(90)).toBe(true)
    expect(g.press('p0', 'orange', 90).kind).toBe('ignored')
  })

  it('一直做對可以連續完成多單，完成數讓全員都加分', () => {
    const g = mk(5)
    let t = 0
    for (let i = 0; i < 10; i++) {
      serve(g, t)
      t += ORDER_GAP + 0.5
    }
    expect(g.completed).toBe(10)
    const s = g.scores()
    const total = Object.values(s).reduce((a, b) => a + b, 0)
    expect(total).toBe(30 + 10 * TEAM_BONUS * 5)
    expect(g.upcoming().length).toBe(3)
    expect(g.details().p0).toContain('全隊 10 單')
  })
})
