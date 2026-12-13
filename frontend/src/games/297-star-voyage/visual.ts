import { catchTurn, holdAngle, isHold, NOTE_LEAD_MS, stats, type Grade, type Note } from './logic'

const RAD = Math.PI / 180
/** Device-fixed catch zones: half-width in degrees around screen 0° and 180°. */
export const CATCH_ZONE_DEGREES = 24
const clamp = (value: number) => Math.max(0, Math.min(1, value))
const polar = (cx: number, cy: number, radius: number, angle: number) => ({
  x: cx + radius * Math.cos(angle * RAD), y: cy + radius * Math.sin(angle * RAD),
})

export interface SpaceFrame {
  notes: readonly Note[]
  judged: ReadonlyMap<number, Grade>
  song: number
  roll: number
  name?: string
  effect?: { grade: Grade; note: Note; at: number }
  holding?: Pick<ReadonlyMap<number, unknown>, 'has'>
  duration?: number
  background?: boolean
}

export const palette: Record<Note['kind'], string> = {
  tap: '#7fe8ff', slide: '#ffc768', miniSlide: '#ffc768', catch: '#9dffb4', flick: '#e3a8ff', rotate: '#ff6f7d',
}
const ROTATE_CCW = '#6fb5ff'

/**
 * The judgement ring is a true circle. On the phone it is a little taller than the
 * screen, so its left and right arcs sit under the thumbs and the top and bottom
 * are cropped, as the playfield is meant to be seen through a turning window.
 */
export function geometry(w: number, h: number, phone = false) {
  const r = phone ? Math.max(10, Math.min(h * .56, w * .47)) : Math.max(10, Math.min(w, h) * .41)
  return { cx: w / 2, cy: h / 2, r, rx: r }
}

/** Screen position of a note on the ring for a given device roll (clockwise positive). */
export function targetPoint(note: Note, roll: number, cx: number, cy: number, r: number, song = note.t) {
  return polar(cx, cy, r, holdAngle(note, song) - roll)
}

/** Fraction of the ring radius a note has travelled from the centre. */
export function travel(noteTime: number, song: number) {
  const progress = clamp(1 - (noteTime - song) / NOTE_LEAD_MS)
  return .06 + .94 * progress ** 1.6
}

/** Meteor size (diameter in px) for a tap or hold note at a radius. */
export const meteorSize = (r: number, head: number) => r * (.06 + .08 * Math.min(1, head / r))

/** Screen placements of the meteors: tap heads, hold heads and hold tails. */
export function meteors(f: Pick<SpaceFrame, 'notes' | 'judged' | 'song' | 'roll'>, cx: number, cy: number, r: number) {
  const out: { id: number; x: number; y: number; size: number; tail: boolean }[] = []
  for (const note of f.notes) {
    if (f.judged.has(note.id) || (note.kind !== 'tap' && !isHold(note))) continue
    if (note.t - f.song > NOTE_LEAD_MS || f.song > (note.end ?? note.t) + 155) continue
    const head = Math.min(r, travel(note.t, f.song) * r)
    const p = polar(cx, cy, head, holdAngle(note, f.song) - f.roll)
    out.push({ id: note.id, ...p, size: meteorSize(r, head) * (isHold(note) ? 1.25 : 1), tail: false })
    if (isHold(note) && note.end !== undefined) {
      const tail = Math.min(r, travel(note.end, f.song) * r)
      const q = polar(cx, cy, tail, holdAngle(note, f.song) - f.roll)
      out.push({ id: note.id, ...q, size: meteorSize(r, tail) * .8, tail: true })
    }
  }
  return out
}

function simultaneous(notes: readonly Note[]) {
  const counts = new Map<number, number>()
  for (const note of notes) if (note.kind !== 'catch' && note.kind !== 'rotate') counts.set(note.t, (counts.get(note.t) ?? 0) + 1)
  return counts
}

