import { playableBeat, subdivisionMs } from '../../sdk/beat-evidence'

export type Kind = 'tap' | 'slide' | 'miniSlide' | 'catch' | 'flick' | 'rotate'
export type Grade = 'perfect+' | 'perfect' | 'good' | 'miss'
export interface Note {
  id: number
  t: number
  kind: Kind
  angle: number
  dir?: -1 | 1
  combined?: boolean
  end?: number
  endAngle?: number
}
export interface Voyage { round: string; title: string; bpm: number; notes: Note[]; duration: number }
export type Entry = [number, Grade]
export interface Aim { angle: number; radius: number }

export const wrap = (angle: number) => ((angle + 180) % 360 + 360) % 360 - 180
export const distance = (a: number, b: number) => Math.abs(wrap(a - b))
export const catchDistance = (angle: number, roll: number) => Math.min(distance(angle, roll), distance(angle, roll + 180))
export const catchTurn = (angle: number, roll: number) => ((angle - roll + 90) % 180 + 180) % 180 - 90
export const isHold = (note: Note) => note.kind === 'slide' || note.kind === 'miniSlide'
export const NOTE_LEAD_MS = 1350
// Wide enough for a thumb following the TV's sound instead of the phone picture.
const HIT_WINDOW = 210
const grades: Grade[] = ['perfect+', 'perfect', 'good', 'miss']
const points: Record<Grade, number> = { 'perfect+': 100, perfect: 99, good: 40, miss: 0 }
const weaker = (a: Grade, b: Grade) => grades[Math.max(grades.indexOf(a), grades.indexOf(b))]
export const timing = (delta: number): Grade => Math.abs(delta) <= 70 ? 'perfect+' : Math.abs(delta) <= 125 ? 'perfect' : Math.abs(delta) <= HIT_WINDOW ? 'good' : 'miss'
const alignment = (delta: number): Grade => delta <= 12 ? 'perfect+' : delta <= 20 ? 'perfect' : delta <= 30 ? 'good' : 'miss'

export function holdAngle(note: Note, time: number) {
  if (note.end === undefined || note.endAngle === undefined) return note.angle
  const progress = Math.max(0, Math.min(1, (time - note.t) / (note.end - note.t)))
  return wrap(note.angle + wrap(note.endAngle - note.angle) * progress)
}

// Preserve the recording's bar phase when the intro ends on a weak beat.
export const firstPlayableIndex = (beats: readonly number[]) =>
  beats.findIndex((t, i) => i % 2 === 0 && Math.round(t * 1000) >= 2100)

