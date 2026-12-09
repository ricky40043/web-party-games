/**
 * 027 打地鼠派對：純規則，不碰畫面。
 * - 每人一塊 3×3 地鼠板，洞編號 0～8（左上到右下），地鼠出現序列所有人共用（ctx.random 產生）
 * - 每 0.5～1 秒冒出 1～2 隻，各停留 STAY_SEC 秒；偶爾是金色地鼠（+3）或不能打的炸彈（−3）
 * - 用「按下當時」的時間判斷那個洞有沒有地鼠；每隻地鼠每人只能打一次；空洞不扣分
 * - 同一人兩下間隔太短不算（擋九顆亂按）
 * - 時間到結束，總分高者勝（可能是負的）
 */
export type MoleKind = 'normal' | 'gold' | 'bomb'

export const HOLES = 9
export const STAY_SEC = 0.9
export const FIRST_AT = 0.6
export const MIN_GAP_SEC = 0.12
export const POINTS: Record<MoleKind, number> = { normal: 1, gold: 3, bomb: -3 }

export interface Mole {
  id: number
  hole: number
  kind: MoleKind
  start: number // 遊戲時間（秒）
  end: number
}

export function makeMoles(random: () => number, duration: number, staySec = STAY_SEC): Mole[] {
  const moles: Mole[] = []
  let t = FIRST_AT
  while (t < duration - 0.3) {
    const count = random() < 0.4 ? 2 : 1
    for (let c = 0; c < count; c++) {
      const busy = new Set(moles.filter((m) => m.start <= t && t < m.end).map((m) => m.hole))
      const free = Array.from({ length: HOLES }, (_, i) => i).filter((h) => !busy.has(h))
      if (!free.length) break
      const hole = free[Math.floor(random() * free.length)]
      const r = random()
      const kind: MoleKind = r < 0.12 ? 'bomb' : r < 0.22 ? 'gold' : 'normal'
      moles.push({ id: moles.length, hole, kind, start: t, end: t + staySec })
    }
    t += 0.5 + random() * 0.5
  }
  return moles
}

export interface Whacker {
  score: number
  hits: number
  golds: number
  bombs: number
  misses: number
  lastTapAt: number
  whacked: Set<number>
}

export type WhackResult = { kind: 'ignored' } | { kind: 'miss' } | { kind: MoleKind; mole: Mole; points: number }

export class WhackMoleLogic {
  players = new Map<string, Whacker>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly moles: Mole[],
  ) {
    ids.forEach((id) => this.players.set(id, { score: 0, hits: 0, golds: 0, bombs: 0, misses: 0, lastTapAt: -Infinity, whacked: new Set() }))
  }

  /** 在時間 t 冒出來的地鼠（可指定洞） */
  activeAt(t: number, hole?: number): Mole[] {
    return this.moles.filter((m) => m.start <= t && t < m.end && (hole === undefined || m.hole === hole))
  }

  /** t：按下時的遊戲時間（秒）；gameTime：目前遊戲時間 */
  whack(id: string, hole: number, t: number, gameTime: number = t): WhackResult {
    const p = this.players.get(id)
    if (!p || this.isOver(gameTime)) return { kind: 'ignored' }
    if (!Number.isInteger(hole) || hole < 0 || hole >= HOLES) return { kind: 'ignored' }
    if (t - p.lastTapAt < MIN_GAP_SEC) return { kind: 'ignored' }
    p.lastTapAt = t
    const mole = this.activeAt(t, hole).find((m) => !p.whacked.has(m.id))
    if (!mole) {
      p.misses += 1
      return { kind: 'miss' }
    }
    p.whacked.add(mole.id)
    const points = POINTS[mole.kind]
    p.score += points
    if (mole.kind === 'bomb') p.bombs += 1
    else {
      p.hits += 1
      if (mole.kind === 'gold') p.golds += 1
    }
    return { kind: mole.kind, mole, points }
  }

  isOver(gameTime: number) {
    return gameTime >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.players.forEach((p, id) => (out[id] = p.score))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.players.forEach((p, id) => {
      out[id] = `${p.score} 分（打中 ${p.hits}、金色 ${p.golds}、炸彈 ${p.bombs}）`
    })
    return out
  }
}
