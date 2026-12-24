import { describe, expect, it } from 'vitest'
import type { RosterPlayer } from '@/sdk/types'
import {
  FIRST_CORRECT_BONUS,
  QA_QUESTIONS,
  QADuelEngine,
  REVEAL_SECONDS,
  calcCorrectPoints,
  type QAQuestion,
} from './logic'

function makePlayers(count: number): RosterPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '⚡',
    color: 'blue',
    hex: i % 2 === 0 ? '#f43f5e' : '#38bdf8',
    character: 'cat',
    emoji: '⚡',
  }))
}

function fixedRng(seed = 0.25): () => number {
  let state = seed
  return () => {
    state = (state * 16807 + 0.13) % 1
    return state
  }
}

const SAMPLE_POOL: QAQuestion[] = [
  {
    id: 1,
    category: 'geography',
    difficulty: 'easy',
    question: '哪一個城市是法國的首都？',
    options: ['柏林', '巴黎', '羅馬', '馬德里'],
    correct: '巴黎',
  },
  {
    id: 2,
    category: 'science',
    difficulty: 'easy',
    question: '地球上最常見的氣體是什麼？',
    options: ['氧氣', '氮氣', '二氧化碳', '氫氣'],
    correct: '氮氣',
  },
  {
    id: 3,
    category: 'history',
    difficulty: 'medium',
    question: '文藝復興起源於哪個國家？',
    options: ['法國', '義大利', '英國', '德國'],
    correct: '義大利',
  },
]

