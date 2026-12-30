import { describe, expect, it } from 'vitest'
import view from './index.ts?raw'
import type { RosterPlayer } from '@/sdk/types'
import { BINGO_BONUS, LINE_POINTS, MARK_POINTS, PartyBingoEngine, countLines } from './logic'

function makePlayers(count: number): RosterPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '🎱',
    color: 'blue',
    hex: '#3b82f6',
    character: 'cat',
    emoji: '🎱',
  }))
}

function seededRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

describe('308-party-bingo logic', () => {
  it('4×4 與 5×5 盤面皆包含唯一完整號碼 1..N*N', () => {
    for (const size of [4, 5]) {
      const engine = new PartyBingoEngine(makePlayers(4), { boardSize: size, targetLines: 3, callSeconds: 8 }, seededRng(42))
      expect(engine.boardSize).toBe(size)
      expect(engine.maxNumber).toBe(size * size)
      for (const p of engine.allPlayers()) {
        expect(p.card.length).toBe(size * size)
        const sorted = [...p.card].sort((a, b) => a - b)
        expect(sorted).toEqual(Array.from({ length: size * size }, (_, i) => i + 1))
      }
      const uniqueCards = new Set(engine.allPlayers().map((p) => p.card.join(',')))
      expect(uniqueCards.size).toBeGreaterThan(1)
    }
  })

  it('正確計算橫線、直線與雙斜線連線數', () => {
    // 4×4：第 0 橫列 + 第 1 直欄 + 主對角線 + 副對角線
    const row0 = new Set([0, 1, 2, 3])
    expect(countLines(4, row0).count).toBe(1)

    const col1 = new Set([1, 5, 9, 13])
    expect(countLines(4, col1).count).toBe(1)

    const diagA = new Set([0, 5, 10, 15])
    expect(countLines(4, diagA).count).toBe(1)

    const diagB = new Set([3, 6, 9, 12])
    expect(countLines(4, diagB).count).toBe(1)

    const bothDiags = new Set([0, 5, 10, 15, 3, 6, 9, 12])
    expect(countLines(4, bothDiags).count).toBe(2)

    // 5×5：全滿應有 5 橫 + 5 直 + 2 斜 = 12 條
    const all25 = new Set(Array.from({ length: 25 }, (_, i) => i))
    expect(countLines(5, all25).count).toBe(12)

    // 缺一格不可算線
    const almostRow = new Set([0, 1, 2, 3])
    expect(countLines(5, almostRow).count).toBe(0)
  })

  it('開號前允許重洗卡片；開出第 1 球後即鎖定', () => {
    const engine = new PartyBingoEngine(makePlayers(2), { boardSize: 5, targetLines: 3, callSeconds: 8 }, seededRng(101))
    const p1 = engine.getPlayer('p1')!
    const before = p1.card.slice()
    expect(engine.canShuffle).toBe(true)
    expect(engine.shuffleCard('p1')).toBe(true)
    expect(p1.card).not.toEqual(before)

    engine.callNextNumber()
    expect(engine.canShuffle).toBe(false)
    const lockedCard = p1.card.slice()
    expect(engine.shuffleCard('p1')).toBe(false)
    expect(p1.card).toEqual(lockedCard)
  })

  it('僅允許標記已開出號碼，未開號改為許願且不加分', () => {
    const engine = new PartyBingoEngine(makePlayers(2), { boardSize: 4, targetLines: 2, callSeconds: 8 }, seededRng(7))
    const p1 = engine.getPlayer('p1')!
    const called = engine.callNextNumber()!
    const calledIdx = p1.card.indexOf(called)
    const uncalledIdx = p1.card.findIndex((n) => n !== called)
    const uncalledNum = p1.card[uncalledIdx]

    const bad = engine.tapCell('p1', uncalledIdx)
    expect(bad.ok).toBe(false)
    expect(bad.reason).toBe('uncalled')
    expect(p1.marked.has(uncalledIdx)).toBe(false)
    expect(p1.score).toBe(0)
    expect(p1.wishNumber).toBe(uncalledNum)
    expect(engine.wishLeaderboard()).toEqual([{ number: uncalledNum, count: 1 }])

    const good = engine.tapCell('p1', calledIdx)
    expect(good.ok).toBe(true)
    expect(p1.marked.has(calledIdx)).toBe(true)
    expect(p1.score).toBe(MARK_POINTS)

    // 重複點擊同一格不會重複計分
    const dup = engine.tapCell('p1', calledIdx)
    expect(dup.ok).toBe(false)
    expect(dup.reason).toBe('already')
    expect(p1.score).toBe(MARK_POINTS)
  })

  it('playerView 僅含本人盤面，不洩漏他人卡片或剩餘號碼池', () => {
    const engine = new PartyBingoEngine(makePlayers(3), { boardSize: 4, targetLines: 2, callSeconds: 8 }, seededRng(19))
    const view = engine.playerView('p1')!
    expect(view.card).toEqual(engine.getPlayer('p1')!.card)
    expect(view.card).not.toEqual(engine.getPlayer('p2')!.card)
    expect('remainingPool' in view).toBe(false)
    for (const row of view.leaderboard) {
      expect('card' in row).toBe(false)
    }
  })

  it('搶先達 targetLines 連線即加冠軍獎勵並結算 GameResult', () => {
    const engine = new PartyBingoEngine(makePlayers(3), { boardSize: 4, targetLines: 1, callSeconds: 5 }, seededRng(99))
    const p1 = engine.getPlayer('p1')!
    const targetRow = [0, 1, 2, 3].map((idx) => p1.card[idx])

    // 抽出全部號碼直到 p1 第 0 橫列都已開出
    while (targetRow.some((num) => !engine.calledSet.has(num))) {
      engine.callNextNumber()
    }

    for (let i = 0; i < 3; i++) {
      const r = engine.tapCell('p1', i)
      expect(r.ok).toBe(true)
      expect(r.won).toBe(false)
    }
    const winRes = engine.tapCell('p1', 3)
    expect(winRes.ok).toBe(true)
    expect(winRes.newLines).toBe(1)
    expect(winRes.won).toBe(true)
    expect(engine.phase).toBe('finished')
    expect(engine.winnerIds).toEqual(['p1'])

    const result = engine.getResult()
    expect(result.scores.p1).toBe(4 * MARK_POINTS + LINE_POINTS + BINGO_BONUS)
    expect(result.scores.p2).toBe(0)
    expect(result.details?.p1).toContain('1 條連線')
    expect(result.details?.p1).toContain('🏆')

    // 結算後不可再劃記
    expect(engine.tapCell('p2', 0).ok).toBe(false)
  })

  it('tick 自動按時開號，抽空並超過補劃時間後安全結算', () => {
    const engine = new PartyBingoEngine(makePlayers(2), { boardSize: 4, targetLines: 10, callSeconds: 5 }, seededRng(5))
    expect(engine.tick(1.0).calledNumber).toBeNull()
    expect(engine.tick(2.0).calledNumber).not.toBeNull()
    expect(engine.calledNumbers.length).toBe(1)

    // 抽空剩餘 15 球
    for (let i = 0; i < 15; i++) {
      expect(engine.tick(5.0).calledNumber).not.toBeNull()
    }
    expect(engine.poolRemaining).toBe(0)
    expect(engine.phase).toBe('calling')

    const finalTick = engine.tick(20)
    expect(finalTick.finishedNow).toBe(true)
    expect(engine.phase).toBe('finished')
    expect(Object.keys(engine.getResult().scores)).toEqual(['p1', 'p2'])
  })

  it('逾時結算：同為最高分者並列冠軍，不依名字排序；0 分沒有冠軍', () => {
    const engine = new PartyBingoEngine(makePlayers(3), { boardSize: 4, targetLines: 5, callSeconds: 5 }, seededRng(7))
    engine.getPlayer('p2')!.score = 40
    engine.getPlayer('p3')!.score = 40
    engine.getPlayer('p1')!.score = 30
    engine.getPlayer('p1')!.lines = 1
    engine.forceFinish()
    expect(engine.winnerIds).toEqual(['p2', 'p3'])
    expect(engine.leaderboard().map((r) => [r.id, r.rank, r.isWinner])).toEqual([['p2', 1, true], ['p3', 1, true], ['p1', 3, false]])
    expect(engine.playerView('p3')).toMatchObject({ isWinner: true, bingo: false, winnerName: '玩家2、玩家3' })
    const { details } = engine.getResult()
    expect([details!.p1, details!.p2, details!.p3].map((d) => d.includes('🏆'))).toEqual([false, true, true])

    const none = new PartyBingoEngine(makePlayers(2), { boardSize: 4, targetLines: 5, callSeconds: 5 }, seededRng(7))
    none.forceFinish()
    expect(none.winnerIds).toEqual([])
  })
})

it('排行標題列的計分說明靠左接著標題，不會被大螢幕右側的「加入房號」側標蓋住', () => {
  const row = view.slice(0, view.indexOf('🏆 即時排行</span>')).split('<div').at(-1)!
  expect(view.slice(view.indexOf('🏆 即時排行</span>'))).toContain('+10/格')
  expect(row).toContain('justify-content:flex-start')
  expect(row).not.toContain('space-between')
})
