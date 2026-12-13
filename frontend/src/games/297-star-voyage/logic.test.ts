import { describe, expect, it } from 'vitest'
import { escapeField, geometry, shipX, targetPoint } from './visual'
import {
  acceptEntries, aimAt, catchDistance, escapeGrade, holdAngle, makeChart, stats, VoyageJudge, wrap,
  type Grade, type Note,
} from './logic'

const note = (kind: Note['kind'], extra: Partial<Note> = {}): Note => ({ id: 0, t: 1000, kind, angle: 0, ...extra })
const point = (angle = 0, radius = 1) => ({ angle, radius })

describe('star voyage rotation and rhythm', () => {
  it('charts the six gestures on the audible beats, including both ends of a hold', () => {
    const beats = Array.from({ length: 80 }, (_, i) => i * .493 + Math.sin(i) * .006)
    const grid = new Set(beats.map(t => Math.round(t * 1000)))
    const charts = [1, 2, 3, 4].map(difficulty => makeChart(beats, difficulty))
    expect(charts[0].slice(0, 7).map(n => n.kind)).toEqual(['tap', 'tap', 'slide', 'catch', 'tap', 'rotate', 'flick'])
    for (const chart of charts) {
      expect(chart.every((n, i) => n.id === i && grid.has(n.t) && (n.end === undefined || n.t < n.end && grid.has(n.end)))).toBe(true)
      expect(chart.filter(n => n.kind === 'rotate').map(n => n.dir)).toEqual(expect.arrayContaining([1, -1]))
    }
    expect(charts[1].some(n => n.endAngle !== undefined && n.endAngle !== n.angle)).toBe(true)
    expect(charts[2].some(n => n.kind === 'miniSlide')).toBe(true)
    expect(charts[3].some(n => n.combined && n.kind === 'flick')).toBe(true)
    expect(charts[3].length).toBeGreaterThan(charts[0].length)
  })

  it('judges two thumbs independently, only at the outside ring and at the note angle', () => {
    const a = note('tap', { angle: 35 }), b = note('tap', { id: 1, angle: -145 })
    const judge = new VoyageJudge([a, b])
    judge.sample(35, 990)
    judge.press(0, point(0, .4), 1000)
    judge.press(0, point(45), 1000)
    expect(judge.judged.size).toBe(0)
    judge.press(1, point(), 1000)
    judge.press(2, point(180), 1000)
    expect(stats([a, b], judge.judged)).toMatchObject({ score: 1000000, combo: 2 })
    const actual = targetPoint(a, 35, 100, 100, 60)
    expect(aimAt(actual.x, actual.y, 100, 100, 60)).toEqual(point())
  })

  it('places landscape touch targets within thumb reach and maps them back to the same angles', () => {
    const { cx, cy, r, rx } = geometry(844, 270, true)
    expect(rx).toBeGreaterThan(844 / 4)
    for (const angle of [0, 180, -39, 214]) {
      const target = targetPoint(note('tap', { angle }), 0, cx, cy, r, 1000, rx)
      const aim = aimAt(target.x, target.y, cx, cy, r, rx)
      expect(wrap(aim.angle - angle)).toBeCloseTo(0)
      expect(aim.radius).toBeCloseTo(1)
    }
    expect(geometry(390, 720, true).rx).toBe(geometry(390, 720, true).r)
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

  it('requires the finger to follow a curved slide and keeps the shorter hit target narrower', () => {
    const n = note('miniSlide', { end: 1500, angle: -20, endAngle: 20 })
    const still = new VoyageJudge([n])
    still.press(1, point(-20), 1000)
    for (let t = 1000; t <= 1500; t += 10) still.tick(t)
    expect(still.judged.get(0)).toBe('miss')
    const moving = new VoyageJudge([n])
    moving.press(1, point(-20), 1000)
    for (let t = 1000; t <= 1500; t += 10) {
      moving.move(1, point(holdAngle(n, t)), t, 2)
      moving.tick(t)
    }
    expect(moving.judged.get(0)).toBe('perfect+')
    const short = new VoyageJudge([note('miniSlide')])
    short.press(1, point(20), 980)
    short.tick(1000)
    short.tick(1160)
    expect(short.judged.get(0)).toBe('miss')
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
    wrong.press(1, point(45), 1000)
    wrong.tick(1160)
    expect(wrong.judged.get(0)).toBe('miss')
  })

  it('keeps a clear route amid the meteors and judges both directions at crossing', () => {
    const chart = makeChart(Array.from({ length: 80 }, (_, i) => i * .5))
    for (const dir of [-1, 1] as const) {
      const hazard = chart.find(n => n.kind === 'avoid' && n.dir === dir)!
      const field = escapeField(hazard, hazard.t, 200, 100, 100)
      expect(field.targetX).toBe(shipX(200, 100, hazard.escapeRoll!))
      expect(Math.sign(field.targetX - 200)).toBe(dir)
      expect(field.rocks.length).toBeGreaterThanOrEqual(5)
      expect(field.rocks.every(rock => Math.abs(rock.x - field.targetX) > field.clearance)).toBe(true)
      const moved = new VoyageJudge([hazard])
      moved.sample(hazard.escapeRoll!, hazard.t - 10)
      moved.tick(hazard.t)
      expect(moved.judged.get(hazard.id)).toBe('perfect+')
      const unavailable = new VoyageJudge([hazard])
      unavailable.sample(hazard.escapeRoll!, hazard.t - 10)
      unavailable.tick(hazard.t, false)
      expect(unavailable.judged.has(hazard.id)).toBe(false)
      const wrong = new VoyageJudge([hazard])
      wrong.sample(-hazard.escapeRoll!, hazard.t - 10)
      wrong.tick(hazard.t)
      expect(wrong.judged.get(hazard.id)).toBe('miss')
      expect(escapeGrade(hazard, 0)).toBe('miss')
    }
    const hazard = note('avoid')
    const old = new VoyageJudge([hazard])
    old.sample(0, 991)
    old.tick(1000)
    expect(stats([hazard], old.judged).shield).toBe(80)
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