describe('313-qa-duel logic', () => {
  it('題庫完整載入無空值、無重複題目且正確答案必在選項中', () => {
    expect(QA_QUESTIONS.length).toBeGreaterThanOrEqual(600)
    const seen = new Set<string>()
    for (const q of QA_QUESTIONS) {
      expect(q.id).toBeGreaterThan(0)
      expect(q.category.trim().length).toBeGreaterThan(0)
      expect(q.difficulty.trim().length).toBeGreaterThan(0)
      expect(q.question.trim().length).toBeGreaterThan(0)
      expect(q.correct.trim().length).toBeGreaterThan(0)
      expect(q.options.length).toBe(4)
      expect(new Set(q.options).size).toBe(4)
      for (const opt of q.options) {
        expect(opt.trim().length).toBeGreaterThan(0)
      }
      expect(q.options).toContain(q.correct)
      expect(seen.has(q.question)).toBe(false)
      seen.add(q.question)
    }
  })

  it('紅藍分隊模式平均分隊並在 GameResult 輸出 teams 對照表', () => {
    const players = makePlayers(5)
    const engine = new QADuelEngine(
      players,
      { questionCount: 2, answerSeconds: 15, teamMode: 1 },
      fixedRng(0.42),
      SAMPLE_POOL,
    )

    const redMembers = players.filter((p) => engine.teamOf(p.id) === 'red')
    const blueMembers = players.filter((p) => engine.teamOf(p.id) === 'blue')
    expect(Math.abs(redMembers.length - blueMembers.length)).toBeLessThanOrEqual(1)
    expect(redMembers.length + blueMembers.length).toBe(5)

    // 第 1 題全員答對並自動揭曉
    const correctIdx = engine.currentQuestion.correctIndex
    for (const p of players) {
      expect(engine.answer(p.id, correctIdx)).toBe(true)
    }
    expect(engine.phase).toBe('reveal')
    const ts = engine.teamSummary()
    expect(ts.redScore + ts.blueScore).toBeGreaterThan(0)

    engine.finish()
    const res = engine.getResult()
    expect(res.teams).toBeDefined()
    expect(Object.keys(res.teams!)).toHaveLength(5)
    for (const p of players) {
      expect(['red', 'blue']).toContain(res.teams![p.id])
      expect(res.details?.[p.id]).toContain(res.teams![p.id] === 'red' ? '紅隊' : '藍隊')
    }
  })

  it('個人對決模式不輸出 teams 欄位', () => {
    const engine = new QADuelEngine(
      makePlayers(3),
      { questionCount: 1, answerSeconds: 15, teamMode: 0 },
      fixedRng(0.2),
      SAMPLE_POOL,
    )
    expect(engine.isTeamMode).toBe(false)
    engine.finish()
    const res = engine.getResult()
    expect(res.teams).toBeUndefined()
    expect(Object.keys(res.scores)).toHaveLength(3)
  })

  it('首位答對者額外 +50 閃電獎，先答錯者不奪走閃電獎', () => {
    const players = makePlayers(4)
    const engine = new QADuelEngine(
      players,
      { questionCount: 2, answerSeconds: 20, teamMode: 0 },
      fixedRng(0.11),
      SAMPLE_POOL,
    )
    const correctIdx = engine.currentQuestion.correctIndex
    const wrongIdx = (correctIdx + 1) % 4

    // p1 先答錯，不應取得閃電獎
    expect(engine.answer('p1', wrongIdx)).toBe(true)
    // p1 重覆作答應被拒絕
    expect(engine.answer('p1', correctIdx)).toBe(false)

    // 過 5 秒後 p2 首位答對（剩 15s / 20s = 0.75）
    engine.tick(5)
    expect(engine.answer('p2', correctIdx)).toBe(true)

    // 過 5 秒後 p3 一般答對（剩 10s / 20s = 0.5）
    engine.tick(5)
    expect(engine.answer('p3', correctIdx)).toBe(true)

    // p4 答錯，全員作答自動揭曉
    expect(engine.answer('p4', wrongIdx)).toBe(true)
    expect(engine.phase).toBe('reveal')

    const expectedP2 = calcCorrectPoints(15, 20, true)
    const expectedP3 = calcCorrectPoints(10, 20, false)
    expect(expectedP2).toBe(100 + Math.round(0.75 * 40) + FIRST_CORRECT_BONUS) // 180
    expect(expectedP3).toBe(100 + Math.round(0.5 * 40)) // 120

    expect(engine.stats.get('p1')!.score).toBe(0)
    expect(engine.stats.get('p2')!.score).toBe(expectedP2)
    expect(engine.stats.get('p2')!.firstCount).toBe(1)
    expect(engine.stats.get('p3')!.score).toBe(expectedP3)
    expect(engine.stats.get('p3')!.firstCount).toBe(0)
    expect(engine.stats.get('p4')!.score).toBe(0)
    expect(engine.lastReveal?.firstCorrectId).toBe('p2')
  })

  it('防作弊：answering 階段絕不洩漏正確答案與對錯給手機', () => {
    const players = makePlayers(3)
    const engine = new QADuelEngine(
      players,
      { questionCount: 2, answerSeconds: 15, teamMode: 1 },
      fixedRng(0.77),
      SAMPLE_POOL,
    )
    const correctIdx = engine.currentQuestion.correctIndex

    // 尚未作答時
    const beforeView = engine.playerView('p1')
    expect(beforeView.phase).toBe('answering')
    expect(beforeView.correctIndex).toBeNull()
    expect(beforeView.correctText).toBeNull()
    expect(beforeView.isCorrect).toBeNull()
    expect(beforeView.earnedPoints).toBe(0)
    expect(beforeView.isFirstCorrect).toBe(false)
    expect(beforeView.firstCorrectName).toBeNull()

    // p1 答對鎖定後，仍在 answering 階段，依然不可洩漏
    expect(engine.answer('p1', correctIdx)).toBe(true)
    const lockedView = engine.playerView('p1')
    expect(lockedView.phase).toBe('answering')
    expect(lockedView.myChoice).toBe(correctIdx)
    expect(lockedView.correctIndex).toBeNull()
    expect(lockedView.correctText).toBeNull()
    expect(lockedView.isCorrect).toBeNull()
    expect(lockedView.earnedPoints).toBe(0)
    expect(lockedView.isFirstCorrect).toBe(false)
    expect(lockedView.firstCorrectName).toBeNull()

    // p2 的視圖也看不到誰答對
    const p2View = engine.playerView('p2')
    expect(p2View.correctIndex).toBeNull()
    expect(p2View.firstCorrectName).toBeNull()

    // 逾時進入揭曉後才公開正確答案與閃電得主
    expect(engine.tick(15)).toBe('reveal')
    const revealedView = engine.playerView('p1')
    expect(revealedView.phase).toBe('reveal')
    expect(revealedView.correctIndex).toBe(correctIdx)
    expect(revealedView.correctText).toBe(engine.currentQuestion.correctText)
    expect(revealedView.isCorrect).toBe(true)
    expect(revealedView.isFirstCorrect).toBe(true)
    expect(revealedView.firstCorrectName).toBe('玩家1')
    expect(revealedView.earnedPoints).toBeGreaterThanOrEqual(150)
  })

  it('揭曉 4 秒後自動進下一題，全部完成後進入 finished 並輸出完整 GameResult', () => {
    const players = makePlayers(2)
    const engine = new QADuelEngine(
      players,
      { questionCount: 2, answerSeconds: 10, teamMode: 0 },
      fixedRng(0.31),
      SAMPLE_POOL,
    )

    // 第 1 題倒數結束進揭曉
    expect(engine.tick(10)).toBe('reveal')
    expect(engine.phase).toBe('reveal')
    expect(engine.revealRemainingSec).toBe(REVEAL_SECONDS)

    // 過 3 秒仍在揭曉
    expect(engine.tick(3)).toBe('none')
    expect(engine.phase).toBe('reveal')

    // 再過 1 秒進第 2 題
    expect(engine.tick(1)).toBe('next')
    expect(engine.round).toBe(2)
    expect(engine.phase).toBe('answering')

    // 第 2 題 p1 答對、p2 答錯直接揭曉
    const c2 = engine.currentQuestion.correctIndex
    engine.answer('p1', c2)
    engine.answer('p2', (c2 + 1) % 4)
    expect(engine.phase).toBe('reveal')

    // 揭曉 4 秒後自動結束整局
    expect(engine.tick(REVEAL_SECONDS)).toBe('finished')
    expect(engine.phase).toBe('finished')

    const res = engine.getResult()
    expect(res.scores.p1).toBeGreaterThan(res.scores.p2)
    expect(res.scores.p2).toBe(0)
    expect(res.details?.p1).toContain('閃電 1')
  })

  it('斷線玩家不卡住提早揭曉流程', () => {
    const players = makePlayers(3)
    const engine = new QADuelEngine(
      players,
      { questionCount: 1, answerSeconds: 15, teamMode: 0 },
      fixedRng(0.5),
      SAMPLE_POOL,
    )
    engine.answer('p1', engine.currentQuestion.correctIndex)
    engine.answer('p2', 0)
    expect(engine.phase).toBe('answering')
    engine.setOnline('p3', false)
    expect(engine.phase).toBe('reveal')
  })
})
