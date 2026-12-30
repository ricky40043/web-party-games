import { buildCustomTrackBeats, CUSTOM_MP3_TRACKS } from '@/sdk/custom-tracks'
import { playableTimes } from '@/sdk/beat-evidence'
import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  BEAT_MS,
  gainFor,
  generateChart,
  chartForTrack,
  ITEMS_PER_SANDWICH,
  judgeOffset,
  LEAD_BEATS,
  MISS_GRACE_MS,
  SANDWICH_BONUS,
  SandwichLogic,
  STRAY_PENALTY,
  WINDOW,
  type Note,
} from './logic'

/** 一份三明治：4 個料在 1000/2000/3000/4000，吐司在 5000；第二份從 8000 開始 */
function twoGroups(): Note[] {
  const notes: Note[] = []
  for (let g = 0; g < 2; g++) {
    const base = g * 7000
    for (let k = 0; k < 4; k++) notes.push({ id: notes.length, t: base + 1000 * (k + 1), lane: 0, kind: 'cheese', group: g, pitch: 0 })
    notes.push({ id: notes.length, t: base + 5000, lane: 1, kind: 'bread', group: g, pitch: 0 })
  }
  return notes
}

describe('036 三明治疊疊：譜面', () => {
  it('同種子同譜；每份 4 個料（lane 0）後接 1 片吐司（lane 1）；排序且在時限內', () => {
    const a = generateChart(seededRandom('s1'), 40)
    expect(generateChart(seededRandom('s1'), 40)).toEqual(a)
    expect(a.length % (ITEMS_PER_SANDWICH + 1)).toBe(0)
    const groups = a.length / 5
    expect(groups).toBeGreaterThanOrEqual(8)
    for (let g = 0; g < groups; g++) {
      const part = a.slice(g * 5, g * 5 + 5)
      expect(part.map((n) => n.lane)).toEqual([0, 0, 0, 0, 1])
      expect(part[4].kind).toBe('bread')
      part.forEach((n) => expect(n.group).toBe(g))
    }
    expect(a[0].t).toBe(Math.round(LEAD_BEATS * BEAT_MS))
    for (let i = 1; i < a.length; i++) expect(a[i].t).toBeGreaterThan(a[i - 1].t)
    a.forEach((n) => expect(n.t).toBeLessThanOrEqual(38000))
  })

  it('不同種子有變化', () => {
    const a = generateChart(seededRandom('p'), 40).map((n) => n.t)
    const b = generateChart(seededRandom('q'), 40).map((n) => n.t)
    expect(a).not.toEqual(b)
  })
})

