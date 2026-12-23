import { buildCustomTrackBeats, CUSTOM_MP3_TRACKS } from '@/sdk/custom-tracks'
import { playableTimes } from '@/sdk/beat-evidence'
import { buildRecordedSchedule, buildConductorSchedule, chooseConductorPiece, CONDUCTOR_PIECES } from './music'
import { describe, expect, it } from 'vitest'
import { beatSchedule, bpmAt, BPM_END, BPM_START, COMBO_BONUS_AT, ConductorLogic, FIRST_BEAT, gradeOf } from './logic'

describe('034 小小指揮家', () => {
  it('節拍表從 90 BPM 漸快到 120 BPM', () => {
    const beats = beatSchedule(40)
    expect(beats[0]).toBe(FIRST_BEAT)
    expect(bpmAt(0, 40)).toBe(BPM_START)
    expect(bpmAt(40, 40)).toBe(BPM_END)
    const first = beats[1] - beats[0]
    const last = beats[beats.length - 1] - beats[beats.length - 2]
    expect(first).toBeCloseTo(60 / 90, 1)
    expect(last).toBeLessThan(first)
    expect(last).toBeGreaterThan(60 / 120 - 0.01)
    for (let i = 1; i < beats.length; i++) expect(beats[i]).toBeGreaterThan(beats[i - 1])
    expect(beats[beats.length - 1]).toBeLessThanOrEqual(40)
  })

  it('判定門檻：≤80 完美、≤160 好、≤250 普通，其他亂揮', () => {
    expect(gradeOf(0)).toBe('perfect')
    expect(gradeOf(80)).toBe('perfect')
    expect(gradeOf(81)).toBe('good')
    expect(gradeOf(160)).toBe('good')
    expect(gradeOf(250)).toBe('ok')
    expect(gradeOf(251)).toBe('miss')
  })

  it('依離最近拍點的時間給 3／2／1 分，提早或延遲都算', () => {
    const g = new ConductorLogic(['a'], 40)
    const b = g.beats
    expect(g.swing('a', b[0] - 0.05, b[0])).toMatchObject({ grade: 'perfect', points: 3, combo: 1, beat: 0, offsetMs: -50 })
    expect(g.swing('a', b[1] + 0.12, b[1] + 0.2)).toMatchObject({ grade: 'good', points: 2, combo: 2 })
    expect(g.swing('a', b[2] - 0.2, b[2])).toMatchObject({ grade: 'ok', points: 1, combo: 3 })
    expect(g.musicians.get('a')!.score).toBe(6)
    expect(g.swing('ghost', b[3], b[3])).toBeNull()
  })

  it('同一拍只算一次，重打與離拍亂揮都會讓連擊歸零', () => {
    const g = new ConductorLogic(['a'], 40)
    const b = g.beats
    g.swing('a', b[0], b[0])
    expect(g.swing('a', b[0] + 0.1, b[0] + 0.1)).toMatchObject({ grade: 'miss', points: 0 })
    expect(g.musicians.get('a')!.combo).toBe(0)
    expect(g.musicians.get('a')!.score).toBe(3)
    g.swing('a', b[1], b[1])
    const mid = (b[1] + b[2]) / 2
    expect(g.swing('a', mid, mid)!.grade).toBe('miss')
    expect(g.musicians.get('a')!.combo).toBe(0)
  })

  it('漏拍會讓連擊歸零（寬限期過後，或打到後面的拍時）', () => {
    const g = new ConductorLogic(['a', 'b'], 40)
    const b = g.beats
    g.swing('a', b[0], b[0])
    g.swing('a', b[1], b[1])
    g.resolve(b[2] + 0.3) // 還在寬限期
    expect(g.musicians.get('a')!.combo).toBe(2)
    g.resolve(b[2] + 0.45)
    expect(g.musicians.get('a')!.combo).toBe(0)
    expect(g.musicians.get('a')!.misses).toBe(1)
    // 跳過一拍直接打下一拍：先算漏拍再加連擊
    const h = new ConductorLogic(['b'], 40)
    h.swing('b', b[0], b[0])
    expect(h.swing('b', b[2], b[2])!.combo).toBe(1)
    expect(h.musicians.get('b')!.misses).toBe(1)
    // 已經算成漏拍的拍，晚到的輸入不能再補
    expect(g.swing('a', b[2], b[3])!.grade).toBe('miss')
  })

  it('雙連快揮稍微提早時，不會被已打過的前一拍誤判為重複亂揮', () => {
    // 模擬快揮拍點 1.00s 與 1.25s（間隔 250ms）
    const g = new ConductorLogic(['a'], 40, [1.0, 1.25, 1.75])
    expect(g.swing('a', 1.0, 1.0)).toMatchObject({ beat: 0, grade: 'perfect', combo: 1 })
    // 下一拍在 1.25s，玩家在 1.11s（幾何較近 1.0s，但距 1.25s 僅 -140ms 在 OK_MS=250ms 內）
    expect(g.swing('a', 1.11, 1.11)).toMatchObject({ beat: 1, grade: 'good', combo: 2, offsetMs: -140 })
    // 下一拍已遠在 1.75s（距 1.30s 為 450ms > OK_MS），重打 1.25s 仍正確判為 miss 斷連擊
    expect(g.swing('a', 1.30, 1.30)).toMatchObject({ grade: 'miss', combo: 0 })
  })

  it(`連擊 ≥ ${COMBO_BONUS_AT} 每拍額外 +1`, () => {
    const g = new ConductorLogic(['a'], 40)
    const b = g.beats
    let last = null
    for (let i = 0; i < COMBO_BONUS_AT; i++) last = g.swing('a', b[i], b[i])
    expect(last).toMatchObject({ combo: COMBO_BONUS_AT, points: 4 })
    expect(g.musicians.get('a')!.score).toBe(3 * (COMBO_BONUS_AT - 1) + 4)
    expect(g.musicians.get('a')!.maxCombo).toBe(COMBO_BONUS_AT)
    expect(g.details().a).toContain(`最高連擊 ${COMBO_BONUS_AT}`)
  })

  it('時間到結束不再計分；同分（都沒揮）同分數', () => {
    const g = new ConductorLogic(['a', 'b'], 40)
    expect(g.isOver(39.9)).toBe(false)
    expect(g.isOver(40)).toBe(true)
    expect(g.swing('a', 39.9, 40)).toBeNull()
    expect(g.scores()).toEqual({ a: 0, b: 0 })
  })
})


