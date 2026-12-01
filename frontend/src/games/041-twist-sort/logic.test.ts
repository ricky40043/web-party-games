import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { BASKETS, basketFor, FALL_END, FALL_START, fallTime, generateItems, TwistSortLogic, type Category, type Item } from './logic'

const ms = (sec: number) => sec * 1000 // 測試用：遊戲時間 = 伺服器時間

function items(cats: Category[], fall = 1): Item[] {
  return cats.map((cat, i) => ({ index: i, cat, emoji: 'x', spawn: i * 2, land: i * 2 + fall, resolved: false }))
}

describe('041 旋轉分類', () => {
  it('傾斜 x 對應籃子：左＝水果、中＝罐頭、右＝紙類', () => {
    expect(BASKETS).toEqual(['fruit', 'can', 'paper'])
    expect(basketFor(-1)).toBe(0)
    expect(basketFor(-0.34)).toBe(0)
    expect(basketFor(-0.33)).toBe(1)
    expect(basketFor(0)).toBe(1)
    expect(basketFor(0.33)).toBe(1)
    expect(basketFor(0.5)).toBe(2)
  })

  it('序列共用、可重現；掉落越來越快且全部在時限內落地；同類不會連續超過 3 個', () => {
    const a = generateItems(seededRandom('r1'), 40)
    const b = generateItems(seededRandom('r1'), 40)
    expect(a).toEqual(b)
    expect(a.length).toBeGreaterThan(15)
    for (let i = 1; i < a.length; i++) {
      expect(a[i].land - a[i].spawn).toBeLessThanOrEqual(a[i - 1].land - a[i - 1].spawn + 1e-9)
      expect(a[i].spawn).toBeGreaterThan(a[i - 1].land)
    }
    expect(a[a.length - 1].land).toBeLessThanOrEqual(40)
    let run = 1
    for (let i = 1; i < a.length; i++) {
      run = a[i].cat === a[i - 1].cat ? run + 1 : 1
      expect(run).toBeLessThanOrEqual(3)
    }
    expect(new Set(a.map((x) => x.cat)).size).toBe(3)
    expect(fallTime(0, 40)).toBe(FALL_START)
    expect(fallTime(40, 40)).toBeCloseTo(FALL_END)
    expect(fallTime(99, 40)).toBeCloseTo(FALL_END)
  })

  it('落地瞬間指向正確籃子 +1，錯誤 −1；分數可為負', () => {
    const g = new TwistSortLogic(['a', 'b', 'c'], items(['fruit', 'paper', 'can']), 40)
    g.setTilt('a', -0.9, 0)
    g.setTilt('b', 0.9, 0)
    // c 沒輸入 → 指向中間（罐頭）
    let l = g.step(1, ms)
    expect(l.length).toBe(1)
    expect(l[0].results.find((r) => r.playerId === 'a')).toMatchObject({ basket: 0, correct: true })
    expect(g.scores()).toEqual({ a: 1, b: -1, c: -1 })
    g.setTilt('a', 0.8, 2000)
    l = g.step(3, ms)
    expect(g.scores()).toEqual({ a: 2, b: 0, c: -2 })
    g.setTilt('a', 0, 4000)
    g.setTilt('b', 0, 4000)
    g.step(5, ms)
    expect(g.scores()).toEqual({ a: 3, b: 1, c: -1 })
    expect(g.details().a).toBe('✅3 ❌0')
    expect(g.details().c).toBe('✅1 ❌2')
  })

  it('還沒落地不結算，落地後只結算一次', () => {
    const g = new TwistSortLogic(['a'], items(['fruit', 'can']), 40)
    expect(g.step(0.99, ms)).toEqual([])
    expect(g.current(0.5)?.index).toBe(0)
    expect(g.step(1, ms).length).toBe(1)
    expect(g.step(1.5, ms)).toEqual([])
    expect(g.current(1.5)).toBeUndefined() // 下一個還沒生出來
    expect(g.current(2.1)?.index).toBe(1)
  })

  it('用落地那一刻（伺服器時間）的傾斜判定，晚到的輸入不影響；亂序輸入會排好', () => {
    const g = new TwistSortLogic(['a'], items(['fruit']), 40)
    g.setTilt('a', -1, 900)
    g.setTilt('a', 1, 1050) // 落地後才轉過去：不算
    g.setTilt('a', 0, 500) // 亂序抵達的舊輸入
    expect(g.tiltAt('a', 600)).toBe(0)
    expect(g.tiltAt('a', 1000)).toBe(-1)
    expect(g.tiltAt('a', 2000)).toBe(1)
    expect(g.tiltAt('ghost', 1000)).toBe(0)
    g.step(1.2, ms)
    expect(g.scores().a).toBe(1)
  })

  it('很久沒新輸入時仍保留最後一筆傾斜', () => {
    const g = new TwistSortLogic(['a'], items(['paper', 'paper']), 40)
    g.setTilt('a', 1, 0)
    for (let t = 100; t <= 10000; t += 250) g.setTilt('a', 1, t) // 心跳
    expect(g.sorters.get('a')!.history.length).toBeLessThan(25)
    expect(g.tiltAt('a', 20000)).toBe(1)
    g.setTilt('a', 0, 10100) // 放開
    expect(g.tiltAt('a', 20000)).toBe(0)
    g.setTilt('a', NaN, 10200)
    expect(g.tiltAt('a', 20000)).toBe(0)
    g.setTilt('ghost', 1, 0)
  })

  it('時間到或全部物品結算完就結束；超過時限的物品不結算', () => {
    const list = items(['fruit', 'fruit'])
    const g = new TwistSortLogic(['a', 'b'], list, 40)
    expect(g.isOver(1)).toBe(false)
    g.step(10, ms)
    expect(g.isOver(3)).toBe(true)
    const h = new TwistSortLogic(['a', 'b'], items(['fruit', 'fruit'], 1), 2.5)
    h.step(99, ms)
    expect(h.next).toBe(1) // 第二個 3 秒才落地，超過 2.5 秒時限
    expect(h.isOver(2.5)).toBe(true)
    expect(h.current(2.6)).toBeUndefined()
    // 同分
    const k = new TwistSortLogic(['a', 'b'], items(['can']), 40)
    k.step(99, ms)
    expect(k.scores()).toEqual({ a: 1, b: 1 })
  })
})
