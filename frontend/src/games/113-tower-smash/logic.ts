// 純規則：以連打破壞分節積木塔，第一位清空塔者立即獲勝。
export const SEGMENTS = 8
export const HITS_PER_SEGMENT = 5
export const TOTAL_HITS = SEGMENTS * HITS_PER_SEGMENT
export const MIN_GAP_MS = 45

export interface TowerState {
  hits: number
  lastHit: number
}

export class TowerSmashLogic {
  readonly towers = new Map<string, TowerState>()
  winnerId: string | null = null
  finishedAt: number | null = null

  constructor(ids: string[], readonly duration: number, readonly hitsPerSegment = HITS_PER_SEGMENT) {
    for (const id of ids) this.towers.set(id, { hits: 0, lastHit: -Infinity })
  }

  hit(id: string, atMs: number, now: number): { broken: number | null; won: boolean } | null {
    const t = this.towers.get(id)
    if (!t || !Number.isFinite(atMs) || !Number.isFinite(now) || now < 0 ||
      this.isOver(now) || atMs - t.lastHit < MIN_GAP_MS) return null
    t.lastHit = atMs
    t.hits++
    const broken = t.hits % this.hitsPerSegment === 0 ? t.hits / this.hitsPerSegment - 1 : null
    const won = t.hits >= this.totalHits
    if (won) {
      this.winnerId = id
      this.finishedAt = now
    }
    return { broken, won }
  }

  isOver(now: number) { return this.winnerId !== null || now >= this.duration }
  get totalHits() { return SEGMENTS * this.hitsPerSegment }

  remaining(id: string) { return SEGMENTS - Math.floor((this.towers.get(id)?.hits ?? 0) / this.hitsPerSegment) }
  scores(): Record<string, number> {
    return Object.fromEntries([...this.towers].map(([id, t]) => [id, t.hits]))
  }
  details(): Record<string, string> {
    return Object.fromEntries([...this.towers].map(([id, t]) => [
      id, id === this.winnerId ? '全部擊破！' : Math.floor(t.hits / this.hitsPerSegment) + ' 節／' + t.hits + ' 擊',
    ]))
  }
}