it('provides 5 distinct classical pieces with varied meters, tempo ramps, and rhythmic subdivisions', () => {
  expect(CONDUCTOR_PIECES.length).toBeGreaterThanOrEqual(5)
  const meters = new Set<number>()
  for (let slot = 1; slot <= CONDUCTOR_PIECES.length; slot++) {
    const piece = chooseConductorPiece('round-test', slot)
    meters.add(piece.beatsPerBar)
    const { beats, timeline } = buildConductorSchedule(40, 'round-test', slot)
    expect(beats.length).toBeGreaterThan(35)
    expect(beats[0]).toBe(1)
    expect(beats.at(-1)!).toBeLessThan(40)
    // 拍點嚴格遞增，且因變速、快拍與休止留白而具有多種拍距變化（不再是單調等距）
    const intervals = new Set<number>()
    for (let i = 1; i < beats.length; i++) {
      expect(beats[i]).toBeGreaterThan(beats[i - 1])
      intervals.add(Math.round((beats[i] - beats[i - 1]) * 20))
    }
    expect(intervals.size).toBeGreaterThanOrEqual(4)
    expect(timeline.some(b => b.style === 'sub')).toBe(true)
    expect(timeline.some(b => b.strong)).toBe(true)
    // 速度曲線有明顯加快變化
    expect(timeline.at(-1)!.bpm).toBeGreaterThan(timeline[0].bpm)
  }
  // 至少涵蓋 2/4、3/4、4/4 三種不同拍號
  expect(meters).toEqual(new Set([2, 3, 4]))
})

it.each(CUSTOM_MP3_TRACKS)('$id 預備後保留原小節拍號，快揮只對應實測連擊', spec => {
  const beats = buildCustomTrackBeats(spec, spec.duration)
  const timeline = buildRecordedSchedule(beats, spec.bpm, spec.duration)
  const times = playableTimes(beats, 1000, spec.duration * 1000 - 350)
  expect(timeline.map(b => b.t)).toEqual(times.map(n => n.t / 1000))
  timeline.forEach((b, i) => {
    expect(b.strong).toBe(times[i].index % 4 === 0)
    expect(b.style === 'sub').toBe(!Number.isInteger(times[i].index))
  })
})

it.each(CONDUCTOR_PIECES)('$id 每個小節有強拍，四拍子含次強拍，雙連揮先有正拍', piece => {
  for (const bar of piece.barPatterns) {
    expect(bar[0].pos).toBe(0)
    if (piece.beatsPerBar === 4) expect(bar.some(b => b.pos === 2)).toBe(true)
    bar.forEach((beat, i) => {
      if (beat.style === 'sub') expect(bar[i - 1].pos).toBe(beat.pos - 0.5)
    })
  }
})
