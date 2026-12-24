import { describe, expect, it } from 'vitest'
import type { RosterPlayer } from '@/sdk/types'
import {
  BOPOMOFO_INITIALS,
  BopomofoEngine,
  getComboBank,
  hintList,
  POINTS_CORRECT,
  REVEAL_HOLD_SEC,
  type LetterCount,
} from './logic'

function makePlayers(count: number): RosterPlayer[] {
  const emojis = ['🐼', '🦊', '🐯', '🐸', '🐧', '🦁', '🐰', '🐻']
  const colors = ['#38bdf8', '#fb923c', '#facc15', '#34d399', '#a78bfa', '#f472b6', '#2dd4bf', '#f87171']
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '',
    color: `c${i + 1}`,
    hex: colors[i % colors.length],
    character: `char${i + 1}`,
    emoji: emojis[i % emojis.length],
  }))
}

function makeSeededRng(seed = 42): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

describe('316-bopomofo-blitz combos bank', () => {
  const initialSet = new Set<string>(BOPOMOFO_INITIALS)

  it('涵蓋 2、3、4、5 字合法注音聲母組合且無重複／不雅詞', () => {
    const counts: Record<LetterCount, number> = { 2: 331, 3: 186, 4: 191, 5: 101 }
    const badWords = /他媽的|賣國賊|金正日/
    for (const len of [2, 3, 4, 5] as LetterCount[]) {
      const bank = getComboBank(len)
      expect(bank.length).toBeGreaterThanOrEqual(counts[len])
      const seen = new Set<string>()
      for (const entry of bank) {
        expect(entry.initials.length).toBe(len)
        expect(entry.symbols.length).toBe(len)
        expect([...entry.initials].every((ch) => initialSet.has(ch))).toBe(true)
        expect(seen.has(entry.initials)).toBe(false)
        seen.add(entry.initials)
        expect(entry.hint.trim().length).toBeGreaterThan(0)
        expect(badWords.test(entry.hint)).toBe(false)
      }
    }
  })

  it('連抽題目在題庫用盡前不重複', () => {
    const players = makePlayers(2)
    const engine = new BopomofoEngine(players, { letterCount: 2, rounds: 30, roundSeconds: 15 }, makeSeededRng(7))
    const seen = new Set<string>()
    for (let i = 0; i < 30; i++) {
      const initials = engine.getCurrentComboInitials()
      expect(seen.has(initials)).toBe(false)
      seen.add(initials)
      engine.hostNext()
    }
  })
})

describe('316-bopomofo-blitz solo mode (1 player big-screen host)', () => {
  it('單人模式答對直接 +100 並立即進下一題，且完成最後一題後結算', () => {
    const players = makePlayers(1)
    const engine = new BopomofoEngine(players, { inputMode: 0, letterCount: 3, roundSeconds: 15, rounds: 3 }, makeSeededRng(1))
    expect(engine.isSolo).toBe(true)
    expect(engine.round).toBe(1)

    const r1 = engine.hostCorrect()
    expect(r1.ok).toBe(true)
    expect(r1.winnerId).toBe('p1')
    expect(r1.points).toBe(POINTS_CORRECT)
    expect(r1.finished).toBe(false)
    expect(engine.round).toBe(2)
    expect(engine.getResult().scores.p1).toBe(100)
    expect(engine.lastSummary?.hint.length).toBeGreaterThan(0)

    const skip = engine.hostNext()
    expect(skip.ok).toBe(true)
    expect(engine.round).toBe(3)
    expect(engine.getResult().scores.p1).toBe(100)

    const r3 = engine.hostCorrect()
    expect(r3.ok).toBe(true)
    expect(r3.finished).toBe(true)
    expect(engine.phase).toBe('finished')
    expect(engine.getResult().scores.p1).toBe(200)
    expect(engine.getResult().details.p1).toContain('答對 2 題')
  })

  it('單人模式在進行階段絕不透過快照外洩當題參考答案', () => {
    const players = makePlayers(1)
    const engine = new BopomofoEngine(players, { inputMode: 0, letterCount: 2, rounds: 5 }, makeSeededRng(99))
    const snap = engine.publicSnapshot()
    const view = engine.playerView('p1')
    expect(snap.phase).toBe('playing')
    expect(snap.currentReveal).toBeNull()
    expect(view.reveal).toBeNull()
    expect('hint' in snap).toBe(false)
    expect('hint' in view).toBe(false)
  })
})

