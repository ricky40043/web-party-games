import { describe, expect, it } from 'vitest'
import { buildCustomTrackBeats, CUSTOM_MP3_TRACKS } from '@/sdk/custom-tracks'
import { playableBeat, subdivisionMs } from '@/sdk/beat-evidence'
import { seededRandom } from '@/sdk/random'
import {
  BEAT_MS,
  DanceCopyLogic,
  generateChart,
  chartForTrack,
  generateMusic,
  judgeOffset,
  LEAD_MS,
  MEASURES,
  pointsFor,
  type Note,
} from './logic'

const chart = (...ns: [number, number[]][]): Note[] => ns.map(([t, lanes], id) => ({ id, t, lanes }))

describe('033 舞步模仿', () => {
  it('判定區間：60/120/200 ms 邊界', () => {
    expect(judgeOffset(60)).toBe('perfect')
    expect(judgeOffset(-120)).toBe('great')
    expect(judgeOffset(200)).toBe('good')
    expect(judgeOffset(-201)).toBe('miss')
  })

  it('譜面：BPM 120、在拍點上、同方向至少隔一拍、有雙押、同種子相同', () => {
    const a = generateChart(seededRandom('dance'))
    expect(a).toEqual(generateChart(seededRandom('dance')))
    expect(BEAT_MS).toBe(500)
    expect(a[0].t).toBe(LEAD_MS)
    expect(a[a.length - 1].t).toBeLessThanOrEqual(LEAD_MS + MEASURES * 4 * BEAT_MS)
    expect(a[a.length - 1].lanes).toEqual([2, 3])
    for (const n of a) {
      expect(n.lanes.length === 1 || n.lanes.length === 2).toBe(true)
      expect(new Set(n.lanes).size).toBe(n.lanes.length)
      n.lanes.forEach((l) => expect([0, 1, 2, 3]).toContain(l))
      const halfBeats = (n.t - LEAD_MS) / (BEAT_MS / 2)
      expect(Math.abs(halfBeats - Math.round(halfBeats))).toBeLessThan(0.01)
      if (n.lanes.length === 2) expect(((n.t - LEAD_MS) / BEAT_MS) % 1).toBe(0) // 雙押只在整拍
    }
    for (let lane = 0; lane < 4; lane++) {
      const ts = a.filter((n) => n.lanes.includes(lane)).map((n) => n.t)
      for (let i = 1; i < ts.length; i++) expect(ts[i] - ts[i - 1]).toBeGreaterThanOrEqual(BEAT_MS)
    }
    // 多個種子合起來一定會出現中段的雙押
    const chords = ['a', 'b', 'c', 'd', 'e'].flatMap((s) => generateChart(seededRandom(s)).slice(0, -1)).filter((n) => n.lanes.length === 2)
    expect(chords.length).toBeGreaterThan(0)
    expect(generateMusic(a, seededRandom('m')).length).toBeGreaterThan(a.length)
  })

  it('單鍵：按對方向得分，同一音符只判定一次', () => {
    const g = new DanceCopyLogic(['a'], chart([1000, [0]], [1500, [2]]))
    expect(g.hit('a', 0, 1000)).toMatchObject({ kind: 'judged', judgment: 'perfect', points: 300 })
    expect(g.hit('a', 0, 1010)).toEqual({ kind: 'empty' })
    expect(g.hit('a', 2, 1600)).toMatchObject({ judgment: 'great' })
    expect(g.players.get('a')!.score).toBe(500)
  })

  it('雙押：兩下都按到才算，用誤差較大的那下判定', () => {
    const g = new DanceCopyLogic(['a'], chart([1000, [1, 3]]))
    expect(g.hit('a', 1, 990)).toEqual({ kind: 'partial', noteId: 0, lane: 1 })
    expect(g.players.get('a')!.score).toBe(0)
    // 重複按同一方向不算第二下
    expect(g.hit('a', 1, 1000)).toEqual({ kind: 'empty' })
    expect(g.hit('a', 3, 1100)).toMatchObject({ kind: 'judged', judgment: 'great', points: 200, lanes: [1, 3] })
    expect(g.players.get('a')!.combo).toBe(1)
  })

  it('雙押只按到一個 → 過了判定範圍記為 Miss', () => {
    const g = new DanceCopyLogic(['a'], chart([1000, [0, 2]]))
    g.hit('a', 0, 1000)
    g.sweep(1201)
    const p = g.players.get('a')!
    expect(p.counts.miss).toBe(1)
    expect(p.partial.size).toBe(0)
    expect(g.hit('a', 2, 1150)).toEqual({ kind: 'empty' })
  })

  it('空拍不扣分但中斷連擊；連擊 10 以上 +10%', () => {
    expect(pointsFor('great', 10)).toBe(220)
    const notes = chart(...Array.from({ length: 12 }, (_, i) => [1000 + i * 500, [i % 4]] as [number, number[]]))
    const g = new DanceCopyLogic(['a', 'b'], notes)
    notes.forEach((n) => g.hit('a', n.lanes[0], n.t))
    expect(g.players.get('a')!.score).toBe(10 * 300 + 2 * 330)
    g.hit('b', 0, 1000)
    expect(g.hit('b', 3, 1250)).toEqual({ kind: 'empty' })
    expect(g.players.get('b')!.combo).toBe(0)
    expect(g.players.get('b')!.score).toBe(300)
  })

  it('沒打的音符掃成 Miss；不合法輸入忽略；結束條件；同分', () => {
    const g = new DanceCopyLogic(['a', 'b'], chart([1000, [0]]))
    expect(g.hit('ghost', 0, 1000)).toEqual({ kind: 'ignored' })
    expect(g.hit('a', 4, 1000)).toEqual({ kind: 'ignored' })
    expect(g.hit('a', -1, 1000)).toEqual({ kind: 'ignored' })
    expect(g.sweep(1200)).toEqual([])
    expect(g.sweep(1201).sort()).toEqual(['a', 'b'])
    expect(g.scores()).toEqual({ a: 0, b: 0 })
    expect(g.isOver(1000, 10, 45)).toBe(false)
    expect(g.isOver(0, 45, 45)).toBe(true)
    expect(g.isOver(2701, 3, 45)).toBe(true)
    expect(g.details().a).toContain('0 分')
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
