import { describe, expect, it } from 'vitest'
import type { RosterPlayer } from '@/sdk/types'
import { CATEGORY_LABELS, TWO_TYPES_QUESTIONS, TwoTypesEngine, categoryLabel } from './logic'

function makePlayers(count: number): RosterPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '🐱',
    color: 'blue',
    hex: '#3b82f6',
    character: 'cat',
    emoji: '🐱',
  }))
}

function fixedRng(values: number[]): () => number {
  let i = 0
  return () => values[i++ % values.length]
}

describe('303-two-types-online logic', () => {
  it('載入完整 600 題台灣爭議題庫且無空欄位', () => {
    expect(TWO_TYPES_QUESTIONS.length).toBe(600)
    for (const q of TWO_TYPES_QUESTIONS) {
      expect(q.category.trim().length).toBeGreaterThan(0)
      expect(q.question.trim().length).toBeGreaterThan(0)
      expect(q.optionA.trim().length).toBeGreaterThan(0)
      expect(q.optionB.trim().length).toBeGreaterThan(0)
    }
  })

  it('所有題庫分類皆有對應中文名稱且不顯示純英文鍵值', () => {
    for (const q of TWO_TYPES_QUESTIONS) {
      expect(CATEGORY_LABELS[q.category]).toBeTruthy()
      const label = categoryLabel(q.category)
      expect(label).not.toBe(q.category)
      expect(/[\u4e00-\u9fff]/.test(label)).toBe(true)
    }
  })

  it('公平輪替主角，不重複連莊', () => {
    const players = makePlayers(4)
    const engine = new TwoTypesEngine(players, { questionCount: 4 }, fixedRng([0.1]))
    const seen = new Set<string>()
    for (let i = 0; i < 4; i++) {
      seen.add(engine.subjectId)
      engine.reveal()
      engine.nextRound()
    }
    expect(seen.size).toBe(4)
  })

  it('answering 階段絕不把主角選項洩漏給其他玩家', () => {
    const engine = new TwoTypesEngine(makePlayers(3), { questionCount: 2, answerSeconds: 30 }, fixedRng([0]))
    const subjectId = engine.subjectId
    const otherId = engine.players.find((p) => p.id !== subjectId)!.id
    expect(engine.choose(subjectId, 'A')).toBe(true)
    const otherView = engine.playerView(otherId)
    expect(otherView.phase).toBe('answering')
    expect(otherView.subjectChoice).toBeNull()
  })

  it('主角換題扣除次數並清空已作答紀錄', () => {
    const engine = new TwoTypesEngine(makePlayers(3), { questionCount: 2, maxRerolls: 2 }, fixedRng([0.2, 0.7, 0.4, 0.9]))
    const subjectId = engine.subjectId
    const otherId = engine.players.find((p) => p.id !== subjectId)!.id
    const firstQ = engine.currentQuestion
    expect(engine.choose(otherId, 'B')).toBe(true)
    expect(engine.reroll(otherId)).toBe(false)
    expect(engine.reroll(subjectId)).toBe(true)
    expect(engine.rerollsLeft).toBe(1)
    expect(engine.answers.size).toBe(0)
    expect(engine.currentQuestion).not.toBe(firstQ)
    expect(engine.reroll(subjectId)).toBe(true)
    expect(engine.reroll(subjectId)).toBe(false)
  })

  it('全員作答自動揭曉並正確計算默契王與最難猜加分', () => {
    const engine = new TwoTypesEngine(makePlayers(3), { questionCount: 2, answerSeconds: 30 }, fixedRng([0]))
    const subjectId = engine.subjectId
    const [g1, g2] = engine.players.filter((p) => p.id !== subjectId)
    engine.choose(subjectId, 'A')
    engine.choose(g1.id, 'A')
    engine.choose(g2.id, 'B')
    expect(engine.phase).toBe('reveal')
    expect(engine.stats.get(g1.id)!.score).toBe(150) // 100 + 滿時間 50
    expect(engine.stats.get(g2.id)!.score).toBe(0)
    expect(engine.stats.get(subjectId)!.score).toBe(30) // 1/2 猜對 => 默契王 +30
    expect(engine.lastReveal?.subjectBonusLabel).toBe('默契王')

    engine.nextRound()
    const s2 = engine.subjectId
    const others2 = engine.players.filter((p) => p.id !== s2)
    engine.choose(s2, 'B')
    others2.forEach((p) => engine.choose(p.id, 'A'))
    expect(engine.lastReveal?.subjectBonusLabel).toBe('最難猜')
    expect(engine.nextRound()).toBe(true)
    const res = engine.getResult()
    expect(Object.keys(res.scores)).toHaveLength(3)
    expect(res.details?.[g1.id]).toContain('分')
  })

  it('主角逾時未作答時不給任何猜題者加分', () => {
    const engine = new TwoTypesEngine(makePlayers(3), { questionCount: 1, answerSeconds: 15 }, fixedRng([0]))
    const others = engine.players.filter((p) => p.id !== engine.subjectId)
    engine.choose(others[0].id, 'A')
    expect(engine.tick(15)).toBe(true)
    expect(engine.phase).toBe('reveal')
    expect(engine.lastReveal?.subjectChoice).toBeNull()
    expect(engine.stats.get(others[0].id)!.score).toBe(0)
  })
})
