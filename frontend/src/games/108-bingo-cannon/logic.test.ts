import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { BingoCannonLogic, CELLS, COOLDOWN_MS, LINES, LINE_POINTS, cellLabel, distribute } from './logic'

const make = (ids = ['a', 'b', 'c', 'd'], seed = 's') => new BingoCannonLogic(ids, 60, seededRandom(seed))

describe('108 賓果砲台', () => {
  it('12 條線、25 格、格子標籤', () => {
    expect(LINES).toHaveLength(12)
    expect(LINES.every((l) => l.length === 5)).toBe(true)
    expect(CELLS).toBe(25)
    expect(cellLabel(0)).toBe('A1')
    expect(cellLabel(24)).toBe('E5')
  })

  it('空格一下佔領；同一人 0.6 秒冷卻；自己隊的格子不能打', () => {
    const g = make()
    const [p, q] = g.teams[0].members
    expect(g.shoot(p, 0, 1000, 1)).toMatchObject({ kind: 'capture', stolen: false })
    expect(g.board[0].owner).toBe(g.teams[0].id)
    expect(g.shoot(p, 1, 1000 + COOLDOWN_MS - 1, 1).kind).toBe('cooldown')
    expect(g.shoot(q, 1, 1100, 1).kind).toBe('capture') // 隊友不受我的冷卻影響
    expect(g.shoot(p, 0, 3000, 3).kind).toBe('own')
    expect(g.shoot(p, 2, 1000 + COOLDOWN_MS, 1).kind).toBe('capture')
    expect(g.captured.get(p)).toBe(2)
  })

  it('對方的格子要打兩下（隊友可以接力）', () => {
    const g = make()
    const [a1] = g.teams[0].members
    const [b1, b2] = g.teams[1].members
    g.shoot(a1, 7, 0, 0)
    expect(g.shoot(b1, 7, 0, 0).kind).toBe('crack')
    expect(g.board[7].owner).toBe(g.teams[0].id)
    expect(g.shoot(b2, 7, 0, 0)).toMatchObject({ kind: 'capture', stolen: true })
    expect(g.board[7].owner).toBe(g.teams[1].id)
    expect(g.board[7].by).toBe(b2)
    expect(g.board[7].crackedBy).toBeNull()
  })

  it('連成一線 +3、線上格子鎖定、參與者各記一線；斜線也算', () => {
    const g = make()
    const [a1, a2] = g.teams[0].members
    const t = g.teams[0].id
    let ms = 0
    for (const cell of [0, 1, 2, 3]) g.shoot(cell % 2 ? a2 : a1, cell, (ms += 1000), 1)
    const r = g.shoot(a1, 4, (ms += 1000), 1)
    expect(r).toMatchObject({ kind: 'capture', lines: [0] })
    expect(g.lines.get(t)).toBe(1)
    expect([0, 1, 2, 3, 4].every((k) => g.board[k].locked)).toBe(true)
    expect(g.lineJoins.get(a1)).toBe(1)
    expect(g.lineJoins.get(a2)).toBe(1)
    expect(g.rawTeamScore(t)).toBe(LINE_POINTS + 5)
    // 對方不能打鎖定格
    expect(g.shoot(g.teams[1].members[0], 2, 99999, 2).kind).toBe('locked')
    // 斜線（0,6,12,18,24），0 已是自己隊的鎖定格
    for (const cell of [6, 12, 18]) g.shoot(a2, cell, (ms += 1000), 2)
    expect(g.shoot(a2, 24, (ms += 1000), 2)).toMatchObject({ kind: 'capture', lines: [10] })
    expect(g.lines.get(t)).toBe(2)
    expect(g.lineJoins.get(a2)).toBe(2)
  })

  it('一次完成兩條線各 +3', () => {
    const g = make(['a', 'b'])
    const a = g.teams[0].members[0]
    let ms = 0
    // 第 1 欄 (1,6,11,16,21) 與第 2 列 (10..14) 都只差 11
    for (const cell of [1, 6, 16, 21, 10]) g.shoot(a, cell, (ms += 1000), 1)
    for (const cell of [12, 13, 14]) g.shoot(a, cell, (ms += 1000), 1)
    const r = g.shoot(a, 11, (ms += 1000), 1)
    expect(r.kind).toBe('capture')
    if (r.kind === 'capture') expect(r.lines.sort()).toEqual([2, 6])
    expect(g.lines.get(g.teams[0].id)).toBe(2)
  })

  it('分數分配：隊伍總分不變、依貢獻分給隊員；人少隊伍有補正', () => {
    expect(distribute(100, [1, 1, 1])).toEqual([34, 33, 33])
    expect(distribute(0, [3, 1])).toEqual([0, 0])
    expect(distribute(10, [0, 0])).toEqual([10, 0])
    const g = make(['a', 'b', 'c'])
    const small = g.teams.find((t) => t.members.length === 1)!
    const big = g.teams.find((t) => t.members.length === 2)!
    g.shoot(small.members[0], 0, 0, 1)
    g.shoot(big.members[0], 5, 0, 1)
    g.shoot(big.members[0], 6, 1000, 1)
    g.shoot(big.members[1], 7, 0, 1)
    const s = g.scores()
    expect(s[small.members[0]]).toBe(2) // 1 格 × 補正 2
    expect(s[big.members[0]] + s[big.members[1]]).toBeCloseTo(3)
    expect(s[big.members[0]]).toBeGreaterThan(s[big.members[1]])
    expect(Object.keys(g.teamMap()).sort()).toEqual(['a', 'b', 'c'])
  })

  it('時間到或全部鎖定就結束；結束後輸入無效', () => {
    const g = make(['a', 'b'])
    expect(g.isOver(59.9)).toBe(false)
    expect(g.isOver(60)).toBe(true)
    expect(g.shoot('a', 0, 0, 60).kind).toBe('ignored')
    expect(g.shoot('zz', 0, 0, 1).kind).toBe('ignored')
    expect(g.shoot('a', 25, 0, 1).kind).toBe('ignored')
    const h = make(['a', 'b'])
    const p = h.teams[0].members[0]
    for (let cell = 0; cell < 25; cell++) h.shoot(p, cell, cell * 1000, 1)
    expect(h.allLocked()).toBe(true)
    expect(h.isOver(1)).toBe(true)
    expect(h.lines.get(h.teams[0].id)).toBe(12)
  })
})
