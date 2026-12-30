import { fitLabel, measureApprox } from '@/sdk/draw'
import { catchTurn, holdAngle, isHold, NOTE_LEAD_MS, stats, wrap, type Grade, type Note } from './logic'

const RAD = Math.PI / 180
/** Device-fixed catch zones: half-width in degrees around screen 0° and 180°. */
export const CATCH_ZONE_DEGREES = 28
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
  tap: '#40dfff', slide: '#ffbc47', miniSlide: '#ffbc47', catch: '#50ffc0', flick: '#dc83ff', rotate: '#ff6f7d',
}
const ROTATE_CCW = '#6fb5ff'

/**
 * The judgement ring is a true circle. On the phone it is a little taller than the
 * screen, so its left and right arcs sit under the thumbs and the top and bottom
 * are cropped, as the playfield is meant to be seen through a turning window.
 */
export function geometry(w: number, h: number, phone = false) {
  const r = phone ? Math.max(10, Math.min(h * .665, w * .424)) : Math.max(10, Math.min(w, h) * .41)
  return { cx: w / 2, cy: h / 2, r, rx: r }
}

/** Screen position of a note on the ring for a given device roll (clockwise positive). */
export function targetPoint(note: Note, roll: number, cx: number, cy: number, r: number, song = note.t) {
  return polar(cx, cy, r, holdAngle(note, song) - roll)
}

/** Fraction of the ring radius a note has travelled from the centre. */
export function travel(noteTime: number, song: number) {
  const progress = clamp(1 - (noteTime - song) / NOTE_LEAD_MS)
  return .12 + .88 * progress ** 1.37
}

/** Meteor size (diameter in px) for a tap or hold note at a radius. */
export const meteorSize = (r: number, head: number) => r * (.055 + .105 * Math.min(1, head / r))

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

const chordCache = new WeakMap<readonly Note[], Map<number,number>>()
function simultaneous(notes: readonly Note[]) {
  const cached = chordCache.get(notes)
  if (cached) return cached
  const counts = new Map<number, number>()
  for (const note of notes) if (note.kind !== 'catch' && note.kind !== 'rotate') counts.set(note.t, (counts.get(note.t) ?? 0) + 1)
  chordCache.set(notes,counts)
  return counts
}

