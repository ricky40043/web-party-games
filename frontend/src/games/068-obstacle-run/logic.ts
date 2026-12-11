export type ObstacleKind = 'low' | 'high'
export type ObstacleVariant = 'fence' | 'spikes' | 'beam' | 'bird'
export type PlayerAction = 'run' | 'jump' | 'slide'

export interface Obstacle {
  id: number
  /** 障礙物中心在跑道上的距離（公尺） */
  dist: number
  /** 'low' 需跳躍越過，'high' 需滑行鑽過 */
  kind: ObstacleKind
  variant: ObstacleVariant
  /** 碰撞與寬容判定的半寬（公尺） */
  halfWidth: number
}

export interface RunnerState {
  id: string
  /** 累積跑動距離（公尺） */
  distance: number
  /** 目前移動速度（公尺/秒） */
  speed: number
  action: PlayerAction
  /** 跳躍或滑行剩餘時間（秒） */
  actionLeft: number
  /** 絆倒減速剩餘時間（秒） */
  stumbleLeft: number
  /** 目前連擊數 */
  combo: number
  /** 最高連擊數 */
  maxCombo: number
  /** 成功閃避總數 */
  dodgedCount: number
  /** 完美閃避次數 */
  perfectCount: number
  /** 撞上障礙次數 */
  hitCount: number
  /** 閃避累積加分 */
  dodgeScore: number
  /** 下一個尚未結算的障礙索引 */
  nextObstacleIdx: number
  /** 是否已斷線 */
  disconnected: boolean
}

export interface ObstacleRunEvent {
  type: 'dodge' | 'hit'
  playerId: string
  obstacleId: number
  kind: ObstacleKind
  perfect?: boolean
  combo?: number
  points?: number
}

export interface ObstacleRunResult {
  scores: Record<string, number>
  details: Record<string, string>
}

// ==================== 遊戲常數 ====================

export const BASE_SPEED = 14 // 基礎奔跑速度 (m/s)
export const COMBO_SPEED_STEP = 0.7 // 每連擊 +1 增加的速度 (m/s)
export const MAX_COMBO_SPEED_BONUS = 10 // 連擊加速上限 (m/s)，極速 24 m/s
export const STUMBLE_DURATION = 1.0 // 撞到障礙絆倒減速時間 (秒)
export const STUMBLE_SPEED_FACTOR = 0.42 // 絆倒期間速度倍率
export const ACTION_DURATION = 0.55 // 跳躍 / 滑行持續時間 (秒)

export const OBSTACLE_HALF_WIDTH = 0.7 // 障礙半寬 (m)
export const FIRST_OBSTACLE_DIST = 22 // 第一個障礙距離 (m)
export const LOOKAHEAD_DIST = 60 // 預先生成障礙的前瞻距離 (m)

export const DISTANCE_SCORE_PER_METER = 1 // 每公尺距離得分
export const DODGE_SCORE = 15 // 一般閃避得分
export const PERFECT_DODGE_SCORE = 30 // 完美閃避得分

/** 完美閃避的剩餘動作時間比例區間（代表在恰當時機起跳或滑行） */
export const PERFECT_RATIO_MIN = 0.28
export const PERFECT_RATIO_MAX = 0.92

export class ObstacleRunLogic {
  readonly players: RunnerState[]
  readonly obstacles: Obstacle[] = []
  readonly duration: number
  now = 0
  ended = false

  private readonly playerMap = new Map<string, RunnerState>()
  private readonly rng: () => number
  private nextObstacleId = 1
  /** Last collision per runner, so a press that was made in time but arrived late (network delay) can undo it. */
  private lastHit = new Map<string, { at: number; required: PlayerAction; combo: number }>()
  private generatedUntil = 0
  private lastKind: ObstacleKind | null = null
  private sameKindStreak = 0

  constructor(playerIds: string[], duration = 50, rng: () => number = Math.random, readonly perfectDodgePoints = PERFECT_DODGE_SCORE) {
    this.duration = duration
    this.rng = rng
    this.players = playerIds.map((id) => ({
      id,
      distance: 0,
      speed: BASE_SPEED,
      action: 'run',
      actionLeft: 0,
      stumbleLeft: 0,
      combo: 0,
      maxCombo: 0,
      dodgedCount: 0,
      perfectCount: 0,
      hitCount: 0,
      dodgeScore: 0,
      nextObstacleIdx: 0,
      disconnected: false,
    }))
    for (const p of this.players) {
      this.playerMap.set(p.id, p)
    }
    this.ensureObstacles(LOOKAHEAD_DIST)
  }

