import {
  catchTurn, escapeGrade, ESCAPE_CLEARANCE_DEGREES, holdAngle, isHold, NOTE_LEAD_MS, stats, wrap,
  type Grade, type Note,
} from './logic'

const RAD = Math.PI / 180
const HAZARD_LEAD_MS = 1400
const FIELD_SLOTS = [-1.32, -1.01, -.69, -.35, 0, .35, .69, 1.01, 1.32]
const clamp = (value: number) => Math.max(0, Math.min(1, value))
const lerp = (start: number, end: number, part: number) => start + (end - start) * part
const polar = (cx: number, cy: number, radius: number, angle: number, rx = radius) => ({
  x: cx + rx * Math.cos(angle * RAD), y: cy + radius * Math.sin(angle * RAD),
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
  tap: '#8ce4ff', slide: '#ffca77', miniSlide: '#ffca77', catch: '#a4f9ba', flick: '#e6afff', rotate: '#ffe399', avoid: '#9afdeb',
}

export function geometry(w: number, h: number, phone = false) {
  const wide = w / h > 1.55
  const r = Math.max(10, Math.min(w * (wide ? .32 : .37), h * (phone ? .365 : .375)))
  const rx = wide && phone ? Math.max(r, Math.min(w * .326, r * 2.85)) : r
  return { cx: w / 2, cy: h * (wide ? .48 : .46), r, rx }
}

export function shipX(cx: number, r: number, roll: number) {
  return cx + r * Math.max(-1.32, Math.min(1.32, roll / 55))
}

export function fieldAt(frame: SpaceFrame) {
  return frame.notes.find(note => note.kind === 'avoid' && note.escapeRoll !== undefined && !frame.judged.has(note.id)
    && note.t - frame.song <= HAZARD_LEAD_MS && frame.song <= note.t + 155)
}

export function escapeField(note: Note, song: number, cx: number, cy: number, r: number, rx = r) {
  const targetX = shipX(cx, rx, note.escapeRoll ?? 0)
  const progress = clamp(1 - (note.t - song) / HAZARD_LEAD_MS)
  const top = cy - r * .80, bottom = cy + r * .74
  const clearance = rx * ESCAPE_CLEARANCE_DEGREES / 55
  const rocks = FIELD_SLOTS.map((slot, i) => ({
    x: cx + slot * rx, y: lerp(top, bottom, progress ** 1.48) + Math.sin(i * 2.23) * r * .09, i,
  })).filter(rock => Math.abs(rock.x - targetX) > clearance + r * .13)
  return { targetX, top, bottom, clearance, rocks, progress }
}

export function targetPoint(note: Note, roll: number, cx: number, cy: number, r: number, song = note.t, rx = r) {
  if (note.kind === 'avoid') return { x: shipX(cx, rx, roll), y: cy + r * .74 }
  return polar(cx, cy, r, holdAngle(note, song) - roll, rx)
}

function distanceFromCenter(noteTime: number, song: number) {
  const progress = clamp(1 - (noteTime - song) / NOTE_LEAD_MS)
  return .14 + .86 * progress ** 1.38
}

class Overlay {
  constructor(readonly g: CanvasRenderingContext2D) {}

  text(value: string, x: number, y: number, size: number, color = '#ebf5f4', align: CanvasTextAlign = 'center', mono = false) {
    const g = this.g
    g.font = `${mono ? 700 : 800} ${Math.max(9, size)}px ${mono ? 'ui-monospace, monospace' : 'system-ui, sans-serif'}`
    g.textAlign = align
    g.textBaseline = 'middle'
    g.fillStyle = color
    g.fillText(value, x, y)
  }

  arc(x: number, y: number, radius: number, start: number, end: number, color: string, width = 1, rx = radius) {
    const g = this.g
    g.beginPath()
    g.ellipse(x, y, Math.max(0, rx), Math.max(0, radius), 0, start * RAD, end * RAD)
    g.strokeStyle = color
    g.lineWidth = width
    g.stroke()
  }

  line(x1: number, y1: number, x2: number, y2: number, color: string, width = 1) {
    const g = this.g
    g.beginPath()
    g.moveTo(x1, y1)
    g.lineTo(x2, y2)
    g.strokeStyle = color
    g.lineWidth = width
    g.stroke()
  }

  mark(x: number, y: number, size: number, note: Note, outline = false) {
    const g = this.g, color = palette[note.kind]
    g.beginPath()
    if (note.kind === 'catch' || note.kind === 'flick') {
      g.moveTo(x, y - size * 1.22); g.lineTo(x + size, y); g.lineTo(x, y + size * 1.22); g.lineTo(x - size, y)
      g.closePath()
    } else g.roundRect(x - size, y - size * .76, size * 2, size * 1.52, size * .3)
    g.fillStyle = outline ? '#0817158c' : '#0d211f'
    g.strokeStyle = color
    g.lineWidth = Math.max(1.45, size * .17)
    g.fill()
    g.stroke()
    const glyph = note.kind === 'catch' && outline ? '' : { tap: '•', slide: '━', miniSlide: '━', catch: '◆', flick: '↗', rotate: '', avoid: '' }[note.kind]
    if (glyph) this.text(glyph, x, y, size * 1.22, color)
    if (note.combined) this.arc(x, y, size * 1.42, 0, 360, palette.catch, 1.5)
  }
}

function guidance(note: Note, f: SpaceFrame) {
  if (note.kind === 'avoid') {
    if (escapeGrade(note, f.roll) === 'perfect+') return ['沿逃生線保持', '隕石通過時保持角度']
    return [wrap((note.escapeRoll ?? 0) - f.roll) > 0 ? '→ 右轉對準逃生線' : '← 左轉對準逃生線', '讓飛船移到青色線上']
  }
  if (note.kind === 'catch') {
    const delta = catchTurn(note.angle, f.roll)
    return [Math.abs(delta) <= 10 ? '對準了，保持接收' : delta > 0 ? '→ 向右轉接收' : '← 向左轉接收', '把菱形送進任一側接收區']
  }
  if (note.kind === 'rotate') return [note.dir === 1 ? '↻ 快速右轉' : '↺ 快速左轉', '弧線碰到外圈時轉動手機']
  if (isHold(note)) {
    return f.holding?.has(note.id) ? ['已按住', '跟著亮點移動，直到尾端通過']
      : [note.endAngle === note.angle ? '按住' : '按住並沿線滑動', '從頭按到尾']
  }
  return note.kind === 'flick' ? ['快速掃擊', '到外圈時用拇指劃過'] : ['點擊', '音符碰到外圈時點下']
}

export function drawVoyageHostHud(g: CanvasRenderingContext2D, w: number, h: number, f: SpaceFrame, phone = false) {
  const hud = new Overlay(g)
  const { cx, cy, r, rx } = geometry(w, h, phone)
  const project = (ratio: number, angle: number) => polar(cx, cy, r * ratio, angle, rx * ratio)
  const orbit = (ratio: number, start: number, end: number, color: string, width = 1) =>
    hud.arc(cx, cy, r * ratio, start, end, color, width, rx * ratio)
  const wide = w / h > 1.55
  const ink = '#173633', secondary = '#a0b9b1', bright = '#d5ede4'
  const state = stats(f.notes, f.judged)
  const incoming = f.notes.filter(note => !f.judged.has(note.id) && note.t - f.song <= NOTE_LEAD_MS && f.song <= (note.end ?? note.t) + 155)
  const field = fieldAt(f)
  const cue = field ?? incoming.find(note => note.t - f.song <= (note.kind === 'rotate' || note.kind === 'catch' ? 1050 : 720))

  const scrim = g.createRadialGradient(cx, cy, r * .08, cx, cy, Math.max(w, h) * .68)
  scrim.addColorStop(0, f.background === false ? '#183730' : field ? '#121d1555' : '#0b191984')
  scrim.addColorStop(.51, field ? '#07161566' : '#071615b4')
  scrim.addColorStop(1, '#040908f7')
  g.fillStyle = scrim
  g.fillRect(0, 0, w, h)

  hud.line(w * .04, cy, w * .96, cy, '#6b92823d')
  hud.line(cx, cy - r * 1.18, cx, cy + r * 1.18, '#6b92823d')
  for (const ratio of [.32, .58, .79, 1.12]) orbit(ratio, 0, 360, '#72968635')
  for (let degree = 0; degree < 360; degree += 10) {
    const a = project(1.12, degree)
    const b = project(degree % 30 === 0 ? 1.18 : 1.145, degree)
    hud.line(a.x, a.y, b.x, b.y, degree % 30 === 0 ? '#809b7f' : '#63847666')
  }
  orbit(1, 0, 360, field ? '#93c3a34d' : '#c6e4d1bd', Math.max(1.4, r * .014))
  const catchCue = cue?.kind === 'catch' ? cue : incoming.find(note => note.combined && note.t - f.song <= 690)
  const linedUp = catchCue && Math.abs(catchTurn(catchCue.angle, f.roll)) <= 10
  for (const center of [0, 180]) {
    orbit(1, center - 28, center + 28, linedUp ? '#caffe2' : catchCue ? '#a4f9ba' : '#729786', Math.max(3, r * .038))
    orbit(.945, center - 10, center + 10, linedUp ? '#ecffe7' : '#75a390')
    const eye = project(1.13, center)
    hud.text('⌖', eye.x, eye.y, r * .128, linedUp ? '#e2ffe4' : secondary)
  }

  if (field) {
    const { targetX, top, bottom, clearance, rocks, progress } = escapeField(field, f.song, cx, cy, r, rx)
    g.fillStyle = '#67ffcb22'
    g.fillRect(targetX - clearance, top, clearance * 2, bottom - top)
    hud.line(targetX - clearance, top, targetX - clearance, bottom, '#8cffe570')
    hud.line(targetX + clearance, top, targetX + clearance, bottom, '#8cffe570')
    g.save()
    g.shadowColor = '#40ffc5'
    g.shadowBlur = 12
    hud.line(targetX, top, targetX, bottom, '#baffea', Math.max(3, r * .037))
    g.restore()
    hud.arc(targetX, bottom, r * .092, 0, 360, '#d4fff1', 2)
    for (const rock of rocks) {
      const size = r * (.052 + .10 * progress)
      if (f.background === false) {
        g.fillStyle = '#8d4c3f'
        g.beginPath(); g.arc(rock.x, rock.y, size, 0, 2 * Math.PI); g.fill()
      }
      hud.arc(rock.x, rock.y, size, 0, 360, '#ffa879be', 1.4)
      hud.text('!', rock.x, rock.y - size * 1.28, r * .105, '#ffc19a')
    }
    const ship = shipX(cx, rx, f.roll)
    hud.arc(ship, bottom, r * .12, 200, 340, escapeGrade(field, f.roll) === 'miss' ? '#ffac8b' : '#baffdc', Math.max(2, r * .022))
    hud.text('▴', ship, bottom + r * .16, r * .14, '#f7f6d9')
  }

  for (const note of incoming.slice().reverse()) {
    if (note.kind === 'avoid') continue
    const relative = wrap(note.angle - f.roll)
    const progress = distanceFromCenter(note.t, f.song)
    const color = palette[note.kind]
    const near = note.t - f.song < 205
    const size = r * (note.kind === 'miniSlide' ? .054 : .069)
    if (note.kind === 'rotate') {
      const direction = note.dir ?? 1
      const left = direction > 0 ? -73 : -153
      orbit(progress, left, left + 46, color, Math.max(2, r * .048))
      orbit(progress, left + 180, left + 226, color, Math.max(2, r * .048))
      const head = project(progress, left + (direction > 0 ? 46 : 0))
      hud.text(direction > 0 ? '↻' : '↺', head.x, head.y, r * .17, '#ffe9ad')
      if (near) orbit(1.055, left - 10, left + 56, '#ffdf8bbe', 3)
      continue
    }
    const target = targetPoint(note, f.roll, cx, cy, r, f.song, rx)
    if (isHold(note) && note.end !== undefined) {
      const from = Math.max(f.song, note.t)
      const holding = f.holding?.has(note.id)
      g.beginPath()
      for (let i = 0; i <= 20; i++) {
        const time = lerp(Math.min(note.end, from), note.end, i / 20)
        const point = project(distanceFromCenter(time, f.song), holdAngle(note, time) - f.roll)
        if (i) g.lineTo(point.x, point.y)
        else g.moveTo(point.x, point.y)
      }
      g.lineCap = 'round'
      g.strokeStyle = holding ? '#fff0ac' : '#ffbb627a'
      g.lineWidth = size * (holding ? 1.45 : .88)
      g.stroke()
      g.lineCap = 'butt'
      const tail = project(distanceFromCenter(note.end, f.song), (note.endAngle ?? note.angle) - f.roll)
      hud.arc(tail.x, tail.y, size * .51, 0, 360, '#ffd48b', 2)
      if (holding) hud.arc(target.x, target.y, size * 1.65, 0, 360, '#fff0ad', 2.4)
    }
    const point = note.t <= f.song && isHold(note) ? target : project(progress, relative)
    hud.mark(target.x, target.y, size * 1.06, note, true)
    g.save()
    if (near) { g.shadowColor = color; g.shadowBlur = Math.min(15, r * .10) }
    hud.mark(point.x, point.y, size * (.78 + .48 * progress), note)
    g.restore()
  }

  const effect = f.effect
  if (effect && f.song >= effect.at && f.song - effect.at < 420) {
    const age = (f.song - effect.at) / 420, miss = effect.grade === 'miss'
    const color = miss ? '#ff9e85' : '#fff4b7'
    const point = targetPoint(effect.note, f.roll, cx, cy, r, f.song, rx)
    g.save()
    g.globalAlpha = 1 - age
    orbit(1.027, 0, 360, color, Math.max(2, r * .025))
    if (effect.note.kind !== 'rotate') hud.arc(point.x, point.y, r * (.07 + age * .20), 0, 360, color, 2)
    if (!phone) {
      const label = effect.note.kind === 'avoid' ? miss ? '撞到隕石' : '成功閃避' : effect.grade.toUpperCase()
      hud.text(label, cx, cy + r * .34, r * .14, color)
    }
    g.restore()
  }

  const textSize = Math.max(10, Math.min(24, r * .119))
  if (cue) {
    const [title, detail] = guidance(cue, f)
    const side = wide && w * .5 - rx > textSize * 7
    const x = side ? (w * .5 - rx) * .5 : cx
    const y = side ? cy + r * .28 : cy + r * 1.30
    hud.text(title, x, y, textSize * 1.08, palette[cue.kind])
    if (side || h - y > textSize * 2.55) hud.text(detail, x, y + textSize * 1.22, textSize * .79, secondary)
  }

  if (!phone) {
    hud.text(f.name ?? '', w * .045, h * .075, textSize, bright, 'left')
    hud.text(state.score.toLocaleString(), w * .955, h * .075, textSize * 1.2, '#ffe2a3', 'right', true)
  }
  if (!field && wide) {
    const right = cx + rx + (w / 2 - rx) * .55
    hud.text(`${f.roll >= 0 ? '+' : '−'}${Math.abs(Math.round(f.roll))}°`, right, cy + r * .36, textSize * 1.12, bright, 'center', true)
    hud.text('手機角度', right, cy + r * .52, textSize * .78, secondary)
  }
  if (!phone) hud.text(`${state.combo} COMBO`, w * .045, h * .91, textSize * .87, bright, 'left', true)
  if (!phone || wide) hud.text(`護盾 ${state.shield}%`, w * .955, h * .91, textSize * .83, secondary, 'right')
  hud.line(w * .04, h * .985, w * .96, h * .985, ink, 2)
  hud.line(w * .04, h * .985, w * (.04 + .92 * clamp(f.song / (f.duration ?? 40000))), h * .985, '#85ceae', 2)
}
