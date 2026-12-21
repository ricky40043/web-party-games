import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { CELLS, LOCK_TIME, MatchMakersLogic, PAIRS, cellLabel, keyOf, makeBoard, type Tile } from './logic'

const make = (ids = ['a', 'b', 'c', 'd'], seed = 's') => new MatchMakersLogic(ids, 60, seededRandom(seed))

function pairOf(tiles: Tile[]): [number, number] {
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i].gone) continue
    for (let j = i + 1; j < tiles.length; j++) if (!tiles[j].gone && keyOf(tiles[i]) === keyOf(tiles[j])) return [i, j]
  }
  throw new Error('no pair')
}
function wrongOf(tiles: Tile[]): [number, number] {
  for (let i = 0; i < tiles.length; i++)
    for (let j = i + 1; j < tiles.length; j++) if (!tiles[i].gone && !tiles[j].gone && keyOf(tiles[i]) !== keyOf(tiles[j])) return [i, j]
  throw new Error('no wrong')
}

describe('088 配對高手', () => {
  it('每張盤 24 格、剛好 6 對，其餘干擾圖案都不重複且與某一對只差一個屬性', () => {
    for (let s = 0; s < 30; s++) {
      const tiles = makeBoard(seededRandom(s))
      expect(tiles).toHaveLength(CELLS)
      const count = new Map<string, number>()
      tiles.forEach((t) => count.set(keyOf(t), (count.get(keyOf(t)) ?? 0) + 1))
      const twos = [...count.values()].filter((n) => n === 2).length
      expect(twos).toBe(PAIRS)
      expect([...count.values()].every((n) => n <= 2)).toBe(true)
    }
    expect(cellLabel(0)).toBe('A1')
    expect(cellLabel(23)).toBe('D6')
  })

  it('分成兩隊、兩隊盤面相同；同種子結果相同', () => {
    const g = make()
    expect(g.teams).toHaveLength(2)
    expect(g.teams.every((t) => t.members.length === 2)).toBe(true)
    const [a, b] = g.teams
    expect(g.boards.get(a.id)!.tiles.map(keyOf)).toEqual(g.boards.get(b.id)!.tiles.map(keyOf))
    expect(make().teams.map((t) => t.members)).toEqual(g.teams.map((t) => t.members))
  })

  it('點兩格相同 → 消掉、隊伍與個人 +1；點同一格取消', () => {
    const g = make()
    const id = g.teams[0].members[0]
    const tiles = g.boardOf(id)!.tiles
    const [x, y] = pairOf(tiles)
    expect(g.tap(id, x, 1).kind).toBe('select')
    expect(g.tap(id, x, 1.1).kind).toBe('deselect')
    g.tap(id, x, 1.2)
    const r = g.tap(id, y, 1.3)
    expect(r.kind).toBe('match')
    expect(tiles[x].gone && tiles[y].gone).toBe(true)
    expect(g.pairs.get(id)).toBe(1)
    expect(g.boardOf(id)!.found).toBe(1)
    expect(g.tap(id, x, 1.4).kind).toBe('ignored') // 已消掉
    // 另一隊不受影響
    const other = g.teams[1].members[0]
    expect(g.boardOf(other)!.tiles[x].gone).toBe(false)
  })

  it('配錯鎖 2 秒，期間點擊無效；時間到才解鎖', () => {
    const g = make()
    const id = g.teams[0].members[0]
    const [x, y] = wrongOf(g.boardOf(id)!.tiles)
    g.tap(id, x, 5)
    const r = g.tap(id, y, 5)
    expect(r.kind).toBe('wrong')
    expect(g.tap(id, x, 5 + LOCK_TIME - 0.01).kind).toBe('locked')
    expect(g.tap(id, x, 5 + LOCK_TIME).kind).toBe('select')
  })

  it('隊友可以同時各自選；隊友消掉我選的格子時我的選擇作廢', () => {
    const g = make()
    const [m1, m2] = g.teams[0].members
    const tiles = g.boardOf(m1)!.tiles
    const [x, y] = pairOf(tiles)
    g.tap(m2, x, 1)
    g.tap(m1, x, 1)
    expect(g.tap(m1, y, 1.1).kind).toBe('match')
    expect(g.pending.has(m2)).toBe(false)
  })

  it('6 對全部找完換新盤，分數跨盤累計', () => {
    const g = make()
    const id = g.teams[0].members[0]
    const b = g.boardOf(id)!
    let last
    for (let i = 0; i < PAIRS; i++) {
      const [x, y] = pairOf(b.tiles)
      g.tap(id, x, 1)
      last = g.tap(id, y, 1)
    }
    expect(last).toMatchObject({ kind: 'match', cleared: true })
    expect(b.board).toBe(1)
    expect(b.tiles.every((t) => !t.gone)).toBe(true)
    expect(g.remainingPairs(b.team.id)).toBe(PAIRS)
    const [x, y] = pairOf(b.tiles)
    g.tap(id, x, 2)
    g.tap(id, y, 2)
    expect(b.found).toBe(PAIRS + 1)
  })

  it('3 人時人少的隊伍有補正；結果含 teams；同分同分數', () => {
    const g = make(['a', 'b', 'c'])
    const small = g.teams.find((t) => t.members.length === 1)!
    const big = g.teams.find((t) => t.members.length === 2)!
    expect(g.handicap[small.id]).toBe(2)
    const s = small.members[0]
    const [x, y] = pairOf(g.boardOf(s)!.tiles)
    g.tap(s, x, 1)
    g.tap(s, y, 1)
    const b0 = big.members[0]
    const [p, q] = pairOf(g.boardOf(b0)!.tiles)
    g.tap(b0, p, 1)
    g.tap(b0, q, 1)
    const sc = g.scores()
    expect(sc[s]).toBe(2)
    expect(sc[b0]).toBe(1)
    expect(sc[big.members[1]]).toBe(0)
    expect(Object.keys(g.teamMap()).sort()).toEqual(['a', 'b', 'c'])
  })

  it('時間到結束，之後輸入無效；非法格子忽略', () => {
    const g = make()
    const id = g.teams[0].members[0]
    expect(g.tap(id, -1, 1).kind).toBe('ignored')
    expect(g.tap(id, 99, 1).kind).toBe('ignored')
    expect(g.tap('nobody', 0, 1).kind).toBe('ignored')
    expect(g.isOver(59.9)).toBe(false)
    expect(g.isOver(60)).toBe(true)
    expect(g.tap(id, 0, 60).kind).toBe('ignored')
  })

  it('斷線清掉選擇', () => {
    const g = make()
    const id = g.teams[0].members[0]
    g.tap(id, 0, 1)
    g.disconnect(id)
    expect(g.pending.has(id)).toBe(false)
  })
})

