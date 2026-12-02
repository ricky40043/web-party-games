import { describe, expect, it } from 'vitest'
import { makeTeams, type Team } from '@/sdk/teams'
import { seededRandom } from '@/sdk'
import { BASE, FINISH, PaddleLogic, SOLO_FACTOR, SYNC_WINDOW_MS } from './logic'

const T = (red: string[], blue: string[]): Team[] => [
  { id: 'red', name: '紅隊', color: '#f00', members: red },
  { id: 'blue', name: '藍隊', color: '#00f', members: blue },
]

describe('083 團隊划槳', () => {
  it('推進 = 基本值 × 參與比例²，零散揮動只有 0.2 倍', () => {
    expect(PaddleLogic.pushFor(4, 4)).toBeCloseTo(BASE)
    expect(PaddleLogic.pushFor(2, 4)).toBeCloseTo(BASE / 4)
    expect(PaddleLogic.pushFor(1, 4)).toBeCloseTo((BASE / 16) * SOLO_FACTOR)
    expect(PaddleLogic.pushFor(1, 1)).toBeCloseTo(BASE) // 1 人隊每一下都是全隊齊划
    expect(PaddleLogic.pushFor(3, 3)).toBeCloseTo(PaddleLogic.pushFor(4, 4)) // 人少的隊伍依比例，同樣公平
  })

  it('0.35 秒內的揮動合成一下，超過就分開算', () => {
    const g = new PaddleLogic(T(['a', 'b'], ['c', 'd']), 50)
    expect(g.swing('a', 1000, 1)).toEqual([])
    const s = g.swing('b', 1000 + SYNC_WINDOW_MS, 1) // 全隊到齊立刻結算
    expect(s).toHaveLength(1)
    expect(s[0].synced).toBe(true)
    expect(g.boats.get('red')!.distance).toBeCloseTo(BASE)
    // 藍隊兩人間隔太久 → 兩次零散揮動
    g.swing('c', 1000, 1)
    const late = g.swing('d', 1000 + SYNC_WINDOW_MS + 1, 1)
    expect(late).toHaveLength(1)
    expect(late[0].synced).toBe(false)
    g.flush(5000, 2)
    expect(g.boats.get('blue')!.distance).toBeCloseTo(2 * (BASE / 4) * SOLO_FACTOR)
    expect(g.syncs.get('c')).toBe(0)
    expect(g.syncs.get('a')).toBe(1)
  })

  it('同一人在視窗內重複揮不會重複計入，間隔太短的揮動被忽略', () => {
    const g = new PaddleLogic(T(['a', 'b', 'c'], ['d']), 50)
    g.swing('a', 0, 0)
    g.swing('a', 100, 0)
    g.swing('a', 300, 0)
    g.flush(10_000, 1)
    expect(g.boats.get('red')!.distance).toBeCloseTo((BASE / 9) * SOLO_FACTOR)
    expect(g.swings.get('a')).toBe(2)
  })

  it('視窗要等寬限時間過後才在 flush 結算', () => {
    const g = new PaddleLogic(T(['a', 'b', 'c'], ['d']), 50)
    g.swing('a', 0, 0)
    g.swing('b', 200, 0)
    expect(g.flush(SYNC_WINDOW_MS + 10, 0.3)).toEqual([])
    const s = g.flush(2000, 2)
    expect(s).toHaveLength(1)
    expect(s[0].ratio).toBeCloseTo(2 / 3)
    expect(g.boats.get('red')!.distance).toBeCloseTo(BASE * (4 / 9))
  })

  it('先到終點的隊伍獲勝並提早結束，之後不再推進', () => {
    const g = new PaddleLogic(T(['a'], ['b']), 50)
    const need = Math.ceil(FINISH / BASE)
    for (let i = 0; i < need; i++) g.swing('a', i * 500, i * 0.5)
    expect(g.boats.get('red')!.finishedAt).not.toBeNull()
    expect(g.isOver(20)).toBe(true)
    expect(g.winner()).toBe('red')
    expect(g.swing('b', 99_999, 21)).toEqual([])
    const s = g.scores()
    expect(s.a).toBeGreaterThan(s.b)
  })

  it('隊伍總分 = 距離，隊內依齊划次數分配；同分時兩隊相同', () => {
    const g = new PaddleLogic(T(['a', 'b'], ['c', 'd']), 50)
    // 紅隊：a、b 齊划 2 次；a 再和 b 齊划…b 只參與 2 次、a 參與 3 次（第 3 次 a 一人零散）
    g.swing('a', 0, 0)
    g.swing('b', 50, 0)
    g.swing('a', 1000, 1)
    g.swing('b', 1100, 1)
    g.swing('a', 2000, 2)
    g.flush(9000, 3)
    const s = g.scores()
    expect(s.a + s.b).toBeCloseTo(g.boats.get('red')!.distance, 2)
    expect(s.a).toBeCloseTo(s.b) // 零散的那下不算齊划
    expect(s.c).toBe(0)
    expect(s.d).toBe(0)
    expect(g.winner()).toBe('red')
    const h = new PaddleLogic(T(['a'], ['b']), 50)
    expect(h.winner()).toBeNull()
    expect(h.scores()).toEqual({ a: 0, b: 0 })
  })

  it('時間到就結束；2～8 人分隊都能建立', () => {
    for (let n = 2; n <= 8; n++) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const g = new PaddleLogic(makeTeams(ids, 2, seededRandom(n)), 50)
      expect(g.boats.size).toBe(2)
      expect(Object.keys(g.scores())).toHaveLength(n)
      expect(g.isOver(49.9)).toBe(false)
      expect(g.isOver(50)).toBe(true)
    }
  })

  it('不在名單的人不算', () => {
    const g = new PaddleLogic(T(['a'], ['b']), 50)
    expect(g.swing('ghost', 0, 0)).toEqual([])
    expect(g.boats.get('red')!.distance).toBe(0)
  })
})
