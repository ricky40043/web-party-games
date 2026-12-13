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
const HIT_WINDOW = 155
const grades: Grade[] = ['perfect+', 'perfect', 'good', 'miss']
const points: Record<Grade, number> = { 'perfect+': 100, perfect: 99, good: 40, miss: 0 }
const weaker = (a: Grade, b: Grade) => grades[Math.max(grades.indexOf(a), grades.indexOf(b))]
export const timing = (delta: number): Grade => Math.abs(delta) <= 55 ? 'perfect+' : Math.abs(delta) <= 95 ? 'perfect' : Math.abs(delta) <= HIT_WINDOW ? 'good' : 'miss'
const alignment = (delta: number): Grade => delta <= 10 ? 'perfect+' : delta <= 18 ? 'perfect' : delta <= 28 ? 'good' : 'miss'

export function holdAngle(note: Note, time: number) {
  if (note.end === undefined || note.endAngle === undefined) return note.angle
  const progress = Math.max(0, Math.min(1, (time - note.t) / (note.end - note.t)))
  return wrap(note.angle + wrap(note.endAngle - note.angle) * progress)
}

/** The opening introduces each gesture separately. Later phrases reuse the gestures in different orders. */
export function makeChart(beats: readonly number[], difficulty = 2): Note[] {
  const grid = beats.map(t => Math.round(t * 1000)).filter(t => t >= 2100 && t <= 38500)
  const notes: Omit<Note, 'id'>[] = []
  const shapes = [
    { catch: -35, next: 33, turn: -1 },
    { catch: 27, next: -33, turn: 1 },
    { catch: 48, next: -30, turn: 1 },
    { catch: -47, next: 32, turn: -1 },
  ] as const
  const phrases = [
    ['tap', 'tap', 'hold', 'catch', 'tap', 'turn', 'swipe', 'recatch'],
    ['tap', 'hold', 'tap', 'catch', 'tap', 'turn', 'swipe', 'recatch'],
    ['hold', 'tap', 'tap', 'catch', 'tap', 'turn', 'swipe', 'recatch'],
    ['tap', 'swipe', 'hold', 'catch', 'tap', 'turn', 'tap', 'recatch'],
  ]
  const steps = [0, 1, 2, 4, 5, 7, 8, 11]
  const add = (index: number, kind: Kind, angle: number, extra: Partial<Note> = {}) => {
    if (grid[index] !== undefined) notes.push({ t: grid[index], kind, angle: wrap(angle), ...extra })
  }
  for (let start = 0, phrase = 0; start < grid.length; start += 14, phrase++) {
    const pattern = phrases[phrase % phrases.length]
    const shape = shapes[phrase % shapes.length]
    // The first phrase starts level. Later phrases continue from the preceding catch angle.
    const startBank = phrase === 0 ? 0 : shapes[(phrase - 1) % shapes.length].next
    const side = phrase % 2 ? 180 : 0
    pattern.forEach((action, step) => {
      const index = start + steps[step]
      const other = step % 2 ? 180 : 0
      const bank = step <= 3 ? startBank : step <= 5 ? shape.catch : shape.catch + shape.turn * 30
      const angle = bank + side + other
      switch (action) {
        case 'tap':
          add(index, 'tap', angle + (step === 4 ? 0 : 17), { combined: difficulty === 4 && step === 4 })
          if (difficulty >= 3 && step === 4 && phrase > 0) add(index, 'tap', angle + 180)
          break
        case 'hold': {
          const end = grid[index + 1]
          if (end === undefined) break
          const kind = difficulty >= 3 && phrase % 2 ? 'miniSlide' : 'slide'
          add(index, kind, angle - 14, { end, endAngle: wrap(angle - 14) })
          break
        }
        case 'catch':
          add(index, 'catch', shape.catch + side)
          break
        case 'turn':
          add(index, 'rotate', angle, { dir: shape.turn })
          break
        case 'swipe':
          add(index, 'flick', angle, { combined: difficulty === 4 && phrase > 0 })
          break
        case 'recatch':
          // A second catch on the other side of level makes the player turn back across the ring.
          add(index, 'catch', shape.next + side)
          break
      }
    })
    if (difficulty >= 3) add(start + 13, 'tap', shape.next + side + 180)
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
  readonly holds = new Map<number, ActiveHold>()
  private flicked = new Set<number>()
  private history: { t: number; roll: number }[] = []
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

  release(id: number) {
    this.pointers.delete(id)
    this.flicked.delete(id)
  }

  clear() {
    this.pointers.clear()
    this.flicked.clear()
    this.history = []
    for (const hold of this.holds.values()) hold.pointer = undefined
  }

  sample(roll: number, t: number) {
    this.roll = wrap(roll)
    if (!Number.isFinite(t)) return
    if (this.history.length && t < this.history[this.history.length - 1].t) this.history = []
    this.history = this.history.filter(sample => t - sample.t <= 195)
    const prior = this.history.find(sample => t - sample.t >= 45)
    if (prior && t - this.lastRotate >= 180) {
      const delta = wrap(this.roll - prior.roll)
      const speed = Math.abs(delta) * 1000 / (t - prior.t)
      if (Math.abs(delta) >= 24 && speed >= 145) {
        const note = this.notes.find(note => note.kind === 'rotate' && !this.judged.has(note.id)
          && note.dir === Math.sign(delta) && Math.abs(t - note.t) <= HIT_WINDOW)
        if (note) {
          this.finish(note, timing(t - note.t))
          this.lastRotate = t
          this.history = []
        }
      }
    }
    this.history.push({ t, roll: this.roll })
  }

  private rollAt(t: number) {
    const afterIndex = this.history.findIndex(sample => sample.t > t)
    const after = this.history[afterIndex]
    const before = this.history[(afterIndex < 0 ? this.history.length : afterIndex) - 1]
    if (!before) return this.roll
    if (!after) return before.roll
    return wrap(before.roll + wrap(after.roll - before.roll) * (t - before.t) / (after.t - before.t))
  }

  private tickHold(note: Note, t: number) {
    const active = this.holds.get(note.id)
    if (active) {
      if (active.pointer === undefined) active.pointer = [...this.pointers].find(([, aim]) => within(note, aim, this.roll, t))?.[0]
      const point = active.pointer === undefined ? undefined : this.pointers.get(active.pointer)
      if (point && within(note, point, this.roll, t)) active.lastContact = t
      if (t - active.lastContact > 65) this.finish(note, 'miss')
      else if (t >= note.end! && active.lastContact >= note.end! - 28) this.finish(note, active.grade)
      return
    }
    if (t > note.t + HIT_WINDOW) {
      this.finish(note, 'miss')
      return
    }
    const contact = [...this.pointers].find(([, point]) => within(note, point, this.roll, t))
    if (!contact) return
    const grade = this.combined(note, timing(t - note.t))
    if (grade === 'miss') return
    if (note.end === undefined) this.finish(note, grade)
    else this.holds.set(note.id, { pointer: contact[0], grade, lastContact: t })
  }

  tick(t: number, steeringReady = true) {
    for (const note of this.notes) {
      if (this.judged.has(note.id) || t < note.t) continue
      if (isHold(note) && (steeringReady || !note.combined)) {
        this.tickHold(note, t)
      } else if (t > note.t + HIT_WINDOW) {
        this.finish(note, 'miss')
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
