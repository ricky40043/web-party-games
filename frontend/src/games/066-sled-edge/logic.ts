import { physics } from '@/sdk'

export const TOTAL_ROUNDS = 3
export const ROUND_DURATION = 12 // 每輪最多 12 秒
export const SETTLE_DURATION = 1.0 // 全員停穩或墜崖後 1 秒結算換輪
export const MAX_VEL = 0.88 // 最高速度（進度/秒）
export const LAUNCH_THRESHOLD = 0.15 // 往右推超過此值才算正式出發
export const STOP_VEL = 0.012 // 判定停穩的速度門檻
export const STOP_HOLD_SEC = 0.22 // 維持低速達此時間即鎖定停穩
export const MIN_STOP_POS = 0.01 // 至少滑動超過 1% 才算有效停穩

export interface RoundProfile {
  name: string
  badge: string
  /** 加速力（進度/秒²） */
  accel: number
  /** 煞車力（進度/秒²） */
  brake: number
  /** 冰面指數阻力（越小越滑） */
  drag: number
  /** 放開搖桿時的微弱雪面摩擦（讓放開後仍能滑一段再停） */
  coastFriction: number
  /** 斜坡重力輔助（往右推或滑行時增加張力） */
  slopeGravity: number
  /** 滑度顯示星級 1..3 */
  slipLevel: 1 | 2 | 3
}

export const ROUND_PROFILES: readonly RoundProfile[] = [
  {
    name: '粉雪緩坡',
    badge: '❄️ 粉雪緩坡',
    accel: 0.46,
    brake: 0.68,
    drag: 0.9,
    coastFriction: 0.065,
    slopeGravity: 0.04,
    slipLevel: 1,
  },
  {
    name: '結冰快道',
    badge: '🧊 結冰快道',
    accel: 0.5,
    brake: 0.58,
    drag: 0.52,
    coastFriction: 0.038,
    slopeGravity: 0.065,
    slipLevel: 2,
  },
  {
    name: '極凍陡坡',
    badge: '🏔️ 極凍陡坡',
    accel: 0.55,
    brake: 0.62,
    drag: 0.38,
    coastFriction: 0.026,
    slopeGravity: 0.09,
    slipLevel: 3,
  },
]

export type SledStatus = 'ready' | 'sliding' | 'stopped' | 'fell' | 'timeout'
export type GamePhase = 'racing' | 'settle' | 'finished'

export interface SledPlayer {
  id: string
  pos: number // 0 = 起點, 1 = 懸崖邊緣, >1 = 衝落懸崖
  vel: number // 進度/秒（>= 0）
  status: SledStatus
  launched: boolean
  stopHold: number
  boosting: boolean
  braking: boolean
  /** 本輪得分（尚未結算時為 0，停穩後即時紀錄） */
  roundScore: number
  /** 累計總分 */
  totalScore: number
  /** 每輪得分紀錄 */
  roundHistory: number[]
  /** 每輪是否衝落懸崖 */
  fellHistory: boolean[]
  /** 墜崖發生於本輪第幾秒（供墜落動畫用） */
  fallAt: number
  /** 墜崖瞬間的水平速度 */
  fallVel: number
}

export interface StepEvent {
  type: 'launch' | 'stopped' | 'fell' | 'roundSettled' | 'roundStart' | 'finished'
  playerId?: string
  roundIndex?: number
  score?: number
}

export class SledEdgeLogic {
  readonly players = new Map<string, SledPlayer>()
  readonly order: string[]
  readonly stick = new physics.StickState()
  readonly profiles: RoundProfile[]

  phase: GamePhase = 'racing'
  roundIndex = 0 // 0, 1, 2
  roundElapsed = 0
  settleTimer = 0
  ended = false
  private roundSettled = false

  constructor(
    playerIds: string[],
    readonly duration: number,
    private rng: () => number = Math.random,
    readonly rounds = TOTAL_ROUNDS,
  ) {
    this.order = [...playerIds]
    // 以基礎配置加上極微幅隨機變化（±4%），保留每輪鮮明特色又具重玩性
    this.profiles = ROUND_PROFILES.map((base) => {
      const jitter = 0.96 + this.rng() * 0.08
      return {
        ...base,
        accel: Number((base.accel * jitter).toFixed(4)),
        drag: Number((base.drag * (2 - jitter)).toFixed(4)),
      }
    })

    for (const id of playerIds) {
      this.players.set(id, {
        id,
        pos: 0,
        vel: 0,
        status: 'ready',
        launched: false,
        stopHold: 0,
        boosting: false,
        braking: false,
        roundScore: 0,
        totalScore: 0,
        roundHistory: [],
        fellHistory: [],
        fallAt: 0,
        fallVel: 0,
      })
    }
  }

  get currentProfile(): RoundProfile {
    return this.profiles[Math.min(this.roundIndex, this.profiles.length - 1)]
  }

  setStick(id: string, x: number, y: number) {
    if (!this.players.has(id)) return
    this.stick.set(id, x, y)
  }

  clearInput(id: string) {
    this.stick.clear(id)
  }

  private resetForNextRound() {
    this.roundIndex += 1
    this.roundElapsed = 0
    this.settleTimer = 0
    this.roundSettled = false
    this.phase = 'racing'

    for (const p of this.players.values()) {
      p.pos = 0
      p.vel = 0
      p.status = 'ready'
      p.launched = false
      p.stopHold = 0
      p.boosting = false
      p.braking = false
      p.roundScore = 0
      p.fallAt = 0
      p.fallVel = 0
    }
  }