export function makeChart(beats: readonly number[], difficulty = 2): Note[] {
  const first = firstPlayableIndex(beats)
  if (first < 0) return []
  const grid = beats.slice(first).map(t => Math.round(t * 1000)).filter(t => t <= 38500)
  const notes: Omit<Note, 'id'>[] = []
  // Each lane is at most 45° from the last, so a wrist turn reaches it within a beat or two.
  const shapes = [
    { catch: -30, next: 15 },
    { catch: 30, next: -15 },
    { catch: -25, next: 20 },
    { catch: 25, next: -20 },
  ] as const
  // Three main actions on the strong beats (1 and 3 of every bar):
  // shoot a meteor (tap), hold the laser on a comet (hold), steer into the escape lane (catch).
  const phrases: Record<number, string>[] = [
    { 0: 'tap', 2: 'hold', 6: 'catch', 8: 'tap', 10: 'tap', 12: 'tap', 14: 'recatch' },
    { 0: 'hold', 4: 'tap', 6: 'catch', 8: 'hold', 12: 'tap', 14: 'recatch' },
    { 0: 'tap', 2: 'tap', 4: 'tap', 6: 'catch', 8: 'tap', 10: 'hold', 14: 'recatch' },
    { 0: 'tap', 2: 'hold', 6: 'catch', 8: 'tap', 10: 'tap', 12: 'tap', 14: 'recatch' },
  ]
  const add = (index: number, kind: Kind, angle: number, extra: Partial<Note> = {}) => {
    if (grid[index] !== undefined) notes.push({ t: grid[index], kind, angle: wrap(angle), ...extra })
  }
  for (let start = 0, phrase = 0; start < grid.length; start += 16, phrase++) {
    const pattern = phrases[phrase % phrases.length]
    const shape = shapes[phrase % shapes.length]
    // The first phrase starts level. Later phrases continue from the preceding lane angle.
    const startBank = phrase === 0 ? 0 : shapes[(phrase - 1) % shapes.length].next
    for (const [key, action] of Object.entries(pattern)) {
      const step = Number(key)
      const index = start + step
      const bank = step < 6 ? startBank : step < 14 ? shape.catch : shape.next
      // Alternate sides so the meteors arrive at the left and right ships in turn.
      const angle = bank + (step % 4 ? 180 : 0) + (step % 8 >= 4 ? 12 : -12)
      const downbeat = step % 4 === 0
      switch (action) {
        case 'tap':
          add(index, 'tap', angle)
          if (difficulty >= 3 && downbeat) add(index, 'tap', angle + 180)
          break
        case 'hold': {
          // Alternate sustained lasers with playable attacks, retaining the release downbeat.
          if (difficulty >= 2 && (step === 8 || phrase % 4 === 2 || phrase % 4 === 3)) {
            add(index, 'tap', angle)
            add(index + 2, 'tap', angle + 180)
            break
          }
          const end = grid[index + 2]
          if (end === undefined) { add(index, 'tap', angle); break }
          const kind = difficulty >= 3 && phrase % 2 ? 'miniSlide' : 'slide'
          add(index, kind, angle, { end, endAngle: wrap(angle) })
          break
        }
        case 'catch':
          add(index, 'catch', shape.catch + (phrase % 2 ? 180 : 0))
          break
        case 'recatch':
          // The next lane sits on the other side of level, so the player turns back across.
          add(index, 'catch', shape.next + (phrase % 2 ? 0 : 180))
          break
      }
    }
    // Leave the player free to hold the laser through its release beat.
    if (difficulty > 1) for (let step = 1; step < 16; step += 2) {
      const index = start + step
      if (grid[index] === undefined || !playableBeat(beats, first + index)) continue
      if (notes.some(n => n.end !== undefined && n.t < grid[index] && grid[index] < n.end)) continue
      const bank = step < 6 ? startBank : step < 14 ? shape.catch : shape.next
      add(index, 'tap', bank + (step % 4 === 1 ? 180 : 0) + (step % 8 >= 4 ? 12 : -12))
    }
  }
  // Insert a short run only between two real taps with an audible intervening attack.
  if (difficulty >= 2) {
    const taps = new Map(notes.filter(n=>n.kind==='tap').map(n=>[n.t,n]))
    for (let i=0; i+1<grid.length; i++) {
      const a=taps.get(grid[i]), b=taps.get(grid[i+1])
      const mid=subdivisionMs(beats,first+i)
      if (!a || !b || mid===undefined || mid-a.t<190 || b.t-mid<190) continue
      notes.push({t:mid,kind:'tap',angle:wrap(a.angle+180)})
    }
  }
  return notes.sort((a, b) => a.t - b.t).map((note, id) => ({ ...note, id }))
}

export function stats(notes: readonly Note[], judged: ReadonlyMap<number, Grade>) {
  let score = 0, combo = 0, maxCombo = 0, shots = 0, caught = 0, misses = 0
  for (const [id, grade] of judged) {
    const note = notes[id]
    if (!note) continue
    score += points[grade]
    combo = grade === 'miss' ? 0 : combo + 1
    maxCombo = Math.max(maxCombo, combo)
    if (grade === 'miss') misses++
    else if (note.kind === 'catch') caught++
    else shots++
  }
  const accuracy = notes.length ? score / notes.length : 0
  return { score: Math.round(accuracy * 10_000), accuracy: Math.round(accuracy * 10) / 10, combo, maxCombo, shots, caught, misses, done: judged.size }
}

/** Touch notes are judged by time only: a thumb anywhere on the screen counts,
 * so both hands can stay on the sides while the phone turns. */
const within = (..._unused: unknown[]) => true

interface ActiveHold { pointer: number | undefined; grade: Grade; lastContact: number }
export class VoyageJudge {
  readonly judged = new Map<number, Grade>()
  readonly pointers = new Map<number, Aim>()
  private pointerDownAt = new Map<number, number>()
  readonly holds = new Map<number, ActiveHold>()
  private flicked = new Set<number>()
  private history: { t: number; roll: number }[] = []
  private rollTimeline: { t: number; roll: number }[] = []
  private lastRotate = -Infinity
  roll = 0

