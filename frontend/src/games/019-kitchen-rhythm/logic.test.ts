import { describe, expect, it } from 'vitest'
import { buildCustomTrackBeats, CUSTOM_MP3_TRACKS } from '@/sdk/custom-tracks'
import { playableBeat, subdivisionMs } from '@/sdk/beat-evidence'
import { seededRandom } from '@/sdk/random'
import {
  BEAT_MS,
  KitchenRhythmLogic,
  generateChart,
  chartForTrack,
  generateMusic,
  judgeOffset,
  LEAD_MS,
  MEASURES,
  pointsFor,
  type Note,
} from './logic'

const chart = (...ts: [number, number][]): Note[] => ts.map(([t, lane], id) => ({ id, t, lane }))

describe('019 節奏廚房', () => {
  it('判定區間：60/120/200 ms 邊界', () => {
    expect(judgeOffset(0)).toBe('perfect')
    expect(judgeOffset(-60)).toBe('perfect')
    expect(judgeOffset(61)).toBe('great')
    expect(judgeOffset(-120)).toBe('great')
    expect(judgeOffset(121)).toBe('good')
    expect(judgeOffset(200)).toBe('good')
    expect(judgeOffset(201)).toBe('miss')
  })

  it('譜面：BPM 110、三條軌都會出現、都在拍點上，同一種子相同', () => {
    const a = generateChart(seededRandom('r1'))
    const b = generateChart(seededRandom('r1'))
    expect(a).toEqual(b)
    expect(a[0].t).toBe(LEAD_MS)
    const end = a[a.length - 1].t
    expect(end).toBeLessThan(LEAD_MS + MEASURES * 4 * BEAT_MS)
    expect(BEAT_MS).toBeCloseTo(60000 / 110)
    expect(end / 1000).toBeGreaterThan(30)
    expect(end / 1000).toBeLessThan(38)
    expect(new Set(a.map((n) => n.lane))).toEqual(new Set([0, 1, 2]))
    for (const n of a) {
      expect([0, 1, 2]).toContain(n.lane)
      const halfBeats = (n.t - LEAD_MS) / (BEAT_MS / 2)
      expect(Math.abs(halfBeats - Math.round(halfBeats))).toBeLessThan(0.01)
    }
    // 同軌兩音符至少半拍
    for (const lane of [0, 1, 2]) {
      const ts = a.filter((n) => n.lane === lane).map((n) => n.t)
      for (let i = 1; i < ts.length; i++) expect(ts[i] - ts[i - 1]).toBeGreaterThanOrEqual(BEAT_MS / 2 - 1)
    }
    // 不同種子有變化
    const others = ['x', 'y', 'z', 'w'].map((s) => JSON.stringify(generateChart(seededRandom(s))))
    expect(new Set([JSON.stringify(a), ...others]).size).toBeGreaterThan(1)
    expect(generateMusic(a, seededRandom('m')).length).toBeGreaterThan(a.length)
  })

  it('打中正確軌道得分，同一音符只判定一次', () => {
    const g = new KitchenRhythmLogic(['a'], chart([1000, 0], [2000, 1]))
    expect(g.hit('a', 0, 1030)).toMatchObject({ kind: 'judged', judgment: 'perfect', points: 300 })
    // 再敲一次同一個音符 → 已判定，等於空拍
    expect(g.hit('a', 0, 1040)).toEqual({ kind: 'empty' })
    expect(g.hit('a', 1, 1900)).toMatchObject({ judgment: 'great', points: 200 })
    expect(g.players.get('a')!.score).toBe(500)
    // 第三軌（翻）也能判定
    const h = new KitchenRhythmLogic(['a'], chart([1000, 2]))
    expect(h.hit('a', 2, 870)).toMatchObject({ judgment: 'good', points: 100 })
  })

  it('打錯軌、空拍不扣分但中斷連擊', () => {
    const g = new KitchenRhythmLogic(['a'], chart([1000, 0], [2000, 0], [3000, 0]))
    g.hit('a', 0, 1000)
    g.hit('a', 0, 2000)
    expect(g.players.get('a')!.combo).toBe(2)
    expect(g.hit('a', 1, 2500)).toEqual({ kind: 'empty' })
    const p = g.players.get('a')!
    expect(p.combo).toBe(0)
    expect(p.score).toBe(600)
    expect(p.maxCombo).toBe(2)
  })

  it('超過 200ms 沒打的音符掃成 Miss、中斷連擊，之後不能再打', () => {
    const g = new KitchenRhythmLogic(['a', 'b'], chart([1000, 0], [1600, 0]))
    g.hit('a', 0, 1000)
    expect(g.sweep(1201).sort()).toEqual(['b'])
    expect(g.players.get('b')!.counts.miss).toBe(1)
    expect(g.hit('b', 0, 1150)).toEqual({ kind: 'empty' }) // 已被判 Miss
    expect(g.players.get('a')!.combo).toBe(1)
    g.sweep(5000)
    expect(g.players.get('a')!.combo).toBe(0)
    expect(g.players.get('a')!.counts.miss).toBe(1)
  })

  it('連擊 10 以上每個音符 +10%', () => {
    expect(pointsFor('perfect', 9)).toBe(300)
    expect(pointsFor('perfect', 10)).toBe(330)
    expect(pointsFor('good', 12)).toBe(110)
    expect(pointsFor('miss', 20)).toBe(0)
    const notes = chart(...Array.from({ length: 12 }, (_, i) => [1000 + i * 300, 0] as [number, number]))
    const g = new KitchenRhythmLogic(['a'], notes)
    notes.forEach((n) => g.hit('a', 0, n.t))
    expect(g.players.get('a')!.score).toBe(10 * 300 + 2 * 330)
  })

  it('選最接近的未判定音符', () => {
    const g = new KitchenRhythmLogic(['a'], chart([1000, 0], [1300, 0]))
    expect(g.hit('a', 0, 1200)).toMatchObject({ noteId: 1, judgment: 'great' })
    expect(g.hit('a', 0, 1150)).toMatchObject({ noteId: 0, judgment: 'good' })
  })

  it('不合法輸入忽略；結束條件；同分同分數', () => {
    const g = new KitchenRhythmLogic(['a', 'b'], chart([1000, 0]))
    expect(g.hit('ghost', 0, 1000)).toEqual({ kind: 'ignored' })
    expect(g.hit('a', 3, 1000)).toEqual({ kind: 'ignored' })
    expect(g.hit('a', NaN, 1000)).toEqual({ kind: 'ignored' })
    expect(g.isOver(1000, 1, 40)).toBe(false)
    expect(g.isOver(1000, 40, 40)).toBe(true)
    expect(g.isOver(1000 + 200 + 1501, 3, 40)).toBe(true)
    expect(g.scores()).toEqual({ a: 0, b: 0 })
    g.hit('a', 0, 1000)
    g.hit('b', 0, 1010)
    expect(g.scores()).toEqual({ a: 300, b: 300 })
    expect(g.details().a).toContain('300 分')
  })
})

it.each(CUSTOM_MP3_TRACKS)('$id 全曲整拍不漏，連打僅用已量到的起音', spec => {
  const beats = buildCustomTrackBeats(spec, spec.duration)
  const notes = chartForTrack(seededRandom(spec.id), beats, spec.duration)
  const hits = new Set(notes.map(n => n.t))
  expect(hits.size).toBe(notes.length)
  expect(notes.length).toBeGreaterThan(20)
  const allowed = new Set<number>()
  beats.forEach((sec, i) => {
    if (sec < LEAD_MS / 1000 || sec > spec.duration - 0.75 || !playableBeat(beats, i)) return
    const t = Math.round(sec * 1000)
    expect(hits.has(t)).toBe(true)
    allowed.add(t)
    const half = subdivisionMs(beats, i)
    if (half !== undefined) allowed.add(half)
  })
  expect(notes.every(n => allowed.has(n.t))).toBe(true)
})

it('舊曲每一拍都有鼓聲，從預備結束排到尾奏', () => {
  const beats = Array.from({ length: 80 }, (_, i) => i * 0.5)
  const notes = chartForTrack(seededRandom('legacy'), beats, 40)
  expect(notes.map(n => n.t)).toEqual(beats.slice(4, -1).map(t => t * 1000))
})
