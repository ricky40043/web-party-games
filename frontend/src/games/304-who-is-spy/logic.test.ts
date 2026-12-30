import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import type { RosterPlayer } from '@/sdk/types'
import { NO_VOTE_REASON, SPY_WORDS, SpyEngine, clampRoleCounts } from './logic'

function makePlayers(count: number): RosterPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '🕵️',
    color: 'blue',
    hex: '#3b82f6',
    character: 'cat',
    emoji: '🕵️',
  }))
}

function fixedRng(v = 0.01): () => number {
  return () => v
}

describe('304-who-is-spy logic', () => {
  it('載入完整 800 組台灣詞庫', () => {
    expect(SPY_WORDS.length).toBe(800)
    for (const w of SPY_WORDS) {
      expect(w.wordA.trim().length).toBeGreaterThan(0)
      expect(w.wordB.trim().length).toBeGreaterThan(0)
      expect(w.category.trim().length).toBeGreaterThan(0)
    }
  })

  it('2 人開局自動補齊至 4 席（2 位 AI）並夾緊臥底與白板數量', () => {
    expect(clampRoleCounts(4, 3, 2)).toEqual({ spies: 1, blanks: 0 })
    expect(clampRoleCounts(5, 2, 1)).toEqual({ spies: 2, blanks: 0 })
    expect(clampRoleCounts(6, 1, 1)).toEqual({ spies: 1, blanks: 1 })
    const engine = new SpyEngine(makePlayers(2), { spyCount: 1, blankCount: 0 }, fixedRng(0.2))
    expect(engine.seats.length).toBe(4)
    expect(engine.seats.filter((s) => s.isAI).length).toBe(2)
    expect(engine.seats.filter((s) => s.role === 'spy').length).toBe(1)
  })

  it('遊戲進行中只發自己底牌，不洩漏身分與另一組詞彙', () => {
    const engine = new SpyEngine(makePlayers(5), { spyCount: 1, blankCount: 1 }, fixedRng(0.1))
    const spy = engine.seats.find((s) => s.role === 'spy')!
    const blank = engine.seats.find((s) => s.role === 'blank')!
    const spyView = engine.playerView(spy.id)
    expect(spyView.role).toBeNull()
    expect(spyView.myWord).toBe(engine.spyWord)
    expect(spyView.civilianWord).toBeNull()
    const blankView = engine.playerView(blank.id)
    expect(blankView.isBlank).toBe(true)
    expect(blankView.myWord).toBeNull()
  })

  it('發言輪替完畢進投票，投出臥底即判定平民勝利', () => {
    const engine = new SpyEngine(makePlayers(4), { spyCount: 1, blankCount: 0, speakSeconds: 20 }, fixedRng(0.05))
    engine.startSpeaking()
    while (engine.phase === 'speaking') {
      const cur = engine.currentSpeakerId()
      engine.doneSpeaking(cur)
    }
    expect(engine.phase).toBe('voting')
    const spy = engine.seats.find((s) => s.role === 'spy')!
    const civilians = engine.seats.filter((s) => s.role === 'civilian')
    expect(engine.castVote(spy.id, spy.id)).toBe(false) // 不可投自己
    for (const c of civilians) engine.castVote(c.id, spy.id)
    engine.castVote(spy.id, civilians[0].id)
    expect(engine.phase).toBe('vote_result')
    expect(engine.lastVoteResult?.eliminatedId).toBe(spy.id)
    expect(engine.winner).toBe('civilian')
    expect(engine.nextRoundOrFinish()).toBe(true)
    const res = engine.getResult()
    expect(res.scores[civilians[0].id]).toBe(100)
    expect(res.scores[spy.id]).toBe(20)
    expect(res.details![spy.id]).toContain('第 1 輪出局')
    expect(res.details![civilians[0].id]).toContain('存活')
    // 同陣營同勝負但存活與出局不同分，文字要分得出來
    civilians[1].alive = false
    civilians[1].eliminatedRound = 1
    const split = engine.getResult()
    expect(split.scores[civilians[1].id]).toBe(70)
    expect(split.details![civilians[1].id]).not.toBe(split.details![civilians[0].id])
  })

  it('平票首輪無人淘汰，連兩輪平票則強制破冰淘汰', () => {
    const engine = new SpyEngine(makePlayers(4), { spyCount: 1, blankCount: 0 }, fixedRng(0.0))
    engine.startVoting()
    const [a, b, c, d] = engine.seats
    engine.castVote(a.id, b.id)
    engine.castVote(b.id, a.id)
    engine.castVote(c.id, b.id)
    engine.castVote(d.id, a.id)
    expect(engine.lastVoteResult?.isTie).toBe(true)
    expect(engine.lastVoteResult?.eliminatedId).toBeNull()

    engine.startVoting()
    engine.castVote(a.id, b.id)
    engine.castVote(b.id, a.id)
    engine.castVote(c.id, b.id)
    engine.castVote(d.id, a.id)
    expect(engine.lastVoteResult?.forcedBreakTie).toBe(true)
    expect(engine.lastVoteResult?.eliminatedId).not.toBeNull()
  })

  it('斷線玩家自動跳過發言', () => {
    const engine = new SpyEngine(makePlayers(4), { spyCount: 1, blankCount: 0 }, fixedRng(0.1))
    engine.startSpeaking()
    const first = engine.currentSpeakerId()
    engine.setOnline(first, false)
    expect(engine.currentSpeakerId()).not.toBe(first)
  })

  const skipRound = (engine: SpyEngine) => {
    engine.startVoting()
    engine.tick(30)
    expect(engine.phase).toBe('vote_result')
  }

  it.each([4, 5, 8])('%i 人連續兩輪完全沒人投票：提前平手，沒有人出局或得分', (n) => {
    const engine = new SpyEngine(makePlayers(n), { spyCount: 1, blankCount: 0 }, fixedRng(0.1))
    skipRound(engine)
    expect(engine.lastVoteResult).toMatchObject({ noVotes: true, isTie: false, eliminatedId: null })
    expect(engine.draw).toBe(false)
    expect(engine.nextRoundOrFinish()).toBe(false)
    skipRound(engine)
    expect(engine.draw).toBe(true)
    expect(engine.winner).toBeNull()
    expect(engine.seats.every((s) => s.alive)).toBe(true)
    expect(engine.playerView('p1').drawReason).toBe(NO_VOTE_REASON)
    expect(engine.nextRoundOrFinish()).toBe(true)
    engine.forceFinish() // 正式結算會再呼叫一次，不能改判臥底勝
    expect(engine.winner).toBeNull()
    const { scores, details } = engine.getResult()
    expect(Object.values(scores).every((v) => v === 0)).toBe(true)
    expect(Object.values(details!).every((d) => String(d).includes('平手'))).toBe(true)
    expect(NO_VOTE_REASON).toContain('沒有人投票')
    // 同分會並列第 1、照名次拿分，文字不能說「不計分」
    expect(NO_VOTE_REASON).toContain('並列第 1')
    expect(NO_VOTE_REASON).not.toContain('不計分')
  })

  it('中間只要有一個人投票就重新計算', () => {
    const engine = new SpyEngine(makePlayers(6), { spyCount: 1, blankCount: 0 }, fixedRng(0.1))
    const civilians = engine.seats.filter((s) => s.role === 'civilian')
    skipRound(engine)
    engine.nextRoundOrFinish()
    engine.startVoting()
    engine.castVote(civilians[0].id, civilians[1].id)
    engine.tick(30)
    expect(engine.lastVoteResult).toMatchObject({ noVotes: false, eliminatedId: civilians[1].id })
    engine.nextRoundOrFinish()
    skipRound(engine)
    expect(engine.draw).toBe(false)
    engine.nextRoundOrFinish()
    skipRound(engine)
    expect(engine.draw).toBe(true)
  })

  it('沒人投票的那一輪不算平票，下一輪第一次平票不會隨機淘汰', () => {
    const engine = new SpyEngine(makePlayers(4), { spyCount: 1, blankCount: 0 }, fixedRng(0))
    skipRound(engine)
    engine.nextRoundOrFinish()
    engine.startVoting()
    const [a, b, c, d] = engine.seats
    engine.castVote(a.id, b.id)
    engine.castVote(b.id, a.id)
    engine.castVote(c.id, b.id)
    engine.castVote(d.id, a.id)
    expect(engine.lastVoteResult).toMatchObject({ isTie: true, forcedBreakTie: false, eliminatedId: null })
  })

  it('兩次平票中間隔著無票輪，不算連續平票', () => {
    const engine = new SpyEngine(makePlayers(4), { spyCount: 1, blankCount: 0 }, fixedRng(0))
    const [a, b, c, d] = engine.seats
    const tie = () => {
      engine.startVoting()
      engine.castVote(a.id, b.id)
      engine.castVote(b.id, a.id)
      engine.castVote(c.id, b.id)
      engine.castVote(d.id, a.id)
      expect(engine.lastVoteResult).toMatchObject({ isTie: true, forcedBreakTie: false, eliminatedId: null })
    }
    tie()
    engine.nextRoundOrFinish()
    skipRound(engine)
    expect(engine.lastVoteResult?.noVotes).toBe(true)
    engine.nextRoundOrFinish()
    tie()
    expect(engine.aliveSeats()).toHaveLength(4)
  })

  it('有電腦補位時，電腦的票不算有人投票；電腦投出勝負則照勝負算', () => {
    let draws = 0
    for (let seed = 0; seed < 60; seed++) {
      const engine = new SpyEngine(makePlayers(2), { spyCount: 1, blankCount: 0 }, seededRandom(`ai-${seed}`))
      for (let round = 0; round < 2 && !engine.winner; round++) {
        skipRound(engine)
        expect(engine.lastVoteResult!.noVotes).toBe(true)
        if (!engine.winner && !engine.draw) engine.nextRoundOrFinish()
      }
      expect(engine.draw).toBe(!engine.winner)
      if (engine.draw) draws++
    }
    expect(draws).toBeGreaterThan(0)
  })

  it('真人都出局、只剩電腦時照常投完，不會被當成無人投票', () => {
    const engine = new SpyEngine(makePlayers(2), { spyCount: 1, blankCount: 0 }, seededRandom('only-ai'))
    for (const s of engine.seats) if (!s.isAI) s.alive = false
    engine.startVoting()
    expect(engine.lastVoteResult!.noVotes).toBe(false)
    expect(engine.draw).toBe(false)
  })
})
