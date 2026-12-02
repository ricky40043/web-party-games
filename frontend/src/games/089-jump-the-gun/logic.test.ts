import { describe, expect, it } from 'vitest'
import { makeTeams, type Team } from '@/sdk/teams'
import { seededRandom } from '@/sdk'
import { FAKE_MS, FINISH, JumpGunLogic, MAX_DELAY_MS, MIN_DELAY_MS, planRound, WINDOW_MS } from './logic'

const T = (red: string[], blue: string[]): Team[] => [
  { id: 'red', name: '紅隊', color: '#f00', members: red },
  { id: 'blue', name: '藍隊', color: '#00f', members: blue },
]
const plan = (ready = 0, green = 2000) => ({ readyAtMs: ready, greenAtMs: green, fakeAtMs: null })

describe('089 搶先起跑', () => {
  it('綠燈在 1～3 秒後；假動作一定在綠燈前結束', () => {
    const rnd = seededRandom(7)
    let fakes = 0
    for (let i = 0; i < 300; i++) {
      const p = planRound(1000, rnd)
      const d = p.greenAtMs - p.readyAtMs
      expect(d).toBeGreaterThanOrEqual(MIN_DELAY_MS)
      expect(d).toBeLessThanOrEqual(MAX_DELAY_MS)
      if (p.fakeAtMs !== null) {
        fakes++
        expect(p.fakeAtMs).toBeGreaterThanOrEqual(p.readyAtMs + 300)
        expect(p.fakeAtMs + FAKE_MS).toBeLessThanOrEqual(p.greenAtMs - 400)
      }
    }
    expect(fakes).toBeGreaterThan(30)
  })

  it('全隊在綠燈後 0.6 秒內按到才衝刺', () => {
    const g = new JumpGunLogic(T(['a', 'b'], ['c', 'd']), 50)
    g.beginRound(plan())
    expect(g.press('a', 2000)).toBe('on-time')
    expect(g.press('b', 2000 + WINDOW_MS)).toBe('on-time')
    expect(g.press('c', 2100)).toBe('on-time')
    expect(g.press('d', 2000 + WINDOW_MS + 1)).toBe('late')
    const r = g.resolveRound()
    expect(r.find((o) => o.teamId === 'red')!.result).toBe('dash')
    expect(r.find((o) => o.teamId === 'blue')!.result).toBe('miss')
    expect(g.position.get('red')).toBe(1)
    expect(g.onTime.get('c')).toBe(1)
  })

  it('偷跑：該隊退一步（不低於起點）、這輪不能衝刺，重複按只記一次', () => {
    const g = new JumpGunLogic(T(['a', 'b'], ['c']), 50)
    g.position.set('red', 2)
    g.beginRound(plan())
    expect(g.press('a', 1500)).toBe('false-start')
    expect(g.press('a', 1600)).toBe('ignored')
    g.press('a', 2100)
    g.press('b', 2100)
    expect(g.press('c', 1999)).toBe('false-start')
    g.resolveRound()
    expect(g.position.get('red')).toBe(1)
    expect(g.position.get('blue')).toBe(0)
    expect(g.falseStarts.get('a')).toBe(1)
    expect(g.contribution('a')).toBe(0)
    expect(g.contribution('c')).toBe(-1)
  })

  it('準備前（上一輪結果時間）按的不算；沒有進行中的輪也不算', () => {
    const g = new JumpGunLogic(T(['a'], ['b']), 50)
    expect(g.press('a', 0)).toBe('ignored')
    g.beginRound(plan(1000, 3000))
    expect(g.press('a', 999)).toBe('ignored')
    expect(g.press('ghost', 3000)).toBe('ignored')
    g.cancelRound()
    expect(g.press('a', 3000)).toBe('ignored')
    expect(g.resolveRound()).toEqual([])
  })

  it('斷線的人不列入全員要求', () => {
    const g = new JumpGunLogic(T(['a', 'b'], ['c']), 50)
    g.setActive('b', false)
    g.beginRound(plan())
    g.press('a', 2100)
    g.resolveRound()
    expect(g.position.get('red')).toBe(1)
    g.setActive('b', true)
    g.beginRound(plan(5000, 7000))
    g.press('a', 7100)
    g.resolveRound()
    expect(g.position.get('red')).toBe(1)
  })

  it('先到終點的隊伍獲勝並結束，之後的按鍵不算', () => {
    const g = new JumpGunLogic(T(['a'], ['b']), 50)
    for (let i = 0; i < FINISH; i++) {
      const base = i * 5000
      g.beginRound(plan(base, base + 2000))
      g.press('a', base + 2200)
      g.resolveRound()
    }
    expect(g.isOver(10)).toBe(true)
    expect(g.winner()).toBe('red')
    g.beginRound(plan(99_000, 100_000))
    expect(g.press('b', 100_100)).toBe('ignored')
    const s = g.scores()
    expect(s.a).toBe((FINISH + 1) * 10)
    expect(s.b).toBe(10)
  })

  it('隊伍總分 = 成績，隊內依貢獻分配；同分平手', () => {
    const g = new JumpGunLogic(T(['a', 'b'], ['c', 'd']), 50)
    g.beginRound(plan())
    g.press('a', 2100)
    g.press('b', 2200)
    g.press('c', 2100)
    g.resolveRound()
    g.beginRound(plan(5000, 7000))
    g.press('b', 6000) // 偷跑
    g.press('a', 7100)
    g.resolveRound()
    const s = g.scores()
    expect(s.a + s.b).toBeCloseTo(10, 2) // 衝刺 1 又退 1 → 0 段
    expect(s.a).toBeGreaterThan(s.b)
    expect(s.c).toBeGreaterThan(s.d)
    expect(s.c + s.d).toBeCloseTo(10, 2)
    expect(g.winner()).toBeNull()
    expect(g.isOver(49)).toBe(false)
    expect(g.isOver(50)).toBe(true)
  })

  it('2～8 人都能分隊', () => {
    for (let n = 2; n <= 8; n++) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const g = new JumpGunLogic(makeTeams(ids, 2, seededRandom(n)), 50)
      expect(Object.keys(g.scores())).toHaveLength(n)
    }
  })
})
