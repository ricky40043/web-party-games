import { describe, expect, it } from 'vitest'
import type { RosterPlayer } from '@/sdk/types'
import {
  TRIVIA_KING_QUESTIONS,
  TriviaKingEngine,
  calcComboBonus,
  calcSpeedBonus,
  type TriviaQuestion,
} from './logic'

function makePlayers(count: number): RosterPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '🧠',
    color: 'blue',
    hex: '#3b82f6',
    character: 'owl',
    emoji: '🦉',
  }))
}

function fixedRng(values: number[]): () => number {
  let i = 0
  return () => values[i++ % values.length]
}

const SAMPLE_BANK: TriviaQuestion[] = [
  { id: 101, category: '科學', question: '測試題1', options: ['A1', 'B1', 'C1', 'D1'], correct: 2, explanation: '詳解1' },
  { id: 102, category: '地理', question: '測試題2', options: ['A2', 'B2', 'C2', 'D2'], correct: 0, explanation: '詳解2' },
  { id: 103, category: '歷史', question: '測試題3', options: ['A3', 'B3', 'C3', 'D3'], correct: 1, explanation: '詳解3' },
  { id: 104, category: '自然', question: '測試題4', options: ['A4', 'B4', 'C4', 'D4'], correct: 3, explanation: '詳解4' },
  { id: 105, category: '天文', question: '測試題5', options: ['A5', 'B5', 'C5', 'D5'], correct: 2, explanation: '詳解5' },
  { id: 106, category: '文化', question: '測試題6', options: ['A6', 'B6', 'C6', 'D6'], correct: 1, explanation: '詳解6' },
  { id: 107, category: '美食', question: '測試題7', options: ['A7', 'B7', 'C7', 'D7'], correct: 0, explanation: '詳解7' },
]

