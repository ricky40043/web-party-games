/**
 * 030 煙火時機：純規則，不碰畫面。時間一律是「遊戲時間（秒）」。
 * - 共 SHOTS 發，所有人共用同一組序列（亂數由回合種子決定）
 * - 每發從 launch 升空，rise 秒後到最高點（apex），再以同樣時間落回地面（拋物線）
 * - 飛行中按下 = 引爆這一發，每發只能按一次；誤差 = |按下時刻 − 最高點時刻|
 * - 單發分數 = round(100 × (1 − 誤差 / 0.5 秒))，誤差 ≥ 0.5 秒 = 0；沒按 = 0
 * - 原始分數 = 5 發總和；最後一發落地（再多等 END_GRACE 收晚到輸入）或時間到結束
 */
export const SHOTS = 5
export const MAX_ERR = 0.5
export const LEAD = 1.5
export const GAP = 0.8
export const MIN_RISE = 1.0
export const MAX_RISE = 2.0
export const END_GRACE = 0.6

export interface Shot {
  launch: number
  rise: number
  apex: number
  end: number
  /** 最高點高度（0～1，相對於畫面可用高度） */
  height: number
}

export interface Hit {
  t: number
  err: number
  points: number
}

export function makeShots(random: () => number, count = SHOTS): Shot[] {
  const out: Shot[] = []
  let t = LEAD
  for (let i = 0; i < count; i++) {
    const rise = MIN_RISE + (MAX_RISE - MIN_RISE) * random()
    const height = 0.55 + 0.37 * random()
    out.push({ launch: t, rise, apex: t + rise, end: t + 2 * rise, height })
    t += 2 * rise + GAP
  }
  return out
}

export function pointsFor(errSec: number) {
  return Math.round(100 * Math.max(0, 1 - errSec / MAX_ERR))
}

/** 煙火在時間 t 的高度（0～shot.height） */
export function heightAt(s: Shot, t: number) {
  const x = (t - s.apex) / s.rise
  return Math.max(0, s.height * (1 - x * x))
}

export class FireworkLogic {
  hits = new Map<string, (Hit | null)[]>()

  constructor(
    ids: string[],
    readonly shots: Shot[],
    readonly duration: number,
  ) {
    ids.forEach((id) => this.hits.set(id, shots.map(() => null)))
  }

  /** 時間 t 正在飛的那一發（沒有 = -1） */
  shotAt(t: number) {
    return this.shots.findIndex((s) => t >= s.launch && t <= s.end)
  }

  /** t：按下的瞬間（遊戲時間）。回傳引爆的發數與分數；不算數回傳 null */
  press(id: string, t: number, now: number): { shot: number; hit: Hit } | null {
    const row = this.hits.get(id)
    if (!row || this.isOver(now)) return null
    const i = this.shotAt(t)
    if (i < 0 || row[i]) return null
    const err = Math.abs(t - this.shots[i].apex)
    const hit = { t, err, points: pointsFor(err) }
    row[i] = hit
    return { shot: i, hit }
  }

  get finishTime() {
    return this.shots[this.shots.length - 1].end + END_GRACE
  }

  isOver(now: number) {
    return now >= this.duration || now >= this.finishTime
  }

  total(id: string) {
    return (this.hits.get(id) ?? []).reduce((a, h) => a + (h ? h.points : 0), 0)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.hits.forEach((_r, id) => (out[id] = this.total(id)))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.hits.forEach((row, id) => {
      const errs = row.filter((h): h is Hit => !!h).map((h) => h.err)
      const best = errs.length ? `最佳誤差 ${Math.round(Math.min(...errs) * 1000)} ms` : '沒有引爆'
      out[id] = `${this.total(id)} 分（${best}）`
    })
    return out
  }
}
