import { describe, expect, it } from 'vitest'
import type { RosterPlayer } from '@/sdk/types'
import { MEMORY_SCENES } from './scenes'
import { MemoryFlashEngine, QUESTIONS_PER_ROUND, REVEAL_SECONDS, computeScore } from './logic'

function makePlayers(count: number): RosterPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '🧠',
    color: 'blue',
    hex: '#3b82f6',
    character: 'cat',
    emoji: '🧠',
  }))
}

function makeSeededRng(seed = 42): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

describe('309-memory-flash scenes & questions', () => {
  it('至少包含 10 個原創場景且每個 SVG 皆合法、無危險內容或外部資源', () => {
    expect(MEMORY_SCENES.length).toBeGreaterThanOrEqual(10)
    const ids = new Set<string>()
    for (const scene of MEMORY_SCENES) {
      expect(ids.has(scene.id), `duplicate scene id ${scene.id}`).toBe(false)
      ids.add(scene.id)
      expect(scene.title.trim().length).toBeGreaterThan(0)
      expect(scene.theme.trim().length).toBeGreaterThan(0)

      const trimmed = scene.svg.trim()
      expect(trimmed.startsWith('<svg '), scene.id).toBe(true)
      expect(trimmed.endsWith('</svg>'), scene.id).toBe(true)
      expect(trimmed).toContain('viewBox="0 0 800 450"')

      // 真實 XML 解析確認 SVG 標籤完全閉合合法
      const doc = new DOMParser().parseFromString(trimmed, 'image/svg+xml')
      expect(doc.querySelector('parsererror'), scene.id).toBeNull()
      expect(doc.documentElement.tagName.toLowerCase(), scene.id).toBe('svg')

      // 無腳本、事件處理器或外部 URL（排除 SVG 標準 xmlns）
      const strippedXmlns = trimmed.split('http://www.w3.org/2000/svg').join('')
      expect(strippedXmlns).not.toMatch(/https?:\/\//i)
      expect(strippedXmlns).not.toMatch(/javascript:/i)
      expect(strippedXmlns).not.toMatch(/data:image/i)
      expect(strippedXmlns).not.toMatch(/<script/i)
      expect(strippedXmlns).not.toMatch(/\son[a-z]+\s*=/i)
    }
  })

  it('至少包含 30 道題目且每題選項、答案索引與高亮框皆合法', () => {
    const totalQuestions = MEMORY_SCENES.reduce((sum, s) => sum + s.questions.length, 0)
    expect(totalQuestions).toBeGreaterThanOrEqual(30)
    expect(totalQuestions).toBeGreaterThanOrEqual(40)

    const qIds = new Set<string>()
    for (const scene of MEMORY_SCENES) {
      expect(scene.questions.length, scene.id).toBeGreaterThanOrEqual(4)
      for (const q of scene.questions) {
        expect(qIds.has(q.id), `duplicate question id ${q.id}`).toBe(false)
        qIds.add(q.id)
        expect(q.prompt.trim().length).toBeGreaterThan(0)
        expect(q.explanation.trim().length).toBeGreaterThan(0)
        expect(q.options.length).toBe(4)
        expect(new Set(q.options.map((o) => o.trim())).size, q.id).toBe(4)
        expect(q.options.every((o) => o.trim().length > 0), q.id).toBe(true)
        expect([0, 1, 2, 3]).toContain(q.answerIndex)

        const { x, y, w, h } = q.highlight
        expect(x, q.id).toBeGreaterThanOrEqual(0)
        expect(y, q.id).toBeGreaterThanOrEqual(0)
        expect(w, q.id).toBeGreaterThan(0)
        expect(h, q.id).toBeGreaterThan(0)
        expect(x + w, q.id).toBeLessThanOrEqual(800)
        expect(y + h, q.id).toBeLessThanOrEqual(450)
      }
    }
  })
})

describe('309-memory-flash engine', () => {
  it('完整執行 observing → answering → reveal → 下一題 → 下一輪 → finished 狀態轉換', () => {
    const engine = new MemoryFlashEngine(
      makePlayers(3),
      { rounds: 2, observeSeconds: 6, answerSeconds: 10 },
      makeSeededRng(101),
    )

    expect(engine.phase).toBe('observing')
    expect(engine.roundIndex).toBe(0)
    expect(engine.remainingSec).toBe(6)

    // 觀察期倒數完進入第 1 題 answering
    let res = engine.tick(6)
    expect(res.changed).toBe(true)
    expect(engine.phase).toBe('answering')
    expect(engine.questionIndex).toBe(0)
    expect(engine.remainingSec).toBe(10)

    // 第 1 輪共 3 題
    for (let qi = 0; qi < QUESTIONS_PER_ROUND; qi++) {
      expect(engine.phase).toBe('answering')
      expect(engine.questionIndex).toBe(qi)
      res = engine.tick(10)
      expect(res.changed).toBe(true)
      expect(engine.phase).toBe('reveal')
      expect(engine.remainingSec).toBeCloseTo(REVEAL_SECONDS, 4)

      res = engine.tick(REVEAL_SECONDS)
      expect(res.changed).toBe(true)
      if (qi < QUESTIONS_PER_ROUND - 1) {
        expect(engine.phase).toBe('answering')
      } else {
        expect(engine.phase).toBe('observing')
        expect(engine.roundIndex).toBe(1)
      }
    }

    // 第 2 輪跑完進入 finished
    engine.tick(6)
    for (let qi = 0; qi < QUESTIONS_PER_ROUND; qi++) {
      engine.tick(10)
      const doneRes = engine.tick(REVEAL_SECONDS)
      if (qi === QUESTIONS_PER_ROUND - 1) {
        expect(doneRes.finished).toBe(true)
        expect(engine.phase).toBe('finished')
      }
    }
  })

  it('嚴格防作弊：observing 與 answering 階段絕不送出正解索引與解析', () => {
    const engine = new MemoryFlashEngine(
      makePlayers(2),
      { rounds: 2, observeSeconds: 10, answerSeconds: 15 },
      makeSeededRng(7),
    )

    // observing 階段
    const obsView = engine.playerView('p1')
    expect(obsView.phase).toBe('observing')
    expect(obsView.prompt).toBeNull()
    expect(obsView.options).toEqual([])
    expect(obsView.correctIndex).toBeNull()
    expect(obsView.explanation).toBeNull()
    expect(obsView.lastCorrect).toBeNull()

    // answering 階段
    engine.tick(10)
    const ansView = engine.playerView('p1')
    expect(ansView.phase).toBe('answering')
    expect(ansView.prompt).toBeTruthy()
    expect(ansView.options.length).toBe(4)
    expect(ansView.correctIndex).toBeNull()
    expect(ansView.explanation).toBeNull()
    expect(ansView.lastCorrect).toBeNull()
    expect(ansView.lastEarned).toBe(0)

    // 作答後、尚未揭曉前仍不可洩漏正解與是否答對
    const correctIdx = engine.currentQuestion.correctIndex
    const submitRes = engine.submitAnswer('p1', correctIdx)
    expect(submitRes.accepted).toBe(true)
    expect(submitRes.revealed).toBe(false)

    const waitingView = engine.playerView('p1')
    expect(waitingView.myChoice).toBe(correctIdx)
    expect(waitingView.correctIndex).toBeNull()
    expect(waitingView.lastCorrect).toBeNull()
    expect(waitingView.lastEarned).toBe(0)
    expect(waitingView.explanation).toBeNull()

    // 另一位玩家作答觸發 reveal 後才公布正解與解析
    const wrongIdx = (correctIdx + 1) % 4
    const lastRes = engine.submitAnswer('p2', wrongIdx)
    expect(lastRes.revealed).toBe(true)

    const revP1 = engine.playerView('p1')
    expect(revP1.phase).toBe('reveal')
    expect(revP1.correctIndex).toBe(correctIdx)
    expect(revP1.lastCorrect).toBe(true)
    expect(revP1.lastEarned).toBeGreaterThanOrEqual(100)
    expect(revP1.explanation).toBeTruthy()

    const revP2 = engine.playerView('p2')
    expect(revP2.correctIndex).toBe(correctIdx)
    expect(revP2.lastCorrect).toBe(false)
    expect(revP2.lastEarned).toBe(0)
  })

  it('依剩餘時間比率正確計分、忽略重複作答與非法索引', () => {
    expect(computeScore(15, 15)).toBe(150)
    expect(computeScore(7.5, 15)).toBe(125)
    expect(computeScore(0, 15)).toBe(100)
    expect(computeScore(-3, 15)).toBe(100)

    const engine = new MemoryFlashEngine(
      makePlayers(3),
      { rounds: 1, observeSeconds: 6, answerSeconds: 20 },
      makeSeededRng(12),
    )
    engine.startAnsweringNow()
    const correctIdx = engine.currentQuestion.correctIndex

    // 非法索引被拒絕
    expect(engine.submitAnswer('p1', -1).accepted).toBe(false)
    expect(engine.submitAnswer('p1', 4).accepted).toBe(false)
    expect(engine.submitAnswer('p1', 1.5).accepted).toBe(false)
    expect(engine.submitAnswer('unknown', 0).accepted).toBe(false)

    // p1 滿時間答對（150 分），重複作答被忽略
    expect(engine.submitAnswer('p1', correctIdx).accepted).toBe(true)
    expect(engine.submitAnswer('p1', (correctIdx + 1) % 4).accepted).toBe(false)

    // 過了 10 秒後 p2 答對（125 分）
    engine.tick(10)
    expect(engine.submitAnswer('p2', correctIdx).accepted).toBe(true)

    // 再過 10 秒超時，p3 未作答（0 分）
    engine.tick(10)
    expect(engine.phase).toBe('reveal')
    const result = engine.getResult()
    expect(result.scores['p1']).toBe(150)
    expect(result.scores['p2']).toBe(125)
    expect(result.scores['p3']).toBe(0)
    expect(result.details?.['p1']).toBe('答對 1/3 題・150 分')
    expect(result.details?.['p2']).toBe('答對 1/3 題・125 分')
  })

  it('玩家斷線後剩餘在線玩家作答完畢立即揭曉，不會卡死', () => {
    const engine = new MemoryFlashEngine(
      makePlayers(3),
      { rounds: 1, observeSeconds: 5, answerSeconds: 15 },
      makeSeededRng(99),
    )
    engine.startAnsweringNow()
    engine.submitAnswer('p1', 0)
    engine.submitAnswer('p2', 1)
    expect(engine.phase).toBe('answering')

    const revealed = engine.setOnline('p3', false)
    expect(revealed).toBe(true)
    expect(engine.phase).toBe('reveal')
  })
})
