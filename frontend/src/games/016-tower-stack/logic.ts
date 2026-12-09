/**
 * 016 疊疊高塔：純規則，不碰畫面。時間一律是「遊戲時間（秒）」。
 * - 每人一座塔，地基寬 BASE_W（場地寬 FIELD 單位）
 * - 新方塊與下層同寬，從左右兩側輪流出發、在場地內來回移動，層數越高越快
 * - 按下的瞬間（以該方塊開始移動的時間推算位置）放下：與下層重疊的部分留下、超出的切掉
 *   誤差在 PERFECT 單位以內視為完美，對齊下層不切
 * - 寬度歸零 = 倒塌，這座塔結束
 * - 原始分數 = 層數 + 剩餘寬度 / 1000（同層數比剩餘寬度；倒塌的人寬度算 0）
 */
export const FIELD = 100
export const BASE_W = 60
export const PERFECT = 1.5
/** 放下後下一塊出現前的空檔（秒），這段時間按了不算 */
export const NEXT_DELAY = 0.3
export const BASE_SPEED = 45 // 單位／秒
export const SPEED_STEP = 6
export const MAX_SPEED = 170

export function speedFor(level: number, step = SPEED_STEP) {
  return Math.min(MAX_SPEED, BASE_SPEED + level * step)
}

export interface Block {
  left: number
  width: number
}

export interface Mover {
  width: number
  startT: number
  fromRight: boolean
  speed: number
}

export interface Tower {
  blocks: Block[] // blocks[0] 是地基，不算層數
  mover: Mover | null
  collapsed: boolean
  collapsedAt: number | null
}

export type PlaceResult =
  | { kind: 'perfect'; block: Block }
  | { kind: 'place'; block: Block; cut: Block }
  | { kind: 'collapse'; cut: Block }

/** 移動中方塊在時間 t 的左緣位置（來回反彈） */
export function moverLeft(m: Mover, t: number): number {
  const range = FIELD - m.width
  if (range <= 0) return 0
  const d = Math.max(0, t - m.startT) * m.speed
  const period = 2 * range
  const r = d % period
  const p = r <= range ? r : period - r
  return m.fromRight ? range - p : p
}

export class TowerStackLogic {
  towers = new Map<string, Tower>()

  constructor(
    ids: string[],
    readonly duration: number,
    startT = 0,
    readonly speedStep = SPEED_STEP,
  ) {
    ids.forEach((id) =>
      this.towers.set(id, {
        blocks: [{ left: (FIELD - BASE_W) / 2, width: BASE_W }],
        mover: { width: BASE_W, startT, fromRight: false, speed: speedFor(0) },
        collapsed: false,
        collapsedAt: null,
      }),
    )
  }

  layers(id: string) {
    const t = this.towers.get(id)
    return t ? t.blocks.length - 1 : 0
  }

  /**
   * t：按下的瞬間（遊戲時間）；now：現在的遊戲時間（t 晚於 now 時以 now 為準）。
   * 方塊還沒出現（放下後的空檔）、已倒塌或遊戲結束就回傳 null。
   */
  press(id: string, t: number, now: number): PlaceResult | null {
    const tower = this.towers.get(id)
    if (!tower || tower.collapsed || !tower.mover || this.isOver(now)) return null
    const at = Math.min(t, now)
    const m = tower.mover
    if (at < m.startT) return null
    const top = tower.blocks[tower.blocks.length - 1]
    let left = moverLeft(m, at)
    let result: PlaceResult
    if (Math.abs(left - top.left) <= PERFECT) {
      left = top.left
      const block = { left, width: m.width }
      tower.blocks.push(block)
      result = { kind: 'perfect', block }
    } else {
      const l = Math.max(left, top.left)
      const r = Math.min(left + m.width, top.left + top.width)
      if (r - l <= 1e-6) {
        tower.collapsed = true
        tower.collapsedAt = at
        tower.mover = null
        return { kind: 'collapse', cut: { left, width: m.width } }
      }
      const block = { left: l, width: r - l }
      tower.blocks.push(block)
      const cut = left < top.left ? { left, width: l - left } : { left: r, width: left + m.width - r }
      result = { kind: 'place', block, cut }
    }
    const level = tower.blocks.length - 1
    tower.mover = {
      width: result.block.width,
      startT: at + NEXT_DELAY,
      fromRight: level % 2 === 1,
      speed: speedFor(level, this.speedStep),
    }
    return result
  }

  isOver(now: number) {
    if (now >= this.duration) return true
    return [...this.towers.values()].every((t) => t.collapsed)
  }

  /** 目前塔頂寬度（倒塌 = 0） */
  topWidth(id: string) {
    const t = this.towers.get(id)
    if (!t || t.collapsed) return 0
    return t.blocks[t.blocks.length - 1].width
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.towers.forEach((_t, id) => {
      out[id] = this.layers(id) + Math.round(this.topWidth(id) * 10) / 10000
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.towers.forEach((t, id) => {
      out[id] = t.collapsed ? `${this.layers(id)} 層（倒塌）` : `${this.layers(id)} 層・寬 ${this.topWidth(id).toFixed(1)}`
    })
    return out
  }
}
