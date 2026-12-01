import { describe, expect, it } from 'vitest'
import { FIRST_AT, makeMoles, MIN_GAP_SEC, STAY_SEC, WhackMoleLogic, type Mole } from './logic'

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648
    return s / 2147483648
  }
}

const mole = (id: number, hole: number, kind: Mole['kind'], start: number): Mole => ({ id, hole, kind, start, end: start + STAY_SEC })

describe('027 打地鼠派對', () => {
  it('出現序列：同種子相同、間隔 0.5～1 秒、每波 1～2 隻、同時不重洞、有金色與炸彈', () => {
    const a = makeMoles(seeded(11), 30)
    expect(makeMoles(seeded(11), 30)).toEqual(a)
    expect(a[0].start).toBeCloseTo(FIRST_AT)
    const waves = [...new Set(a.map((m) => m.start))]
    for (let i = 1; i < waves.length; i++) {
      const gap = waves[i] - waves[i - 1]
      expect(gap).toBeGreaterThanOrEqual(0.5 - 1e-9)
      expect(gap).toBeLessThanOrEqual(1 + 1e-9)
    }
    waves.forEach((t) => {
      const n = a.filter((m) => m.start === t).length
      expect(n).toBeGreaterThanOrEqual(1)
      expect(n).toBeLessThanOrEqual(2)
      const up = a.filter((m) => m.start <= t && t < m.end).map((m) => m.hole)
      expect(new Set(up).size).toBe(up.length)
    })
    expect(a.every((m) => Math.abs(m.end - m.start - STAY_SEC) < 1e-9 && m.hole >= 0 && m.hole <= 8)).toBe(true)
    expect(a.some((m) => m.kind === 'gold')).toBe(true)
    expect(a.some((m) => m.kind === 'bomb')).toBe(true)
    expect(a[a.length - 1].start).toBeLessThan(30)
  })

  it('按下當時有地鼠才算：普通 +1、金色 +3、炸彈 −3、空洞不扣分', () => {
    const g = new WhackMoleLogic(['a'], 30, [mole(0, 4, 'normal', 1), mole(1, 0, 'gold', 2), mole(2, 8, 'bomb', 3)])
    expect(g.whack('a', 4, 0.9).kind).toBe('miss') // 還沒冒出來
    expect(g.whack('a', 4, 1.5).kind).toBe('normal')
    expect(g.whack('a', 4, 1 + STAY_SEC).kind).toBe('miss') // 已經縮回去
    expect(g.whack('a', 0, 2.2).kind).toBe('gold')
    expect(g.whack('a', 8, 3.1).kind).toBe('bomb')
    const p = g.players.get('a')!
    expect(p.score).toBe(1 + 3 - 3)
    expect(p.hits).toBe(2)
    expect(p.golds).toBe(1)
    expect(p.bombs).toBe(1)
    expect(p.misses).toBe(2)
  })

  it('每隻地鼠每人只能打一次，但每個人都能打同一隻', () => {
    const g = new WhackMoleLogic(['a', 'b'], 30, [mole(0, 2, 'normal', 1)])
    expect(g.whack('a', 2, 1.1).kind).toBe('normal')
    expect(g.whack('a', 2, 1.5).kind).toBe('miss')
    expect(g.whack('b', 2, 1.6).kind).toBe('normal')
    expect(g.scores()).toEqual({ a: 1, b: 1 })
  })

  it('太快的連按、錯誤的洞、未知玩家、時間到都不算', () => {
    const g = new WhackMoleLogic(['a'], 30, [mole(0, 1, 'normal', 1), mole(1, 3, 'normal', 1)])
    expect(g.whack('a', 1, 1.1).kind).toBe('normal')
    expect(g.whack('a', 3, 1.1 + MIN_GAP_SEC / 2).kind).toBe('ignored')
    expect(g.whack('a', 3, 1.1 + MIN_GAP_SEC).kind).toBe('normal')
    expect(g.whack('a', 9, 2).kind).toBe('ignored')
    expect(g.whack('a', 1.5, 3).kind).toBe('ignored')
    expect(g.whack('ghost', 1, 1.2).kind).toBe('ignored')
    expect(g.whack('a', 1, 30, 30).kind).toBe('ignored')
    expect(g.players.get('a')!.score).toBe(2)
  })

  it('分數可以是負的、同分同分數、時間到結束', () => {
    const g = new WhackMoleLogic(['a', 'b', 'c'], 30, [mole(0, 0, 'bomb', 1)])
    g.whack('a', 0, 1.2)
    expect(g.scores()).toEqual({ a: -3, b: 0, c: 0 })
    expect(g.details().a).toContain('炸彈 1')
    expect(g.isOver(29.9)).toBe(false)
    expect(g.isOver(30)).toBe(true)
    expect(g.activeAt(1.5).length).toBe(1)
    expect(g.activeAt(1.5, 3).length).toBe(0)
  })
})
