import { describe, expect, it } from 'vitest'
import { driveAmount, HammerNailsLogic, MIN_GAP_MS, NAIL_HEIGHT } from './logic'

/** power 換算：要敲入 x 需要的 power */
const p = (x: number) => (x - 12) / 48

describe('005 敲釘子', () => {
  it('敲入量 = 12 + power*48，power 夾在 0～1', () => {
    expect(driveAmount(0)).toBe(12)
    expect(driveAmount(1)).toBe(60)
    expect(driveAmount(0.5)).toBe(36)
    expect(driveAmount(5)).toBe(60)
    expect(driveAmount(-1)).toBe(12)
    expect(driveAmount(NaN)).toBe(12)
    expect(driveAmount(0.05)).toBeCloseTo(14.4) // 替代操作的最小力道
  })

  it('每下減少剩餘高度，250ms 內的回彈不算', () => {
    const g = new HammerNailsLogic(['a'], 30)
    expect(g.swing('a', 1, 0, 0)).toEqual({ kind: 'hit', drive: 60, remaining: 40 })
    expect(g.swing('a', 1, MIN_GAP_MS - 1, 0).kind).toBe('ignored')
    expect(g.boards.get('a')!.hits).toBe(1)
    expect(g.percentLeft('a')).toBe(40)
    expect(g.swing('ghost', 1, 0, 0).kind).toBe('ignored')
  })

  it('剛好釘平算完美 +1.5，超出 8 以內也是完美', () => {
    const g = new HammerNailsLogic(['a'], 30)
    g.swing('a', 1, 0, 0) // 剩 40
    const r = g.swing('a', p(48), 300, 0.3) // 超出 8
    expect(r.kind).toBe('flush')
    expect(r.kind === 'flush' && r.perfect).toBe(true)
    expect(g.baseScore('a')).toBe(1.5)
    expect(g.boards.get('a')!.remaining).toBe(NAIL_HEIGHT) // 換下一根
  })

  it('超出 8～25 之間是普通釘平 +1', () => {
    const g = new HammerNailsLogic(['a'], 30)
    g.swing('a', 1, 0, 0) // 剩 40
    const r = g.swing('a', 1, 300, 0.3) // 敲 60，超出 20
    expect(r).toMatchObject({ kind: 'flush', perfect: false, overshoot: 20 })
    expect(g.baseScore('a')).toBe(1)
    expect(g.details().a).toBe('釘平 1 根（完美 0）・敲 2 下')
  })

  it('超出剛好 25 仍算釘平；超過 25 敲彎、不算並冷卻', () => {
    const g = new HammerNailsLogic(['a', 'b'], 30)
    g.swing('a', 1, 0, 0) // 剩 40
    g.swing('a', p(25), 300, 0.3) // 剩 15
    expect(g.swing('a', p(40), 600, 0.6)).toMatchObject({ kind: 'flush', overshoot: 25 })

    g.swing('b', 1, 0, 0) // 剩 40
    g.swing('b', p(28), 300, 0.3) // 剩 12
    const r = g.swing('b', 1, 600, 0.6) // 敲 60，超出 48
    expect(r).toMatchObject({ kind: 'bent', overshoot: 48 })
    const b = g.boards.get('b')!
    expect(b.flush).toBe(0)
    expect(b.bent).toBe(1)
    expect(b.remaining).toBe(NAIL_HEIGHT)
    expect(g.hint('b')).toContain('彎')
    // 冷卻中揮動不算
    expect(g.swing('b', 0.5, 2000, 1).kind).toBe('ignored')
    g.endCooldown('b')
    expect(g.swing('b', 0.5, 2300, 1.7).kind).toBe('hit')
  })

  it('提示會依剩餘高度提醒力道', () => {
    const g = new HammerNailsLogic(['a'], 30)
    expect(g.hint('a')).toBe('剩下 100%，可以用力敲！')
    g.swing('a', 1, 0, 0) // 剩 40
    expect(g.hint('a')).toBe('剩下 40%，中等力道收尾！')
    g.swing('a', p(22), 300, 0.3) // 剩 18
    expect(g.hint('a')).toBe('剩下 18%，輕輕一下就好！')
  })

  it('時間到結束，結束後揮動不算', () => {
    const g = new HammerNailsLogic(['a'], 30)
    expect(g.isOver(29.9)).toBe(false)
    expect(g.isOver(30)).toBe(true)
    expect(g.swing('a', 1, 99999, 30).kind).toBe('ignored')
  })

  it('分數：完美加分高過普通；同分時敲擊次數少者略高，但不會蓋過 0.5', () => {
    const g = new HammerNailsLogic(['a', 'b', 'c', 'd'], 30)
    // a：2 下完美釘平
    g.swing('a', 1, 0, 0)
    g.swing('a', p(40), 300, 0.3)
    // b：3 下完美釘平
    g.swing('b', p(30), 0, 0)
    g.swing('b', p(30), 300, 0.3)
    g.swing('b', p(40), 600, 0.6)
    // c：2 下普通釘平（超出 20）
    g.swing('c', 1, 0, 0)
    g.swing('c', 1, 300, 0.3)
    // d：沒動
    const s = g.scores()
    expect(s.a).toBeGreaterThan(s.b)
    expect(s.b).toBeGreaterThan(s.c)
    expect(s.c).toBeGreaterThan(s.d)
    expect(Math.floor(s.a * 2) / 2).toBe(1.5)
    expect(Math.floor(s.c)).toBe(1)
    expect(s.d).toBeLessThan(0.01)
  })

  it('都沒敲同分', () => {
    const g = new HammerNailsLogic(['a', 'b'], 30)
    const s = g.scores()
    expect(s.a).toBe(s.b)
  })
})
