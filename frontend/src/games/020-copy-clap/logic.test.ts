import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { CopyClapLogic, gradeFor, judge, makePattern, MAX_TAPS, NOTE_COUNTS, ROUNDS, type Note } from './logic'

const P: Note[] = [
  { lane: 0, t: 0 },
  { lane: 1, t: 450 },
  { lane: 0, t: 900 },
  { lane: 1, t: 1200 },
]
const taps = (base: number, list: [number, number][]) => list.map(([lane, t]) => ({ lane, t: base + t }))

describe('020 跟我拍拍', () => {
  it('節奏長度依輪數 4→7，兩軌都會出現', () => {
    expect(NOTE_COUNTS).toEqual([4, 5, 6, 7])
    for (let s = 0; s < 30; s++) {
      const p = makePattern(4, seededRandom(s))
      expect(p).toHaveLength(4)
      expect(p[0].t).toBe(0)
      expect(new Set(p.map((n) => n.lane)).size).toBe(2)
      for (let i = 1; i < p.length; i++) expect(p[i].t).toBeGreaterThan(p[i - 1].t)
    }
  })

  it('誤差分級：≤120 3 分、≤220 2 分、≤350 1 分、更遠 0', () => {
    expect(gradeFor(0)).toBe(3)
    expect(gradeFor(120)).toBe(3)
    expect(gradeFor(-121)).toBe(2)
    expect(gradeFor(220)).toBe(2)
    expect(gradeFor(350)).toBe(1)
    expect(gradeFor(351)).toBe(0)
  })

  it('以第一下對齊：晚開始也能拿滿分', () => {
    const j = judge(P, taps(99999, [[0, 0], [1, 450], [0, 900], [1, 1200]]))
    expect(j.points).toBe(12)
    expect(j.perfect).toBe(4)
    expect(j.extra).toBe(0)
  })

  it('時間偏差逐級給分', () => {
    const j = judge(P, taps(0, [[0, 0], [1, 450 + 200], [0, 900 - 300], [1, 1200 + 100]]))
    // 第三下（600ms）離第二個音較近但軌道不同；它同軌對第三個音差 300ms → 1 分
    expect(j.perNote).toEqual([3, 2, 1, 3])
    expect(j.points).toBe(9)
  })

  it('錯軌不給分，多拍每下扣 1', () => {
    const wrong = judge(P, taps(0, [[0, 0], [0, 450], [0, 900], [1, 1200]]))
    expect(wrong.perNote).toEqual([3, 0, 3, 3])
    expect(wrong.points).toBe(9)
    expect(wrong.extra).toBe(0)
    const extra = judge(P, taps(0, [[0, 0], [1, 450], [1, 700], [0, 900], [1, 1200], [0, 3000]]))
    expect(extra.extra).toBe(2)
    expect(extra.points).toBe(10)
  })

  it('沒拍 0 分，亂拍單輪最低 0 分', () => {
    expect(judge(P, []).points).toBe(0)
    expect(judge(P, []).miss).toBe(4)
    const spam = judge(
      P,
      Array.from({ length: 20 }, (_, i) => ({ lane: 1, t: i * 50 })),
    )
    expect(spam.points).toBe(0)
  })

  it('4 輪累計、只在開放時間記錄、上限防灌', () => {
    const g = new CopyClapLogic(['a', 'b'])
    for (let r = 0; r < ROUNDS; r++) {
      g.startRound(P)
      expect(g.tap('a', 0, 0)).toBe(false) // 還在示範
      g.openInput()
      ;[
        [0, 0],
        [1, 450],
        [0, 900],
        [1, 1200],
      ].forEach(([l, t]) => g.tap('a', l, 5000 * r + t))
      g.tap('b', 0, 5000 * r)
      expect(g.tap('ghost', 0, 0)).toBe(false)
      expect(g.tap('a', 3, 0)).toBe(false)
      expect(g.everyoneDone()).toBe(false)
      g.closeRound()
      expect(g.tap('a', 0, 1)).toBe(false)
    }
    expect(g.finished).toBe(true)
    expect(g.scores()).toEqual({ a: 48, b: 12 }) // b 每輪只拍第一下：3 分 × 4 輪
    expect(g.details().a).toContain('完美 16')

    const h = new CopyClapLogic(['a'])
    h.startRound(P)
    h.openInput()
    for (let i = 0; i < MAX_TAPS + 5; i++) h.tap('a', 0, i * 10)
    expect(h.taps.get('a')).toHaveLength(MAX_TAPS)
    expect(h.everyoneDone()).toBe(true)
  })

  it('同分（都沒拍）同分數', () => {
    const g = new CopyClapLogic(['a', 'b'])
    g.startRound(P)
    g.openInput()
    g.closeRound()
    expect(g.scores()).toEqual({ a: 0, b: 0 })
  })
})

it.each(NOTE_COUNTS)('%i 音示範的每個主拍都能拍回，短拍必有前後兩拍', n => {
  for (let seed = 1; seed <= 50; seed++) {
    const pattern = makePattern(n, seededRandom(seed))
    const times = pattern.map(note => note.t)
    expect(times[n-1] % 500).toBe(0)
    for (let t=0; t<=times[n-1]; t+=500) expect(times).toContain(t)
    expect(judge(pattern, pattern.map(note => ({...note,t:note.t+1500}))).perfect).toBe(n)
  }
})