  constructor(readonly notes: Note[], private result: (entry: Entry) => void = () => {}) {}

  private finish(note: Note, grade: Grade) {
    if (this.judged.has(note.id)) return
    this.holds.delete(note.id)
    this.judged.set(note.id, grade)
    this.result([note.id, grade])
  }

  private combined(note: Note, grade: Grade) {
    return note.combined ? weaker(grade, alignment(catchDistance(note.angle, this.roll))) : grade
  }

  private nearest(t: number, point: Aim, kind: Kind) {
    return this.notes.filter(note => note.kind === kind && !this.judged.has(note.id)
      && Math.abs(t - note.t) <= HIT_WINDOW && within(note, point, this.roll, t))
      .sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t) || distance(a.angle, point.angle + this.roll) - distance(b.angle, point.angle + this.roll))[0]
  }

  press(id: number, point: Aim, t: number) {
    this.pointers.set(id, point)
    this.pointerDownAt.set(id, t)
    this.flicked.delete(id)
    const note = this.nearest(t, point, 'tap')
    if (note) {
      const grade = this.combined(note, timing(t - note.t))
      if (grade !== 'miss') this.finish(note, grade)
    }
  }

  move(id: number, point: Aim, t: number, travel: number) {
    const previous = this.pointers.get(id)
    if (!previous) return
    this.pointers.set(id, point)
    if (travel < 12 || this.flicked.has(id)) return
    const note = this.nearest(t, point, 'flick') ?? this.nearest(t, previous, 'flick')
    if (note) {
      const grade = this.combined(note, timing(t - note.t))
      if (grade !== 'miss') {
        this.finish(note, grade)
        this.flicked.add(id)
      }
    }
  }

  release(id: number, t?: number) {
    if (t !== undefined && this.pointers.has(id)) {
      for (const [key, hold] of this.holds) {
        if (hold.pointer === id) this.tickHold(this.notes[key], t)
      }
    }
    this.pointers.delete(id)
    this.pointerDownAt.delete(id)
    this.flicked.delete(id)
  }

  clear() {
    this.pointers.clear()
    this.pointerDownAt.clear()
    this.flicked.clear()
    this.history = []
    this.rollTimeline = []
    for (const hold of this.holds.values()) hold.pointer = undefined
  }

  sample(roll: number, t: number, recovering = false) {
    this.roll = wrap(roll)
    if (!Number.isFinite(t)) return
    const lastSample = this.rollTimeline[this.rollTimeline.length - 1]
    if (lastSample && t < lastSample.t) this.rollTimeline = []
    this.rollTimeline.push({ t, roll: this.roll })
    while (this.rollTimeline.length > 2 && t - this.rollTimeline[1].t > 1500) this.rollTimeline.shift()
    if (recovering) {
      this.history = []
      return
    }
    const last = this.history[this.history.length - 1]
    if (last && t < last.t) this.history = []
    while (this.history.length && t - this.history[0].t > 195) this.history.shift()
    // Test the actual burst, excluding stationary samples before the turn.
    // A stationary endpoint must not resurrect a gesture completed too early.
    if (last && t > last.t && t - this.lastRotate >= 180) {
      const recent = wrap(this.roll - last.roll)
      const note = this.notes.find(n => n.kind === 'rotate' && !this.judged.has(n.id)
        && n.dir === Math.sign(recent) && Math.abs(t - n.t) <= HIT_WINDOW)
      if (note && Math.abs(recent) * 1000 >= 45 * (t - last.t)) {
        for (let i = this.history.length - 1; i >= 0; i--) {
          const prior = this.history[i]
          const span = t - prior.t
          const delta = wrap(this.roll - prior.roll) * note.dir!
          if (span >= 45 && delta >= 24 && delta * 1000 >= 145 * span) {
            this.finish(note, timing(t - note.t))
            this.lastRotate = t
            this.history = []
            break
          }
        }
      }
    }
    this.history.push({ t, roll: this.roll })
  }

  private rollAt(t: number) {
    const afterIndex = this.rollTimeline.findIndex(sample => sample.t > t)
    const after = this.rollTimeline[afterIndex]
    const before = this.rollTimeline[(afterIndex < 0 ? this.rollTimeline.length : afterIndex) - 1]
    if (!before) return this.roll
    if (!after) return before.roll
    return wrap(before.roll + wrap(after.roll - before.roll) * (t - before.t) / (after.t - before.t))
  }

  private tickHold(note: Note, t: number) {
    const active = this.holds.get(note.id)
    if (active) {
      if (active.pointer === undefined || !this.pointers.has(active.pointer)) active.pointer = [...this.pointers].find(([, aim]) => within(note, aim, this.roll, t))?.[0]
      const point = active.pointer === undefined ? undefined : this.pointers.get(active.pointer)
      if (point && within(note, point, this.roll, t)) active.lastContact = t
      if (t >= note.end! && active.lastContact >= note.end! - 28) this.finish(note, active.grade)
      else if (t - active.lastContact > 65) this.finish(note, 'miss')
      return
    }
    const contact = [...this.pointers].find(([, point]) => within(note, point, this.roll, t))
    if (!contact) {
      if (t > note.t + HIT_WINDOW) this.finish(note, 'miss')
      return
    }
    const downAt = this.pointerDownAt.get(contact[0]) ?? t
    if (downAt > note.t + HIT_WINDOW) {
      if (t > note.t + HIT_WINDOW) this.finish(note, 'miss')
      return
    }
    const startAt = downAt >= note.t - HIT_WINDOW && downAt <= note.t + HIT_WINDOW ? downAt : note.t
    const grade = this.combined(note, timing(startAt - note.t))
    if (grade === 'miss') {
      if (t > note.t + HIT_WINDOW) this.finish(note, 'miss')
      return
    }
    if (note.end === undefined || t >= note.end) this.finish(note, grade)
    else this.holds.set(note.id, { pointer: contact[0], grade, lastContact: t })
  }

  tick(t: number, steeringReady = true) {
    for (const note of this.notes) {
      if (this.judged.has(note.id) || t < note.t) continue
      if (isHold(note) && (steeringReady || !note.combined)) {
        this.tickHold(note, t)
      } else if (t > note.t + HIT_WINDOW) {
        if (note.kind === 'catch' && steeringReady) {
          const onBeat = alignment(catchDistance(note.angle, this.rollAt(note.t)))
          this.finish(note, onBeat)
        } else {
          this.finish(note, 'miss')
        }
      } else if (steeringReady) {
        if (note.kind === 'catch') {
          const onBeat = alignment(catchDistance(note.angle, this.rollAt(note.t)))
          const live = weaker(alignment(catchDistance(note.angle, this.roll)), timing(t - note.t))
          const grade = onBeat === 'miss' ? live : onBeat
          if (grade !== 'miss') this.finish(note, grade)
        }
      }
    }
  }
}

