import type { GameContext } from './types'
import type { SceneStyle } from '@/games/045-jigsaw-rush/picture'

export type Art = { kind: 'jigsaw'; style: SceneStyle } | { kind: 'slide'; samples: number[] } | { kind: 'rotate'; name: string }
export interface VisualCell {
  text?: string
  color?: string
  ink?: string
  rotation?: number
  piece?: number
  selected?: boolean
  muted?: boolean
  detail?: string
}
export interface VisualGrid {
  kind: 'grid'
  title?: string
  rows: number
  cols: number
  cells: VisualCell[]
  comparison?: VisualCell[]
  art?: Art
}
export interface Point { x: number; y: number }
export interface PhoneRhythmNote { t: number; lane: number; label?: string; color?: string }
export interface PhoneRhythmVisual {
  kind: 'rhythm'
  title?: string
  /** 開賽基準時間（serverClock 毫秒），手機端本機 60fps 捲動零延遲 */
  originMs: number
  lanes: number
  laneLabels?: { label: string; color: string }[]
  lookaheadMs?: number
  hitWindowMs?: number
  /** 非對稱判定時，hitWindowMs 為晚按容許，另指定提前量。 */
  earlyWindowMs?: number
  notes: PhoneRhythmNote[]
}
export interface PhoneMoleEvent { id: number; hole: number; appearMs: number; hideMs: number; icon: string; color: string; danger?: boolean }
export interface PhoneMoleVisual {
  kind: 'mole'
  title?: string
  originMs: number
  rows: number
  cols: number
  hitIds?: number[]
  events: PhoneMoleEvent[]
}
export type PhoneVisual = VisualGrid
  | PhoneRhythmVisual
  | PhoneMoleVisual
  | { kind: 'draw'; title: string; points: Point[]; closed: boolean; round: number }
  | { kind: 'scratch'; title: string; cells: (string | null)[]; mask: string; resolution: number; round: number }
  | { kind: 'stars'; title: string; points: (Point & { mark?: string; lit?: boolean })[]; linked: number[]; round: number; target: Point[]; /** 星空寬 / 高；手機照這個比例畫並換算觸控座標 */ aspect?: number }
  | { kind: 'text'; text: string; color?: string; title?: string }
  | { kind: 'figures'; title: string; figures: { parts: VisualPart[]; label: string }[] }
  | { kind: 'scatter'; title: string; sides: { symbol: string; items: (Point & { size: number; rotation: number })[] }[] }
  | { kind: 'cookie'; title: string; markers: (Point & {color: string; name: string; own: boolean})[]; cuts: [Point,Point][] }
  | { kind: 'price'; title: string; symbol: string; detail: string; max: string; value: string; position: number }
  | { kind: 'face'; title: string; target: Point[]; parts: Point[]; selected: number }
export type VisualPart = { kind: 'circle'; cx: number; cy: number; r: number; color: string }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; color: string }
  | { kind: 'tri'; pts: [number, number][]; color: string }

/** 只序列化看得到的牌面，不能先傳整副牌再用 CSS 遮住。 */
export function visibleCards(cards: readonly { symbol: string; owner: string | null }[], isFaceUp: (i: number) => boolean, color: (id: string) => string | undefined): VisualCell[] {
  return cards.map((card, i) => isFaceUp(i)
    ? { text: card.symbol, color: card.owner ? color(card.owner) : '#f8fafc', ink: '#172033', muted: !!card.owner }
    : { text: '？', color: '#4c397d', ink: '#f1e9ff' })
}

/** 刮開圖案中央才傳符號；完全遮蔽的答案永遠不下放。 */
export function visibleScratchCells(cells: readonly string[], mask: Uint8Array, resolution: number): (string | null)[] {
  return cells.map((s,i)=>{
    const cx=(i%3+.5)*resolution/3,cy=(Math.floor(i/3)+.5)*resolution/3
    const radius=Math.max(1,Math.floor(resolution/18))
    for(let y=Math.max(0,Math.floor(cy)-radius);y<=Math.min(resolution-1,Math.floor(cy)+radius);y++)
      for(let x=Math.max(0,Math.floor(cx)-radius);x<=Math.min(resolution-1,Math.floor(cx)+radius);x++)
        if(mask[y*resolution+x]===0)return s
    return null
  })
}

/** 依遊戲時間節流、內容去重、相同畫面合併目標；不傳畫面串流。 */
export class PhoneVisualSync {
  private last = new Map<string, string>()
  private nextAt = -Infinity
  constructor(private readonly ctx: Pick<GameContext, 'players' | 'sendToPlayers'>, private readonly interval = .5) {}

  update(now: number, build: (id: string) => PhoneVisual | null, targets?: string[]) {
    if (!targets && now < this.nextAt) return
    if (!targets) this.nextAt = now + this.interval
    const groups = new Map<string, { visual: PhoneVisual | null; ids: string[] }>()
    for (const id of targets ?? this.ctx.players.map(p => p.id)) {
      const visual = build(id)
      const key = JSON.stringify(visual)
      if (!targets && this.last.get(id) === key) continue
      this.last.set(id, key)
      const group = groups.get(key)
      if (group) group.ids.push(id)
      else groups.set(key, { visual, ids: [id] })
    }
    for (const { visual, ids } of groups.values()) this.ctx.sendToPlayers({ phoneVisual: visual }, ids)
  }
}