  getPlayer(id: string): RunnerState | undefined {
    return this.playerMap.get(id)
  }

  /** 計算某位玩家目前的即時速度 (m/s) */
  computeSpeed(p: RunnerState): number {
    if (p.stumbleLeft > 0) {
      return BASE_SPEED * STUMBLE_SPEED_FACTOR
    }
    const bonus = Math.min(MAX_COMBO_SPEED_BONUS, p.combo * COMBO_SPEED_STEP)
    return BASE_SPEED + bonus
  }

  /** 計算某位玩家目前的總分（累積跑動距離 + 閃避/完美閃避加分） */
  getScore(p: RunnerState): number {
    return Math.floor(p.distance * DISTANCE_SCORE_PER_METER) + p.dodgeScore
  }

  /** 觸發跳躍或滑行動作；回傳是否成功觸發 */
  triggerAction(playerId: string, action: 'jump' | 'slide', lagSec = 0): boolean {
    if (this.ended) return false
    const p = this.playerMap.get(playerId)
    if (!p || p.disconnected) return false
    // The player pressed `lagSec` ago: if the right move would have cleared an obstacle hit in that window, undo the hit.
    const hit = this.lastHit.get(playerId)
    if (lagSec > 0 && hit && hit.required === action && this.now - hit.at <= lagSec && p.stumbleLeft > 0) {
      this.lastHit.delete(playerId)
      p.hitCount = Math.max(0, p.hitCount - 1)
      p.stumbleLeft = 0
      p.combo = hit.combo + 1
      if (p.combo > p.maxCombo) p.maxCombo = p.combo
      p.dodgedCount += 1
      p.dodgeScore += DODGE_SCORE
      p.speed = this.computeSpeed(p)
      p.action = action
      p.actionLeft = Math.max(0.05, ACTION_DURATION - lagSec)
      return true
    }
    // 絆倒減速中無法起跳或滑行
    if (p.stumbleLeft > 0) return false
    // 禁止同一個動作尚未結束時重複刷新（防止狂按無限浮空／滑行）
    if (p.action === action && p.actionLeft > 0) return false

    p.action = action
    p.actionLeft = Math.max(0.15, ACTION_DURATION - Math.min(lagSec, 0.4))
    return true
  }

  /** 玩家斷線：標記斷線，不再接受操作 */
  setDisconnected(playerId: string) {
    const p = this.playerMap.get(playerId)
    if (p) {
      p.disconnected = true
    }
  }

  /** 玩家重連 */
  setReconnected(playerId: string) {
    const p = this.playerMap.get(playerId)
    if (p) {
      p.disconnected = false
    }
  }

  /** 確保共享障礙序列已生成至 targetDist */
  ensureObstacles(targetDist: number) {
    while (this.generatedUntil < targetDist) {
      const dist =
        this.obstacles.length === 0
          ? FIRST_OBSTACLE_DIST
          : this.generatedUntil + this.nextGap(this.generatedUntil)

      // 決定高低障礙，避免連續超過 3 個相同類型
      let kind: ObstacleKind
      if (this.sameKindStreak >= 3 && this.lastKind) {
        kind = this.lastKind === 'low' ? 'high' : 'low'
      } else {
        kind = this.rng() < 0.5 ? 'low' : 'high'
      }

      if (kind === this.lastKind) {
        this.sameKindStreak += 1
      } else {
        this.lastKind = kind
        this.sameKindStreak = 1
      }

      const variant: ObstacleVariant =
        kind === 'low'
          ? this.rng() < 0.55
            ? 'fence'
            : 'spikes'
          : this.rng() < 0.55
            ? 'beam'
            : 'bird'

      this.obstacles.push({
        id: this.nextObstacleId++,
        dist,
        kind,
        variant,
        halfWidth: OBSTACLE_HALF_WIDTH,
      })
      this.generatedUntil = dist
    }
  }

  /** 依目前距離計算下一個障礙的間距（隨距離漸趨緊湊） */
  private nextGap(currentDist: number): number {
    const r = this.rng()
    if (currentDist < 200) {
      return 15.5 + r * 5.5 // 15.5 ~ 21.0 m
    }
    if (currentDist < 480) {
      return 13.8 + r * 4.7 // 13.8 ~ 18.5 m
    }
    return 12.6 + r * 4.0 // 12.6 ~ 16.6 m
  }

