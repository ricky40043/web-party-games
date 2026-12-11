export type BounceJudgment = 'perfect' | 'good' | 'miss'

export type CollectibleKind = 'bronze' | 'silver' | 'gold' | 'crown'

export interface CollectibleSpec {
  kind: CollectibleKind
  points: number
  minY: number
  maxY: number
  respawnSec: number
  radiusY: number
}

export interface CollectibleItem {
  id: number
  slot: number
  kind: CollectibleKind
  points: number
  y: number
  radiusY: number
  /** 視覺用水平漂浮相位（不影響垂直碰撞） */
  phase: number
  active: boolean
  respawnTimer: number
  /** 剛再生時的閃耀動畫剩餘秒數 */
  spawnFlash: number
}

export interface JumperState {
  id: string
  /** 垂直高度（公尺），0 為彈跳床靜止面，>0 為空中 */
  y: number
  /** 垂直速度（m/s），向上為正 */
  vy: number
  /** 'air' 空中彈跳，'bed' 彈跳床下陷回彈 */
  phase: 'air' | 'bed'
  /** 目前彈跳高度階數（1..MAX_LEVEL） */
  level: number
  /** 進入 'bed' 階段後經過的秒數 */
  bedTimer: number
  /** 視覺用床面下陷程度（0..1，1 為最低點） */
  bedDip: number
  /** 本次彈跳週期是否已按過鍵 */
  judgedThisBounce: boolean
  /** 連續完美/良好次數 */
  combo: number
  /** 最高曾經達到的階數 */
  maxLevelReached: number
  /** 總分 */
  score: number
  /** 摘取統計 */
  starsCollected: number
  crownsCollected: number
  perfectCount: number
  goodCount: number
  missCount: number
  /** 最近一次判定（供 UI 顯示） */
  lastJudgment: BounceJudgment | null
  lastJudgmentAge: number
  disconnected: boolean
}

export type TrampolineEvent =
  | { type: 'judge'; playerId: string; judgment: BounceJudgment; level: number; combo: number }
  | { type: 'bounce'; playerId: string; level: number }
  | { type: 'collect'; playerId: string; kind: CollectibleKind; points: number; y: number; totalScore: number }
  | { type: 'respawn'; playerId: string; slot: number; kind: CollectibleKind; y: number }

export const MIN_LEVEL = 1
export const MAX_LEVEL = 6
export const GRAVITY = 24
export const MAX_WORLD_HEIGHT = 12.2

/** 各階數（索引 1..6）的目標最高彈跳高度（公尺） */
export const LEVEL_PEAK_HEIGHTS: readonly number[] = [0, 2.4, 4.0, 5.8, 7.6, 9.5, 11.5]

/** 彈跳床下陷到回彈起跳的固定總時長（秒） */
export const BED_DURATION = 0.36
/** 最低點在 bedProgress = 0.5；完美區半寬（0.32..0.68） */
export const PERFECT_HALF_WINDOW = 0.18
/** 良好區半寬（0.10..0.90） */
export const GOOD_HALF_WINDOW = 0.40
/** 空中下降即將碰床時的寬容預按高度（公尺），算作良好 */
export const PRE_LAND_GOOD_Y = 0.65

/** 5 個高度槽位的飄浮收集物規格 */
export const COLLECTIBLE_SLOTS: readonly CollectibleSpec[] = [
  { kind: 'bronze', points: 10, minY: 1.7, maxY: 2.3, respawnSec: 1.5, radiusY: 0.68 },
  { kind: 'bronze', points: 10, minY: 2.8, maxY: 3.5, respawnSec: 1.6, radiusY: 0.68 },
  { kind: 'silver', points: 20, minY: 4.5, maxY: 5.7, respawnSec: 2.0, radiusY: 0.72 },
  { kind: 'gold', points: 40, minY: 7.0, maxY: 8.6, respawnSec: 2.4, radiusY: 0.76 },
  { kind: 'crown', points: 70, minY: 9.8, maxY: 11.2, respawnSec: 2.8, radiusY: 0.84 },
]

export function launchVelocityForLevel(level: number): number {
  const lv = Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, Math.round(level)))
  return Math.sqrt(2 * GRAVITY * LEVEL_PEAK_HEIGHTS[lv])
}

export type TimingZone = 'none' | 'good' | 'perfect'

export function getTimingZone(j: JumperState): TimingZone {
  if (j.judgedThisBounce) return 'none'
  if (j.phase === 'bed') {
    const progress = j.bedTimer / BED_DURATION
    const dist = Math.abs(progress - 0.5)
    if (dist <= PERFECT_HALF_WINDOW) return 'perfect'
    if (dist <= GOOD_HALF_WINDOW) return 'good'
    return 'none'
  }
  if (j.vy < 0 && j.y <= PRE_LAND_GOOD_Y) {
    return 'good'
  }
  return 'none'
}

