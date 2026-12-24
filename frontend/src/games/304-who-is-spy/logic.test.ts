import { describe, expect, it } from 'vitest'
import type { RosterPlayer } from '@/sdk/types'
import { SPY_WORDS, SpyEngine, clampRoleCounts } from './logic'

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
})
