import { describe, expect, it } from 'vitest'
import type { RosterPlayer } from '@/sdk/types'
import {
  Battle2048Engine,
  MILESTONE_BONUS,
  applyMove,
  canMove,
  slideLineLeft,
  type Grid,
} from './logic'

function makePlayers(count: number): RosterPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '🐶',
    color: 'amber',
    hex: '#f59e0b',
    character: 'dog',
    emoji: '🐶',
  }))
}

function fixedRng(values: number[]): () => number {
  let i = 0
  return () => values[i++ % values.length]
}

describe('312-battle-2048 logic', () => {
  it('單次滑動同格不會二次合併', () => {
    const r1 = slideLineLeft([2, 2, 4, 0])
    expect(r1.line).toEqual([4, 4, 0, 0])
    expect(r1.gained).toBe(4)
    expect(r1.moved).toBe(true)

    const r2 = slideLineLeft([2, 2, 2, 2])
    expect(r2.line).toEqual([4, 4, 0, 0])
    expect(r2.gained).toBe(8)

    const r3 = slideLineLeft([4, 2, 2, 0])
    expect(r3.line).toEqual([4, 4, 0, 0])
    expect(r3.gained).toBe(4)

    const r4 = slideLineLeft([2, 0, 2, 4])
    expect(r4.line).toEqual([4, 4, 0, 0])
    expect(r4.gained).toBe(4)

    const r5 = slideLineLeft([2, 4, 8, 16])
    expect(r5.line).toEqual([2, 4, 8, 16])
    expect(r5.gained).toBe(0)
    expect(r5.moved).toBe(false)
  })

  it('正確支援四方向滑動與合併且不修改原盤面', () => {
    const base: Grid = [
      [2, 2, 4, 0],
      [0, 4, 4, 8],
      [2, 0, 0, 8],
      [2, 0, 0, 0],
    ]
    const snapshot = base.map((row) => [...row])

    const left = applyMove(base, 'left')
    expect(left.grid).toEqual([
      [4, 4, 0, 0],
      [8, 8, 0, 0],
      [2, 8, 0, 0],
      [2, 0, 0, 0],
    ])
    expect(left.gained).toBe(4 + 8)
    expect(left.moved).toBe(true)
    expect(left.mergedCells).toEqual([[0, 0], [1, 0]])

    const right = applyMove(base, 'right')
    expect(right.grid).toEqual([
      [0, 0, 4, 4],
      [0, 0, 8, 8],
      [0, 0, 2, 8],
      [0, 0, 0, 2],
    ])
    expect(right.gained).toBe(12)
    expect(right.mergedCells).toEqual([[0, 2], [1, 2]])

    const up = applyMove(base, 'up')
    expect(up.grid).toEqual([
      [4, 2, 8, 16],
      [2, 4, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ])
    expect(up.gained).toBe(4 + 8 + 16)
    expect(up.mergedCells).toEqual([[0, 0], [0, 2], [0, 3]])

    const down = applyMove(base, 'down')
    expect(down.grid).toEqual([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [2, 2, 0, 0],
      [4, 4, 8, 16],
    ])
    expect(down.gained).toBe(4 + 8 + 16)
    expect(down.mergedCells).toEqual([[3, 0], [3, 2], [3, 3]])

    expect(base).toEqual(snapshot)
  })

  it('正確判定 canMove 卡死狀態', () => {
    const stuckGrid: Grid = [
      [2, 4, 8, 16],
      [32, 64, 128, 256],
      [2, 4, 8, 16],
      [32, 64, 128, 256],
    ]
    expect(canMove(stuckGrid)).toBe(false)

    const withEmpty = stuckGrid.map((r) => [...r])
    withEmpty[3][3] = 0
    expect(canMove(withEmpty)).toBe(true)

    const withHorizMerge = stuckGrid.map((r) => [...r])
    withHorizMerge[1][2] = 64
    expect(canMove(withHorizMerge)).toBe(true)

    const withVertMerge = stuckGrid.map((r) => [...r])
    withVertMerge[2][1] = 64
    expect(canMove(withVertMerge)).toBe(true)
  })

  it('開局每位玩家各有 2 個起始方塊（2 或 4）', () => {
    const players = makePlayers(4)
    const engine = new Battle2048Engine(players, { durationSec: 120, targetTile: 2048 }, fixedRng([0.1, 0.2, 0.3, 0.95]))
    for (const p of players) {
      const board = engine.boards.get(p.id)!
      const tiles = board.grid.flat().filter((v) => v > 0)
      expect(tiles).toHaveLength(2)
      for (const v of tiles) {
        expect([2, 4]).toContain(v)
      }
    }
  })

  it('卡死時重置盤面會保留總分與最高方塊並重新生成 2 格', () => {
    const engine = new Battle2048Engine(makePlayers(2), { durationSec: 90, targetTile: 512 }, fixedRng([0.2, 0.4, 0.6]))
    const st = engine.boards.get('p1')!
    // 未卡死不能重置
    expect(engine.resetBoard('p1')).toBe(false)

    st.grid = [
      [2, 4, 8, 16],
      [32, 64, 128, 256],
      [2, 4, 8, 16],
      [32, 64, 128, 256],
    ]
    st.score = 1234
    st.mergeScore = 1234
    st.maxTile = 256
    st.stuck = true

    expect(engine.resetBoard('p1')).toBe(true)
    expect(st.score).toBe(1234)
    expect(st.maxTile).toBe(256)
    expect(st.resets).toBe(1)
    expect(st.stuck).toBe(false)
    expect(st.grid.flat().filter((v) => v > 0)).toHaveLength(2)
  })

  it('率先合成目標方塊獲得 +500 獎勵，後續達成不重複加給首位獎勵', () => {
    const engine = new Battle2048Engine(makePlayers(3), { durationSec: 120, targetTile: 512 }, fixedRng([0.1]))
    const b1 = engine.boards.get('p1')!
    const b2 = engine.boards.get('p2')!

    b1.grid = [
      [256, 256, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]
    b2.grid = [
      [256, 256, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]

    const out1 = engine.move('p1', 'left')
    expect(out1.moved).toBe(true)
    expect(out1.reachedTargetNow).toBe(true)
    expect(out1.firstToTargetNow).toBe(true)
    expect(b1.score).toBe(512 + MILESTONE_BONUS)
    expect(b1.isFirstToTarget).toBe(true)
    expect(engine.lastMilestone?.playerId).toBe('p1')

    const out2 = engine.move('p2', 'left')
    expect(out2.moved).toBe(true)
    expect(out2.reachedTargetNow).toBe(true)
    expect(out2.firstToTargetNow).toBe(false)
    expect(b2.score).toBe(512)
    expect(b2.isFirstToTarget).toBe(false)

    // 倒數歸零結算與 GameResult 結構驗證
    expect(engine.tick(120)).toBe(true)
    expect(engine.phase).toBe('ended')
    expect(engine.move('p3', 'left').moved).toBe(false)

    const res = engine.getResult()
    expect(res.scores.p1).toBe(512 + MILESTONE_BONUS)
    expect(res.scores.p2).toBe(512)
    expect(res.details?.p1).toContain('首達512')
    expect(res.details?.p2).toContain('達標')
    expect(engine.rankedPlayers()[0].id).toBe('p1')
  })

  it('拒絕無效方向輸入且未移動時不新增方塊也不加步數', () => {
    const engine = new Battle2048Engine(makePlayers(2), { durationSec: 60, targetTile: 512 }, fixedRng([0.1]))
    const st = engine.boards.get('p1')!
    st.grid = [
      [2, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]
    const blocked = engine.move('p1', 'left')
    expect(blocked.moved).toBe(false)
    expect(st.moves).toBe(0)
    expect(st.grid.flat().filter((v) => v > 0)).toHaveLength(1)

    // @ts-expect-error 測試惡意方向輸入防禦
    expect(engine.move('p1', 'diagonal').moved).toBe(false)
  })
})