export class TrampolineLogic {
  readonly jumpers: JumperState[] = []
  private readonly jumperMap = new Map<string, JumperState>()
  readonly collectibles = new Map<string, CollectibleItem[]>()
  private nextItemId = 1

  elapsed = 0
  /** Recent timing zones per jumper, so a press can be judged at the moment the player pressed (network delay). */
  private zoneHistory = new Map<string, { t: number; zone: TimingZone; bounce: number; unjudged: boolean }[]>()
  private bounceCount = new Map<string, number>()
  ended = false

  constructor(
    playerIds: string[],
    readonly duration: number = 45,
    private readonly rng: () => number = Math.random,
    readonly crownPoints = 70,
  ) {
    const startV = launchVelocityForLevel(MIN_LEVEL)
    for (const id of playerIds) {
      const state: JumperState = {
        id,
        // 開場從離地一點點往上彈，節奏一致又立刻進入動態
        y: 0.2,
        vy: startV * 0.85,
        phase: 'air',
        level: MIN_LEVEL,
        bedTimer: 0,
        bedDip: 0,
        judgedThisBounce: false,
        combo: 0,
        maxLevelReached: MIN_LEVEL,
        score: 0,
        starsCollected: 0,
        crownsCollected: 0,
        perfectCount: 0,
        goodCount: 0,
        missCount: 0,
        lastJudgment: null,
        lastJudgmentAge: 99,
        disconnected: false,
      }
      this.jumpers.push(state)
      this.jumperMap.set(id, state)
      this.collectibles.set(id, this.createInitialCollectibles())
    }
  }

  private createInitialCollectibles(): CollectibleItem[] {
    return COLLECTIBLE_SLOTS.map((spec, slot) => ({
      id: this.nextItemId++,
      slot,
      kind: spec.kind,
      points: spec.kind === 'crown' ? this.crownPoints : spec.points,
      y: this.randomY(spec),
      radiusY: spec.radiusY,
      phase: this.rng() * Math.PI * 2,
      active: true,
      respawnTimer: 0,
      spawnFlash: 0,
    }))
  }

  private randomY(spec: CollectibleSpec): number {
    return spec.minY + this.rng() * (spec.maxY - spec.minY)
  }

  getJumper(playerId: string): JumperState | undefined {
    return this.jumperMap.get(playerId)
  }

  getCollectibles(playerId: string): CollectibleItem[] {
    return this.collectibles.get(playerId) ?? []
  }

  setDisconnected(playerId: string): void {
    const j = this.jumperMap.get(playerId)
    if (j) j.disconnected = true
  }

  setReconnected(playerId: string): void {
    const j = this.jumperMap.get(playerId)
    if (j) j.disconnected = false
  }

  /**
   * 玩家按下「彈跳！」按鈕
   */
  press(playerId: string, lagSec = 0): TrampolineEvent | null {
    if (this.ended) return null
    const j = this.jumperMap.get(playerId)
    if (!j || j.disconnected) return null

    let zone = getTimingZone(j)
    // Judge at press time: look up the zone `lagSec` ago. If that moment belonged to the previous bounce
    // (the press arrived after the trampoline already launched), undo the "no press" penalty of that bounce.
    let earlierBounce = false
    if (lagSec > 0) {
      const hist = this.zoneHistory.get(playerId) ?? []
      const at = this.elapsed - lagSec
      let snap: (typeof hist)[number] | undefined
      for (const h of hist) if (h.t <= at) snap = h
      const current = this.bounceCount.get(playerId) ?? 0
      if (snap && snap.zone !== 'none' && snap.bounce < current && snap.unjudged) { zone = snap.zone; earlierBounce = true }
      else if (snap && snap.bounce === current && !j.judgedThisBounce) zone = snap.zone
    }
    if (earlierBounce) { j.level = Math.min(MAX_LEVEL, j.level + 1); j.judgedThisBounce = false }
    const keepJudged = earlierBounce
    let judgment: BounceJudgment

    if (zone === 'perfect') {
      judgment = 'perfect'
      j.level = Math.min(MAX_LEVEL, j.level + 2)
      j.combo += 1
      j.perfectCount += 1
      j.judgedThisBounce = true
    } else if (zone === 'good') {
      judgment = 'good'
      j.level = Math.min(MAX_LEVEL, j.level + 1)
      j.combo += 1
      j.goodCount += 1
      j.judgedThisBounce = true
    } else {
      // 亂按、太早按或重複連點 → 彈跳高度降回 1 階
      judgment = 'miss'
      j.level = MIN_LEVEL
      j.combo = 0
      j.missCount += 1
      j.judgedThisBounce = true
    }

    if (keepJudged) j.judgedThisBounce = false
    if (j.level > j.maxLevelReached) {
      j.maxLevelReached = j.level
    }
    j.lastJudgment = judgment
    j.lastJudgmentAge = 0

    return {
      type: 'judge',
      playerId: j.id,
      judgment,
      level: j.level,
      combo: j.combo,
    }
  }