  /** 推進遊戲邏輯 dt 秒，回傳本幀產生的閃避／撞擊事件 */
  step(dt: number): ObstacleRunEvent[] {
    if (this.ended || dt <= 0) return []

    const clampedDt = Math.min(dt, 0.1)
    const remaining = this.duration - this.now
    const stepDt = Math.min(clampedDt, Math.max(0, remaining))
    this.now += stepDt

    const events: ObstacleRunEvent[] = []
    let maxDist = 0

    for (const p of this.players) {
      // 更新絆倒計時
      if (p.stumbleLeft > 0) {
        p.stumbleLeft = Math.max(0, p.stumbleLeft - stepDt)
      }

      // 更新動作計時（保留本幀動作狀態直到移動結算，避免邊界瞬間漏判）
      const activeAction = p.action
      const activeActionLeft = p.actionLeft

      // 計算速度並推進距離
      p.speed = this.computeSpeed(p)
      p.distance += p.speed * stepDt
      if (p.distance > maxDist) maxDist = p.distance

      // 確保該玩家前方的障礙物已生成
      this.ensureObstacles(p.distance + LOOKAHEAD_DIST)

      // 結算所有已進入判定區的障礙物
      while (p.nextObstacleIdx < this.obstacles.length) {
        const obs = this.obstacles[p.nextObstacleIdx]
        const enterDist = obs.dist - obs.halfWidth

        // 尚未接觸障礙前沿
        if (p.distance < enterDist) break

        const required: PlayerAction = obs.kind === 'low' ? 'jump' : 'slide'

        if (p.stumbleLeft <= 0 && activeAction === required && activeActionLeft > 0) {
          // 成功閃避！
          p.nextObstacleIdx += 1
          p.combo += 1
          if (p.combo > p.maxCombo) p.maxCombo = p.combo
          p.dodgedCount += 1

          const ratio = activeActionLeft / ACTION_DURATION
          const perfect = ratio >= PERFECT_RATIO_MIN && ratio <= PERFECT_RATIO_MAX
          if (perfect) p.perfectCount += 1

          const points = perfect ? this.perfectDodgePoints : DODGE_SCORE
          p.dodgeScore += points
          p.speed = this.computeSpeed(p)

          events.push({
            type: 'dodge',
            playerId: p.id,
            obstacleId: obs.id,
            kind: obs.kind,
            perfect,
            combo: p.combo,
            points,
          })
          continue
        }

        // 若尚未超過障礙中心點，給予半寬寬容窗口讓玩家最後一刻補按
        if (p.distance < obs.dist) {
          break
        }

        // 超過中心點仍未做出正確動作 -> 撞上障礙絆倒！
        this.lastHit.set(p.id, { at: this.now, required, combo: p.combo })
        p.nextObstacleIdx += 1
        p.combo = 0
        p.hitCount += 1
        p.stumbleLeft = STUMBLE_DURATION
        p.action = 'run'
        p.actionLeft = 0
        p.speed = this.computeSpeed(p)

        events.push({
          type: 'hit',
          playerId: p.id,
          obstacleId: obs.id,
          kind: obs.kind,
        })
      }

      // 扣減動作剩餘時間（若沒有剛絆倒）
      if (p.action !== 'run' && p.actionLeft > 0) {
        p.actionLeft = Math.max(0, p.actionLeft - stepDt)
        if (p.actionLeft <= 0) {
          p.action = 'run'
          p.actionLeft = 0
        }
      }
    }

    this.ensureObstacles(maxDist + LOOKAHEAD_DIST)

    if (this.now >= this.duration - 1e-9) {
      this.now = this.duration
      this.ended = true
    }

    return events
  }

  /** 取得目前領先玩家（若同分取名單順序前者） */
  getLeader(): RunnerState | null {
    if (this.players.length === 0) return null
    let best = this.players[0]
    let bestScore = this.getScore(best)
    for (let i = 1; i < this.players.length; i++) {
      const s = this.getScore(this.players[i])
      if (s > bestScore) {
        best = this.players[i]
        bestScore = s
      }
    }
    return best
  }

  /** 遊戲結束時回傳最終成績，未結束時回傳 null */
  getResult(): ObstacleRunResult | null {
    if (!this.ended) return null
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const p of this.players) {
      scores[p.id] = this.getScore(p)
      details[p.id] = `${Math.round(p.distance)}m · 閃避 ${p.dodgedCount} 次（完美 ${p.perfectCount}）`
    }
    return { scores, details }
  }
}
