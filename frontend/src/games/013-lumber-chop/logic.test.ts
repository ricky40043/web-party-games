import { describe, expect, it } from 'vitest'
import {
  DRAIN_BASE,
  LumberChopLogic,
  makeBranches,
  MIN_GAP_SEC,
  SAFE_START,
  STAMINA_PER_CHOP,
  STUN_SEC,
  type Branch,
} from './logic'

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648
    return s / 2147483648
  }
}

describe('013 伐木衝刺', () => {
  it('同一個種子產生相同的樹枝序列，開頭幾節安全', () => {
    const a = makeBranches(seeded(7), 200)
    const b = makeBranches(seeded(7), 200)
    expect(a).toEqual(b)
    expect(a.slice(0, SAFE_START).every((x) => x === null)).toBe(true)
    expect(a.some((x) => x === 'L')).toBe(true)
    expect(a.some((x) => x === 'R')).toBe(true)
  })

  it('砍一下得一節、換邊站；新的最下面那節在自己這側有樹枝就暈', () => {
    const br: Branch[] = [null, null, 'L', 'R', null]
    const g = new LumberChopLogic(['a'], 25, br)
    expect(g.chop('a', 'R', 0)).toBe('ok') // 新底部 = 1（null）
    expect(g.chop('a', 'L', 0.2)).toBe('hit') // 新底部 = 2（L），站左邊 → 被打
    const p = g.players.get('a')!
    expect(p.chopped).toBe(2)
    expect(p.side).toBe('L')
    expect(p.hits).toBe(1)
    // 暈眩期間輸入無效
    expect(g.isStunned('a', 0.2 + STUN_SEC - 0.01)).toBe(true)
    expect(g.chop('a', 'L', 0.2 + STUN_SEC - 0.01)).toBe('ignored')
    expect(p.chopped).toBe(2)
    // 暈完可以繼續；新底部 = 3（R），站左邊安全
    expect(g.chop('a', 'L', 0.2 + STUN_SEC)).toBe('ok')
    expect(p.chopped).toBe(3)
  })

  it('序列超出長度視為沒有樹枝', () => {
    const g = new LumberChopLogic(['a'], 25, [null])
    expect(g.branchAt(999)).toBeNull()
    expect(g.chop('a', 'L', 0)).toBe('ok')
  })

  it('太快的連點不算、未知玩家不算', () => {
    const g = new LumberChopLogic(['a'], 25, Array(50).fill(null))
    expect(g.chop('a', 'L', 1)).toBe('ok')
    expect(g.chop('a', 'R', 1 + MIN_GAP_SEC / 2)).toBe('ignored')
    expect(g.chop('a', 'R', 1 + MIN_GAP_SEC)).toBe('ok')
    expect(g.chop('ghost', 'L', 2)).toBe('ignored')
  })

  it('體力隨時間下降、砍樹回復，歸零出局且不能再砍', () => {
    const g = new LumberChopLogic(['a', 'b'], 25, Array(500).fill(null))
    g.tick(1, 1)
    expect(g.players.get('a')!.stamina).toBeCloseTo(1 - DRAIN_BASE)
    g.chop('a', 'L', 1)
    expect(g.players.get('a')!.stamina).toBeCloseTo(1 - DRAIN_BASE + STAMINA_PER_CHOP)
    // b 不動，大約 1/DRAIN_BASE 秒後出局
    let out: string[] = []
    let t = 1
    while (!out.includes('b') && t < 25) {
      t += 0.1
      g.chop('a', t % 0.2 < 0.1 ? 'L' : 'R', t)
      out = g.tick(0.1, t)
    }
    expect(out).toContain('b')
    expect(t).toBeLessThan(1 / DRAIN_BASE + 0.5)
    expect(g.players.get('b')!.outAt).not.toBeNull()
    expect(g.chop('b', 'L', t + 1)).toBe('ignored')
    expect(g.players.get('a')!.outAt).toBeNull()
    expect(g.details().b).toContain('體力耗盡')
  })

  it('時間到或全員出局就結束，分數 = 砍下節數，同分同分數', () => {
    const g = new LumberChopLogic(['a', 'b', 'c'], 25, Array(100).fill(null))
    for (let i = 0; i < 5; i++) g.chop('a', 'L', i * 0.1)
    for (let i = 0; i < 5; i++) g.chop('b', 'R', i * 0.1)
    for (let i = 0; i < 3; i++) g.chop('c', 'L', i * 0.1)
    expect(g.scores()).toEqual({ a: 5, b: 5, c: 3 })
    expect(g.isOver(24.9)).toBe(false)
    expect(g.isOver(25)).toBe(true)
    expect(g.chop('a', 'L', 25, 25)).toBe('ignored')

    const h = new LumberChopLogic(['x', 'y'], 25, [])
    h.tick(20, 20)
    expect(h.isOver(20)).toBe(true)
    expect(h.scores()).toEqual({ x: 0, y: 0 })
  })
})
