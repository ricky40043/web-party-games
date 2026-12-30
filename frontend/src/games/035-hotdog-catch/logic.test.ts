import { buildCustomTrackBeats, CUSTOM_MP3_TRACKS } from '@/sdk/custom-tracks'
import { playableTimes } from '@/sdk/beat-evidence'
import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { buildHotdogBeats, chooseHotdogTrack, HOTDOG_TRACKS } from './music'
import {
  BEAT_MS,
  gainFor,
  generateChart,
  HotdogLogic,
  judgeOffset,
  LEAD_BEATS,
  MISS_GRACE_MS,
  POINTS,
  STRAY_PENALTY,
  WINDOW,
  type Note,
} from './logic'

const chart = (...ts: number[]): Note[] => ts.map((t, id) => ({ id, t, kind: 'onion', pitch: 0, sync: false }))

describe('035 熱狗接接樂：譜面', () => {
  it('同一個種子產生相同譜面，排序、落在拍點或半拍上、結束前 2 秒收尾', () => {
    const a = generateChart(seededRandom('r1'), 40)
    const b = generateChart(seededRandom('r1'), 40)
    expect(a).toEqual(b)
    expect(a.length).toBeGreaterThan(30)
    expect(a[0].t).toBeGreaterThanOrEqual(Math.round(LEAD_BEATS * BEAT_MS))
    for (let i = 1; i < a.length; i++) expect(a[i].t - a[i - 1].t).toBeGreaterThanOrEqual(Math.floor(BEAT_MS / 2))
    a.forEach((n) => {
      const beats = n.t / BEAT_MS
      expect(Math.abs(beats * 2 - Math.round(beats * 2))).toBeLessThan(0.01)
      expect(n.t).toBeLessThanOrEqual(38000)
    })
  })

  it('不同種子有變化，而且會出現切分音', () => {
    const a = generateChart(seededRandom('x'), 40)
    const b = generateChart(seededRandom('y'), 40)
    expect(a.map((n) => n.t)).not.toEqual(b.map((n) => n.t))
    const anySync = ['a', 'b', 'c', 'd', 'e'].some((s) => generateChart(seededRandom(s), 40).some((n) => n.sync))
    expect(anySync).toBe(true)
  })

  it('提供 5 首不同風格熱狗主題曲，且每首都有變速與切分快接變化', () => {
    expect(HOTDOG_TRACKS.length).toBeGreaterThanOrEqual(5)
    const titles = new Set<string>()
    for (let slot = 1; slot <= HOTDOG_TRACKS.length; slot++) {
      const track = chooseHotdogTrack('r-hotdog', slot)
      titles.add(track.title)
      const beats = buildHotdogBeats(track, 40)
      expect(beats.length).toBeGreaterThan(50)
      // 確認曲目隨時間漸快（後半拍距小於前半拍距）
      expect(beats[beats.length - 1] - beats[beats.length - 2]).toBeLessThan(beats[1] - beats[0])
      const notes = generateChart(seededRandom('r-hotdog'), 40, (b) => {
        const i = Math.floor(b)
        const a = beats[i] ?? beats[beats.length - 1]
        const c = beats[i + 1] ?? a + 0.5
        return (a + (c - a) * (b - i)) * 1000
      }, track.patterns)
      const hits = new Set(notes.map(n => n.t))
      const drums = new Set<number>()
      beats.forEach((t, i) => {
        if (i < LEAD_BEATS || t > 39.25) return
        if (i % 2 === 0) expect(hits.has(Math.round(t * 1000))).toBe(true)
        drums.add(Math.round(t * 1000))
        drums.add(Math.round((t + (beats[i + 1] - t) * 0.5) * 1000))
      })
      expect(notes.every(n => drums.has(n.t))).toBe(true)
      expect(notes.some((n) => n.sync)).toBe(true)
      const gaps = new Set(notes.slice(1).map((n, i) => Math.round((n.t - notes[i].t) / 40)))
      expect(gaps.size).toBeGreaterThanOrEqual(4)
    }
    expect(titles.size).toBe(HOTDOG_TRACKS.length)
  })
})

