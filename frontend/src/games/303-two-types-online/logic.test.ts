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
    for (const n of [3, 4, 5, 6, 7, 8]) for (const questionCount of [3, 5, 8, 10]) {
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

  it('兩人局：主角不得分、輪流當主角，奇數題補 1 題讓猜題次數相同', () => {
    for (const questionCount of [1, 3, 5, 8, 10]) for (let seed = 0; seed < 20; seed++) {
      const engine = new TwoTypesEngine(makePlayers(2), { questionCount, answerSeconds: 30 }, seededRandom(`duel-${seed}`))
      const total = questionCount + (questionCount % 2)
      let last = ''
      do {
        expect(engine.playerView('p1')).toMatchObject({ totalRounds: total, duel: true })
        expect(engine.subjectId).not.toBe(last)
        last = engine.subjectId
        for (const p of engine.players) engine.choose(p.id, 'A')
        expect(engine.stats.get(last)!.lastEarned).toBe(0)
        expect(engine.lastReveal).toMatchObject({ duel: true, subjectBonus: 0 })
      } while (!engine.nextRound())
      expect(engine.round).toBe(total)
      expect([...engine.stats.values()].map((s) => s.subjectCount)).toEqual([total / 2, total / 2])
      expect(Object.values(engine.getResult().scores)).toEqual([75 * total, 75 * total])
    }
  })

  it('人數中途變動：以題目開始時的在場人數決定規則', () => {
    const engine = new TwoTypesEngine(makePlayers(3), { questionCount: 5, answerSeconds: 30 }, seededRandom('change'))
    const answerAll = () => engine.players.filter((p) => engine.online.has(p.id)).forEach((p) => engine.choose(p.id, 'A'))
    // 開始時 3 人，中途剩 2 人 → 這題仍用平均分
    expect(engine.duel).toBe(false)
    const gone = engine.players.find((p) => p.id !== engine.subjectId)!.id
    engine.setOnline(gone, false)
    answerAll()
    expect(engine.stats.get(engine.subjectId)!.lastEarned).toBe(150)
    // 下一題開始時 2 人 → 兩人局；中途重連也不改
    engine.nextRound()
    expect(engine.duel).toBe(true)
    engine.setOnline(gone, true)
    answerAll()
    expect(engine.lastReveal).toMatchObject({ duel: true, subjectBonus: 0, guesserCount: 2 })
    // 再下一題 3 人都在 → 回到平均分
    engine.nextRound()
    expect(engine.duel).toBe(false)
    answerAll()
    expect(engine.stats.get(engine.subjectId)!.lastEarned).toBe(150)
  })

  it('中途變成兩人：從那題起猜題次數也相同，最多只多 1 題', () => {
    for (const questionCount of [3, 5, 8, 10]) for (let leaveAt = 1; leaveAt < questionCount; leaveAt++) for (let seed = 0; seed < 10; seed++) {
      const engine = new TwoTypesEngine(makePlayers(4), { questionCount }, seededRandom(`leave-${seed}`))
      const duelSubjects: string[] = []
      do {
        if (engine.duel) duelSubjects.push(engine.subjectId)
        if (engine.round === leaveAt) ['p2', 'p4'].forEach((id) => engine.setOnline(id, false))
        engine.reveal()
      } while (!engine.nextRound())
      expect(engine.round).toBeLessThanOrEqual(questionCount + 1)
      expect(duelSubjects.filter((id) => id === 'p1')).toHaveLength(duelSubjects.length / 2)
    }
  })

  it('反覆斷線重連也不會一直加題', () => {
    const rnd = seededRandom('flap')
    for (let game = 0; game < 200; game++) {
      const engine = new TwoTypesEngine(makePlayers(3), { questionCount: 10 }, rnd)
      do {
        for (const p of engine.players) engine.setOnline(p.id, rnd() < 0.6)
        engine.reveal()
      } while (!engine.nextRound())
      expect(engine.round).toBeLessThanOrEqual(11)
    }
  })

  it('兩人局不會總是同分，兩人勝率相同', () => {
    const n = 2
    for (const questionCount of [3, 5, 8, 10]) {
      const rnd = seededRandom(`tie-${n}-${questionCount}`)
      const rounds = 3000
      let top = 0, p1 = 0, p2 = 0
      for (let game = 0; game < rounds; game++) {
        const engine = new TwoTypesEngine(makePlayers(n), { questionCount }, rnd)
        do {
          engine.remainingSec = 30 * rnd()
          for (const p of engine.players) engine.choose(p.id, rnd() < 0.5 ? 'A' : 'B')
        } while (!engine.nextRound())
        const s = Object.values(engine.getResult().scores)
        const best = Math.max(...s)
        const winners = s.filter((v) => v === best).length
        if (winners > 1) top++
        if (winners === 1 && s[0] === best) p1++
        if (winners === 1 && s[1] === best) p2++
      }
      expect(top / rounds).toBeLessThan(0.1)
      expect(Math.abs(p1 - p2) / rounds).toBeLessThan(0.05)
    }
  })

  const duel = (n = 2) => {
    const engine = new TwoTypesEngine(makePlayers(n), { questionCount: 4, answerSeconds: 30 }, seededRandom('stall'))
    const [guesser] = engine.players.filter((p) => p.id !== engine.subjectId).map((p) => p.id)
    return { engine, subject: engine.subjectId, guesser }
  }

  it('兩人局主角沒選或斷線：有作答的猜題者拿基本分，沒作答就不給', () => {
    const late = duel()
    late.engine.choose(late.guesser, 'A')
    expect(late.engine.tick(30)).toBe(true)
    expect(late.engine.getResult().scores).toEqual({ [late.guesser]: 100, [late.subject]: 0 })
    expect(late.engine.playerView(late.guesser)).toMatchObject({ subjectChoice: null, earnedPoints: 100 })
    late.engine.reveal() // 重複揭曉不會重複給分
    expect(late.engine.stats.get(late.guesser)!.score).toBe(100)

    const none = duel()
    none.engine.tick(30)
    expect(Object.values(none.engine.getResult().scores)).toEqual([0, 0])

    const left = duel()
    left.engine.choose(left.guesser, 'B')
    left.engine.setOnline(left.subject, false)
    expect(left.engine.phase).toBe('reveal')
    expect(left.engine.getResult().scores).toEqual({ [left.guesser]: 100, [left.subject]: 0 })
  })

  it('兩人局主角拖延不影響對手的速度加成；換題後重新計時', () => {
    const scoreWhen = (subjectWaits: number) => {
      const { engine, subject, guesser } = duel()
      engine.tick(6)
      engine.choose(guesser, 'A')
      engine.tick(subjectWaits)
      engine.choose(subject, 'A')
      return engine.stats.get(guesser)!.score
    }
    expect(scoreWhen(0)).toBe(140) // 剩 24 / 30 秒 → +40
    expect(scoreWhen(23.9)).toBe(140)

    const { engine, subject, guesser } = duel()
    engine.choose(guesser, 'A')
    engine.tick(10)
    engine.reroll(subject)
    engine.tick(15)
    engine.choose(guesser, 'A')
    engine.choose(subject, 'A')
    expect(engine.stats.get(guesser)!.score).toBe(125)
  })

  it('3 人以上維持原規則：主角沒選不給分，速度加成看揭曉時間', () => {
    const none = duel(3)
    none.engine.players.filter((p) => p.id !== none.subject).forEach((p) => none.engine.choose(p.id, 'A'))
    none.engine.tick(30)
    expect(Object.values(none.engine.getResult().scores)).toEqual([0, 0, 0])

    const slow = duel(3)
    slow.engine.players.filter((p) => p.id !== slow.subject).forEach((p) => slow.engine.choose(p.id, 'A'))
    slow.engine.tick(15)
    slow.engine.choose(slow.subject, 'A')
    expect(slow.engine.stats.get(slow.guesser)!.score).toBe(125)
  })
})