  private scoreFromPos(pos: number): number {
    if (pos <= 0 || pos > 1) return 0
    return Math.min(100, Math.max(0, Math.round(pos * 100)))
  }

  private settleRound(events: StepEvent[]) {
    if (this.roundSettled) return
    this.roundSettled = true

    for (const p of this.players.values()) {
      if (p.status === 'ready') {
        p.status = 'timeout'
        p.roundScore = 0
      } else if (p.status === 'sliding') {
        p.vel = 0
        p.boosting = false
        p.braking = false
        if (p.pos > 1) {
          p.status = 'fell'
          p.roundScore = 0
        } else {
          p.status = 'stopped'
          p.roundScore = this.scoreFromPos(p.pos)
        }
      } else if (p.status === 'fell') {
        p.roundScore = 0
      }

      p.totalScore += p.roundScore
      p.roundHistory.push(p.roundScore)
      p.fellHistory.push(p.status === 'fell')
    }

    this.phase = 'settle'
    this.settleTimer = SETTLE_DURATION
    events.push({ type: 'roundSettled', roundIndex: this.roundIndex })
  }

  step(dt: number, now: number): StepEvent[] {
    const events: StepEvent[] = []
    if (this.ended) return events

    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    // 全場時間到：先強制結算本輪，再結束遊戲
    if (now >= this.duration) {
      if (this.phase === 'racing') {
        this.settleRound(events)
      }
      this.ended = true
      this.phase = 'finished'
      events.push({ type: 'finished' })
      return events
    }

    if (this.phase === 'settle') {
      this.settleTimer -= safeDt
      if (this.settleTimer <= 0) {
        if (this.roundIndex + 1 >= this.rounds) {
          this.ended = true
          this.phase = 'finished'
          events.push({ type: 'finished' })
        } else {
          this.resetForNextRound()
          events.push({ type: 'roundStart', roundIndex: this.roundIndex })
        }
      }
      return events
    }

    // phase === 'racing'
    this.roundElapsed += safeDt
    const profile = this.currentProfile

    for (const p of this.players.values()) {
      if (p.status === 'stopped' || p.status === 'fell' || p.status === 'timeout') {
        p.boosting = false
        p.braking = false
        continue
      }

      const sx = this.stick.get(p.id).x

      if (p.status === 'ready') {
        p.boosting = false
        p.braking = false
        if (sx > LAUNCH_THRESHOLD) {
          p.status = 'sliding'
          p.launched = true
          p.vel = Math.max(0.08, sx * 0.14)
          p.stopHold = 0
          p.boosting = true
          events.push({ type: 'launch', playerId: p.id })
        } else {
          continue
        }
      }

      // status === 'sliding'
      if (sx > 0.05) {
        p.vel += (sx * profile.accel + profile.slopeGravity) * safeDt
        p.boosting = true
        p.braking = false
      } else if (sx < -0.05) {
        const netBrake = Math.max(0.15, -sx * profile.brake - profile.slopeGravity * 0.35)
        p.vel = Math.max(0, p.vel - netBrake * safeDt)
        p.boosting = false
        p.braking = p.vel > 0.005
      } else {
        // 放開搖桿：冰面滑行慣性，隨阻力與微弱雪面摩擦逐漸減速
        p.vel *= Math.exp(-profile.drag * safeDt)
        p.vel = Math.max(0, p.vel - profile.coastFriction * safeDt)
        p.boosting = false
        p.braking = false
      }

      if (p.vel > MAX_VEL) p.vel = MAX_VEL
      p.pos += p.vel * safeDt

      // 衝落懸崖判定
      if (p.pos > 1) {
        p.status = 'fell'
        p.roundScore = 0
        p.fallAt = this.roundElapsed
        p.fallVel = Math.max(p.vel, 0.25)
        p.boosting = false
        p.braking = false
        events.push({ type: 'fell', playerId: p.id, score: 0 })
        continue
      }

      // 停穩判定
      if (p.pos >= MIN_STOP_POS && p.vel <= STOP_VEL && sx <= 0.05) {
        p.stopHold += safeDt
        if (p.stopHold >= STOP_HOLD_SEC) {
          p.vel = 0
          p.status = 'stopped'
          p.boosting = false
          p.braking = false
          p.roundScore = this.scoreFromPos(p.pos)
          events.push({ type: 'stopped', playerId: p.id, score: p.roundScore })
        }
      } else {
        p.stopHold = 0
      }
    }

    // 檢查是否所有玩家都已停穩或衝落懸崖，或本輪時間已到
    const allDone = this.order.every((id) => {
      const st = this.players.get(id)!.status
      return st === 'stopped' || st === 'fell' || st === 'timeout'
    })

    if (allDone || this.roundElapsed >= ROUND_DURATION) {
      this.settleRound(events)
    }

    return events
  }

  isOver(now: number): boolean {
    return this.ended || now >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const id of this.order) {
      const p = this.players.get(id)!
      // 若在未結算時被外部強制讀取（例如剛好到點），確保不遺漏本輪已停穩分數
      const pending = !this.roundSettled && p.status === 'stopped' ? p.roundScore : 0
      out[id] = p.totalScore + pending
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of this.order) {
      const p = this.players.get(id)!
      const parts = p.roundHistory.map((sc, idx) => (p.fellHistory[idx] ? '💥' : `${sc}`))
      if (parts.length > 0) {
        out[id] = `${p.totalScore} 分（${parts.join(' + ')}）`
      } else {
        out[id] = `${p.totalScore} 分`
      }
    }
    return out
  }
}
