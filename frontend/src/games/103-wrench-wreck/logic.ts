/**
 * 103 扳手機器人（合作魔王）：純規則，不碰畫面。
 * - 機器人身上 6 個螺栓零件，每位玩家被分配到一個「現在可以敲」的零件（人數 ≤ 剩餘零件時每人不同）
 * - 揮動力道 ≥ MIN_POWER 才算有效敲擊，傷害 = 8 + 16 × 力道；零件 HP 歸零就掉落，敲它的人改分配到別的零件
 * - 機器人定期開「護盾」SHIELD_TIME 秒（前 SHIELD_WARN 秒預告），護盾中敲擊無效，而且自己暈 STUN 秒
 * - 個人原始分數 = 敲掉的 HP；全部零件掉落即勝利，全員 +WIN_BONUS
 */
export const PART_COUNT = 6
export const MIN_POWER = 0.4
export const MIN_GAP = 0.3
export const SHIELD_TIME = 2
export const SHIELD_WARN = 1
export const STUN = 1
export const WIN_BONUS = 300
export const FIRST_SHIELD = 8

/** 全部零件的總血量（依人數縮放）：每人每秒約 1.2 下 × 18 傷害、扣掉護盾 ≈ 每人每秒 17～18 */
export function totalHp(n: number) {
  return 400 + 1100 * Math.max(1, n)
}
export function partHp(n: number) {
  return Math.ceil(totalHp(n) / PART_COUNT)
}
export function swingDamage(power: number) {
  return Math.round(8 + 16 * Math.max(0, Math.min(1, power)))
}

export interface Bolt {
  hp: number
  maxHp: number
  fellAt: number | null
}

export interface Mechanic {
  part: number // 分配到的零件；-1 = 沒有（全部掉了）
  damage: number
  hits: number
  lastAt: number
  stunnedUntil: number
}

export type SwingResult =
  | { kind: 'ignored' }
  | { kind: 'stunned' }
  | { kind: 'blocked' } // 護盾中敲 → 自己暈
  | { kind: 'weak' }
  | { kind: 'hit'; part: number; dmg: number; broke: boolean; win: boolean }

export class WrenchLogic {
  bolts: Bolt[] = []
  mechs = new Map<string, Mechanic>()
  shields: number[] = [] // 護盾開始的時間
  wonAt: number | null = null

  constructor(
    readonly ids: string[],
    readonly duration: number,
    random: () => number,
    readonly victoryBonus = WIN_BONUS,
  ) {
    const hp = partHp(ids.length)
    for (let i = 0; i < PART_COUNT; i++) this.bolts.push({ hp, maxHp: hp, fellAt: null })
    ids.forEach((id, i) => this.mechs.set(id, { part: i % PART_COUNT, damage: 0, hits: 0, lastAt: -Infinity, stunnedUntil: -Infinity }))
    for (let t = FIRST_SHIELD; t + SHIELD_TIME < duration; t += SHIELD_TIME + 7 + random() * 4) this.shields.push(t)
  }

  aliveParts() {
    return this.bolts.map((b, i) => (b.fellAt === null ? i : -1)).filter((i) => i >= 0)
  }

  shieldAt(t: number) {
    return this.shields.some((s) => t >= s && t < s + SHIELD_TIME)
  }

  /** 護盾預告中（還沒開） */
  shieldWarnAt(t: number) {
    return this.shields.some((s) => t >= s - SHIELD_WARN && t < s)
  }

  isStunned(id: string, t: number) {
    const m = this.mechs.get(id)
    return !!m && t < m.stunnedUntil
  }

  /** 零件掉落後，原本敲它的人改去敲「目前最少人敲」的零件（同樣少就選編號小的） */
  private reassign(fallen: number) {
    const alive = this.aliveParts()
    this.mechs.forEach((m) => {
      if (m.part !== fallen) return
      if (!alive.length) {
        m.part = -1
        return
      }
      const load = (p: number) => [...this.mechs.values()].filter((x) => x.part === p).length
      m.part = alive.reduce((best, p) => (load(p) < load(best) ? p : best), alive[0])
    })
  }

  /** t：輸入發生的遊戲時間（秒） */
  swing(id: string, power: number, t: number): SwingResult {
    const m = this.mechs.get(id)
    if (!m || this.isOver(t) || !Number.isFinite(power)) return { kind: 'ignored' }
    if (t < m.stunnedUntil) return { kind: 'stunned' }
    if (t - m.lastAt < MIN_GAP - 1e-9) return { kind: 'ignored' }
    m.lastAt = t
    if (this.shieldAt(t)) {
      m.stunnedUntil = t + STUN
      return { kind: 'blocked' }
    }
    if (power < MIN_POWER) return { kind: 'weak' }
    const part = m.part
    const b = this.bolts[part]
    if (!b || b.fellAt !== null) return { kind: 'ignored' }
    const dmg = Math.min(b.hp, swingDamage(power))
    b.hp -= dmg
    m.damage += dmg
    m.hits += 1
    let broke = false
    if (b.hp <= 0) {
      b.hp = 0
      b.fellAt = t
      broke = true
      this.reassign(part)
      if (!this.aliveParts().length) this.wonAt = t
    }
    return { kind: 'hit', part, dmg, broke, win: this.wonAt !== null }
  }

  isOver(now: number) {
    return this.wonAt !== null || now >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    const bonus = this.wonAt !== null ? this.victoryBonus : 0
    this.mechs.forEach((m, id) => (out[id] = m.damage + bonus))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.mechs.forEach((m, id) => (out[id] = `敲掉 ${m.damage} HP${this.wonAt !== null ? '＋勝利獎勵' : ''}`))
    return out
  }
}
