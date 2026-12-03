import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { catalogById } from '@/catalog'
import {
  ANSWER_MS,
  COLOR_IDS,
  derangement,
  ANSWER_SECONDS,
  DEFAULT_ANSWER_SECONDS,
  normalizeAnswerSeconds,
  roundDurationSeconds,
  STAGE_QUESTIONS,
  STAGE_TRANSITION_SEC,
  PODIUM_SEC,
  makeRound,
  instructionExamples,
  QUESTIONS,
  REVEAL_SEC,
  speedPoints,
  StroopLogic,
  WRONG_PENALTY,
  type Question,
} from './logic'

const Q: Question = {
  word: 'red',
  ink: 'blue',
  reverse: false,
  answer: 'blue',
  buttons: [
    { id: 'red', bg: 'blue' },
    { id: 'blue', bg: 'green' },
    { id: 'green', bg: 'yellow' },
    { id: 'yellow', bg: 'red' },
  ],
}

describe('047 顏色陷阱', () => {
  it('說明頁用同一個字與字色展示不同階段的正確答案', () => {
    const [ink, word] = instructionExamples()
    expect(ink.word).toBe(word.word)
    expect(ink.ink).toBe(word.ink)
    expect(ink.word).not.toBe(ink.ink)
    expect(ink.reverse).toBe(false)
    expect(word.reverse).toBe(true)
    expect(ink.answer).toBe(ink.ink)
    expect(word.answer).toBe(word.word)
  })

  it('3～5 秒均容納 12 題、階段提示、公布、頒獎，且不超過目錄時限', () => {
    expect(ANSWER_MS).toBe(DEFAULT_ANSWER_SECONDS * 1000)
    for (const seconds of ANSWER_SECONDS) {
      expect(normalizeAnswerSeconds(seconds)).toBe(seconds)
      expect(roundDurationSeconds(seconds)).toBeGreaterThanOrEqual(QUESTIONS * (seconds + REVEAL_SEC) + STAGE_TRANSITION_SEC + PODIUM_SEC)
      expect(roundDurationSeconds(seconds)).toBeLessThanOrEqual(catalogById['047-stroop-color'].duration)
    }
    for (const invalid of [undefined, 2, 6, 3.5, NaN]) {
      expect(normalizeAnswerSeconds(invalid)).toBe(DEFAULT_ANSWER_SECONDS)
    }
  })

  it('錯位排列每個位置都不同', () => {
    const rnd = seededRandom(3)
    for (let i = 0; i < 200; i++) {
      const d = derangement(COLOR_IDS, rnd)
      expect(new Set(d).size).toBe(4)
      d.forEach((v, k) => expect(v).not.toBe(COLOR_IDS[k]))
    }
  })

  it('題目：字與顏色不同、答案符合規則、按鈕 4 色不重複且底色與文字交錯', () => {
    for (let s = 0; s < 100; s++) {
      const round = makeRound(seededRandom(s))
      expect(round).toHaveLength(QUESTIONS)
      expect(round.slice(0, STAGE_QUESTIONS).every((q) => !q.reverse)).toBe(true)
      expect(round.slice(STAGE_QUESTIONS).every((q) => q.reverse)).toBe(true)
      round.forEach((q) => {
        expect(q.word).not.toBe(q.ink)
        expect(q.answer).toBe(q.reverse ? q.word : q.ink)
        expect(new Set(q.buttons.map((b) => b.id)).size).toBe(4)
        expect(new Set(q.buttons.map((b) => b.bg)).size).toBe(4)
        q.buttons.forEach((b) => expect(b.bg).not.toBe(b.id))
        expect(q.buttons.map((b) => b.id)).toContain(q.answer)
      })
    }
  })

  it('各時限的速度分：起始 100、中點 70、截止 40', () => {
    for (const seconds of ANSWER_SECONDS) {
      const ms = seconds * 1000
      expect(speedPoints(0, ms)).toBe(100)
      expect(speedPoints(ms / 2, ms)).toBe(70)
      expect(speedPoints(ms, ms)).toBe(40)
      expect(speedPoints(ms + 100, ms)).toBe(40)
    }
  })

  it('依設定拒絕逾時作答；5 秒模式可在 3 秒後答題', () => {
    for (const seconds of ANSWER_SECONDS) {
      const ms = seconds * 1000
      const g = new StroopLogic(['a', 'b'], ms)
      g.begin(Q)
      expect(g.answer('a', 'blue', ms)).toBe('ok')
      expect(g.answer('b', 'blue', ms + 1)).toBe('ignored')
      expect(g.scores()).toEqual({ a: 40, b: 0 })
    }
    const g = new StroopLogic(['a'], 5000)
    g.begin(Q)
    expect(g.answer('a', 'blue', 4000)).toBe('ok')
    expect(g.scores().a).toBe(52)
  })

  it('答對依速度、答錯 −20、只算第一次、晚到與無效輸入不收', () => {
    const g = new StroopLogic(['a', 'b', 'c', 'd'], 3000)
    g.begin(Q)
    expect(g.answer('a', 'blue', 600)).toBe('ok')
    expect(g.answer('a', 'red', 700)).toBe('ignored')
    expect(g.answer('b', 'red', 300)).toBe('wrong') // 選了字的意思 → 中陷阱
    expect(g.answer('c', 'blue', -50)).toBe('ignored') // 上一題晚到
    expect(g.answer('c', 'purple', 100)).toBe('ignored')
    expect(g.answer('ghost', 'blue', 100)).toBe('ignored')
    expect(g.allAnswered()).toBe(false)
    g.close()
    expect(g.answer('c', 'blue', 100)).toBe('ignored')
    expect(g.scores()).toEqual({ a: 88, b: WRONG_PENALTY, c: 0, d: 0 })
  })

  it('第 2 階段回答字的意思', () => {
    const g = new StroopLogic(['a', 'b'])
    g.begin({ ...Q, reverse: true, answer: 'red' })
    expect(g.answer('a', 'red', 0)).toBe('ok')
    expect(g.answer('b', 'blue', 0)).toBe('wrong')
    expect(g.allAnswered()).toBe(true)
    expect(g.scores()).toEqual({ a: 100, b: -20 })
  })

  it('12 題後結束；分數可為負；同速同分', () => {
    const g = new StroopLogic(['a', 'b', 'c'], 3000)
    for (let i = 0; i < QUESTIONS; i++) {
      expect(g.finished).toBe(false)
      g.begin(Q)
      g.answer('a', 'blue', 1500)
      g.answer('b', 'red', 100)
      g.answer('c', 'blue', 1500)
      g.close()
    }
    expect(g.finished).toBe(true)
    expect(g.scores()).toEqual({ a: 840, b: -240, c: 840 })
    expect(g.details().a).toBe('840 分・答對 12 / 12 題')
  })
})
