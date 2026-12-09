/**
 * 022 雪球滾滾：純規則，不碰畫面。
 * - 平行雪道，石頭的位置與「硬度」所有人共用（ctx.random 產生）
 * - 每次搖晃：雪球前進 3 + power×5、半徑 ×1.004（+0.4%）；替代操作（fallback）力道固定 0.6
 *   → 輕輕搖長得一樣多、但走得比較慢；用力搖走得快但長得追不上
 * - 每顆石頭的大小（門檻半徑）= 你滾過上一顆石頭時的半徑，再以「力道 = 石頭硬度」一路滾過來會長到的大小
 *   也就是：從上一顆石頭到這顆之間，平均力道 ≤ 硬度才夠大
 *   門檻只跟自己上一顆石頭時的大小比，所以撞碎一次不會連帶之後每顆都碎
 * - 夠大：壓過石頭、沾上更多雪（半徑 ×CRUSH_BONUS）；太小：碎掉一半（這一路累積的雪掉一半）
 * - 時間到比最終雪球直徑（cm）
 */
export const START_R = 10 // cm
export const GROWTH = 1.004
export const CRUSH_BONUS = 1.05
export const FALLBACK_POWER = 0.6
export const MIN_GAP_SEC = 0.07

export const stepOf = (power: number) => 3 + power * 5

export interface Rock {
  x: number
  hardness: number // 0..1：要通過，從上一顆石頭到這顆的平均力道不能超過它
}

export function makeRocks(random: () => number, length = 4000): Rock[] {
  const rocks: Rock[] = []
  let x = 100 + random() * 40
  while (x < length) {
    rocks.push({ x: Math.round(x), hardness: Math.round((0.45 + random() * 0.55) * 100) / 100 })
    x += 90 + random() * 70
  }
  return rocks
}

export interface Roller {
  x: number
  r: number
  shakes: number
  smashes: number
  crushes: number
  nextRock: number // 下一顆還沒經過的石頭索引
  refR: number // 經過上一顆石頭後的半徑
  refX: number // 上一顆石頭的位置
  lastShakeAt: number
}

export type ShakeResult = { ok: false } | { ok: true; crushed: Rock[]; smashed: Rock[] }

export class SnowballLogic {
  players = new Map<string, Roller>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly rocks: Rock[],
    readonly crushBonus = CRUSH_BONUS,
  ) {
    ids.forEach((id) =>
      this.players.set(id, { x: 0, r: START_R, shakes: 0, smashes: 0, crushes: 0, nextRock: 0, refR: START_R, refX: 0, lastShakeAt: -Infinity }),
    )
  }

  /** 第 k 顆石頭對這位玩家的門檻半徑（cm） */
  rockSize(id: string, k: number): number {
    const p = this.players.get(id)
    const rock = this.rocks[k]
    if (!p || !rock) return 0
    // 已經過的石頭只剩碎片（只用來畫）
    if (k < p.nextRock) return START_R * 0.6
    return p.refR * Math.pow(GROWTH, (rock.x - p.refX) / stepOf(rock.hardness))
  }

  /** t：輸入發生的遊戲時間（秒）；gameTime：目前遊戲時間 */
  shake(id: string, power: number, fallback: boolean, t: number, gameTime: number = t): ShakeResult {
    const p = this.players.get(id)
    if (!p || this.isOver(gameTime)) return { ok: false }
    if (t - p.lastShakeAt < MIN_GAP_SEC) return { ok: false }
    p.lastShakeAt = t
    const pw = fallback ? FALLBACK_POWER : Math.max(0, Math.min(1, Number.isFinite(power) ? power : 0))
    p.x += stepOf(pw)
    p.r *= GROWTH
    p.shakes += 1
    const crushed: Rock[] = []
    const smashed: Rock[] = []
    while (p.nextRock < this.rocks.length && this.rocks[p.nextRock].x <= p.x) {
      const k = p.nextRock
      const rock = this.rocks[k]
      // 浮點誤差容忍：剛好等於門檻算通過
      if (p.r >= this.rockSize(id, k) - 1e-9) {
        p.r *= this.crushBonus
        p.crushes += 1
        crushed.push(rock)
      } else {
        p.r = START_R + (p.r - START_R) / 2
        p.smashes += 1
        smashed.push(rock)
      }
      p.refR = p.r
      p.refX = rock.x
      p.nextRock += 1
    }
    return { ok: true, crushed, smashed }
  }

  diameter(id: string) {
    const p = this.players.get(id)
    return p ? Math.round(p.r * 2 * 10) / 10 : 0
  }

  isOver(gameTime: number) {
    return gameTime >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.players.forEach((_, id) => (out[id] = this.diameter(id)))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.players.forEach((p, id) => {
      out[id] = `直徑 ${this.diameter(id).toFixed(1)} cm` + (p.smashes ? `（撞碎 ${p.smashes} 次）` : '')
    })
    return out
  }
}
