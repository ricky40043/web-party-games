/**
 * 049 影子配對：純規則，不碰畫面。
 * - 共 8 題；每題由幾何零件（身體＋3～4 個圓形／方塊／三角形配件）組成一個原創圖形，主畫面畫成純黑剪影
 * - 4 個彩色候選（A～D）只有一個剪影完全吻合；干擾：少一個零件、某個零件換位置、左右鏡像（不成立時改成零件換形狀）
 * - 出題時把每個圖形點陣化比對，干擾與正解、干擾彼此之間至少差 MIN_DIFF 格，保證答案唯一
 * - 每人每題只能作答一次（答錯鎖住、0 分）；公布時答對者依作答時間（伺服器時鐘）先後拿 POINTS
 */
import { shuffle } from '@/sdk/random'

export const QUESTIONS = 8
export const ANSWER_SEC = 4.3
export const REVEAL_SEC = 1.1
export const POINTS = [100, 70, 50, 30, 20, 15, 10, 5]
export const LETTERS = ['A', 'B', 'C', 'D'] as const

/** 圖形座標系：FRAME × FRAME 的正方形 */
export const FRAME = 13
const CX = 6.5
const CY = 6.5
/** 點陣比對解析度（每格 FRAME / RASTER） */
export const RASTER = 52
/** 兩個剪影至少要差幾格才算「不同」（52×52 中約 1 個單位面積） */
export const MIN_DIFF = 16

const COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ffb703', '#9b5de5', '#ff8c1a', '#00b4d8']

export type Pt = [number, number]
export type Part =
  | { kind: 'circle'; cx: number; cy: number; r: number; color: string }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; color: string }
  | { kind: 'tri'; pts: [Pt, Pt, Pt]; color: string }

export type AttachKind = 'circle' | 'square' | 'tri'
export interface Attachment {
  kind: AttachKind
  anchor: number // 0..7，每 45° 一個方向（0 = 右，順時針）
  size: number // 0..1，決定零件大小
  color: string
}

export interface Body {
  kind: 'circle' | 'rect'
  hw: number // 半寬（圓形時為半徑）
  hh: number
  color: string
}

export interface Figure {
  body: Body
  attachments: Attachment[]
  mirrored: boolean
}

export type Variant = 'answer' | 'missing' | 'moved' | 'mirror' | 'swapped'
export const VARIANT_LABEL: Record<Variant, string> = {
  answer: '完全吻合',
  missing: '少一個零件',
  moved: '零件位置不同',
  mirror: '左右相反',
  swapped: '零件形狀不同',
}

export interface Question {
  figure: Figure // 正解（剪影來源）
  options: { figure: Figure; variant: Variant }[] // 依 A～D 排列
  answerIndex: number
}

function edgePoint(body: Body, angle: number): Pt {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  if (body.kind === 'circle') return [CX + body.hw * c, CY + body.hw * s]
  const t = Math.min(Math.abs(c) < 1e-9 ? Infinity : body.hw / Math.abs(c), Math.abs(s) < 1e-9 ? Infinity : body.hh / Math.abs(s))
  return [CX + t * c, CY + t * s]
}

/** 把圖形展開成可繪製／可點陣化的零件（第一個是身體） */
export function figureParts(f: Figure): Part[] {
  const parts: Part[] = []
  const b = f.body
  if (b.kind === 'circle') parts.push({ kind: 'circle', cx: CX, cy: CY, r: b.hw, color: b.color })
  else parts.push({ kind: 'rect', x: CX - b.hw, y: CY - b.hh, w: b.hw * 2, h: b.hh * 2, color: b.color })
  for (const a of f.attachments) {
    const ang = (a.anchor * Math.PI) / 4
    const [ex, ey] = edgePoint(b, ang)
    const dx = Math.cos(ang)
    const dy = Math.sin(ang)
    if (a.kind === 'circle') {
      const r = 0.9 + a.size * 0.5
      parts.push({ kind: 'circle', cx: ex + dx * r * 0.45, cy: ey + dy * r * 0.45, r, color: a.color })
    } else if (a.kind === 'square') {
      const s = 1.4 + a.size * 0.6
      const cx = ex + dx * s * 0.35
      const cy = ey + dy * s * 0.35
      parts.push({ kind: 'rect', x: cx - s / 2, y: cy - s / 2, w: s, h: s, color: a.color })
    } else {
      const half = 0.8 + a.size * 0.4
      const len = 1.7 + a.size * 0.7
      const bx = ex - dx * 0.35
      const by = ey - dy * 0.35
      parts.push({
        kind: 'tri',
        pts: [
          [bx - dy * half, by + dx * half],
          [bx + dy * half, by - dx * half],
          [ex + dx * len, ey + dy * len],
        ],
        color: a.color,
      })
    }
  }
  if (!f.mirrored) return parts
  return parts.map((p): Part => {
    if (p.kind === 'circle') return { ...p, cx: FRAME - p.cx }
    if (p.kind === 'rect') return { ...p, x: FRAME - p.x - p.w }
    return { ...p, pts: p.pts.map(([x, y]) => [FRAME - x, y] as Pt) as [Pt, Pt, Pt] }
  })
}

