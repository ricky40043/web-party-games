/**
 * 040 夜空手電筒：純規則，不碰畫面。
 * - 全員共用一片夜空（ARENA），每人一個光圈，速度 ∝ 傾斜量（tilt 範圍 -1..1，y 往前傾為正 → 畫面往上）
 * - 夜空藏著星星；某位玩家的光圈「連續」照住同一顆星 HOLD 秒就收集（光圈離開就歸零重來）
 * - 收集後星星消失，並在離所有光圈較遠的地方冒出一顆新的
 * - 偶爾出現會移動的金色流星，收集 +3；一般星星 +1
 * - 光圈之間互不阻擋；同一幀有多人同時照滿，照得最久的人拿到（再同就名單順序在前者）
 * - 原始分數 = 收集到的星星分數總和
 */
export const ARENA = { left: 40, top: 100, right: 1880, bottom: 1050 }
export const BEAM_R = 120
export const SPEED = 760 // 全傾斜時每秒移動的像素
export const HOLD = 0.6
export const STAR_VALUE = 1
export const METEOR_VALUE = 3
export const METEOR_LIFE = 6 // 流星停留秒數
export const METEOR_SPEED = 220
export const FIRST_METEOR = 8
export const METEOR_GAP: [number, number] = [9, 13]

export interface Beam {
  x: number
  y: number
  tx: number
  ty: number
  score: number
  stars: number
  meteors: number
}

export interface Star {
  id: number
  kind: 'star' | 'meteor'
  x: number
  y: number
  vx: number
  vy: number
  bornAt: number
  /** 每位玩家已連續照住的秒數 */
  hold: Map<string, number>
}

export interface Collect {
  playerId: string
  star: Star
  value: number
}

export function starCount(players: number) {
  return Math.min(12, 4 + players)
}

export class FlashlightLogic {
  beams = new Map<string, Beam>()
  stars: Star[] = []
  private seq = 0
  nextMeteorAt = FIRST_METEOR
  lastNow = 0

  constructor(
    readonly ids: string[],
    readonly duration: number,
    private random: () => number,
    readonly meteorPoints = METEOR_VALUE,
  ) {
    const n = ids.length
    const cx = (ARENA.left + ARENA.right) / 2
    const cy = (ARENA.top + ARENA.bottom) / 2
    ids.forEach((id, i) => {
      // 起始位置排成一圈，互不重疊
      const a = (i / n) * Math.PI * 2 - Math.PI / 2
      this.beams.set(id, { x: cx + Math.cos(a) * 300, y: cy + Math.sin(a) * 260, tx: 0, ty: 0, score: 0, stars: 0, meteors: 0 })
    })
    for (let i = 0; i < starCount(n); i++) this.spawnStar(0)
  }

  /** 最近一筆傾斜值為準；斷線或放開時傳 0 */
  setTilt(id: string, x: number, y: number) {
    const b = this.beams.get(id)
    if (!b) return
    b.tx = clamp(Number.isFinite(x) ? x : 0, -1, 1)
    b.ty = clamp(Number.isFinite(y) ? y : 0, -1, 1)
  }

  isOver(now: number) {
    return now >= this.duration
  }

  /** 找一個離光圈與其他星星都夠遠的位置 */
  private freeSpot(margin = 70) {
    let best = { x: 0, y: 0, d: -1 }
    for (let t = 0; t < 30; t++) {
      const x = ARENA.left + margin + this.random() * (ARENA.right - ARENA.left - margin * 2)
      const y = ARENA.top + margin + this.random() * (ARENA.bottom - ARENA.top - margin * 2)
      let d = Infinity
      this.beams.forEach((b) => (d = Math.min(d, Math.hypot(b.x - x, b.y - y) - BEAM_R)))
      this.stars.forEach((s) => (d = Math.min(d, Math.hypot(s.x - x, s.y - y) - 60)))
      if (d > 120) return { x, y }
      if (d > best.d) best = { x, y, d }
    }
    return best
  }

