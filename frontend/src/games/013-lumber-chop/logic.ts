/**
 * 013 伐木衝刺：純規則，不碰畫面。
 * - 每人一棵樹，樹幹的分節序列所有人共用（ctx.random 產生）；每節左、右或沒有樹枝
 * - 按左＝站到左邊砍一節、按右＝站到右邊砍一節；砍完樹往下掉一節
 *   新的最下面那節在玩家站的那側有樹枝 → 被打中，暈 STUN_SEC 秒（期間輸入無效）
 * - 體力條隨時間下降（砍越多掉越快），每砍一下回復一點；歸零就出局（停在當下的節數）
 * - 時間到或全員體力耗盡就結束；原始分數 = 砍下的節數
 */
export type Side = 'L' | 'R'
export type Branch = Side | null

export const STUN_SEC = 1.5
export const MIN_GAP_SEC = 0.06 // 同一人兩下間隔太短不算（擋自動連點與重送）
export const STAMINA_START = 1
export const STAMINA_PER_CHOP = 0.04
export const DRAIN_BASE = 0.12 // 每秒
export const DRAIN_PER_CHOP = 0.0008 // 每砍一節，每秒多掉這麼多
export const SAFE_START = 3 // 開頭幾節沒有樹枝

/** 產生共用的樹枝序列：index 0 是一開始最下面那節 */
export function makeBranches(random: () => number, length = 600): Branch[] {
  const out: Branch[] = []
  for (let i = 0; i < length; i++) {
    if (i < SAFE_START) {
      out.push(null)
      continue
    }
    // 上一節有樹枝時，這節比較常是空的，節奏比較好讀
    const p = out[i - 1] ? 0.35 : 0.6
    out.push(random() < p ? (random() < 0.5 ? 'L' : 'R') : null)
  }
  return out
}

export interface Chopper {
  chopped: number
  side: Side
  stamina: number
  stunUntil: number // 遊戲時間（秒）
  lastChopAt: number
  hits: number
  outAt: number | null // 體力耗盡的遊戲時間
}

export type ChopResult = 'ok' | 'hit' | 'ignored'

export class LumberChopLogic {
  players = new Map<string, Chopper>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly branches: Branch[],
    readonly stunMs = STUN_SEC,
  ) {
    ids.forEach((id) =>
      this.players.set(id, {
        chopped: 0,
        side: 'L',
        stamina: STAMINA_START,
        stunUntil: -Infinity,
        lastChopAt: -Infinity,
        hits: 0,
        outAt: null,
      }),
    )
  }

  /** 第 i 節（從遊戲開始時最下面那節算起）的樹枝；超出序列就沒有 */
  branchAt(i: number): Branch {
    return this.branches[i] ?? null
  }

  isStunned(id: string, t: number) {
    const p = this.players.get(id)
    return !!p && t < p.stunUntil
  }

  /** t：輸入發生的遊戲時間（秒）；gameTime：目前遊戲時間 */
  chop(id: string, side: Side, t: number, gameTime: number = t): ChopResult {
    const p = this.players.get(id)
    if (!p || p.outAt !== null || this.isOver(gameTime)) return 'ignored'
    if (t < p.stunUntil) return 'ignored'
    if (t - p.lastChopAt < MIN_GAP_SEC) return 'ignored'
    p.lastChopAt = t
    p.side = side
    p.chopped += 1
    p.stamina = Math.min(1, p.stamina + STAMINA_PER_CHOP)
    if (this.branchAt(p.chopped) === side) {
      p.hits += 1
      p.stunUntil = t + this.stunMs
      return 'hit'
    }
    return 'ok'
  }

  /** 體力隨時間下降；回傳這一格剛出局的玩家 */
  tick(dt: number, gameTime: number): string[] {
    const out: string[] = []
    if (dt <= 0) return out
    this.players.forEach((p, id) => {
      if (p.outAt !== null || gameTime >= this.duration) return
      p.stamina -= (DRAIN_BASE + p.chopped * DRAIN_PER_CHOP) * dt
      if (p.stamina <= 0) {
        p.stamina = 0
        p.outAt = gameTime
        out.push(id)
      }
    })
    return out
  }

  isOver(gameTime: number) {
    if (gameTime >= this.duration) return true
    return [...this.players.values()].every((p) => p.outAt !== null)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.players.forEach((p, id) => (out[id] = p.chopped))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.players.forEach((p, id) => {
      out[id] = `${p.chopped} 節` + (p.outAt !== null ? `（${p.outAt.toFixed(1)} 秒體力耗盡）` : '')
    })
    return out
  }
}
