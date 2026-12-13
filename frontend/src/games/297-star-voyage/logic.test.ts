import { describe, expect, it } from 'vitest'
import { CATCH_ZONE_DEGREES, geometry, targetPoint } from './visual'
import {
  acceptEntries, aimAt, catchDistance, catchTurn, makeChart, stats, VoyageJudge, wrap,
  type Grade, type Note,
} from './logic'

const chart0NoHazards = (charts: Note[][]) => charts.every(c => c.every(n => ['tap', 'slide', 'miniSlide', 'catch', 'flick', 'rotate'].includes(n.kind)) && c.filter(n => n.kind === 'catch').length >= 4)
const note = (kind: Note['kind'], extra: Partial<Note> = {}): Note => ({ id: 0, t: 1000, kind, angle: 0, ...extra })
const point = (angle = 0, radius = 1) => ({ angle, radius })

describe('star voyage rotation and rhythm', () => {
  it('charts the six gestures on the audible beats, including both ends of a hold', () => {
    const beats = Array.from({ length: 80 }, (_, i) => i * .493 + Math.sin(i) * .006)
    const grid = new Set(beats.map(t => Math.round(t * 1000)))
    const charts = [1, 2, 3, 4].map(difficulty => makeChart(beats, difficulty))
    expect(charts[1].slice(0, 7).map(n => n.kind)).toEqual(['tap', 'tap', 'slide', 'catch', 'tap', 'tap', 'rotate'])
    // Default difficulty: every beat in the playable span is a press, a release or a turn.
    const playable = [...grid].filter(t => t >= 2100 && t <= 38500)
    const used = new Set(charts[1].flatMap(n => n.end === undefined ? [n.t] : [n.t, n.end]))
    expect(playable.every(t => used.has(t))).toBe(true)
    expect(charts[0].length).toBeLessThan(charts[1].length)
    for (const chart of charts) {
      expect(chart.every((n, i) => n.id === i && grid.has(n.t) && (n.end === undefined || n.t < n.end && grid.has(n.end)))).toBe(true)
      expect(chart.filter(n => n.kind === 'rotate').map(n => n.dir)).toEqual(expect.arrayContaining([1, -1]))
    }
    expect(chart0NoHazards(charts)).toBe(true)
    expect(charts[2].some(n => n.kind === 'miniSlide')).toBe(true)
    expect(charts[3].some(n => n.combined && n.kind === 'flick')).toBe(true)
    expect(charts[3].length).toBeGreaterThan(charts[0].length)
  })

  it('judges two thumbs independently by time, anywhere on the screen', () => {
    const a = note('tap', { angle: 35 }), b = note('tap', { id: 1, angle: -145 })
    const judge = new VoyageJudge([a, b])
    judge.press(0, point(0, .4), 700)
    expect(judge.judged.size).toBe(0)
    judge.press(1, point(90, .2), 1000)
    judge.press(2, point(-120, 1.4), 1010)
    expect(stats([a, b], judge.judged)).toMatchObject({ score: 1000000, combo: 2 })
  })

  it('draws a true circle taller than the landscape phone, turning the world against the roll', () => {
    const { cx, cy, r, rx } = geometry(844, 390, true)
    expect(rx).toBe(r)
    expect(r * 2).toBeGreaterThan(390)
    expect(r * 2).toBeLessThan(844)
    for (const angle of [0, 180, -39, 214]) {
      const target = targetPoint(note('tap', { angle }), 30, cx, cy, r, 1000)
      const aim = aimAt(target.x, target.y, cx, cy, r)
      expect(wrap(aim.angle - (angle - 30))).toBeCloseTo(0)
      expect(aim.radius).toBeCloseTo(1)
    }
    expect(Math.abs(catchTurn(50, 50 - CATCH_ZONE_DEGREES / 2))).toBeLessThanOrEqual(CATCH_ZONE_DEGREES)
  })

  it('only grants a hold after the tail and reports early release', () => {
    const n = note('slide', { end: 1500, endAngle: 0 })
    const judge = new VoyageJudge([n])
    judge.press(1, point(), 930)
    judge.tick(1000)
    expect(judge.holds.has(0)).toBe(true)
    expect(judge.judged.size).toBe(0)
    judge.tick(1250)
    judge.tick(1500)
    expect(judge.judged.get(0)).toBe('perfect+')
    const release = new VoyageJudge([n])
    release.press(1, point(), 930)
    release.tick(1000)
    release.release(1)
    release.tick(1066)
    expect(release.judged.get(0)).toBe('miss')
  })

  it('accepts a catch at either collector without touch, using the angle on the beat', () => {
    expect(catchDistance(180, 0)).toBe(0)
    const n = note('catch', { angle: 225 })
    const judge = new VoyageJudge([n])
    judge.sample(40, 990)
    judge.sample(50, 1010)
    judge.tick(1011)
    expect(judge.judged.get(0)).toBe('perfect+')
    const wrong = new VoyageJudge([n])
    wrong.sample(-20, 999)
    wrong.tick(1000)
    wrong.tick(1160)
    expect(wrong.judged.get(0)).toBe('miss')
  })

  it('recognizes a timely quick turn, and rejects wrong-way, early and slow turns', () => {
    const n = note('rotate', { dir: 1 })
    for (const [time, ending, result] of [[850, 32, 'perfect+'], [850, -32, 'miss'], [400, 32, 'miss']] as const) {
      const judge = new VoyageJudge([n])
      judge.sample(0, time)
      judge.sample(ending, 1000)
      judge.tick(1160)
      expect(judge.judged.get(0)).toBe(result)
    }
    const early = new VoyageJudge([n])
    early.sample(0, 600)
    early.sample(32, 740)
    early.sample(32, 980)
    early.tick(1160)
    expect(early.judged.get(0)).toBe('miss')
    expect(wrap(-179 - 179)).toBe(2)
  })

  it('requires a real swipe, and simultaneous catch and touch on a combined note', () => {
    const judge = new VoyageJudge([note('flick', { combined: true })])
    judge.press(1, point(), 1000)
    judge.move(1, point(2), 1000, 10)
    expect(judge.judged.size).toBe(0)
    judge.move(1, point(4), 1010, 16)
    expect(judge.judged.get(0)).toBe('perfect+')
    const wrong = new VoyageJudge([note('tap', { angle: 45, combined: true })])
    wrong.sample(-20, 990)
    wrong.press(1, point(45), 1000)
    wrong.tick(1160)
    expect(wrong.judged.get(0)).toBe('miss')
  })

  it('rejects malformed, repeated and premature packets, including a hold reported before its tail', () => {
    const n = note('slide', { end: 1500 })
    const judged = new Map<number, Grade>()
    expect(acceptEntries([n], judged, [[0, 'perfect+']], 100)).toEqual([])
    expect(acceptEntries([n], judged, [[0, 'perfect+']], 1100)).toEqual([])
    expect(acceptEntries([n], judged, [[0, 'perfect+'], [0, 'miss'], [9, 'perfect'], [0, 'invalid']], 1500)).toEqual([[0, 'perfect+']])
    expect(stats([n], judged).score).toBe(1000000)
  })
})
