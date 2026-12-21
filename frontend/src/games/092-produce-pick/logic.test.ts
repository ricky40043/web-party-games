import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import type { Team } from '@/sdk/teams'
import { assignRoles, makeOrders, MIN_GAP_MS, orderText, ProducePickLogic, ROT_PENALTY, type Counts } from './logic'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)

describe('092 訂單產生', () => {
  it('每張 3～6 個、至少 2 種、每種 ≤ 3；前 2 張 ≤ 4 個；同種子相同', () => {
    const o = makeOrders(seededRandom(1), 200)
    expect(o).toHaveLength(200)
    o.forEach((c, i) => {
      const t = c[0] + c[1] + c[2]
      expect(t).toBeGreaterThanOrEqual(3)
      expect(t).toBeLessThanOrEqual(i < 2 ? 4 : 6)
      expect(c.filter((x) => x > 0).length).toBeGreaterThanOrEqual(2)
      c.forEach((x) => expect(x).toBeLessThanOrEqual(3))
    })
    expect(makeOrders(seededRandom(1), 200)).toEqual(o)
  })
  it('訂單文字', () => {
    expect(orderText([3, 0, 1])).toBe('3🥕 1🥬')
  })
})

describe('092 分工', () => {
  it.each([1, 2, 3, 4])('%i 人：每人 1～2 種（1 人全包）、全隊涵蓋 3 種', (n) => {
    const r = assignRoles(ids(n), seededRandom(n))
    const all = new Set<number>()
    r.forEach((v) => {
      if (n === 1) expect(v).toEqual([0, 1, 2])
      else {
        expect(v.length).toBeGreaterThanOrEqual(1)
        expect(v.length).toBeLessThanOrEqual(2)
      }
      v.forEach((k) => all.add(k))
    })
    expect(all.size).toBe(3)
  })
})

const ORDERS: Counts[] = [
  [2, 1, 0],
  [1, 1, 1],
]
const TEAMS: Team[] = [
  { id: 'red', name: '紅隊', color: '#f00', members: ['a', 'b'] },
  { id: 'blue', name: '藍隊', color: '#00f', members: ['c'] },
]
const make = () => new ProducePickLogic(['a', 'b', 'c'], ORDERS, 60, seededRandom(1), TEAMS)
/** 依角色找能採 kind 的隊員 */
const who = (g: ProducePickLogic, team: string[], kind: number) => team.find((m) => g.roles.get(m)!.includes(kind))!

describe('092 採收與出貨', () => {
  it('只能採自己負責的種類；同一人太快連按不算；時間到不算', () => {
    const g = make()
    const a = g.roles.get('a')!
    const notA = [0, 1, 2].find((k) => !a.includes(k))!
    expect(g.pick('a', notA, 0, 1)).toBe('ignored')
    expect(g.pick('zz', 0, 0, 1)).toBe('ignored')
    expect(g.pick('c', 0, 1000, 1)).toBe('picked')
    expect(g.pick('c', 0, 1000 + MIN_GAP_MS - 1, 1)).toBe('ignored')
    expect(g.pick('c', 0, 1000 + MIN_GAP_MS, 1)).toBe('picked')
    expect(g.pick('c', 1, 5000, 60)).toBe('ignored')
  })

  it('湊齊訂單自動出貨、換下一張；出貨後個人才算數', () => {
    const g = make()
    let t = 0
    expect(g.pick('c', 0, (t += 200), 1)).toBe('picked')
    expect(g.pick('c', 0, (t += 200), 1)).toBe('picked')
    expect(g.used.get('c')).toBe(0)
    expect(g.pick('c', 1, (t += 200), 1)).toBe('ship')
    const blue = g.gardens[1]
    expect(blue.shipped).toBe(1)
    expect(blue.order).toBe(1)
    expect(blue.basket).toEqual([0, 0, 0])
    expect(g.used.get('c')).toBe(3)
    expect(g.need(blue)).toEqual([1, 1, 1])
  })

  it('多採的爛掉扣採的人分數，籃子不變', () => {
    const g = make()
    const p = who(g, ['a', 'b'], 2) // 第 1 張不需要高麗菜
    expect(g.pick(p, 2, 100, 1)).toBe('rot')
    expect(g.gardens[0].rot).toBe(1)
    expect(g.gardens[0].basket).toEqual([0, 0, 0])
    expect(g.scores()[p]).toBe(-ROT_PENALTY)
  })

  it('多人隊：每個人採到並被用上的各自計算，隊伍總分 = 隊員相加', () => {
    const g = make()
    let t = 0
    const red = ['a', 'b']
    const carrot = who(g, red, 0)
    const tomato = who(g, red, 1)
    g.pick(carrot, 0, (t += 200), 1)
    g.pick(carrot, 0, (t += 200), 1)
    expect(g.pick(tomato, 1, (t += 200), 1)).toBe('ship')
    const s = g.scores()
    const f = g.factor.red
    expect(f).toBe(1)
    if (carrot !== tomato) {
      expect(s[carrot]).toBe(2)
      expect(s[tomato]).toBe(1)
    }
    expect(g.teamScore(g.gardens[0])).toBe(3)
  })

  it('人少的隊伍有補正：同樣出貨量，1 人隊的總分與 2 人隊相同係數 ×2', () => {
    const g = make()
    expect(g.factor.blue).toBe(2)
    let t = 0
    g.pick('c', 0, (t += 200), 1)
    g.pick('c', 0, (t += 200), 1)
    g.pick('c', 1, (t += 200), 1)
    expect(g.scores().c).toBe(6)
  })

  it('訂單用完會循環；時間到結束；details 每人一筆', () => {
    const g = make()
    const blue = g.gardens[1]
    blue.order = 2
    expect(g.need(blue)).toEqual(ORDERS[0])
    expect(g.isOver(59.9)).toBe(false)
    expect(g.isOver(60)).toBe(true)
    expect(Object.keys(g.details())).toEqual(['a', 'b', 'c'])
  })

  it.each([2, 3, 5, 8])('%i 人自動分 2 隊、每人都有按鈕', (n) => {
    const g = new ProducePickLogic(ids(n), makeOrders(seededRandom(2)), 60, seededRandom(2))
    expect(g.gardens).toHaveLength(2)
    ids(n).forEach((id) => expect(g.roles.get(id)!.length).toBeGreaterThan(0))
  })
})

it('缺人時能繼續完成當前訂單，回來恢復原分工且不影響對隊', () => {
  const g = make()
  const saved = new Map(g.roles)
  expect(g.setConnected('a', false)).toEqual(['b'])
  expect(g.roles.get('b')!.slice().sort()).toEqual([0,1,2])
  expect(g.pick('a', 0, 200, 1)).toBe('ignored')
  expect(g.pick('b', 0, 200, 1)).toBe('picked')
  expect(g.setConnected('b', false)).toEqual([])
  expect(g.setConnected('a', true)).toEqual(['a'])
  expect(g.pick('a', 0, 400, 2)).toBe('picked')
  expect(g.pick('a', 1, 600, 3)).toBe('ship')
  expect(g.used.get('b')).toBe(1)
  expect(g.used.get('a')).toBe(2)
  g.setConnected('b', true)
  expect(g.roles).toEqual(saved)
})