function inPart(p: Part, x: number, y: number) {
  if (p.kind === 'circle') return (x - p.cx) ** 2 + (y - p.cy) ** 2 <= p.r * p.r
  if (p.kind === 'rect') return x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h
  const [[x1, y1], [x2, y2], [x3, y3]] = p.pts
  const d1 = (x - x2) * (y1 - y2) - (x1 - x2) * (y - y2)
  const d2 = (x - x3) * (y2 - y3) - (x2 - x3) * (y - y3)
  const d3 = (x - x1) * (y3 - y1) - (x3 - x1) * (y - y1)
  const neg = d1 < 0 || d2 < 0 || d3 < 0
  const pos = d1 > 0 || d2 > 0 || d3 > 0
  return !(neg && pos)
}

/** 點陣化剪影（RASTER × RASTER，1 = 黑） */
export function silhouette(f: Figure): Uint8Array {
  const parts = figureParts(f)
  const out = new Uint8Array(RASTER * RASTER)
  const cell = FRAME / RASTER
  for (let j = 0; j < RASTER; j++) {
    for (let i = 0; i < RASTER; i++) {
      const x = (i + 0.5) * cell
      const y = (j + 0.5) * cell
      if (parts.some((p) => inPart(p, x, y))) out[j * RASTER + i] = 1
    }
  }
  return out
}

export function silhouetteDiff(a: Uint8Array, b: Uint8Array) {
  let n = 0
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++
  return n
}

/** 所有零件是否都在框內（留一點邊） */
export function inFrame(f: Figure) {
  const pts: Pt[] = []
  for (const p of figureParts(f)) {
    if (p.kind === 'circle') pts.push([p.cx - p.r, p.cy - p.r], [p.cx + p.r, p.cy + p.r])
    else if (p.kind === 'rect') pts.push([p.x, p.y], [p.x + p.w, p.y + p.h])
    else pts.push(...p.pts)
  }
  return pts.every(([x, y]) => x >= 0.1 && y >= 0.1 && x <= FRAME - 0.1 && y <= FRAME - 0.1)
}

function randomFigure(rnd: () => number): Figure {
  const colors = shuffle(COLORS, rnd)
  const body: Body =
    rnd() < 0.5
      ? { kind: 'circle', hw: 2.4 + rnd() * 0.5, hh: 0, color: colors[0] }
      : { kind: 'rect', hw: 1.9 + rnd() * 0.9, hh: 1.9 + rnd() * 0.9, color: colors[0] }
  if (body.kind === 'circle') body.hh = body.hw
  const count = rnd() < 0.5 ? 3 : 4
  const anchors = shuffle([0, 1, 2, 3, 4, 5, 6, 7], rnd).slice(0, count)
  const kinds: AttachKind[] = ['circle', 'square', 'tri']
  return {
    body,
    attachments: anchors.map((anchor, i) => ({
      kind: kinds[Math.floor(rnd() * kinds.length)],
      anchor,
      size: rnd(),
      color: colors[1 + i],
    })),
    mirrored: false,
  }
}

function cloneFigure(f: Figure): Figure {
  return { body: { ...f.body }, attachments: f.attachments.map((a) => ({ ...a })), mirrored: f.mirrored }
}

function makeVariant(f: Figure, v: Variant, rnd: () => number): Figure {
  const g = cloneFigure(f)
  const k = Math.floor(rnd() * g.attachments.length)
  if (v === 'missing') g.attachments.splice(k, 1)
  else if (v === 'mirror') g.mirrored = true
  else if (v === 'moved') {
    const used = new Set(g.attachments.map((a) => a.anchor))
    const free = [0, 1, 2, 3, 4, 5, 6, 7].filter((a) => !used.has(a))
    g.attachments[k].anchor = free[Math.floor(rnd() * free.length)]
  } else if (v === 'swapped') {
    const others = (['circle', 'square', 'tri'] as AttachKind[]).filter((x) => x !== g.attachments[k].kind)
    g.attachments[k].kind = others[Math.floor(rnd() * others.length)]
  }
  return g
}