export function drawVoyageHostHud(g: CanvasRenderingContext2D, w: number, h: number, f: SpaceFrame, phone = false) {
  const { cx, cy, r } = geometry(w, h, phone)
  const state = stats(f.notes, f.judged)
  const lw = Math.max(1.5, r * .012)
  const incoming = f.notes.filter(note => !f.judged.has(note.id) && note.t - f.song <= NOTE_LEAD_MS && f.song <= (note.end ?? note.t) + 155)
  const doubles = simultaneous(f.notes)
  const nextCatch = incoming.find(note => note.kind === 'catch')
  const catchSoon = nextCatch && nextCatch.t - f.song <= 900
  const lined = nextCatch && Math.abs(catchTurn(nextCatch.angle, f.roll)) <= 10

  // A quiet central well keeps incoming notes readable above the nebula.
  const shade = g.createRadialGradient(cx,cy,0,cx,cy,r*1.72)
  shade.addColorStop(0,'#030925db')
  shade.addColorStop(.38,'#11164180')
  shade.addColorStop(.62,'#28387055')
  shade.addColorStop(1,'#060b22db')
  g.fillStyle=shade
  g.fillRect(0,0,w,h)
  for (const side of [-1,1]) {
    const x=cx+side*r*.91, y=cy+side*r*.32
    const haze=g.createRadialGradient(x,y,0,x,y,r*.94)
    haze.addColorStop(0,side<0?'#1465ea55':'#962bfc44')
    haze.addColorStop(1,'#13134400')
    g.fillStyle=haze
    g.fillRect(x-r,y-r,2*r,2*r)
  }

  // ---- World space: everything here turns opposite to the phone, so it stays still in the room.
  g.save()
  g.translate(cx, cy)
  g.rotate(-f.roll * RAD)
  g.lineCap = 'round'
  // A sparse field of tiny stars gives the roll a stable visual reference.
  for (let i=0; i<90; i++) {
    const radius=r*(.15+((i*47)%89)/47)
    const size=i%7===0?1.8:1
    g.fillStyle=i%7===0?'#eff8ffbb':'#b2dfff65'
    g.fillRect(radius*Math.sin(i*2.4),radius*Math.cos(i*2.4),size,size)
  }
  for (const ratio of [.5, .82, 1.14]) {
    g.beginPath(); g.arc(0, 0, r * ratio, 0, Math.PI * 2)
    g.strokeStyle = '#8fb6ff16'; g.lineWidth = 1; g.stroke()
  }
  for (let degree = 0; degree < 360; degree += 5) {
    const a = polar(0, 0, r * 1.035, degree), b = polar(0, 0, r * (degree % 45 ? 1.06 : 1.1), degree)
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y)
    g.strokeStyle = degree % 45 ? '#b0d4ff4a' : '#e6eeffad'; g.lineWidth = 1.2; g.stroke()
  }
  // Escape lanes: a green corridor straight through the centre. Steer the ships into it.
  for (const note of incoming) {
    if (note.kind !== 'catch') continue
    const glow = clamp(1 - (note.t - f.song) / NOTE_LEAD_MS)
    const half = r * .075
    g.save()
    g.rotate(note.angle * RAD)
    const lane = g.createLinearGradient(-r * 1.1, 0, r * 1.1, 0)
    lane.addColorStop(0, `rgba(80,255,170,${.32 * glow + .08})`)
    lane.addColorStop(.5, 'rgba(80,255,170,0.02)')
    lane.addColorStop(1, `rgba(80,255,170,${.32 * glow + .08})`)
    g.fillStyle = lane
    g.fillRect(-r * 1.1, -half, r * 2.2, half * 2)
    g.strokeStyle = `rgba(170,255,210,${.35 + .55 * glow})`; g.lineWidth = Math.max(1.2, r * .007)
    for (const y of [-half, half]) { g.beginPath(); g.moveTo(-r * 1.1, y); g.lineTo(r * 1.1, y); g.stroke() }
    // Chevrons flowing outward along the lane.
    const flow = (f.song / 600) % 1
    g.strokeStyle = `rgba(200,255,225,${.25 + .5 * glow})`; g.lineWidth = Math.max(1.5, r * .01)
    for (const dir of [-1, 1]) for (let k = 0; k < 4; k++) {
      const x = dir * r * (.25 + .2 * (k + flow))
      g.beginPath(); g.moveTo(x - dir * half * .6, -half * .55); g.lineTo(x, 0); g.lineTo(x - dir * half * .6, half * .55); g.stroke()
    }
    g.restore()
  }
  // The judgement ring.
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2)
  g.strokeStyle = '#77ccff18'; g.lineWidth = lw * 6; g.stroke()
  g.strokeStyle = '#86dbff47'; g.lineWidth = lw * 2.7; g.stroke()
  g.strokeStyle = '#f4f8ff'; g.lineWidth = lw; g.stroke()

  // Coloured trails expand towards a thin landing marker. Its centre and
  // the 3D meteor both use the same radius at the audible beat.
  for (const n of incoming) {
    if(n.kind==='rotate') continue
    const color=palette[n.kind], a=n.angle*RAD
    const fraction=travel(n.t,f.song), head=r*fraction
    const width=(isHold(n)?9:6)*RAD
    const end=n.kind==='tap'||isHold(n)?head-meteorSize(r,head)*.48:head
    g.save()
    g.rotate(a)
    const trail=g.createLinearGradient(0,0,end,0)
    trail.addColorStop(0,color+'00')
    trail.addColorStop(.67,color+'44')
    trail.addColorStop(1,color+'b5')
    g.fillStyle=trail
    g.beginPath();g.moveTo(0,0);g.arc(0,0,end,-width,width);g.closePath();g.fill()
    g.strokeStyle=color+'88';g.lineWidth=1;g.stroke()
    g.globalAlpha=clamp((fraction-.2)*1.5)
    g.beginPath();g.arc(0,0,r,-width,width)
    g.lineWidth=lw*2.6;g.strokeStyle=color;g.stroke()
    g.restore()
  }
  // Notes, farthest first so the next one is drawn on top.
  for (const note of incoming.slice().reverse()) {
    const color = palette[note.kind]
    const at = travel(note.t, f.song) * r
    const head = Math.min(at, r)
    if (note.kind === 'rotate') {
      // A wide arc that sweeps outward; red turns right (clockwise), blue turns left.
      const col = (note.dir ?? 1) > 0 ? color : ROTATE_CCW
      const span = 78
      for (const base of [note.angle, note.angle + 180]) {
        g.save()
        g.beginPath(); g.arc(0,0,head,(base-span/2)*RAD,(base+span/2)*RAD)
        g.strokeStyle=col+'33';g.lineWidth=r*.155;g.stroke()
        g.strokeStyle=col+'77';g.lineWidth=r*.1;g.stroke()
        g.beginPath(); g.arc(0, 0, head, (base - span / 2) * RAD, (base + span / 2) * RAD)
        g.strokeStyle = col; g.lineWidth = Math.max(3, r * .05); g.stroke()
        g.restore()
        const dir = note.dir ?? 1
        for (let k = -2; k <= 2; k++) {
          const a = base + k * span / 5.4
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
      // A warp gate travels out along both ends of the lane; it marks the beat.
      for (const side of [0, 180]) {
        const p = polar(0, 0, head, note.angle + side)
        const s = r * (.045 + .05 * head / r)
        g.save(); g.translate(p.x, p.y); g.rotate((note.angle + side) * RAD)
        g.beginPath(); g.ellipse(0, 0, s * .45, s, 0, 0, Math.PI * 2)
        g.strokeStyle = color + '55'; g.lineWidth = lw * 4; g.stroke()
        g.strokeStyle = color; g.lineWidth = lw * 1.6; g.stroke()
        g.strokeStyle = '#e9fff3'; g.lineWidth = lw * .7; g.stroke()
        g.restore()
      }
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
      g.strokeStyle=holding?'#fff9b6':'#ffcb56';g.lineWidth=lw;g.stroke()
      const cap=polar(0,0,tail,a)
      g.beginPath();g.arc(cap.x,cap.y,r*.04,0,Math.PI*2)
      g.fillStyle='#fff0ae';g.fill()
      g.restore()
    }
    const a = isHold(note) && note.t <= f.song ? holdAngle(note, f.song) : note.angle
    if (note.kind !== 'flick') {
      // Tap and hold heads are meteors (3D, drawn behind this overlay). Mark their colour
      // and, without WebGL, draw a stand-in rock.
      const p = polar(0, 0, head, a)
      const size = meteorSize(r, head) * (isHold(note) ? 1.25 : 1)
      g.save()
      const aura=g.createRadialGradient(p.x,p.y,size*.27,p.x,p.y,size*1.23)
      aura.addColorStop(0,color+'00')
      aura.addColorStop(.32,color+'99')
      aura.addColorStop(1,color+'00')
      g.fillStyle=aura
      g.fillRect(p.x-size*1.25,p.y-size*1.25,2.5*size,2.5*size)
      if (f.background === false) {
        g.beginPath(); g.arc(p.x, p.y, size * .45, 0, Math.PI * 2)
        g.fillStyle = '#8a5a43'; g.fill()
      }
      if ((doubles.get(note.t) ?? 0) > 1 || note.combined) {
        g.beginPath(); g.arc(p.x, p.y, size * .72, 0, Math.PI * 2)
        g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(2.5, r * .016); g.stroke()
      }
      g.beginPath(); g.arc(p.x, p.y, size * .6, 0, Math.PI * 2)
      g.strokeStyle = color; g.lineWidth = Math.max(3, size * .125); g.stroke()
      g.strokeStyle='#f1fcff';g.lineWidth=Math.max(1.2,size*.048);g.stroke()
      if (f.holding?.has(note.id)) {
        g.strokeStyle='#fff7c0';g.lineWidth=lw*2
        g.beginPath();g.arc(p.x,p.y,size*.86,0,Math.PI*2);g.stroke()
      }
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
      if (!miss && effect.note.kind !== 'catch') {
        // Laser from the nearer ship to the meteor it destroyed.
        const shipA = wrap(holdAngle(effect.note, f.song) - f.roll)
        const ship = polar(0, 0, r * 1.06, Math.abs(shipA) <= 90 ? f.roll : f.roll + 180)
        g.beginPath(); g.moveTo(ship.x, ship.y); g.lineTo(p.x, p.y)
        g.strokeStyle = '#7ff6ff55'; g.lineWidth = r * .03 * (1 - age); g.stroke()
        g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(1.5, r * .009) * (1 - age); g.stroke()
      }
      if (!miss) {
        g.translate(p.x,p.y)
        for(let i=0;i<12;i++){
          const length=r*(.10+.18*age)*(1+.25*(i%3))
          g.rotate(Math.PI/6)
          g.fillStyle=i%2?palette[effect.note.kind]:'#ffffff'
          g.fillRect(length,-1.2,r*.065*(1-age),2.4)
        }
      }
    }
    g.restore()
  }
  g.restore()

  // ---- Device space: catch zones stay at the phone's left and right edges.
  for (const center of [0, 180]) {
    const col = lined && catchSoon ? '#d8ffe3' : catchSoon ? palette.catch : '#d8f5ff'
    g.save()
    g.beginPath(); g.moveTo(cx, cy)
    g.arc(cx, cy, r * 1.02, (center - CATCH_ZONE_DEGREES) * RAD, (center + CATCH_ZONE_DEGREES) * RAD)
    g.closePath()
    const fan = g.createRadialGradient(cx, cy, r * .55, cx, cy, r * 1.02)
    fan.addColorStop(0, 'rgba(120,255,170,0)'); fan.addColorStop(1, catchSoon ? 'rgba(120,255,170,.22)' : 'rgba(140,170,230,.07)')
    g.fillStyle = fan; g.fill()
    g.beginPath(); g.arc(cx, cy, r * 1.0, (center - CATCH_ZONE_DEGREES) * RAD, (center + CATCH_ZONE_DEGREES) * RAD)
    g.strokeStyle = col; g.lineWidth = lw * (catchSoon ? 2.8 : 1.2); g.stroke()
    g.translate(cx,cy)
    g.rotate(center*RAD)
    g.strokeStyle=catchSoon?palette.catch:'#7edbffaa'
    for (const sign of [-1,1]) {
      g.save();g.rotate(sign*CATCH_ZONE_DEGREES*RAD)
      g.lineWidth=lw;g.beginPath();g.moveTo(.965*r,0);g.lineTo(1.055*r,0)
      g.lineTo(1.055*r,-sign*r*.075);g.stroke()
      g.restore()
    }
    // Your ship sits on the ring, nose towards the centre.
    const sz = r * .085
    g.translate(r * 1.0, 0)
    const engine = g.createRadialGradient(sz * .9, 0, 0, sz * .9, 0, sz * .9)
    engine.addColorStop(0, '#9ff3ffcc'); engine.addColorStop(1, '#2a6cff00')
    g.fillStyle = engine; g.fillRect(sz * .1, -sz, sz * 1.8, sz * 2)
    g.beginPath()
    g.moveTo(-sz, 0); g.lineTo(sz * .55, -sz * .62); g.lineTo(sz * .3, 0); g.lineTo(sz * .55, sz * .62); g.closePath()
    g.fillStyle = lined && catchSoon ? '#2c8f5d' : '#1d3a72'; g.fill()
    g.strokeStyle = col; g.lineWidth = lw * 1.4; g.stroke()
    g.beginPath(); g.ellipse(-sz * .25, 0, sz * .22, sz * .12, 0, 0, Math.PI * 2)
    g.fillStyle = '#bff4ff'; g.fill()
    if (lined && catchSoon) {
      g.beginPath(); g.arc(-sz * .1, 0, sz * 1.15, 0, Math.PI * 2)
      g.strokeStyle = '#8dffc0aa'; g.lineWidth = lw * 1.5; g.stroke()
    }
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

  const d = Math.max(14,r*.106)
  const font = (size: number, mono = true) => `800 ${Math.max(9, size)}px ${mono ? 'ui-monospace, monospace' : 'system-ui, sans-serif'}`
  g.save();g.translate(cx,cy)
  const halo=g.createRadialGradient(0,0,0,0,0,d*1.55)
  halo.addColorStop(0,'#060d27');halo.addColorStop(.6,'#070e2ac9');halo.addColorStop(1,'#08113900')
  g.fillStyle=halo;g.fillRect(-d*1.6,-d*1.6,d*3.2,d*3.2)
  g.textAlign='center';g.textBaseline='middle'
  g.fillStyle='#ffffff';g.font=font(d*1.06,false)
  g.fillText(String(state.combo),0,-d*.1)
  g.fillStyle='#a0ddff';g.font=font(d*.35)
  g.fillText('COMBO',0,d*.64)
  g.restore()
  g.textAlign='center';g.textBaseline='middle'

  // Short guidance only for steering into the escape lane.
  const cue = incoming.find(note => (note.kind === 'catch' || note.kind === 'rotate') && note.t - f.song <= 900)
  const textSize = Math.max(10, Math.min(20, r * .085))
  if (cue) {
    let label: string
    if (cue.kind === 'rotate') label = (cue.dir ?? 1) > 0 ? '↻ 拍點時往右轉' : '↺ 拍點時往左轉'
    else {
      const turn = catchTurn(cue.angle, f.roll)
      label = Math.abs(turn) <= 10 ? '進入航道，保持住' : turn > 0 ? '→ 往右轉，飛船開進航道' : '← 往左轉，飛船開進航道'
    }
    g.font = font(textSize, false)
    g.fillStyle = cue.kind === 'rotate' ? ((cue.dir ?? 1) > 0 ? palette.rotate : ROTATE_CCW) : palette.catch
    g.fillText(label, cx, cy + d * 2.32)
  }

  // Top bar: progress, and on the host tiles the name and score.
  if (phone) {
    g.fillStyle = '#ffffff22'; g.fillRect(w * .3, h * .075, w * .4, 3)
    g.fillStyle = '#8fd8ff'; g.fillRect(w * .3, h * .075, w * .4 * clamp(f.song / (f.duration ?? 40000)), 3)
  } else {
    const scoreSize = textSize * 1.15
    const scoreText = state.score.toLocaleString()
    const bandH = Math.max(22, Math.round(textSize * 1.45))
    const bandTop = Math.max(2, Math.min(8, h * 0.012))
    const textY = bandTop + bandH / 2
    g.fillStyle = 'rgba(6, 13, 39, 0.78)'
    g.fillRect(0, bandTop, w, bandH)

    g.font = font(scoreSize)
    const rawScoreW = g.measureText?.(scoreText)?.width
    const scoreW = typeof rawScoreW === 'number' && Number.isFinite(rawScoreW) && rawScoreW > 0
      ? rawScoreW
      : measureApprox(scoreText, scoreSize)
    const leftX = w * .04
    const rightX = w * .96
    const gap = 14
    const nameMaxW = Math.max(24, rightX - scoreW - gap - leftX)
    const measureName = (t: string, px: number) => {
      g.font = font(px, false)
      const measured = g.measureText?.(t)?.width
      return typeof measured === 'number' && Number.isFinite(measured) && measured > 0
        ? measured
        : measureApprox(t, px)
    }
    const fitted = fitLabel(measureName, f.name ?? '', nameMaxW, textSize, Math.max(10, Math.min(12, Math.round(textSize))))
    g.font = font(fitted.size, false); g.textAlign = 'left'; g.fillStyle = '#e6eeff'
    g.fillText(fitted.text, leftX, textY)
    g.textAlign = 'right'; g.fillStyle = '#ffe3a0'; g.font = font(scoreSize)
    g.fillText(scoreText, rightX, textY)

    // 進度條移至格子底部安全邊緣，避免橫切頂部玩家名、分數與星環
    const barY = h - 6
    g.fillStyle = '#ffffff22'; g.fillRect(w * .16, barY, w * .68, 3)
    g.fillStyle = '#8fd8ff'; g.fillRect(w * .16, barY, w * .68 * clamp(f.song / (f.duration ?? 40000)), 3)

    if (effect && f.song - effect.at < 420 && f.song >= effect.at) {
      g.textAlign = 'center'; g.font = font(textSize * .9)
      g.fillStyle = effect.grade === 'miss' ? '#ff9e9e' : '#fff3c4'
      g.fillText(effect.grade.toUpperCase(), cx, cy - d * 1.6)
    }
  }
}
