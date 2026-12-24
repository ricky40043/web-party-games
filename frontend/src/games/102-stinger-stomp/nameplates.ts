interface Point {
  x: number
  y: number
}
export interface Rect extends Point {
  w: number
  h: number
}

export function overlaps(a: Rect, b: Rect, gap = 0) {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap
}

const size = 44
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

// Logical HUD pixels. Keep a stable roster order even if two players jump through each other.
export function layoutPlates(anchors: (Point & { w: number })[], boss: Rect, previous: Rect[]) {
  const placed: Rect[] = []
  // Allow for the taller avatars at the closest zoom. Prefer the sides to a badge over a face.
  const faces = anchors.map((p) => ({ x: p.x, y: p.y + 79, w: 90, h: 106 }))
  const coversFace = (p: Rect) => faces.some((face) => overlaps(p, face))
  const available = (p: Rect) => !overlaps(p, boss, 6) && !placed.some((q) => overlaps(p, q, 6))
  for (const [i, anchor] of anchors.entries()) {
    const last = previous[i]
    const x = clamp(anchor.x, 32, 1888)
    const y = clamp(anchor.y, 178, 1046)
    const full = { x: clamp(x, 10 + anchor.w / 2, 1910 - anchor.w / 2), y, w: anchor.w, h: size }
    // A little extra clearance before expanding prevents flicker on a moving wing tip.
    if (available(full) && !coversFace(full) && !(last?.w === size && overlaps(full, boss, 26))) {
      placed.push(full)
      continue
    }

    let best: Rect | undefined
    let cost = Infinity
    const tryBadge = (cx: number, cy: number) => {
      const badge = { x: clamp(cx, 32, 1888), y: clamp(cy, 178, 1046), w: size, h: size }
      if (!available(badge)) return
      const distance = Math.hypot(badge.x - x, badge.y - y)
      const drift = last?.w === size ? Math.hypot(badge.x - last.x, badge.y - last.y) : 0
      const score = distance + Math.min(100, drift * 0.65) + (coversFace(badge) ? 205 : 0)
      if (score < cost) {
        best = badge
        cost = score
      }
    }
    // Slide along the nearest free edge. Eight slots per direction also cover a corner pile-up.
    for (let n = 0; n < 8; n++) {
      for (const offset of n ? [-52 * n, 52 * n] : [0]) {
        tryBadge(x + offset, y)
        tryBadge(x, y + offset)
        for (const dir of [-1, 1]) {
          tryBadge(x + dir * 73, y + offset)
          tryBadge(boss.x + dir * (boss.w / 2 + 30), y + offset)
          tryBadge(x + offset, boss.y + dir * (boss.h / 2 + 30))
        }
      }
      if (cost < 52 * (n + 1)) break
    }
    placed.push(best ?? full)
  }
  return placed
}

interface Tag extends Point {
  name: string
  hex: string
  hit: boolean
  stunned: boolean
}
export class QueenLabels {
  plates: Rect[] = []
  draw(g: CanvasRenderingContext2D, tags: Tag[], boss: Rect) {
    g.save()
    g.font = '800 23px "PingFang TC", system-ui, sans-serif'
    g.textBaseline = 'middle'
    const names = tags.map((p) => Array.from(p.name).slice(0, 6).join(''))
    this.plates = layoutPlates(
      tags.map(({ x, y }, i) => ({ x, y, w: Math.min(208, 62 + g.measureText(names[i]).width) })),
      boss,
      this.plates,
    )
    // Draw pointers behind badges, clipping them where the animated queen starts.
    g.save()
    g.beginPath()
    g.rect(0, 0, 1920, 1080)
    g.rect(boss.x - boss.w / 2, boss.y - boss.h / 2, boss.w, boss.h)
    g.clip('evenodd')
    this.plates.forEach(({ x, y }, i) => {
      const tag = tags[i]
      if (Math.hypot(x - tag.x, y - tag.y) < 15) return
      const angle = Math.atan2(tag.y + 32 - y, tag.x - x)
      const d = Math.min(85, Math.hypot(tag.x - x, tag.y + 32 - y))
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + Math.cos(angle) * d, y + Math.sin(angle) * d)
      g.strokeStyle = '#281730'
      g.lineWidth = 6
      g.stroke()
      g.strokeStyle = tag.hex
      g.lineWidth = 3
      g.stroke()
    })
    g.restore()
    this.plates.forEach(({ x, y, w }, i) => {
      const tag = tags[i]
      const numberX = x - w / 2 + 22
      g.fillStyle = '#27152ff5'
      g.lineWidth = 3
      g.strokeStyle = tag.hit ? '#fff09b' : tag.hex
      g.shadowColor = '#ffb119'
      g.shadowBlur = tag.hit ? 14 : 0
      g.beginPath()
      g.roundRect(x - w / 2, y - 21, w, 42, 21)
      g.fill()
      g.stroke()
      g.shadowBlur = 0
      g.fillStyle = tag.hex
      g.beginPath()
      g.arc(numberX, y, 17, 0, 2 * Math.PI)
      g.fill()
      g.textAlign = 'center'
      g.fillStyle = '#150e22'
      g.fillText(String(i + 1), numberX, y + 1)
      if (w > size) {
        g.textAlign = 'left'
        g.fillStyle = '#fff'
        g.fillText(names[i], numberX + 24, y + 1, w - 58)
      }
      if (tag.stunned || tag.hit) {
        g.textAlign = 'center'
        g.fillStyle = tag.stunned ? '#ffec86' : '#fff9cc'
        g.save()
        g.font = 'bold 17px system-ui'
        g.fillText(tag.stunned ? '💫' : '✦', x + w / 2 - 6, y - 13)
        g.restore()
      }
    })
    g.restore()
  }
}