  /**
   * 推進遊戲時間 dt 秒
   */
  step(dt: number): TrampolineEvent[] {
    if (this.ended || dt <= 0) return []

    const events: TrampolineEvent[] = []
    const clampedDt = Math.min(dt, 0.1)
    this.elapsed = Math.min(this.duration, this.elapsed + clampedDt)

    for (const j of this.jumpers) {
      j.lastJudgmentAge += clampedDt

      // 更新收集物再生計時與視覺相位
      const items = this.collectibles.get(j.id)!
      for (const item of items) {
        item.phase += clampedDt * 2.2
        if (item.spawnFlash > 0) {
          item.spawnFlash = Math.max(0, item.spawnFlash - clampedDt)
        }
        if (!item.active) {
          item.respawnTimer -= clampedDt
          if (item.respawnTimer <= 0) {
            const spec = COLLECTIBLE_SLOTS[item.slot]
            item.y = this.randomY(spec)
            item.active = true
            item.respawnTimer = 0
            item.spawnFlash = 0.45
            events.push({
              type: 'respawn',
              playerId: j.id,
              slot: item.slot,
              kind: item.kind,
              y: item.y,
            })
          }
        }
      }

      if (j.phase === 'air') {
        const prevY = j.y
        j.vy -= GRAVITY * clampedDt
        j.y += j.vy * clampedDt

        // 檢查空中摘取（用線段區間覆蓋 prevY..j.y 避免高速穿過）
        const loY = Math.min(prevY, j.y)
        const hiY = Math.max(prevY, j.y)
        for (const item of items) {
          if (!item.active) continue
          if (item.y + item.radiusY >= loY && item.y - item.radiusY <= hiY) {
            item.active = false
            item.respawnTimer = COLLECTIBLE_SLOTS[item.slot].respawnSec
            j.score += item.points
            if (item.kind === 'crown') {
              j.crownsCollected += 1
            } else {
              j.starsCollected += 1
            }
            events.push({
              type: 'collect',
              playerId: j.id,
              kind: item.kind,
              points: item.points,
              y: item.y,
              totalScore: j.score,
            })
          }
        }

        // 落地進入彈跳床下陷階段
        if (j.y <= 0 && j.vy < 0) {
          j.y = 0
          j.vy = 0
          j.phase = 'bed'
          j.bedTimer = 0
          j.bedDip = 0
        }
      } else {
        // 彈跳床下陷回彈階段
        j.bedTimer += clampedDt
        const progress = Math.min(1, j.bedTimer / BED_DURATION)
        j.bedDip = Math.sin(progress * Math.PI)

        if (j.bedTimer >= BED_DURATION) {
          // 若本次落床完全沒按，自然回彈但階數微降 1 階（最低 1 階）
          if (!j.judgedThisBounce) {
            j.level = Math.max(MIN_LEVEL, j.level - 1)
            j.combo = 0
          }
          j.phase = 'air'
          j.y = 0.01
          j.vy = launchVelocityForLevel(j.level)
          j.bedTimer = 0
          j.bedDip = 0
          j.judgedThisBounce = false
          this.bounceCount.set(j.id, (this.bounceCount.get(j.id) ?? 0) + 1)
          events.push({
            type: 'bounce',
            playerId: j.id,
            level: j.level,
          })
        }
      }
    }

    for (const j of this.jumpers) {
      const hist = this.zoneHistory.get(j.id) ?? []
      hist.push({ t: this.elapsed, zone: getTimingZone({ ...j, judgedThisBounce: false }), bounce: this.bounceCount.get(j.id) ?? 0, unjudged: !j.judgedThisBounce })
      while (hist.length && hist[0].t < this.elapsed - 0.6) hist.shift()
      this.zoneHistory.set(j.id, hist)
    }

    if (this.elapsed >= this.duration) {
      this.ended = true
    }

    return events
  }

  getResult(): { scores: Record<string, number>; details: Record<string, string> } | null {
    if (!this.ended) return null
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const j of this.jumpers) {
      scores[j.id] = j.score
      const parts: string[] = [`${j.score} 分`]
      if (j.crownsCollected > 0) {
        parts.push(`👑×${j.crownsCollected}`)
      }
      parts.push(`最高Lv.${j.maxLevelReached}`)
      details[j.id] = parts.join(' · ')
    }
    return { scores, details }
  }
}
