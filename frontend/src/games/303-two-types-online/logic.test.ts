import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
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

  it('全員作答自動揭曉並主角得猜題者平均分', () => {
    const engine = new TwoTypesEngine(makePlayers(3), { questionCount: 2, answerSeconds: 30 }, fixedRng([0]))
    const subjectId = engine.subjectId
    const [g1, g2] = engine.players.filter((p) => p.id !== subjectId)
    engine.choose(subjectId, 'A')
    engine.choose(g1.id, 'A')
    engine.choose(g2.id, 'B')
    expect(engine.phase).toBe('reveal')
    expect(engine.stats.get(g1.id)!.score).toBe(150) // 100 + 滿時間 50
    expect(engine.stats.get(g2.id)!.score).toBe(0)
    expect(engine.stats.get(subjectId)!.score).toBe(75) // (150 + 0) / 2
    expect(engine.lastReveal).toMatchObject({ guesserCount: 2, subjectBonus: 75 })

    engine.nextRound()
    const s2 = engine.subjectId
    const others2 = engine.players.filter((p) => p.id !== s2)
    engine.choose(s2, 'B')
    others2.forEach((p) => engine.choose(p.id, 'A'))
    expect(engine.lastReveal?.subjectBonus).toBe(0) // 全部猜錯，平均 0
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

  it('主角平均分四捨五入；沒作答的人不列入；沒有人作答得 0 分', () => {
    const play = (n: number, picks: (string | null)[], left: number) => {
      const engine = new TwoTypesEngine(makePlayers(n), { questionCount: 1, answerSeconds: 30 }, fixedRng([0]))
      engine.choose(engine.subjectId, 'A')
      engine.players.filter((p) => p.id !== engine.subjectId).forEach((p, i) => picks[i] && engine.choose(p.id, picks[i] as 'A' | 'B'))
      if (engine.phase === 'answering') {
        engine.tick(30 - left)
        engine.reveal()
      }
      return engine.stats.get(engine.subjectId)!.score
    }
    expect(play(4, ['A', 'B', 'B'], 30)).toBe(50) // 150 / 3
    expect(play(4, ['A', 'A', null], 0)).toBe(100) // 兩人都 100，沒作答的人不拉低平均
    expect(play(4, ['A', 'A', 'B'], 30)).toBe(100)
    expect(play(4, ['A', 'B', null], 0.6)).toBe(51) // 101 / 2 = 50.5，四捨五入
    expect(play(4, [null, null, null], 0)).toBe(0)
  })

  it('題數不是人數倍數時，多當一次主角的人總分不會明顯偏高或偏低', () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8]) for (const questionCount of [3, 5, 8, 10]) {
      if (questionCount % n === 0) continue
      const rnd = seededRandom(`303-${n}-${questionCount}`)
      const sum = [0, 0]
      const count = [0, 0]
      for (let game = 0; game < 1500; game++) {
        const engine = new TwoTypesEngine(makePlayers(n), { questionCount }, rnd)
        do {
          engine.remainingSec = 30 * rnd()
          for (const p of engine.players) engine.choose(p.id, rnd() < 0.5 ? 'A' : 'B')
        } while (!engine.nextRound())
        const least = Math.min(...[...engine.stats.values()].map((s) => s.subjectCount))
        for (const s of engine.stats.values()) {
          const k = s.subjectCount > least ? 1 : 0
          sum[k] += s.score
          count[k]++
        }
      }
      const [few, many] = [sum[0] / count[0], sum[1] / count[1]]
      expect(Math.abs(many / few - 1), `${n} 人 ${questionCount} 題`).toBeLessThan(0.06)
    }
  })
})
