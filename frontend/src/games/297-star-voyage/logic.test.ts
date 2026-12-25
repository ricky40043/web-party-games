import { describe, expect, it } from 'vitest'
import { playableBeat, subdivisionMs } from '../../sdk/beat-evidence'
import { CUSTOM_MP3_TRACKS, buildCustomTrackBeats } from '../../sdk/custom-tracks'
import { calibrationPulse, calibrationSchedule, TURN_TARGETS, nextTurn } from './calibration'
import { CATCH_ZONE_DEGREES, geometry, targetPoint } from './visual'
import {
  acceptEntries, aimAt, calibrationOffset, catchDistance, catchTurn, makeChart, stats, VoyageJudge, wrap,
  type Grade, type Note,
} from './logic'

const chart0NoHazards = (charts: Note[][]) => charts.every(c => c.every(n => ['tap', 'slide', 'miniSlide', 'catch', 'flick', 'rotate'].includes(n.kind)) && c.filter(n => n.kind === 'catch').length >= 4)
const note = (kind: Note['kind'], extra: Partial<Note> = {}): Note => ({ id: 0, t: 1000, kind, angle: 0, ...extra })
const point = (angle = 0, radius = 1) => ({ angle, radius })

describe('star voyage rotation and rhythm', () => {
  it('retains three actions and aligns difficulty to the original song grid', () => {
    const beats = Array.from({ length: 80 }, (_, i) => i * .493 + Math.sin(i) * .006)
    const grid = new Set(beats.map(t => Math.round(t * 1000)))
    const charts = [1, 2, 3, 4].map(difficulty => makeChart(beats, difficulty))
    const strong = new Set([...grid].filter((t,i) => t >= 2100 && t <= 38500 && i%2===0))
    expect(charts[1].filter(n=>strong.has(n.t)).slice(0, 6).map(n => n.kind)).toEqual(['tap', 'slide', 'catch', 'tap', 'tap', 'tap'])
    for (const chart of charts) {
      expect(new Set(chart.map(n => n.kind === 'miniSlide' ? 'slide' : n.kind))).toEqual(new Set(['tap', 'slide', 'catch']))
      expect(chart.every((n, i) => n.id === i && grid.has(n.t) && (n.end === undefined || n.t < n.end && grid.has(n.end)))).toBe(true)
      const used = new Set(chart.flatMap(n => n.end === undefined ? [n.t] : [n.t, n.end]))
      expect([...strong].every(t=>used.has(t))).toBe(true)
    }
    expect(charts[0].length).toBeLessThan(charts[1].length)
    expect(chart0NoHazards(charts)).toBe(true)
    expect(charts[2].some(n => n.kind === 'miniSlide')).toBe(true)
    expect(charts[3].length).toBeGreaterThan(charts[0].length)
  })

  it('covers all playable strong beats on 10 MP3 and 20 synthesized grids without inventing subdivisions', () => {
    const songs = CUSTOM_MP3_TRACKS.map(spec=>buildCustomTrackBeats(spec,40))
    for(const bpm of [112,116,120,124,128,108,114,122,128,134,104,110,118,126,132,106,112,120,126,136]){
      songs.push(Array.from({length:Math.ceil(40*bpm/60)},(_,i)=>Math.round(i*60000/bpm)/1000))
    }
    expect(songs).toHaveLength(30)
    for(const beats of songs){
      const grid=beats.map(t=>Math.round(t*1000))
      const strong=grid.filter((t,i)=>t>=2100&&t<=38500&&i%2===0)
      for(const level of [1,2,3,4]){
        const chart=makeChart(beats,level)
        const times=chart.flatMap(n=>n.end?[n.t,n.end]:[n.t])
        expect(chart[0].t).toBe(strong[0])
        expect(strong.every(t=>times.includes(t))).toBe(true)
        const measured=new Set(grid.map((_,i)=>subdivisionMs(beats,i)).filter(t=>t!==undefined))
        expect(times.every(t=>grid.includes(t)
          ? grid.indexOf(t)%2===0||(level>1&&playableBeat(beats,grid.indexOf(t)))
          : level>1&&measured.has(t))).toBe(true)
        for(const n of chart.filter(n=>n.end!==undefined))expect(times.some(t=>t>n.t&&t<n.end!)).toBe(false)
      }
    }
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

  it('keeps an early hold valid across frame stalls past the head window', () => {
    const n = note('slide', { end: 1800, endAngle: 0 })
    const judge = new VoyageJudge([n])
    judge.press(1, point(), 885)
    judge.tick(1205)
    expect(judge.holds.has(0)).toBe(true)
    expect(judge.judged.size).toBe(0)
    judge.tick(1805)
    expect(judge.judged.get(0)).toBe('perfect')
  })

  it('still misses an untouched hold after a frame stall past the head window', () => {
    const n = note('slide', { end: 1800, endAngle: 0 })
    const judge = new VoyageJudge([n])
    judge.tick(1250)
    expect(judge.holds.size).toBe(0)
    expect(judge.judged.get(0)).toBe('miss')
  })

  it('completes a continuously held note even when one stalled frame jumps past the tail', () => {
    const n = note('slide', { end: 1500, endAngle: 0 })
    const judge = new VoyageJudge([n])
    judge.press(1, point(), 910)
    judge.tick(1560)
    expect(judge.judged.get(0)).toBe('perfect')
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
    wrong.tick(1230)
    expect(wrong.judged.get(0)).toBe('miss')
  })

  it('scores a catch aligned before and across the beat even when a stalled frame jumps past HIT_WINDOW', () => {
    const n = note('catch', { angle: -30 })
    const judge = new VoyageJudge([n])
    judge.sample(-30, 820, true)
    judge.sample(-30, 1260, true)
    judge.tick(1260)
    expect(judge.judged.get(0)).toBe('perfect+')
  })

  it('still misses a catch turned into alignment only after the beat passed during a stall', () => {
    const n = note('catch', { angle: -45 })
    const judge = new VoyageJudge([n])
    judge.sample(0, 990)
    judge.sample(0, 1210)
    judge.sample(-45, 1260)
    judge.tick(1260)
    expect(judge.judged.get(0)).toBe('miss')
  })

  it('recognizes a timely quick turn, and rejects wrong-way, early and slow turns', () => {
    const n = note('rotate', { dir: 1 })
    for (const [time, ending, result] of [[850, 32, 'perfect+'], [850, -32, 'miss'], [400, 32, 'miss']] as const) {
      const judge = new VoyageJudge([n])
      judge.sample(0, time)
      judge.sample(ending, 1000)
      judge.tick(1230)
      expect(judge.judged.get(0)).toBe(result)
    }
    const early = new VoyageJudge([n])
    early.sample(0, 600)
    early.sample(32, 740)
    early.sample(32, 980)
    early.tick(1230)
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
    wrong.tick(1230)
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

it('recognises a 25° flick after a long steady hold, including across ±180°', () => {
  for (const dir of [-1,1] as const) {
    const judge = new VoyageJudge([note('rotate', {dir})])
    for (let t=700; t<=900; t+=10) judge.sample(175,t)
    for (let i=1; i<=10; i++) judge.sample(wrap(175 + dir*2.5*i),900+i*10)
    expect(judge.judged.get(0)).toBe('perfect+')
  }
})

it('does not reward a slow tilt or a motion that ended before the timing window', () => {
  for (const slow of [true,false]) {
    const judge = new VoyageJudge([note('rotate', {dir:1})])
    for(let t=500;t<=1160;t+=10) judge.sample(slow ? (t-500)*.12 : Math.min(30, Math.max(0,t-700)*.5), t)
    judge.tick(1230)
    expect(judge.judged.get(0)).toBe('miss')
  }
})

it('uses the finger release timestamp when the final animation frame is late', () => {
  const judge = new VoyageJudge([note('slide', {end:1500})])
  judge.press(1,point(),990)
  judge.tick(1002)
  judge.tick(1430)
  judge.release(1,1501)
  judge.tick(1555)
  expect(judge.judged.get(0)).toBe('perfect+')
})

it('plays every strong beat once, even when the music ends on a hold head', () => {
  for (let bpm=104;bpm<=136;bpm++) {
    const beats=Array.from({length:95},(_,i)=>i*60/bpm)
    const chart=makeChart(beats,1)
    const grid=beats.map(t=>Math.round(t*1000)).filter((t,i)=>t>=2100&&t<=38500&&i%2===0)
    expect(chart.flatMap(n=>n.end?[n.t,n.end]:[n.t])).toEqual(grid)
  }
})

it('links a quick turn into the next collector without over-rotating the wrist', () => {
  let roll = 0
  for (const n of makeChart(Array.from({length:90},(_,i)=>i*.45))) {
    if(n.kind==='rotate') roll+=30*n.dir!
    if(n.kind==='catch') {
      const turn=catchTurn(n.angle,roll)
      expect(Math.abs(turn)).toBeLessThanOrEqual(45)
      roll+=turn
    }
    expect(Math.abs(roll)).toBeLessThanOrEqual(50)
  }
})

it('does not score an angle correction after sensor suspension as a quick turn', () => {
  const judge=new VoyageJudge([note('rotate',{dir:1})])
  judge.sample(0,900)
  judge.sample(35,985,true)
  judge.sample(35,1010)
  judge.tick(1230)
  expect(judge.judged.get(0)).toBe('miss')
})

describe('star voyage tap calibration', () => {
  it('uses the median tap error, ignoring one stray tap', () => {
    expect(calibrationOffset([82, 90, 78, 400, 86])).toBe(85)
    expect(calibrationOffset([-40, -38, -45, -41, 10])).toBe(-40)
  })
  it('clamps to the offset slider range and handles no taps', () => {
    expect(calibrationOffset([300, 320, 310, 305, 330])).toBe(250)
    expect(calibrationOffset([])).toBe(0)
  })
})

it('keeps calibration under ten real seconds and ignores duplicate taps on the same beat',()=>{
  for(const bpm of [88,126,150]){
    const m=calibrationSchedule(1234,bpm)
    expect(m.endsServerMs).toBe(11234)
    expect(m.count).toBeGreaterThanOrEqual(9)
    expect(m.startServerMs+(m.count-1)*m.intervalMs).toBeLessThan(m.endsServerMs)
    expect(calibrationPulse(m,m.startServerMs+34,-1)).toEqual({index:0,delta:34})
    expect(calibrationPulse(m,m.startServerMs+38,0)).toBeNull()
    expect(calibrationPulse(m,m.endsServerMs,-1)).toBeNull()
  }
})
it('checks real left and right alignment, then a neutral return before starting',()=>{
  let step=0
  for(const target of TURN_TARGETS){
    expect(nextTurn(step,target+35)).toBe(step)
    step=nextTurn(step,target+3)
  }
  expect(step).toBe(3)
  expect(nextTurn(step,0)).toBe(3)
})