  private spawnStar(now: number) {
    const p = this.freeSpot()
    const s: Star = { id: ++this.seq, kind: 'star', x: p.x, y: p.y, vx: 0, vy: 0, bornAt: now, hold: new Map() }
    this.stars.push(s)
    return s
  }

  /** 流星從一側邊緣斜斜劃過夜空 */
  spawnMeteor(now: number) {
    const fromLeft = this.random() < 0.5
    const x = fromLeft ? ARENA.left + 60 : ARENA.right - 60
    const y = ARENA.top + 80 + this.random() * (ARENA.bottom - ARENA.top - 160)
    const ang = (this.random() - 0.5) * 0.8
    const dir = fromLeft ? 1 : -1
    const s: Star = {
      id: ++this.seq,
      kind: 'meteor',
      x,
      y,
      vx: Math.cos(ang) * METEOR_SPEED * dir,
      vy: Math.sin(ang) * METEOR_SPEED,
      bornAt: now,
      hold: new Map(),
    }
    this.stars.push(s)
    return s
  }

  meteor() {
    return this.stars.find((s) => s.kind === 'meteor')
  }

  /** 推進 dt 秒；回傳這一幀被收集的星星 */
  step(dt: number, now: number): Collect[] {
    if (this.isOver(now) || dt <= 0) {
      this.lastNow = now
      return []
    }
    dt = Math.min(dt, 0.1)
    this.lastNow = now
    // 移動光圈
    this.beams.forEach((b) => {
      b.x = clamp(b.x + b.tx * SPEED * dt, ARENA.left, ARENA.right)
      b.y = clamp(b.y - b.ty * SPEED * dt, ARENA.top, ARENA.bottom)
    })
    // 流星：移動、反彈上下邊、超時離開；時間到就出現新的
    for (const s of this.stars) {
      if (s.kind !== 'meteor') continue
      s.x += s.vx * dt
      s.y += s.vy * dt
      if (s.y < ARENA.top + 40 || s.y > ARENA.bottom - 40) {
        s.vy = -s.vy
        s.y = clamp(s.y, ARENA.top + 40, ARENA.bottom - 40)
      }
    }
    this.stars = this.stars.filter(
      (s) => s.kind !== 'meteor' || (now - s.bornAt < METEOR_LIFE && s.x > ARENA.left - 10 && s.x < ARENA.right + 10),
    )
    if (now >= this.nextMeteorAt && !this.meteor() && now < this.duration - 3) {
      this.spawnMeteor(now)
      this.nextMeteorAt = now + METEOR_GAP[0] + this.random() * (METEOR_GAP[1] - METEOR_GAP[0])
    }

    // 照射累計
    const out: Collect[] = []
    for (const s of [...this.stars]) {
      let winner: string | null = null
      let best = -1
      for (const id of this.ids) {
        const b = this.beams.get(id)!
        if (Math.hypot(b.x - s.x, b.y - s.y) <= BEAM_R) {
          const h = (s.hold.get(id) ?? 0) + dt
          s.hold.set(id, h)
          if (h >= HOLD - 1e-9 && h > best) {
            best = h
            winner = id
          }
        } else {
          s.hold.delete(id)
        }
      }
      if (winner) {
        const value = s.kind === 'meteor' ? this.meteorPoints : STAR_VALUE
        const b = this.beams.get(winner)!
        b.score += value
        if (s.kind === 'meteor') b.meteors += 1
        else b.stars += 1
        this.stars = this.stars.filter((o) => o !== s)
        if (s.kind === 'star') this.spawnStar(now)
        out.push({ playerId: winner, star: s, value })
      }
    }
    return out
  }

  /** 某玩家目前對這顆星的照射進度 0..1 */
  progress(s: Star, id: string) {
    return Math.min(1, (s.hold.get(id) ?? 0) / HOLD)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.beams.forEach((b, id) => (out[id] = b.score))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.beams.forEach((b, id) => {
      out[id] = `⭐×${b.stars}${b.meteors ? ` 🌠×${b.meteors}` : ''}`
    })
    return out
  }
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v))
}
