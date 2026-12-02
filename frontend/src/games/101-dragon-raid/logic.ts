/**
 * 101 巨龍討伐（合作魔王）：純規則，不碰畫面。
 * - 巨龍有 3 個弱點：頭／翅膀／尾巴，每 GLOW_PERIOD 秒換一個部位發亮（不會連續同一個）
 * - 打發亮的部位傷害 ×3，打暗的 ×0.5；同一人兩下間隔小於 MIN_GAP 秒不算（擋連點外掛）
 * - 巨龍會預告噴火（FIRE_WARN 秒，指定一個方位）；預告期間沒按「防禦」的人在噴火後暈 STUN 秒（攻擊無效）
 * - 血量依人數縮放：bossHp(n)
 * - 個人原始分數 = 造成的傷害；打倒巨龍全員 +DEFEAT_BONUS
 */
export type Part = 'head' | 'wing' | 'tail'
export const PARTS: Part[] = ['head', 'wing', 'tail']
export const PART_NAME: Record<Part, string> = { head: '頭', wing: '翅膀', tail: '尾巴' }
export const FIRE_DIRS = ['左側', '正面', '右側'] as const

export const BASE_DMG = 10
export const GLOW_MULT = 3
export const DARK_MULT = 0.5
export const GLOW_PERIOD = 3.5
export const FIRE_WARN = 2
export const STUN = 2
/** 噴火結算前多等一點，讓網路稍慢的防禦也能算到 */
export const FIRE_GRACE = 0.2
export const MIN_GAP = 0.2
export const DEFEAT_BONUS = 500
export const FIRST_FIRE = 7

/** 依人數縮放的血量：每人每秒約 2.5 下、六成打中亮點 ≈ 50 傷害/秒，扣掉噴火與暈眩，約 80% 時間能打倒 */
export function bossHp(n: number) {
  return 1000 + 3000 * Math.max(1, n)
}

export interface Fire {
  warnAt: number
  dir: 0 | 1 | 2
  resolved: boolean
}

export interface Hero {
  damage: number
  hits: number
  glowHits: number
  lastAt: number
  stunnedUntil: number
  shieldAt: number
  burned: number
}

export type AttackResult =
  | { kind: 'ignored' }
  | { kind: 'stunned' }
  | { kind: 'hit'; dmg: number; glow: boolean; killed: boolean }

export class DragonLogic {
  heroes = new Map<string, Hero>()
  maxHp: number
  hp: number
  defeatedAt: number | null = null
  glows: { start: number; part: Part }[] = []
  fires: Fire[] = []

  constructor(
    ids: string[],
    readonly duration: number,
    random: () => number,
  ) {
    ids.forEach((id) =>
      this.heroes.set(id, { damage: 0, hits: 0, glowHits: 0, lastAt: -Infinity, stunnedUntil: -Infinity, shieldAt: -Infinity, burned: 0 }),
    )
    this.maxHp = bossHp(ids.length)
    this.hp = this.maxHp
    let prev: Part | null = null
    for (let t = 0; t < duration + GLOW_PERIOD; t += GLOW_PERIOD) {
      const choices = PARTS.filter((p) => p !== prev)
      const part = choices[Math.floor(random() * choices.length) % choices.length]
      this.glows.push({ start: t, part })
      prev = part
    }
    for (let t = FIRST_FIRE; t + FIRE_WARN < duration - 1; t += 10 + random() * 4) {
      this.fires.push({ warnAt: t, dir: Math.floor(random() * 3) as 0 | 1 | 2, resolved: false })
    }
  }

  glowAt(t: number): Part {
    const i = Math.max(0, Math.min(this.glows.length - 1, Math.floor(t / GLOW_PERIOD)))
    return this.glows[i].part
  }

  /** t 秒時正在預告的噴火（沒有則 null） */
  warningAt(t: number): Fire | null {
    return this.fires.find((f) => t >= f.warnAt && t < f.warnAt + FIRE_WARN) ?? null
  }

  /** 噴火動畫中（預告結束後 0.8 秒） */
  breathingAt(t: number): Fire | null {
    return this.fires.find((f) => t >= f.warnAt + FIRE_WARN && t < f.warnAt + FIRE_WARN + 0.8) ?? null
  }

  isStunned(id: string, t: number) {
    const h = this.heroes.get(id)
    return !!h && t < h.stunnedUntil
  }

  /** t：輸入發生的遊戲時間（秒） */
  attack(id: string, part: Part, t: number): AttackResult {
    const h = this.heroes.get(id)
    if (!h || !PARTS.includes(part) || this.isOver(t)) return { kind: 'ignored' }
    if (t < h.stunnedUntil) return { kind: 'stunned' }
    if (t - h.lastAt < MIN_GAP - 1e-9) return { kind: 'ignored' }
    h.lastAt = t
    const glow = this.glowAt(t) === part
    const dmg = Math.min(this.hp, BASE_DMG * (glow ? GLOW_MULT : DARK_MULT))
    this.hp -= dmg
    h.damage += dmg
    h.hits += 1
    if (glow) h.glowHits += 1
    let killed = false
    if (this.hp <= 0) {
      this.hp = 0
      this.defeatedAt = t
      killed = true
    }
    return { kind: 'hit', dmg, glow, killed }
  }

  /** 防禦：只在噴火預告期間有效。回傳是否成功架盾 */
  shield(id: string, t: number): boolean {
    const h = this.heroes.get(id)
    if (!h || this.isOver(t) || t < h.stunnedUntil) return false
    const f = this.warningAt(t)
    if (!f) return false
    h.shieldAt = t
    return true
  }

  hasShield(id: string, f: Fire) {
    const h = this.heroes.get(id)
    return !!h && h.shieldAt >= f.warnAt && h.shieldAt < f.warnAt + FIRE_WARN
  }

  /** 每幀呼叫：結算到期的噴火，回傳被燒到的人 */
  tick(now: number): string[] {
    const burned: string[] = []
    for (const f of this.fires) {
      if (f.resolved || now < f.warnAt + FIRE_WARN + FIRE_GRACE) continue
      f.resolved = true
      if (this.defeatedAt !== null) continue
      this.heroes.forEach((h, id) => {
        if (this.hasShield(id, f)) return
        h.stunnedUntil = f.warnAt + FIRE_WARN + STUN
        h.burned += 1
        burned.push(id)
      })
    }
    return burned
  }

  isOver(now: number) {
    return this.defeatedAt !== null || now >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    const bonus = this.defeatedAt !== null ? DEFEAT_BONUS : 0
    this.heroes.forEach((h, id) => (out[id] = Math.round(h.damage * 10) / 10 + bonus))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.heroes.forEach((h, id) => {
      out[id] = `傷害 ${Math.round(h.damage)}${this.defeatedAt !== null ? '＋討伐獎勵' : ''}`
    })
    return out
  }
}