describe('310-trivia-king logic', () => {
  it('完整載入題庫且至少 200 題、欄位皆合法無重複選項', () => {
    expect(TRIVIA_KING_QUESTIONS.length).toBeGreaterThanOrEqual(200)
    expect(TRIVIA_KING_QUESTIONS.length).toBe(1000)
    const idSet = new Set<number>()
    for (const q of TRIVIA_KING_QUESTIONS) {
      expect(idSet.has(q.id)).toBe(false)
      idSet.add(q.id)
      expect(q.category.trim().length).toBeGreaterThan(0)
      expect(q.question.trim().length).toBeGreaterThan(0)
      expect(q.options).toHaveLength(4)
      expect(q.options.every((opt) => typeof opt === 'string' && opt.trim().length > 0)).toBe(true)
      expect(new Set(q.options.map((opt) => opt.trim())).size).toBe(4)
      expect(Number.isInteger(q.correct)).toBe(true)
      expect(q.correct).toBeGreaterThanOrEqual(0)
      expect(q.correct).toBeLessThan(4)
    }
  })

  it('answering 階段嚴格防作弊，絕不洩漏正確答案 index、詳解、票數與對錯', () => {
    const engine = new TriviaKingEngine(makePlayers(3), { questionCount: 5, answerSeconds: 15 }, fixedRng([0.3]))
    const [p1, p2] = engine.players
    expect(engine.submitAnswer(p1.id, engine.currentQuestion.correct)).toBe(true)

    const viewP1 = engine.playerView(p1.id)
    const viewP2 = engine.playerView(p2.id)
    expect(viewP1.phase).toBe('answering')
    expect(viewP1.correctIndex).toBeNull()
    expect(viewP1.explanation).toBeNull()
    expect(viewP1.voteCounts).toBeNull()
    expect(viewP1.votePercents).toBeNull()
    expect(viewP1.myCorrect).toBeNull()
    expect(viewP1.earnedPoints).toBe(0)
    expect(viewP1.myChoice).toBe(engine.currentQuestion.correct)

    expect(viewP2.correctIndex).toBeNull()
    expect(viewP2.explanation).toBeNull()
    expect(viewP2.myChoice).toBeNull()
    expect(viewP2.answeredCount).toBe(1)

    // 進入 reveal 才揭曉答案與詳解
    engine.reveal()
    const revealedP1 = engine.playerView(p1.id)
    expect(revealedP1.correctIndex).toBe(engine.currentQuestion.correct)
    expect(revealedP1.explanation).toBe(engine.currentQuestion.explanation)
    expect(revealedP1.myCorrect).toBe(true)
    expect(revealedP1.voteCounts).not.toBeNull()
    expect(revealedP1.votePercents).not.toBeNull()
  })

  it('正確計算個人速度加成（0~50）', () => {
    expect(calcSpeedBonus(15, 15)).toBe(50)
    expect(calcSpeedBonus(7.5, 15)).toBe(25)
    expect(calcSpeedBonus(0, 15)).toBe(0)
    expect(calcSpeedBonus(-3, 15)).toBe(0)
    expect(calcSpeedBonus(99, 15)).toBe(50)

    const engine = new TriviaKingEngine(makePlayers(2), { questionCount: 2, answerSeconds: 20, comboBonus: 0 }, fixedRng([0.5]), SAMPLE_BANK)
    const [p1, p2] = engine.players
    const ans = engine.currentQuestion.correct
    // p1 秒答（剩 20s → +50）
    engine.submitAnswer(p1.id, ans)
    // p2 過 10 秒才答（剩 10s → +25），全員作答觸發 reveal
    engine.tick(10)
    engine.submitAnswer(p2.id, ans)

    expect(engine.phase).toBe('reveal')
    expect(engine.stats.get(p1.id)!.lastSpeedBonus).toBe(50)
    expect(engine.stats.get(p1.id)!.score).toBe(150)
    expect(engine.stats.get(p2.id)!.lastSpeedBonus).toBe(25)
    expect(engine.stats.get(p2.id)!.score).toBe(125)
  })

  it('正確計算連擊加分（第 2 連擊起 +combo*20，上限 +100）與關閉開關', () => {
    expect(calcComboBonus(0, true)).toBe(0)
    expect(calcComboBonus(1, true)).toBe(0)
    expect(calcComboBonus(2, true)).toBe(40)
    expect(calcComboBonus(3, true)).toBe(60)
    expect(calcComboBonus(4, true)).toBe(80)
    expect(calcComboBonus(5, true)).toBe(100)
    expect(calcComboBonus(7, true)).toBe(100)
    expect(calcComboBonus(5, false)).toBe(0)

    const engine = new TriviaKingEngine(makePlayers(2), { questionCount: 6, answerSeconds: 10, comboBonus: 1 }, fixedRng([0.1, 0.7]), SAMPLE_BANK)
    const [p1, p2] = engine.players

    const expectedComboBonuses = [0, 40, 60, 80, 100, 100]
    let expectedP1Score = 0
    for (let r = 0; r < 6; r++) {
      const correct = engine.currentQuestion.correct
      const wrong = (correct + 1) % 4
      engine.submitAnswer(p1.id, correct)
      engine.submitAnswer(p2.id, r % 2 === 0 ? wrong : correct)
      const bonus = expectedComboBonuses[r]
      expectedP1Score += 100 + 50 + bonus
      expect(engine.stats.get(p1.id)!.combo).toBe(r + 1)
      expect(engine.stats.get(p1.id)!.lastComboBonus).toBe(bonus)
      expect(engine.stats.get(p1.id)!.score).toBe(expectedP1Score)
      if (r >= 1) {
        expect(engine.lastReveal?.comboLeaderIds).toContain(p1.id)
      }
      if (r < 5) engine.nextRound()
    }

    // p2 答錯會中斷連擊
    expect(engine.stats.get(p2.id)!.combo).toBe(1)
    expect(engine.stats.get(p2.id)!.maxCombo).toBe(1)

    // 關閉連擊加分時，即使連續答對也不額外加分
    const noCombo = new TriviaKingEngine(makePlayers(2), { questionCount: 3, answerSeconds: 10, comboBonus: 0 }, fixedRng([0.2]), SAMPLE_BANK)
    for (let r = 0; r < 3; r++) {
      const correct = noCombo.currentQuestion.correct
      noCombo.submitAnswer(noCombo.players[0].id, correct)
      noCombo.tick(10)
      expect(noCombo.stats.get(noCombo.players[0].id)!.lastComboBonus).toBe(0)
      if (r < 2) noCombo.nextRound()
    }
    expect(noCombo.stats.get(noCombo.players[0].id)!.combo).toBe(3)
    expect(noCombo.stats.get(noCombo.players[0].id)!.score).toBe(450)
  })

  it('不重複抽題並正確產出 voteCounts、votePercents 與 GameResult', () => {
    const engine = new TriviaKingEngine(makePlayers(4), { questionCount: 20, answerSeconds: 15, comboBonus: 1 }, fixedRng([0.13, 0.47, 0.89, 0.29]))
    const seenIds = new Set<number>()

    for (let r = 1; r <= 20; r++) {
      expect(seenIds.has(engine.currentQuestion.id)).toBe(false)
      seenIds.add(engine.currentQuestion.id)

      const correct = engine.currentQuestion.correct
      engine.submitAnswer(engine.players[0].id, correct)
      engine.submitAnswer(engine.players[1].id, correct)
      engine.submitAnswer(engine.players[2].id, (correct + 1) % 4)
      engine.submitAnswer(engine.players[3].id, (correct + 2) % 4)

      expect(engine.phase).toBe('reveal')
      expect(engine.lastReveal?.totalAnswered).toBe(4)
      expect(engine.lastReveal?.voteCounts[correct]).toBe(2)
      expect(engine.lastReveal?.votePercents[correct]).toBe(50)

      const done = engine.nextRound()
      expect(done).toBe(r === 20)
    }

    expect(seenIds.size).toBe(20)
    expect(engine.phase).toBe('finished')
    const result = engine.getResult()
    expect(Object.keys(result.scores)).toHaveLength(4)
    expect(result.scores.p1).toBeGreaterThan(result.scores.p3)
    expect(result.details?.p1).toContain('答對 20/20 題')
    expect(result.details?.p1).toContain('連擊')
  })

  it('逾時未作答自動揭曉且會重設連擊', () => {
    const engine = new TriviaKingEngine(makePlayers(2), { questionCount: 2, answerSeconds: 10 }, fixedRng([0.4]), SAMPLE_BANK)
    const [p1] = engine.players
    engine.submitAnswer(p1.id, engine.currentQuestion.correct)
    expect(engine.tick(10)).toBe(true)
    expect(engine.phase).toBe('reveal')
    expect(engine.stats.get(p1.id)!.combo).toBe(1)
    expect(engine.stats.get('p2')!.combo).toBe(0)
    expect(engine.stats.get('p2')!.lastEarned).toBe(0)
  })
})
