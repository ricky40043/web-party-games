/**
 * 069 迷你三項（Mini Triathlon）：純遊戲邏輯，不碰 DOM。
 *
 * 賽道全長 1000m，分為三段：
 * - 第 1 段（0～333m）🏊 游泳：穩定節奏（0.35～0.75 秒）推進最多，過急（<0.35 秒）會嗆水減效
 * - 第 2 段（333～666m）🚴 騎車：快速連揮累積踩踏動能與速度
 * - 第 3 段（666～1000m）🏃 跑步：大力揮動（power 越大步幅越大，相容 fallback 蓄力按鈕）
 *
 * 計分：
 * - 先衝過終點（1000m）者得 1000 + Math.round(剩餘秒數 * 10) 分
 * - 未完賽者得已跑距離（0～999）
 * - 全員完賽或時間到（duration 秒）結束
 */

export const FINISH = 1000
export const SWIM_END = 333
export const BIKE_END = 666

/** 游泳理想節奏區間（秒） */
export const SWIM_MIN_INTERVAL = 0.35
export const SWIM_MAX_INTERVAL = 0.75

/** 防重送最小間隔（毫秒） */
export const MIN_GAP_MS = 100
/** 跑步段過密輕點的降效門檻（秒） */
export const RUN_RAPID_GAP = 0.25

/** 各段阻力（每秒指數衰減係數） */
export const SWIM_DRAG = 1.6
export const BIKE_DRAG = 0.75
export const RUN_DRAG = 1.35

/** 各段基礎推進力（m/s） */
export const SWIM_IMPULSE = 24
export const BIKE_IMPULSE = 8.5
export const RUN_IMPULSE = 26

/** 各段速度上限（m/s） */
export const SWIM_MAX_V = 36
export const BIKE_MAX_V = 42
export const RUN_MAX_V = 44

/** 騎車踩踏動能衰減速率（每秒） */
export const CADENCE_DECAY = 0.45

/** 跑步段使用 fallback 蓄力按鈕的補償係數（因蓄力本身耗時） */
export const FALLBACK_RUN_BONUS = 1.2

export type TriathlonStage = 'swim' | 'bike' | 'run'

export type FeedbackTag =
  | 'first'
  | 'swim-good'
  | 'swim-choke'
  | 'swim-slow'
  | 'bike-boost'
  | 'bike-cruise'
  | 'run-strong'
  | 'run-medium'
  | 'run-weak'

export interface StageInfo {
  stage: TriathlonStage
  icon: string
  name: string
  tip: string
  shortTip: string
}

export const STAGE_INFO: Record<TriathlonStage, StageInfo> = {
  swim: {
    stage: 'swim',
    icon: '🏊',
    name: '游泳',
    tip: '穩定節奏揮動（0.35～0.75秒），太急會嗆水！',
    shortTip: '穩節奏 0.35~0.75s',
  },
  bike: {
    stage: 'bike',
    icon: '🚴',
    name: '騎車',
    tip: '快速連揮累積踩踏動能，衝出最高速！',
    shortTip: '快速連揮加速',
  },
  run: {
    stage: 'run',
    icon: '🏃',
    name: '跑步',
    tip: '大力揮動（按久蓄力）跨出超大步幅！',
    shortTip: '大力揮動大步衝',
  },
}

export function stageAt(x: number): TriathlonStage {
  if (x < SWIM_END) return 'swim'
  if (x < BIKE_END) return 'bike'
  return 'run'
}

/** 計算游泳節奏係數與回饋標籤 */
export function swimRhythm(intervalSec: number | null): { factor: number; tag: FeedbackTag; choked: boolean } {
  if (intervalSec === null) {
    return { factor: 0.78, tag: 'first', choked: false }
  }
  if (intervalSec < SWIM_MIN_INTERVAL) {
    // 過急嗆水大幅減效
    return { factor: 0.28, tag: 'swim-choke', choked: true }
  }
  if (intervalSec <= SWIM_MAX_INTERVAL) {
    return { factor: 1.0, tag: 'swim-good', choked: false }
  }
  // 超過 0.75 秒：線性滑落，最低 0.45
  const factor = Math.max(0.45, 1.0 - (intervalSec - SWIM_MAX_INTERVAL) * 0.55)
  return { factor, tag: 'swim-slow', choked: false }
}

/** 計算跑步力道曲線（power 越大步幅非線性放大） */
export function runPowerFactor(power: number, fallback: boolean): { factor: number; tag: FeedbackTag } {
  const p = Math.max(0, Math.min(1, Number.isFinite(power) ? power : 0))
  const base = 0.14 + 1.56 * Math.pow(p, 1.5)
  const factor = fallback ? base * FALLBACK_RUN_BONUS : base
  const tag: FeedbackTag = p >= 0.7 ? 'run-strong' : p >= 0.4 ? 'run-medium' : 'run-weak'
  return { factor, tag }
}