it.each([4, 5, 6, 7, 8])('設定 %i 對後，牌盤維持 24 格', pairCount => {
  const tiles = makeBoard(seededRandom('host-options'), pairCount)
  const counts = new Map<string, number>()
  tiles.forEach(tile => counts.set(keyOf(tile), (counts.get(keyOf(tile)) ?? 0) + 1))
  expect(tiles).toHaveLength(CELLS)
  expect([...counts.values()].filter(count => count === 2)).toHaveLength(pairCount)
})

it.each([4, 5, 6, 7, 8])('%i 對模式下的干擾牌均只差一個屬性，重複亂數也能開局', pairCount => {
  for (const random of [() => 0, () => .99, ...Array.from({length: 40}, (_, i) => seededRandom(i))]) {
    const tiles = makeBoard(random, pairCount)
    expect(tiles).toHaveLength(CELLS)
    const count = new Map<string, number>()
    tiles.forEach(t => count.set(keyOf(t), (count.get(keyOf(t)) ?? 0) + 1))
    const pairs = tiles.filter(t => count.get(keyOf(t)) === 2)
    expect(pairs).toHaveLength(2 * pairCount)
    for (const t of tiles.filter(t => count.get(keyOf(t)) === 1)) {
      expect(pairs.some(p => Number(p.sym !== t.sym) + Number(p.color !== t.color) + Number(p.dots !== t.dots) === 1)).toBe(true)
    }
  }
})