describe('036 三明治疊疊：判定與計分', () => {
  it('判定窗邊界', () => {
    expect(judgeOffset(WINDOW.perfect)).toBe('perfect')
    expect(judgeOffset(-WINDOW.great)).toBe('great')
    expect(judgeOffset(WINDOW.good)).toBe('good')
    expect(judgeOffset(-WINDOW.good - 1)).toBe('miss')
  })

  it('放 4 個料再準時蓋吐司 = 完成一份 +500', () => {
    const g = new SandwichLogic(['a'], twoGroups())
    for (let k = 1; k <= 4; k++) expect(g.hit('a', 0, k * 1000)).toMatchObject({ type: 'judge', judge: 'perfect' })
    expect(g.players.get('a')!.sandwiches[0].layers).toHaveLength(4)
    const e = g.hit('a', 1, 5000 + 100)
    expect(e).toMatchObject({ type: 'judge', judge: 'great', completed: true })
    const p = g.players.get('a')!
    expect(p.completed).toBe(1)
    const expected = gainFor('perfect', 0) + gainFor('perfect', 1) + gainFor('perfect', 2) + gainFor('perfect', 3) + gainFor('great', 4) + SANDWICH_BONUS
    expect(p.score).toBe(expected)
    expect(g.details().a).toContain('1 份三明治')
    expect(g.details().a).toContain(`${expected} 分`)
  })

  it('按錯軌道不會判到另一軌的音符；同一音符只判一次', () => {
    const g = new SandwichLogic(['a'], twoGroups())
    expect(g.hit('a', 1, 1000)).toMatchObject({ type: 'stray', lane: 1 })
    expect(g.hit('a', 0, 2000)).toMatchObject({ type: 'judge' })
    expect(g.hit('a', 0, 2010)).toMatchObject({ type: 'stray', lane: 0, broke: false })
    expect(g.hit('a', 5, 2000)).toBeNull()
    expect(g.hit('ghost', 0, 2000)).toBeNull()
  })

  it('右鍵蓋錯時機：正在做的那份整份散掉，之後蓋上也不算完成，扣分並斷連擊', () => {
    const g = new SandwichLogic(['a'], twoGroups())
    g.hit('a', 0, 1000)
    g.hit('a', 0, 2000)
    const before = g.players.get('a')!.score
    expect(g.hit('a', 1, 2500)).toEqual({ type: 'stray', playerId: 'a', lane: 1, broke: true })
    const p = g.players.get('a')!
    expect(p.sandwiches[0].broken).toBe(true)
    expect(p.combo).toBe(0)
    expect(p.score).toBe(before - STRAY_PENALTY)
    g.hit('a', 0, 3000)
    g.hit('a', 0, 4000)
    expect(g.hit('a', 1, 5000)).toMatchObject({ judge: 'perfect', completed: false })
    expect(p.completed).toBe(0)
    // 下一份不受影響
    for (let k = 1; k <= 4; k++) g.hit('a', 0, 7000 + k * 1000)
    expect(g.hit('a', 1, 12000)).toMatchObject({ completed: true })
    expect(p.completed).toBe(1)
  })

  it('吐司沒按到（寬限後失誤）整份散掉；沒放料就蓋吐司不算完成', () => {
    const g = new SandwichLogic(['a', 'b'], twoGroups())
    for (let k = 1; k <= 4; k++) g.hit('a', 0, k * 1000)
    expect(g.sweep(5000 + WINDOW.good + MISS_GRACE_MS)).toHaveLength(4) // b 的 4 個料
    const ev = g.sweep(5000 + WINDOW.good + MISS_GRACE_MS + 1)
    expect(ev.filter((e) => e.type === 'judge' && e.note.kind === 'bread')).toHaveLength(2)
    expect(ev.find((e) => e.playerId === 'a')).toMatchObject({ judge: 'miss', broke: true })
    expect(g.players.get('a')!.sandwiches[0].broken).toBe(true)
    expect(g.players.get('b')!.counts.miss).toBe(5)

    const h = new SandwichLogic(['c'], twoGroups())
    h.sweep(4000 + WINDOW.good + MISS_GRACE_MS + 1)
    expect(h.hit('c', 1, 5000)).toMatchObject({ judge: 'perfect', completed: false })
    expect(h.players.get('c')!.score).toBe(300)
  })

  it('分數不低於 0；沒按的人 0 分；同分；時間到結束', () => {
    const g = new SandwichLogic(['a', 'b', 'c'], twoGroups())
    g.hit('a', 0, 100)
    expect(g.scores().a).toBe(0)
    g.hit('b', 0, 1000)
    g.hit('c', 0, 1000)
    expect(g.scores()).toEqual({ a: 0, b: 300, c: 300 })
    expect(g.isOver(39.99, 40)).toBe(false)
    expect(g.isOver(40, 40)).toBe(true)
  })
})

const songs = [
  ...CUSTOM_MP3_TRACKS.map(spec => ({ id: spec.id, beats: buildCustomTrackBeats(spec, 40) })),
  { id: 'legacy', beats: Array.from({ length: 75 }, (_, i) => Math.round(i * 60000 / 112) / 1000) },
]
it.each(songs)('$id 每個強拍都有動作，保留完整四料一蓋', ({ id, beats }) => {
  const notes = chartForTrack(seededRandom(id), beats, 40)
  const times = playableTimes(beats, Math.round(beats[LEAD_BEATS] * 1000), 39250)
  const hits = new Set(notes.map(n => n.t))
  const allowed = new Set(times.map(n => n.t))
  expect(notes.length % 5).toBe(0)
  expect(hits.size).toBe(notes.length)
  for (const { t, index } of times) {
    if (index % 2 === 0) expect(hits.has(t)).toBe(true)
  }
  notes.forEach((note, i) => {
    expect(allowed.has(note.t)).toBe(true)
    expect(note.group).toBe(Math.floor(i / 5))
    expect(note.lane).toBe(i % 5 === 4 ? 1 : 0)
    expect(note.kind === 'bread').toBe(note.lane === 1)
  })
})