/** 一題：正解＋3 個干擾，所有剪影兩兩至少差 MIN_DIFF 格 */
export function makeQuestion(rnd: () => number): Question {
  for (let attempt = 0; attempt < 400; attempt++) {
    const fig = randomFigure(rnd)
    if (!inFrame(fig)) continue
    const wanted: Variant[] = ['missing', 'moved', 'mirror']
    const opts: { figure: Figure; variant: Variant }[] = [{ figure: fig, variant: 'answer' }]
    const sils = [silhouette(fig)]
    const ok = (g: Figure) => {
      if (!inFrame(g)) return false
      const s = silhouette(g)
      if (sils.some((t) => silhouetteDiff(s, t) < MIN_DIFF)) return false
      sils.push(s)
      return true
    }
    for (const v of wanted) {
      let placed = false
      for (let t = 0; t < 8 && !placed; t++) {
        const g = makeVariant(fig, v, rnd)
        if (ok(g)) {
          opts.push({ figure: g, variant: v })
          placed = true
        }
      }
      // 鏡像後幾乎一樣（左右對稱）之類的情況，改用「零件換形狀」
      for (let t = 0; t < 8 && !placed; t++) {
        const g = makeVariant(fig, 'swapped', rnd)
        if (ok(g)) {
          opts.push({ figure: g, variant: 'swapped' })
          placed = true
        }
      }
      if (!placed) break
    }
    if (opts.length !== 4) continue
    const order = shuffle([0, 1, 2, 3], rnd)
    const options = order.map((i) => opts[i])
    return { figure: fig, options, answerIndex: order.indexOf(0) }
  }
  throw new Error('影子配對出題失敗')
}

export function makeQuestions(rnd: () => number, n = QUESTIONS): Question[] {
  return Array.from({ length: n }, () => makeQuestion(rnd))
}

export function pointsForRank(rank: number) {
  return POINTS[Math.min(rank, POINTS.length - 1)]
}

export interface Answer {
  choice: number
  atMs: number
  correct: boolean
  points: number
}

export class ShadowMatchLogic {
  totals = new Map<string, number>()
  correct = new Map<string, number>()
  answers = new Map<string, Answer>()
  index = -1
  open = false
  startMs = 0

  constructor(
    readonly ids: string[],
    readonly questions: Question[],
  ) {
    ids.forEach((id) => {
      this.totals.set(id, 0)
      this.correct.set(id, 0)
    })
  }

  get question(): Question | undefined {
    return this.questions[this.index]
  }

  /** 出下一題並開放作答；回傳是否還有題目 */
  begin(startMs: number): boolean {
    if (this.index + 1 >= this.questions.length) return false
    this.index += 1
    this.answers = new Map()
    this.open = true
    this.startMs = startMs
    return true
  }

  /** 每人每題只算第一次；上一題晚到的輸入（atMs 早於出題）不算 */
  answer(id: string, choice: number, atMs: number): 'ok' | 'wrong' | 'ignored' {
    const q = this.question
    if (!q || !this.open || !this.totals.has(id) || this.answers.has(id)) return 'ignored'
    if (!Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return 'ignored'
    if (atMs < this.startMs) return 'ignored'
    const correct = choice === q.answerIndex
    this.answers.set(id, { choice, atMs, correct, points: 0 })
    return correct ? 'ok' : 'wrong'
  }

  allAnswered() {
    return this.ids.every((id) => this.answers.has(id))
  }

  /** 收卷：答對者依時間先後計分（同毫秒同名次） */
  close() {
    if (!this.open) return
    this.open = false
    const right = [...this.answers.entries()].filter(([, a]) => a.correct).sort((x, y) => x[1].atMs - y[1].atMs)
    let rank = 0
    right.forEach(([id, a], i) => {
      if (i > 0 && a.atMs !== right[i - 1][1].atMs) rank = i
      a.points = pointsForRank(rank)
      this.totals.set(id, (this.totals.get(id) ?? 0) + a.points)
      this.correct.set(id, (this.correct.get(id) ?? 0) + 1)
    })
  }

  get finished() {
    return this.index >= this.questions.length - 1 && !this.open
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.totals.forEach((v, id) => (out[id] = v))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.totals.forEach((t, id) => (out[id] = `${t} 分・答對 ${this.correct.get(id) ?? 0} / ${this.questions.length} 題`))
    return out
  }
}