export interface Athlete {
  id: string
  x: number // 目前距離 0..1000
  v: number // 目前速度 m/s
  stage: TriathlonStage
  swings: number
  lastSwingMs: number | null // 同段內上次揮動時間（ms）
  lastAnySwingMs: number | null // 任意上次揮動時間（防重送用，ms）
  swimStreak: number // 游泳連續好節奏次數
  chokeTimer: number // 嗆水視覺提示倒數（秒）
  cadence: number // 騎車踩踏動能 0..1
  lastPower: number // 最近一次揮動力道 0..1
  lastTag: FeedbackTag
  lastSwingAt: number // 最近一次揮動的遊戲時間（秒）
  finishedAt: number | null // 完賽遊戲時間（秒）
  finishRank: number | null // 1-based 完賽名次
  disconnected: boolean
}

export interface TriathlonEvent {
  type: 'swing' | 'stage-change' | 'finish'
  playerId: string
  stage: TriathlonStage
  tag?: FeedbackTag
  x: number
  power?: number
  finishedAt?: number
  rank?: number
}

export interface TriathlonResult {
  scores: Record<string, number>
  details: Record<string, string>
}

export class TriathlonLogic {
  athletes = new Map<string, Athlete>()
  readonly order: string[]
  now = 0
  ended = false
  private finishedCount = 0

  constructor(
    ids: string[],
    readonly duration: number,
    readonly finishBonusRate = 10,
  ) {
    this.order = [...ids]
    for (const id of ids) {
      this.athletes.set(id, {
        id,
        x: 0,
        v: 0,
        stage: 'swim',
        swings: 0,
        lastSwingMs: null,
        lastAnySwingMs: null,
        swimStreak: 0,
        chokeTimer: 0,
        cadence: 0,
        lastPower: 0,
        lastTag: 'first',
        lastSwingAt: -9,
        finishedAt: null,
        finishRank: null,
        disconnected: false,
      })
    }
  }

  getAthlete(id: string): Athlete | undefined {
    return this.athletes.get(id)
  }

  /**
   * 處理一次揮動輸入。
   * @param id 玩家 ID
   * @param atMs 伺服器時鐘毫秒
   * @param power 0..1 揮動力道
   * @param fallback 是否為按鍵蓄力模式
   * @returns 產生的事件（若被忽略回傳 null）
   */
  swing(id: string, atMs: number, power: number, fallback = false): TriathlonEvent | null {
    const a = this.athletes.get(id)
    if (!a || a.finishedAt !== null || this.ended) return null

    // 防重送保護
    if (a.lastAnySwingMs !== null && atMs - a.lastAnySwingMs < MIN_GAP_MS) {
      return null
    }

    const p = Math.max(0, Math.min(1, Number.isFinite(power) ? power : 0))
    const intervalSec = a.lastSwingMs === null ? null : Math.max(0, (atMs - a.lastSwingMs) / 1000)

    a.lastAnySwingMs = atMs
    a.lastSwingMs = atMs
    a.lastPower = p
    a.lastSwingAt = this.now
    a.swings += 1

    if (a.stage === 'swim') {
      const { factor, tag, choked } = swimRhythm(intervalSec)
      if (choked) {
        a.swimStreak = 0
        a.chokeTimer = 0.75
        // 嗆水時現有速度大幅下降，且本次推進很小
        a.v = a.v * 0.65 + SWIM_IMPULSE * factor * (0.75 + 0.25 * p)
      } else {
        if (tag === 'swim-good') a.swimStreak = Math.min(5, a.swimStreak + 1)
        else a.swimStreak = 0
        const streakBonus = 1 + a.swimStreak * 0.03
        a.v += SWIM_IMPULSE * factor * streakBonus * (0.75 + 0.25 * p)
      }
      a.v = Math.min(SWIM_MAX_V, a.v)
      a.lastTag = tag
    } else if (a.stage === 'bike') {
      // 快速連揮累積踩踏動能
      const rapidBonus = intervalSec !== null && intervalSec <= 0.42 ? 0.1 : 0
      a.cadence = Math.min(1, a.cadence + 0.22 + rapidBonus)
      const dv = BIKE_IMPULSE * (0.55 + 0.85 * a.cadence) * (0.7 + 0.3 * p)
      a.v = Math.min(BIKE_MAX_V, a.v + dv)
      a.lastTag = a.cadence >= 0.7 ? 'bike-boost' : 'bike-cruise'
    } else {
      // 跑步：大力揮動跨大步幅
      const { factor, tag } = runPowerFactor(p, fallback)
      const rapidPenalty = intervalSec !== null && intervalSec < RUN_RAPID_GAP ? 0.6 : 1.0
      const dv = RUN_IMPULSE * factor * rapidPenalty
      a.v = Math.min(RUN_MAX_V, a.v + dv)
      a.lastTag = tag
    }

    return {
      type: 'swing',
      playerId: id,
      stage: a.stage,
      tag: a.lastTag,
      x: a.x,
      power: p,
    }
  }