export function acceptEntries(notes: readonly Note[], judged: Map<number, Grade>, entries: unknown, now: number): Entry[] {
  if (!Array.isArray(entries) || entries.length > 24 || !Number.isFinite(now)) return []
  const out: Entry[] = []
  for (const entry of entries) {
    if (!Array.isArray(entry) || entry.length !== 2 || !Number.isInteger(entry[0]) || !grades.includes(entry[1])) continue
    const note = notes[entry[0]]
    if (!note || note.id !== entry[0] || judged.has(note.id)) continue
    const earliest = entry[1] === 'miss' ? note.t : note.end ?? note.t
    if (now < earliest - 250) continue
    judged.set(note.id, entry[1])
    out.push([note.id, entry[1]])
  }
  return out
}

export function aimAt(x: number, y: number, cx: number, cy: number, radius: number, rx = radius): Aim {
  const dx = (x - cx) / rx, dy = (y - cy) / radius
  return { angle: Math.atan2(dy, dx) * 180 / Math.PI, radius: Math.hypot(dx, dy) }
}

/** Tap-along calibration: median tap error (ms, + = late) rounded to 5 ms, clamped to the ±250 ms offset range. */
export function calibrationOffset(errors: readonly number[]): number {
  if (!errors.length) return 0
  const sorted = [...errors].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  return Math.max(-250, Math.min(250, Math.round(median / 5) * 5))
}