export function drawVoyageHostHud(g: CanvasRenderingContext2D, w: number, h: number, f: SpaceFrame, phone = false) {
  const { cx, cy, r } = geometry(w, h, phone)
  const state = stats(f.notes, f.judged)
  const lw = Math.max(1.5, r * .022)
  const incoming = f.notes.filter(note => !f.judged.has(note.id) && note.t - f.song <= NOTE_LEAD_MS && f.song <= (note.end ?? note.t) + 155)
  const doubles = simultaneous(f.notes)
  const nextCatch = incoming.find(note => note.kind === 'catch')
  const catchSoon = nextCatch && nextCatch.t - f.song <= 900
  const lined = nextCatch && Math.abs(catchTurn(nextCatch.angle, f.roll)) <= CATCH_ZONE_DEGREES * .5

  // Background shade: the starfield behind stays visible through the middle.
  const shade = g.createRadialGradient(cx, cy, r * .1, cx, cy, Math.max(w, h) * .75)
  shade.addColorStop(0, f.background === false ? '#13203a' : '#0b1124aa')
  shade.addColorStop(.6, '#070b1acc')
  shade.addColorStop(1, '#03050ef5')
  g.fillStyle = shade
  g.fillRect(0, 0, w, h)

  // ---- World space: everything here turns opposite to the phone, so it stays still in the room.
  g.save()
  g.translate(cx, cy)
  g.rotate(-f.roll * RAD)
  g.lineCap = 'round'
  for (const ratio of [.35, .62, .84]) {
    g.beginPath(); g.arc(0, 0, r * ratio, 0, Math.PI * 2)
    g.strokeStyle = '#8fb6ff16'; g.lineWidth = 1; g.stroke()
  }
  for (let degree = 0; degree < 360; degree += 15) {
    const a = polar(0, 0, r * 1.035, degree), b = polar(0, 0, r * (degree % 45 ? 1.06 : 1.1), degree)
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y)
    g.strokeStyle = degree % 45 ? '#c8d8ff40' : '#e6eeff90'; g.lineWidth = 1.2; g.stroke()
  }
  // Catch tracks: two lines through the centre on which catch notes ride.
  for (const note of incoming) {
    if (note.kind !== 'catch') continue
    const glow = clamp(1 - (note.t - f.song) / NOTE_LEAD_MS)
    for (const side of [0, 180]) {
      const end = polar(0, 0, r, note.angle + side)
      g.beginPath(); g.moveTo(0, 0); g.lineTo(end.x, end.y)
      g.strokeStyle = `rgba(235,255,240,${.18 + .5 * glow})`; g.lineWidth = Math.max(1.2, r * .008); g.stroke()
    }
  }
  // The judgement ring.
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2)
  g.strokeStyle = '#cfe3ff33'; g.lineWidth = lw * 4; g.stroke()
  g.strokeStyle = '#f4f8ff'; g.lineWidth = lw; g.stroke()

  // Notes, farthest first so the next one is drawn on top.
  for (const note of incoming.slice().reverse()) {
    const color = palette[note.kind]
    const at = travel(note.t, f.song) * r
    const head = Math.min(at, r)
    if (note.kind === 'rotate') {
      // A wide arc that sweeps outward; red turns right (clockwise), blue turns left.
      const col = (note.dir ?? 1) > 0 ? color : ROTATE_CCW
      const span = 62
      for (const base of [note.angle, note.angle + 180]) {
        g.save();        g.beginPath(); g.arc(0, 0, head, (base - span / 2) * RAD, (base + span / 2) * RAD)
        g.strokeStyle = col; g.lineWidth = Math.max(3, r * .05); g.stroke()
        g.restore()
        const dir = note.dir ?? 1
        for (let k = -1; k <= 1; k++) {
          const a = base + k * span / 3.2
          const p = polar(0, 0, head, a)
          g.save(); g.translate(p.x, p.y); g.rotate((a + 90 * dir) * RAD)
          g.beginPath(); const s = Math.max(4, r * .035)
          g.moveTo(-s * .5, -s * .7); g.lineTo(s * .5, 0); g.lineTo(-s * .5, s * .7)
          g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(1.5, r * .012); g.stroke()
          g.restore()
        }
      }
      continue
    }
    if (note.kind === 'catch') {
      const p = polar(0, 0, head, note.angle)
      const s = r * (.028 + .03 * head / r)
      g.save(); g.translate(p.x, p.y); g.rotate(note.angle * RAD)
      g.beginPath(); g.moveTo(0, -s); g.lineTo(s * .85, 0); g.lineTo(0, s); g.lineTo(-s * .85, 0); g.closePath()
      g.fillStyle = color; g.fill()
      g.restore()
      continue
    }
    const span = note.kind === 'miniSlide' ? 8 : isHold(note) ? 11 : 14
    if (isHold(note) && note.end !== undefined) {
      // Hold: a beam from the tail (still near the centre) to the head on the ring.
      const tail = travel(note.end, f.song) * r
      const holding = f.holding?.has(note.id)
      const a = holdAngle(note, f.song)
      g.save()
      g.globalAlpha = holding ? .95 : .55
      g.beginPath()
      g.arc(0, 0, head, (a - span / 2) * RAD, (a + span / 2) * RAD)
      g.arc(0, 0, Math.min(tail, head), (a + span / 2) * RAD, (a - span / 2) * RAD, true)
      g.closePath()
      const beam = g.createRadialGradient(0, 0, Math.min(tail, head), 0, 0, head + 1)
      beam.addColorStop(0, '#ff7a3a22'); beam.addColorStop(1, holding ? '#fff2c6' : '#ffb15caa')
      g.fillStyle = beam; g.fill()
      g.restore()
    }
    const a = isHold(note) && note.t <= f.song ? holdAngle(note, f.song) : note.angle
    if (note.kind !== 'flick') {
      // Tap and hold heads are meteors (3D, drawn behind this overlay). Mark their colour
      // and, without WebGL, draw a stand-in rock.
      const p = polar(0, 0, head, a)
      const size = meteorSize(r, head) * (isHold(note) ? 1.25 : 1)
      g.save()
      if (f.background === false) {
        g.beginPath(); g.arc(p.x, p.y, size * .45, 0, Math.PI * 2)
        g.fillStyle = '#8a5a43'; g.fill()
      }
      if ((doubles.get(note.t) ?? 0) > 1 || note.combined) {
        g.beginPath(); g.arc(p.x, p.y, size * .72, 0, Math.PI * 2)
        g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(2.5, r * .016); g.stroke()
      }
      g.beginPath(); g.arc(p.x, p.y, size * .6, 0, Math.PI * 2)
      g.strokeStyle = color; g.lineWidth = Math.max(1.8, r * .011); g.stroke()
      g.restore()
      continue
    }
    // Flick: a short bar on the circle with outward chevrons.
    const width = Math.max(3, r * (.022 + .03 * head / r))
    g.save()
    if ((doubles.get(note.t) ?? 0) > 1 || note.combined) {
      g.beginPath(); g.arc(0, 0, head, (a - span / 2 - 1.5) * RAD, (a + span / 2 + 1.5) * RAD)
      g.strokeStyle = '#ffffff'; g.lineWidth = width + Math.max(3, r * .018); g.stroke()
    }
    g.beginPath(); g.arc(0, 0, head, (a - span / 2) * RAD, (a + span / 2) * RAD)
    g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'butt'; g.stroke()
    g.restore()
    if (note.kind === 'flick') {
      // Chevrons pointing outward: swipe across it.
      const p = polar(0, 0, head - width * 1.6, a)
      g.save(); g.translate(p.x, p.y); g.rotate(a * RAD)
      const s = Math.max(4, r * .03)
      for (const off of [0, -s * .9]) {
        g.beginPath(); g.moveTo(off - s * .5, -s * .8); g.lineTo(off + s * .4, 0); g.lineTo(off - s * .5, s * .8)
        g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(1.5, r * .011); g.stroke()
      }
      g.restore()
    }
  }

  // Hit effect at the ring.
  const effect = f.effect
  if (effect && f.song >= effect.at && f.song - effect.at < 380) {
    const age = (f.song - effect.at) / 380, miss = effect.grade === 'miss'
    const col = miss ? '#ff8e8e' : effect.note.kind === 'catch' ? palette.catch : '#fff6c9'
    g.save(); g.globalAlpha = 1 - age
    if (effect.note.kind === 'rotate') {
      g.beginPath(); g.arc(0, 0, r * (1 + age * .06), 0, Math.PI * 2)
      g.strokeStyle = col; g.lineWidth = lw * 2.4; g.stroke()
    } else {
      const p = polar(0, 0, r, holdAngle(effect.note, f.song))
      g.beginPath(); g.arc(p.x, p.y, r * (.05 + age * .16), 0, Math.PI * 2)
      g.strokeStyle = col; g.lineWidth = Math.max(2, r * .02); g.stroke()
    }
    g.restore()
  }
  g.restore()

  // ---- Device space: catch zones stay at the phone's left and right edges.
  for (const center of [0, 180]) {
    const col = lined && catchSoon ? '#d8ffe3' : catchSoon ? palette.catch : '#7f9ccf'
    g.save()
    g.beginPath(); g.moveTo(cx, cy)
    g.arc(cx, cy, r * 1.02, (center - CATCH_ZONE_DEGREES) * RAD, (center + CATCH_ZONE_DEGREES) * RAD)
    g.closePath()
    const fan = g.createRadialGradient(cx, cy, r * .55, cx, cy, r * 1.02)
    fan.addColorStop(0, 'rgba(120,255,170,0)'); fan.addColorStop(1, catchSoon ? 'rgba(120,255,170,.22)' : 'rgba(140,170,230,.07)')
    g.fillStyle = fan; g.fill()
    g.beginPath(); g.arc(cx, cy, r * 1.0, (center - CATCH_ZONE_DEGREES) * RAD, (center + CATCH_ZONE_DEGREES) * RAD)
    g.strokeStyle = col; g.lineWidth = lw * (catchSoon ? 2.6 : 1.8); g.stroke()
    g.restore()
  }
  // Helper arrows on the ring that point to where the next catch track meets it.
  if (nextCatch && !lined) {
    for (const side of [0, 180]) {
      const a = nextCatch.angle + side - f.roll
      const p = polar(cx, cy, r * .93, a)
      g.save(); g.translate(p.x, p.y); g.rotate(a * RAD)
      const s = Math.max(5, r * .04)
      g.beginPath(); g.moveTo(s * .7, 0); g.lineTo(-s * .5, -s * .6); g.lineTo(-s * .5, s * .6); g.closePath()
      g.fillStyle = '#f2fff5'; g.fill()
      g.restore()
    }
  }

  // Centre: combo in a diamond.
  const d = Math.max(14, r * .11)
  g.save(); g.translate(cx, cy); g.rotate(Math.PI / 4)
  g.fillStyle = '#0c1430e6'; g.strokeStyle = '#e8efff'; g.lineWidth = Math.max(1.5, r * .012)
  g.fillRect(-d / 1.45, -d / 1.45, d * 1.38, d * 1.38); g.strokeRect(-d / 1.45, -d / 1.45, d * 1.38, d * 1.38)
  g.restore()
  const font = (size: number, mono = true) => `800 ${Math.max(9, size)}px ${mono ? 'ui-monospace, monospace' : 'system-ui, sans-serif'}`
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillStyle = '#ffffff'; g.font = font(d * .62)
  g.fillText(String(state.combo), cx, cy)

  // Short guidance only for the two turning actions.
  const cue = incoming.find(note => (note.kind === 'catch' || note.kind === 'rotate') && note.t - f.song <= 900)
  const textSize = Math.max(10, Math.min(20, r * .085))
  if (cue) {
    let label: string
    if (cue.kind === 'rotate') label = (cue.dir ?? 1) > 0 ? '↻ 拍點時往右轉' : '↺ 拍點時往左轉'
    else {
      const turn = catchTurn(cue.angle, f.roll)
      label = Math.abs(turn) <= CATCH_ZONE_DEGREES * .5 ? '對準了，保持住' : turn > 0 ? '→ 往右轉接住' : '← 往左轉接住'
    }
    g.font = font(textSize, false)
    g.fillStyle = cue.kind === 'rotate' ? ((cue.dir ?? 1) > 0 ? palette.rotate : ROTATE_CCW) : palette.catch
    g.fillText(label, cx, cy + d * 1.55)
  }

  // Top bar: progress, and on the host tiles the name and score.
  g.fillStyle = '#ffffff22'; g.fillRect(w * .3, h * .03, w * .4, 3)
  g.fillStyle = '#8fd8ff'; g.fillRect(w * .3, h * .03, w * .4 * clamp(f.song / (f.duration ?? 40000)), 3)
  if (!phone) {
    g.font = font(textSize, false); g.textAlign = 'left'; g.fillStyle = '#e6eeff'
    g.fillText(f.name ?? '', w * .04, h * .08)
    g.textAlign = 'right'; g.fillStyle = '#ffe3a0'; g.font = font(textSize * 1.15)
    g.fillText(state.score.toLocaleString(), w * .96, h * .08)
    if (effect && f.song - effect.at < 420 && f.song >= effect.at) {
      g.textAlign = 'center'; g.font = font(textSize * .9)
      g.fillStyle = effect.grade === 'miss' ? '#ff9e9e' : '#fff3c4'
      g.fillText(effect.grade.toUpperCase(), cx, cy - d * 1.6)
    }
  }
}