  markDisconnected(id: string) {
    const a = this.athletes.get(id)
    if (a) a.disconnected = true
  }

  markReconnected(id: string) {
    const a = this.athletes.get(id)
    if (a) a.disconnected = false
  }

  /** 推進物理 dt 秒，回傳本幀發生的轉場與完賽事件 */
  step(dt: number): TriathlonEvent[] {
    if (dt <= 0 || this.ended) return []
    const clampedDt = Math.min(dt, 0.1)
    const prevNow = this.now
    this.now = Math.min(this.duration, this.now + clampedDt)
    const actualDt = this.now - prevNow
    const events: TriathlonEvent[] = []

    if (actualDt > 0) {
      for (const id of this.order) {
        const a = this.athletes.get(id)!
        if (a.chokeTimer > 0) {
          a.chokeTimer = Math.max(0, a.chokeTimer - actualDt)
        }
        if (a.finishedAt !== null) continue

        // 騎車踩踏動能隨時間衰減
        if (a.stage === 'bike' && a.cadence > 0) {
          a.cadence = Math.max(0, a.cadence - CADENCE_DECAY * actualDt)
        }

        const drag = a.stage === 'swim' ? SWIM_DRAG : a.stage === 'bike' ? BIKE_DRAG : RUN_DRAG
        const decay = Math.exp(-drag * actualDt)
        const dx = (a.v * (1 - decay)) / drag
        const beforeX = a.x
        a.x += dx
        a.v *= decay
        if (a.v < 0.05) a.v = 0

        // 檢查是否到達終點
        if (a.x >= FINISH) {
          const frac = dx > 0 ? (FINISH - beforeX) / dx : 1
          const finishedAt = Math.min(this.now, prevNow + actualDt * Math.max(0, Math.min(1, frac)))
          a.x = FINISH
          a.v = 0
          a.finishedAt = finishedAt
          this.finishedCount += 1
          a.finishRank = this.finishedCount
          events.push({
            type: 'finish',
            playerId: id,
            stage: 'run',
            x: FINISH,
            finishedAt,
            rank: a.finishRank,
          })
          continue
        }

        // 檢查是否跨入下一段賽道
        const nextStage = stageAt(a.x)
        if (nextStage !== a.stage) {
          a.stage = nextStage
          // 進入新段重置同段節奏參考，避免把前一段間隔帶入
          a.lastSwingMs = null
          a.swimStreak = 0
          a.chokeTimer = 0
          if (nextStage === 'bike') {
            a.cadence = 0.25
          } else {
            a.cadence = 0
          }
          events.push({
            type: 'stage-change',
            playerId: id,
            stage: nextStage,
            x: a.x,
          })
        }
      }
    }

    if (this.now >= this.duration || this.allFinished()) {
      this.ended = true
    }

    return events
  }

  allFinished(): boolean {
    if (this.order.length === 0) return true
    for (const id of this.order) {
      if (this.athletes.get(id)!.finishedAt === null) return false
    }
    return true
  }

  finishedPlayersCount(): number {
    return this.finishedCount
  }

  /** 目前即時排名（由領先到落後） */
  rankings(): string[] {
    return [...this.order].sort((idA, idB) => {
      const a = this.athletes.get(idA)!
      const b = this.athletes.get(idB)!
      if (a.finishedAt !== null && b.finishedAt !== null) {
        return a.finishedAt - b.finishedAt
      }
      if (a.finishedAt !== null) return -1
      if (b.finishedAt !== null) return 1
      return b.x - a.x
    })
  }

  /** 計算單一玩家的分數 */
  scoreOf(a: Athlete): number {
    if (a.finishedAt !== null) {
      const remaining = Math.max(0, this.duration - a.finishedAt)
      return FINISH + Math.round(remaining * this.finishBonusRate)
    }
    return Math.min(FINISH - 1, Math.max(0, Math.floor(a.x)))
  }

  getResult(): TriathlonResult | null {
    if (!this.ended) return null
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const id of this.order) {
      const a = this.athletes.get(id)!
      scores[id] = this.scoreOf(a)
      if (a.finishedAt !== null) {
        details[id] = `🏁 ${a.finishedAt.toFixed(2)} 秒完賽`
      } else {
        const info = STAGE_INFO[a.stage]
        details[id] = `${info.icon} ${Math.floor(a.x)} m（${info.name}）`
      }
    }
    return { scores, details }
  }
}
