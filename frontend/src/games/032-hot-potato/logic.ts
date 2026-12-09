/**
 * 032 燙手山芋：純規則，不碰畫面。所有時間都是「遊戲時間毫秒」（主畫面把輸入時間換算過來，抵消延遲）。
 * - 玩家圍成一圈（名單順序），炸彈固定順時針傳給下一位還活著的人（優先傳給連線中的人）。
 * - 拿著炸彈的人按一下就傳出去；持有不到 MIN_HOLD_MS 的連點不算。
 * - 每輪引信 FUSE_MIN_MS～FUSE_MAX_MS 隨機。爆炸時拿著的人出局，休息 BREAK_MS 後下一輪由隨機一人開始。
 * - 判定爆炸前有 GRACE_MS 寬限：輸入時間早於引爆時刻、但晚一點才抵達的傳球仍然算。
 * - 剩一人就結束；時間到時若炸彈在某人手上，也會直接爆炸。
 * - 原始分數：出局者 = 撐過的輪數（出局越晚越高）；存活者 = 爆炸總次數 + 1（一定最高）。
 * - 拿著炸彈的人斷線超過 DISCONNECT_PASS_MS 會自動傳出，避免卡住。
 */
export const MIN_HOLD_MS = 300
export const FUSE_MIN_MS = 8000
export const FUSE_MAX_MS = 15000
export const GRACE_MS = 150
export const BREAK_MS = 2000
export const DISCONNECT_PASS_MS = 1000

export type PotatoEvent =
  | { type: 'round'; round: number; holder: string }
  | { type: 'pass'; from: string; to: string }
  | { type: 'explode'; victim: string; round: number; timeUp: boolean }
  | { type: 'over' }

export class HotPotatoLogic {
  readonly order: string[]
  alive = new Set<string>()
  connected = new Set<string>()
  holder: string | null = null
  receivedAt = 0
  fuseAt = 0
  round = 0
  explosions = 0
  phase: 'waiting' | 'playing' | 'between' | 'over' = 'waiting'
  nextRoundAt = 0
  eliminatedRound = new Map<string, number>()

  constructor(
    ids: string[],
    readonly durationMs: number,
    private random: () => number = Math.random,
    readonly fuseFactor = 1,
  ) {
    this.order = ids.slice()
    ids.forEach((id) => {
      this.alive.add(id)
      this.connected.add(id)
    })
  }

  /** 開始第一輪 */
  begin(nowMs: number): PotatoEvent[] {
    if (this.phase !== 'waiting') return []
    if (this.alive.size < 2) {
      this.phase = 'over'
      return [{ type: 'over' }]
    }
    return [this.startRound(nowMs)]
  }

  private startRound(nowMs: number): PotatoEvent {
    const alive = this.order.filter((id) => this.alive.has(id))
    const online = alive.filter((id) => this.connected.has(id))
    const pool = online.length ? online : alive
    this.round++
    this.holder = pool[Math.floor(this.random() * pool.length)]
    this.receivedAt = nowMs
    this.fuseAt = nowMs + (FUSE_MIN_MS + this.random() * (FUSE_MAX_MS - FUSE_MIN_MS)) * this.fuseFactor
    this.phase = 'playing'
    return { type: 'round', round: this.round, holder: this.holder }
  }

  /** 順時針下一位活著的人（優先連線中）；沒有別人回傳 null */
  nextHolder(from: string): string | null {
    const i = this.order.indexOf(from)
    const n = this.order.length
    let fallback: string | null = null
    for (let k = 1; k < n; k++) {
      const id = this.order[(i + k) % n]
      if (!this.alive.has(id)) continue
      if (this.connected.has(id)) return id
      fallback ??= id
    }
    return fallback
  }

  /** 玩家按下（atMs：輸入發生的遊戲時間）。回傳傳球事件或 null（不算） */
  press(id: string, atMs: number): PotatoEvent | null {
    if (this.phase !== 'playing' || id !== this.holder) return null
    if (atMs - this.receivedAt < MIN_HOLD_MS) return null
    if (atMs >= this.fuseAt) return null
    return this.passTo(id, atMs)
  }

  private passTo(from: string, atMs: number): PotatoEvent | null {
    const to = this.nextHolder(from)
    if (!to) return null
    this.holder = to
    this.receivedAt = Math.max(atMs, this.receivedAt)
    return { type: 'pass', from, to }
  }

  /** 每格呼叫：處理爆炸、下一輪、時間到、斷線自動傳球 */
  tick(nowMs: number): PotatoEvent[] {
    const out: PotatoEvent[] = []
    if (this.phase === 'over' || this.phase === 'waiting') return out
    if (nowMs >= this.durationMs) {
      if (this.phase === 'playing' && this.holder) out.push(this.explode(true))
      this.phase = 'over'
      this.holder = null
      out.push({ type: 'over' })
      return out
    }
    if (this.phase === 'playing' && this.holder) {
      if (nowMs >= this.fuseAt + GRACE_MS) {
        out.push(this.explode(false))
        if (this.alive.size <= 1) {
          this.phase = 'over'
          out.push({ type: 'over' })
        } else {
          this.phase = 'between'
          this.nextRoundAt = nowMs + BREAK_MS
        }
        return out
      }
      if (!this.connected.has(this.holder) && nowMs - this.receivedAt >= DISCONNECT_PASS_MS && nowMs < this.fuseAt) {
        const e = this.passTo(this.holder, nowMs)
        if (e) out.push(e)
      }
    } else if (this.phase === 'between' && nowMs >= this.nextRoundAt) {
      out.push(this.startRound(nowMs))
    }
    return out
  }

  private explode(timeUp: boolean): PotatoEvent {
    const victim = this.holder!
    const round = this.round
    this.eliminatedRound.set(victim, round)
    this.alive.delete(victim)
    this.explosions++
    this.holder = null
    return { type: 'explode', victim, round, timeUp }
  }

  setConnected(id: string, on: boolean) {
    if (!this.order.includes(id)) return
    if (on) this.connected.add(id)
    else this.connected.delete(id)
  }

  /** 引信剩餘毫秒（畫面用；不在比賽中回傳 0） */
  fuseLeft(nowMs: number) {
    if (this.phase !== 'playing') return 0
    return Math.max(0, this.fuseAt - nowMs)
  }

  isOver() {
    return this.phase === 'over'
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.order.forEach((id) => {
      const r = this.eliminatedRound.get(id)
      out[id] = r === undefined ? this.explosions + 1 : r - 1
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.order.forEach((id) => {
      const r = this.eliminatedRound.get(id)
      out[id] = r === undefined ? '🏆 存活' : `第 ${r} 輪出局`
    })
    return out
  }
}
