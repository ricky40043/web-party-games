import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  ANSWER_SEC,
  figureParts,
  inFrame,
  makeQuestion,
  makeQuestions,
  MIN_DIFF,
  QUESTIONS,
  REVEAL_SEC,
  ShadowMatchLogic,
  silhouette,
  silhouetteDiff,
  type Figure,
  type Question,
} from './logic'

const fig = (mirrored = false): Figure => ({
  body: { kind: 'rect', hw: 2, hh: 2, color: '#000' },
  attachments: [
    { kind: 'tri', anchor: 0, size: 0.5, color: '#f00' },
    { kind: 'circle', anchor: 3, size: 0.5, color: '#0f0' },
    { kind: 'square', anchor: 6, size: 0.5, color: '#00f' },
  ],
  mirrored,
})
const Q: Question = makeQuestion(seededRandom(7))

describe('049 影子配對', () => {
  it('8 題放得進 45 秒', () => {
    expect(QUESTIONS * (ANSWER_SEC + REVEAL_SEC)).toBeLessThanOrEqual(45)
  })

  it('干擾選項的剪影確實與正解不同，且只有一個吻合', () => {
    for (let s = 0; s < 40; s++) {
      for (const q of makeQuestions(seededRandom(s))) {
        expect(q.options).toHaveLength(4)
        const answer = silhouette(q.figure)
        const sils = q.options.map((o) => silhouette(o.figure))
        const matches = sils.filter((t) => silhouetteDiff(t, answer) === 0)
        expect(matches).toHaveLength(1)
        expect(silhouetteDiff(sils[q.answerIndex], answer)).toBe(0)
        expect(q.options[q.answerIndex].variant).toBe('answer')
        sils.forEach((t, i) => {
          if (i !== q.answerIndex) expect(silhouetteDiff(t, answer)).toBeGreaterThanOrEqual(MIN_DIFF)
          sils.forEach((u, j) => j > i && expect(silhouetteDiff(t, u)).toBeGreaterThanOrEqual(MIN_DIFF))
        })
        q.options.forEach((o) => expect(inFrame(o.figure)).toBe(true))
      }
    }
  })

  it('干擾類型：少零件真的少一個、鏡像真的是左右翻轉', () => {
    let mirrors = 0
    for (let s = 0; s < 20; s++) {
      for (const q of makeQuestions(seededRandom(100 + s))) {
        const base = figureParts(q.figure).length
        for (const o of q.options) {
          const n = figureParts(o.figure).length
          if (o.variant === 'missing') expect(n).toBe(base - 1)
          else expect(n).toBe(base)
          if (o.variant === 'mirror') {
            mirrors++
            // 鏡像的剪影再左右翻一次 = 正解
            const m = silhouette(o.figure)
            const a = silhouette(q.figure)
            const R = Math.round(Math.sqrt(a.length))
            const flipped = new Uint8Array(a.length)
            for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) flipped[j * R + i] = m[j * R + (R - 1 - i)]
            expect(silhouetteDiff(flipped, a)).toBeLessThanOrEqual(R) // 只容許格線取樣誤差
          }
        }
      }
    }
    expect(mirrors).toBeGreaterThan(50)
  })

  it('同一個種子出一樣的題目', () => {
    expect(makeQuestions(seededRandom(3))).toEqual(makeQuestions(seededRandom(3)))
  })

  it('剪影比對：鏡像不對稱圖形會不同、相同圖形差 0', () => {
    expect(silhouetteDiff(silhouette(fig()), silhouette(fig()))).toBe(0)
    expect(silhouetteDiff(silhouette(fig()), silhouette(fig(true)))).toBeGreaterThanOrEqual(MIN_DIFF)
  })

  it('答對依先後給分、答錯 0 分鎖住、只算第一次、晚到與非名單不收', () => {
    const g = new ShadowMatchLogic(['a', 'b', 'c', 'd'], [Q])
    expect(g.answer('a', Q.answerIndex, 10)).toBe('ignored') // 還沒出題
    expect(g.begin(1000)).toBe(true)
    const wrong = (Q.answerIndex + 1) % 4
    expect(g.answer('a', Q.answerIndex, 999)).toBe('ignored')
    expect(g.answer('b', Q.answerIndex, 1500)).toBe('ok')
    expect(g.answer('a', Q.answerIndex, 1200)).toBe('ok')
    expect(g.answer('a', wrong, 1300)).toBe('ignored')
    expect(g.answer('c', wrong, 1100)).toBe('wrong')
    expect(g.answer('c', Q.answerIndex, 1150)).toBe('ignored')
    expect(g.answer('x', Q.answerIndex, 1100)).toBe('ignored')
    expect(g.answer('d', 9, 1100)).toBe('ignored')
    expect(g.allAnswered()).toBe(false)
    g.close()
    expect(g.scores()).toEqual({ a: 100, b: 70, c: 0, d: 0 })
    expect(g.finished).toBe(true)
    expect(g.begin(5000)).toBe(false)
  })

  it('同毫秒答對同名次同分', () => {
    const g = new ShadowMatchLogic(['a', 'b', 'c'], [Q])
    g.begin(0)
    g.answer('a', Q.answerIndex, 500)
    g.answer('b', Q.answerIndex, 500)
    g.answer('c', Q.answerIndex, 600)
    expect(g.allAnswered()).toBe(true)
    g.close()
    expect(g.scores()).toEqual({ a: 100, b: 100, c: 50 })
  })

  it('8 題後結束，累計分數與答對題數', () => {
    const qs = makeQuestions(seededRandom(9))
    const g = new ShadowMatchLogic(['a', 'b'], qs)
    for (let i = 0; i < QUESTIONS; i++) {
      expect(g.finished).toBe(false)
      g.begin(i * 1000)
      g.answer('a', qs[i].answerIndex, i * 1000 + 100)
      g.close()
    }
    expect(g.finished).toBe(true)
    expect(g.scores()).toEqual({ a: 800, b: 0 })
    expect(g.details().a).toBe('800 分・答對 8 / 8 題')
  })
})