describe('035 熱狗接接樂：判定', () => {
  it('判定窗邊界', () => {
    expect(judgeOffset(0)).toBe('perfect')
    expect(judgeOffset(-WINDOW.perfect)).toBe('perfect')
    expect(judgeOffset(WINDOW.perfect + 1)).toBe('great')
    expect(judgeOffset(-WINDOW.great)).toBe('great')
    expect(judgeOffset(WINDOW.great + 1)).toBe('good')
    expect(judgeOffset(WINDOW.good)).toBe('good')
    expect(judgeOffset(WINDOW.good + 1)).toBe('miss')
  })

  it('完美／很棒疊上去、還行只疊半塊，同一個音符只判一次', () => {
    const g = new HotdogLogic(['a'], chart(1000, 2000, 3000))
    const e1 = g.hit('a', 1030)
    expect(e1).toMatchObject({ type: 'judge', judge: 'perfect', gain: POINTS.perfect })
    // 同一音符再按一次：沒有可判的音符 → 亂按
    expect(g.hit('a', 1040)).toEqual({ type: 'stray', playerId: 'a' })
    g.hit('a', 2100) // great
    g.hit('a', 2850) // good
    const p = g.players.get('a')!
    expect(p.counts).toEqual({ perfect: 1, great: 1, good: 1, miss: 0 })
    expect(p.stack.map((s) => s.half)).toEqual([false, false, true])
    expect(g.details().a).toContain('2.5 層')
    expect(g.details().a).toContain(`${g.scores().a} 分`)
  })

  it('連擊加成：連擊越多同一判定越高分，亂按會斷連擊並扣分（不低於 0）', () => {
    expect(gainFor('perfect', 0)).toBe(300)
    expect(gainFor('perfect', 10)).toBe(375)
    expect(gainFor('perfect', 999)).toBe(600)
    const g = new HotdogLogic(['a'], chart(1000, 2000, 3000))
    g.hit('a', 1000)
    g.hit('a', 2000)
    expect(g.players.get('a')!.score).toBe(300 + 308)
    expect(g.players.get('a')!.combo).toBe(2)
    g.hit('a', 2500) // 亂按
    expect(g.players.get('a')!.combo).toBe(0)
    expect(g.players.get('a')!.score).toBe(608 - STRAY_PENALTY)
    const z = new HotdogLogic(['z'], chart(5000))
    z.hit('z', 100)
    expect(z.players.get('z')!.score).toBe(0)
  })

  it('兩個音符都在窗內時判最近的那個', () => {
    const g = new HotdogLogic(['a'], chart(1000, 1316))
    const e = g.hit('a', 1250)
    expect(e).toMatchObject({ type: 'judge', judge: 'great' })
    expect(e && e.type === 'judge' && e.note.id).toBe(1)
  })

  it('沒按到的音符在寬限後判失誤、掉到地上、斷連擊；寬限內晚到的輸入仍可判', () => {
    const g = new HotdogLogic(['a', 'b'], chart(1000, 2000))
    g.hit('a', 1000)
    expect(g.sweep(1000 + WINDOW.good + MISS_GRACE_MS)).toHaveLength(0)
    const misses = g.sweep(1000 + WINDOW.good + MISS_GRACE_MS + 1)
    expect(misses).toHaveLength(1)
    expect(misses[0]).toMatchObject({ playerId: 'b', judge: 'miss' })
    expect(g.players.get('b')!.ground).toEqual(['onion'])
    expect(g.hit('b', 1100)).toEqual({ type: 'stray', playerId: 'b' }) // 已判過不能再判
    expect(g.sweep(5000)).toHaveLength(2)
    expect(g.players.get('a')!.combo).toBe(0)
    expect(g.players.get('a')!.counts.miss).toBe(1)
  })

  it('不認識的玩家忽略；沒按的人 0 分；同分同分數；時間到結束', () => {
    const g = new HotdogLogic(['a', 'b', 'c'], chart(1000))
    expect(g.hit('ghost', 1000)).toBeNull()
    g.hit('a', 1000)
    g.hit('b', 1000)
    expect(g.scores()).toEqual({ a: 300, b: 300, c: 0 })
    expect(g.isOver(39.9, 40)).toBe(false)
    expect(g.isOver(40, 40)).toBe(true)
  })
})

it.each(CUSTOM_MP3_TRACKS)('$id 不套用熱狗原創節奏型，只接原曲實測連拍', spec => {
  const beats = buildCustomTrackBeats(spec, spec.duration)
  const notes = generateChart(seededRandom(spec.id), spec.duration, undefined, undefined, beats)
  const times = playableTimes(beats, Math.round(beats[LEAD_BEATS] * 1000), spec.duration * 1000 - 750)
  expect(notes.map(n => n.t)).toEqual(times.map(n => n.t))
  expect(notes.map(n => n.sync)).toEqual(times.map(n => !Number.isInteger(n.index)))
})