describe('316-bopomofo-blitz multiplayer buzz mode (inputMode 0)', () => {
  it('支援搶答順位、擋重複搶答、答錯換下一位與房主判分', () => {
    const players = makePlayers(4)
    const engine = new BopomofoEngine(players, { inputMode: 0, letterCount: 2, roundSeconds: 15, rounds: 5 }, makeSeededRng(12))
    expect(engine.isSolo).toBe(false)

    // 沒人搶答也沒點選手卡片時，hostCorrect 會提示先選人
    const noTarget = engine.hostCorrect()
    expect(noTarget.ok).toBe(false)
    expect(noTarget.reason).toBe('no-target')

    // 搶答順序：p2 先、p4 次之
    expect(engine.submitBuzz('p2').ok).toBe(true)
    expect(engine.submitBuzz('p2').reason).toBe('already-buzzed')
    expect(engine.submitBuzz('p4').ok).toBe(true)
    expect(engine.getActiveBuzzer()?.playerId).toBe('p2')
    expect(engine.playerView('p2').myBuzzOrder).toBe(1)
    expect(engine.playerView('p4').myBuzzOrder).toBe(2)

    // p2 講錯 -> 換下一位 p4 成為第一順位
    const wrong = engine.dismissActiveBuzzer()
    expect(wrong.ok).toBe(true)
    expect(engine.getActiveBuzzer()?.playerId).toBe('p4')
    expect(engine.playerView('p4').myBuzzOrder).toBe(1)

    // 房主一鍵答對 -> p4 +100 並進第 2 題
    const award = engine.hostCorrect()
    expect(award.ok).toBe(true)
    expect(award.winnerId).toBe('p4')
    expect(engine.getResult().scores.p4).toBe(100)
    expect(engine.round).toBe(2)
    expect(engine.buzzQueue.length).toBe(0)

    // 第 2 題房主直接點擊 p3 卡片判分
    const direct = engine.hostCorrect('p3')
    expect(direct.ok).toBe(true)
    expect(direct.winnerId).toBe('p3')
    expect(engine.getResult().scores.p3).toBe(100)
    expect(engine.round).toBe(3)
  })

  it('口頭模式拒絕打字提交；打字模式拒絕搶答按鈕', () => {
    const players = makePlayers(2)
    const oral = new BopomofoEngine(players, { inputMode: 0, letterCount: 2 }, makeSeededRng(3))
    expect(oral.submitWord('p1', '蘋果').reason).toBe('wrong-mode')

    const typing = new BopomofoEngine(players, { inputMode: 1, letterCount: 2 }, makeSeededRng(3))
    expect(typing.submitBuzz('p1').reason).toBe('wrong-mode')
  })
})

describe('316-bopomofo-blitz multiplayer typing mode (inputMode 1)', () => {
  it('檢查純中文與字數、防重複、首位合法提交 +100 並揭曉參考答案', () => {
    const players = makePlayers(3)
    const engine = new BopomofoEngine(players, { inputMode: 1, letterCount: 2, roundSeconds: 15, rounds: 3 }, makeSeededRng(5))

    expect(engine.submitWord('p1', '   ').reason).toBe('empty')
    expect(engine.submitWord('p1', 'ab').reason).toBe('not-chinese')
    expect(engine.submitWord('p1', '蘋果汁').reason).toBe('bad-length')
    expect(engine.wordWall.length).toBeGreaterThan(0)
    expect(engine.wordWall.every((w) => !w.accepted)).toBe(true)

    // 找出本題其中一個參考答案測命中精選詞庫
    const bankEntry = getComboBank(2).find((c) => c.initials === engine.getCurrentComboInitials())!
    const exactWord = hintList(bankEntry.hint)[0]

    const win = engine.submitWord('p2', exactWord)
    expect(win.ok).toBe(true)
    expect(win.winnerId).toBe('p2')
    expect(win.points).toBe(100)
    expect(win.matchedHint).toBe(true)
    expect(engine.phase).toBe('reveal')
    expect(engine.publicSnapshot().currentReveal?.hint).toBe(bankEntry.hint)
    expect(engine.playerView('p1').reveal?.wonByMe).toBe(false)
    expect(engine.playerView('p2').reveal?.wonByMe).toBe(true)

    // 揭曉期間拒絕後續提交
    expect(engine.submitWord('p3', '香蕉').reason).toBe('not-playing')

    // 推進揭曉時間後進第 2 題，重複提交前題已用詞會被阻擋
    expect(engine.tick(REVEAL_HOLD_SEC + 0.1)).toBe('next-round')
    expect(engine.round).toBe(2)
    expect(engine.submitWord('p3', exactWord).reason).toBe('duplicate')
  })
})

describe('316-bopomofo-blitz timer, 8-player scaling & disconnect', () => {
  it('倒數逾時進入揭曉階段，再經過揭曉時間自動換下一題；最後一題結束', () => {
    const players = makePlayers(2)
    const engine = new BopomofoEngine(players, { inputMode: 0, letterCount: 4, roundSeconds: 10, rounds: 2 }, makeSeededRng(21))

    expect(engine.tick(5)).toBe('none')
    expect(engine.remainingSec).toBeCloseTo(5)
    expect(engine.tick(5.1)).toBe('timeout')
    expect(engine.phase).toBe('reveal')
    expect(engine.publicSnapshot().currentReveal?.reason).toBe('timeout')
    expect(engine.publicSnapshot().currentReveal?.hint.length).toBeGreaterThan(0)

    expect(engine.tick(REVEAL_HOLD_SEC + 0.1)).toBe('next-round')
    expect(engine.round).toBe(2)
    expect(engine.tick(10.5)).toBe('timeout')
    expect(engine.tick(REVEAL_HOLD_SEC + 0.1)).toBe('finished')
    expect(engine.phase).toBe('finished')
  })

  it('支援 8 人排名、離線標記與強制結算', () => {
    const players = makePlayers(8)
    const engine = new BopomofoEngine(players, { inputMode: 0, letterCount: 5, roundSeconds: 20, rounds: 8 }, makeSeededRng(88))

    engine.hostCorrect('p7')
    engine.hostCorrect('p7')
    engine.hostCorrect('p3')
    engine.setOnline('p2', false)

    const standings = engine.getStandings()
    expect(standings).toHaveLength(8)
    expect(standings[0].id).toBe('p7')
    expect(standings[0].score).toBe(200)
    expect(standings[1].id).toBe('p3')
    expect(standings[1].score).toBe(100)
    expect(standings.find((r) => r.id === 'p2')?.online).toBe(false)

    engine.forceFinish()
    expect(engine.phase).toBe('finished')
    expect(engine.getResult().scores.p7).toBe(200)
  })
})
