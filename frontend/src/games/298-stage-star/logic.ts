/**
 * 298 舞台搶鏡王：純邏輯（1920×1080 俯視座標，不碰 DOM）。
 *
 * 規則（擁有者 2026-12-15 定案）：
 * - 圓形舞台；每位玩家的角色一直原地自轉，手機只能「按住前進」：按住時停止自轉、朝當下面向的方向直線走。
 * - 聚光燈一開始落在舞台上的隨機位置；第一個走進去的人搶到後，聚光燈就一直跟在他身上，
 *   持有期間每秒累積 1 分（以 0.1 秒計）。其他人只要碰撞持燈者就立即接手聚光燈，不必撞下舞台。
 * - 被撞出舞台要等復活時間，再從舞台邊緣回場。
 * - 三幕各 30 秒、中間休息；最後 30 秒（第三幕）分數最低者變魔王：體型 2 倍、
 *   撞人擊飛力 2 倍、被撞擊飛減半。直到另一位玩家的分數比現任魔王更低才換人。
 */
import type { Body } from '@/sdk/physics'

export const CX = 960
export const CY = 540
export const ACT_COUNT = 3
export const ACT_SEC = 30
export const BREAK_SEC = 3
export const TOTAL_SEC = ACT_COUNT * ACT_SEC + (ACT_COUNT - 1) * BREAK_SEC
/** 最後 30 秒＝第三幕才有魔王 */
export const BOSS_SEC = 30

/** 腳下碰撞圈（畫面上的圈就是判定範圍），2026-12-17 擁有者要求放大：34 → 56 */
export const PLAYER_R = 56
/** 自轉速度（弧度／秒）：約 2.4 秒轉一圈 */
export const SPIN_SPEED = 2.6
export const ACCEL = 1500
export const MAX_SPEED = 330
/** 放開後的滑行摩擦（越大停越快） */
export const FRICTION = 3.2
/** 每次碰撞的基本擊退速度＋衝撞速度帶來的額外擊退 */
export const BUMP_BASE = 170
export const BUMP_GAIN = 1.25
/** 同一對玩家兩次擊退之間的最短間隔 */
export const BUMP_COOLDOWN = 0.18
export const BOSS_SCALE = 2
export const BOSS_ATTACK = 2
export const BOSS_DEFENSE = 0.5
export const RESPAWN_SEC = 2
/** 回場後短暫無敵（不會被撞、也不撞人），避免一回來又被撞下去 */
export const SPAWN_GUARD_SEC = 0.8
/** 被撞後這段時間內掉下舞台，都算撞人者的功勞 */
export const CREDIT_SEC = 2.5
/** 無主聚光燈的地面搶奪半徑：62 → 110；很小的舞台會等比縮小（見 spotR） */
export const SPOT_R = 110
/** 同一對玩家兩次搶燈的最短間隔，避免撞開瞬間來回跳 */
export const STEAL_COOLDOWN = 0.4

// ── 道具（碰到就自動發動：手機只有一顆按鈕） ──
export type ItemKind = 'bomb' | 'megaphone' | 'grow' | 'shrink'
export const ITEM_KINDS: readonly ItemKind[] = ['bomb', 'megaphone', 'grow', 'shrink']
/** 四種地面道具共用拾取半徑：30 → 56 */
export const ITEM_R = 56
/** 每幕開演後第一個道具出現的秒數，之後每隔 ITEM_EVERY 秒補一個 */
export const ITEM_FIRST_SEC = 4
export const ITEM_EVERY = 6
export const ITEM_MAX = 2
/** 沒人撿的道具幾秒後消失 */
export const ITEM_LIFE = 10
/** 定時炸彈：撿到後倒數幾秒，爆炸時只有拿著的人出局 */
export const BOMB_FUSE = 10
/** 剛接到炸彈的人要過這麼久才能再傳出去，避免兩人貼著時來回亂跳 */
export const BOMB_PASS_COOLDOWN = 0.6
/** 大聲公：全場其他人先原地震動，再一路飛出舞台 */
export const QUAKE_SEC = 0.45
export const FLING_SPEED = 900
/** 不管離邊緣多遠，最多飛這麼久就要出場 */
export const FLING_MAX_SEC = 0.8
/** 按下時最多回推多久的自轉（手機訊號延遲補償） */
export const MAX_LAG_SEC = 0.6
/** 剛被撞的這段時間按前進不會瞬間全速，否則狂按就能抵消擊退 */
export const STAGGER_SEC = 0.45
export const GROW_SEC = 6
export const SHRINK_SEC = 5
export const SHRINK_SCALE = 0.5
export const SHRINK_ATTACK = 0.5

export interface StageItem {
  id: number
  kind: ItemKind
  x: number
  y: number
  bornAt: number
}

/** 擁有者 2026-12-16 試玩後要求舞台放大 1.3 倍 */
export const STAGE_SCALE = 1.3
/** 房主可調的舞台大小倍率（0.5～2，1＝2026-12-16 上線時的大小），預設 1.2 */
export const STAGE_SIZE = 1.2

export function stageRadius(n: number, size = STAGE_SIZE) {
  return (330 + Math.max(0, Math.min(8, n) - 2) * 22) * STAGE_SCALE * size
}

export const roundTenth = (v: number) => Math.round(v * 10) / 10

export type Phase = 'act' | 'break' | 'ended'

export interface StarPlayer {
  id: string
  index: number
  body: Body
  facing: number
  spinDir: 1 | -1
  holding: boolean
  onStage: boolean
  /** 掉下舞台後到回場前的倒數秒數 */
  respawnLeft: number
  guardLeft: number
  score: number
  knockouts: number
  falls: number
  lastHitBy: string | null
  lastHitAt: number
  /** 掉落演出用：掉出時的位置與速度 */
  fallX: number
  fallY: number
  fallVx: number
  fallVy: number
  /** 變大剩餘秒數 */
  growLeft: number
  /** 變小剩餘秒數 */
  shrinkLeft: number
  /** 身上炸彈的引信剩餘秒數；0 表示沒有炸彈 */
  bombLeft: number
  /** 拿到炸彈的時間（剛拿到時暫時不能傳） */
  bombAt: number
  /** 被大聲公震動的剩餘秒數，歸零後飛出去 */
  quakeLeft: number
  /** 被震飛中：固定速度往外飛，不能控制 */
  fling: { vx: number; vy: number } | null
  /** 這次開始自轉的時間（按下時只能回推到這裡） */
  spinSince: number
}

export type StarEvent =
  | { type: 'act-start'; act: number }
  | { type: 'break'; act: number }
  | { type: 'grab'; playerId: string }
  | { type: 'steal'; playerId: string; from: string }
  | { type: 'drop'; from: string; x: number; y: number }
  | { type: 'bump'; a: string; b: string; impact: number; x: number; y: number }
  | { type: 'fall'; playerId: string; by: string | null; x: number; y: number; bombed: boolean }
  | { type: 'respawn'; playerId: string }
  | { type: 'boss'; playerId: string; prev: string | null }
  | { type: 'item-spawn'; item: StageItem }
  | { type: 'item-gone'; itemId: number }
  | { type: 'item-pick'; playerId: string; kind: ItemKind; itemId: number }
  | { type: 'bomb-pass'; from: string; to: string }
  | { type: 'bomb'; playerId: string; x: number; y: number }
  | { type: 'megaphone'; playerId: string; x: number; y: number; hits: string[] }
  | { type: 'effect-end'; playerId: string; kind: 'grow' | 'shrink' }
  | { type: 'end' }

export class StageStarLogic {
  readonly players: StarPlayer[]
  readonly radius: number
  /** 這一局聚光燈的地面半徑 */
  readonly spotR: number
  /** 經過的邏輯秒數（含休息） */
  now = 0
  phase: Phase = 'act'
  act = 1
  /** 聚光燈持有者；null 表示聚光燈落在 spotX/spotY 等人搶 */
  holder: string | null = null
  spotX = CX
  spotY = CY
  boss: string | null = null
  ended = false
  private byId = new Map<string, StarPlayer>()
  /** 同一對玩家的碰撞冷卻（避免貼在一起時每格都觸發） */
  private pairHitAt = new Map<string, number>()
  /** 剛交換過聚光燈、還沒分開的玩家對 */
  private spotLocked = new Set<string>()
  private spotStealAt = new Map<string, number>()
  /** 舞台上的道具 */
  items: StageItem[] = []
  private nextItemAt = ITEM_FIRST_SEC
  private itemSeq = 0

  constructor(
    ids: string[],
    private random: () => number = Math.random,
    readonly spinSpeed = SPIN_SPEED,
    /** 房主可關掉道具 */
    readonly itemsEnabled = true,
    /** 舞台大小倍率 */
    readonly stageSize = STAGE_SIZE,
  ) {
    this.radius = stageRadius(ids.length, stageSize)
    this.spotR = Math.min(SPOT_R, this.radius * 0.4)
    this.players = ids.map((id, index) => {
      const p: StarPlayer = {
        id,
        index,
        body: { x: CX, y: CY, vx: 0, vy: 0, r: PLAYER_R },
        facing: 0,
        spinDir: index % 2 === 0 ? 1 : -1,
        holding: false,
        onStage: true,
        respawnLeft: 0,
        guardLeft: 0,
        score: 0,
        knockouts: 0,
        falls: 0,
        lastHitBy: null,
        lastHitAt: -99,
        fallX: 0,
        fallY: 0,
        fallVx: 0,
        fallVy: 0,
        growLeft: 0,
        shrinkLeft: 0,
        bombLeft: 0,
        bombAt: -99,
        quakeLeft: 0,
        fling: null,
        spinSince: 0,
      }
      this.byId.set(id, p)
      return p
    })
    this.setupAct()
  }

  getPlayer(id: string) {
    return this.byId.get(id)
  }

  /** 目前這一幕剩餘秒數（休息時為下一幕開始前的秒數） */
  phaseLeft() {
    const t = this.now
    for (let a = 1; a <= ACT_COUNT; a++) {
      const start = (a - 1) * (ACT_SEC + BREAK_SEC)
      const end = start + ACT_SEC
      if (t < end) return Math.max(0, end - t)
      if (a < ACT_COUNT && t < end + BREAK_SEC) return end + BREAK_SEC - t
    }
    return 0
  }

  timeLeft() {
    return Math.max(0, TOTAL_SEC - this.now)
  }

  isBoss(id: string) {
    return this.boss === id
  }

  /** 是否處於「大」狀態（魔王或吃了變大）：體型 2 倍、撞人 2 倍、被撞減半 */
  isBig(id: string) {
    return this.boss === id || (this.byId.get(id)?.growLeft ?? 0) > 0
  }

  isShrunk(id: string) {
    return (this.byId.get(id)?.shrinkLeft ?? 0) > 0
  }

  scale(id: string) {
    return (this.isBig(id) ? BOSS_SCALE : 1) * (this.isShrunk(id) ? SHRINK_SCALE : 1)
  }

  /**
   * 按下／放開。lagSec＝從玩家按下到主畫面收到的秒數：
   * 角色在這段時間多轉了一點，退回玩家按下那一刻看到的方向，並立刻全速起步。
   */
  setHolding(id: string, holding: boolean, lagSec = 0) {
    const p = this.byId.get(id)
    if (!p || p.holding === holding) return
    p.holding = holding
    if (!holding) {
      p.spinSince = this.now
      return
    }
    if (!p.onStage || this.phase !== 'act' || this.isFlung(p)) return
    const back = Math.min(Math.max(0, lagSec), MAX_LAG_SEC, this.now - p.spinSince)
    p.facing -= p.spinDir * this.spinSpeed * back
    if (this.now - p.lastHitAt < STAGGER_SEC) return
    if (Math.hypot(p.body.vx, p.body.vy) > MAX_SPEED) return
    p.body.vx = Math.cos(p.facing) * MAX_SPEED
    p.body.vy = Math.sin(p.facing) * MAX_SPEED
  }

  /** 正被大聲公震動或震飛（不能控制、不和人碰撞、不能撿東西） */
  isFlung(p: StarPlayer) {
    return p.quakeLeft > 0 || p.fling !== null
  }

  /** 每一幕開場：所有人回到舞台上的出生圈、聚光燈落在隨機位置 */
  private setupAct() {
    const n = this.players.length
    const ring = Math.min(this.radius - PLAYER_R - 8, Math.max(this.radius * 0.62, this.spotR + PLAYER_R + 12))
    const start = this.random() * Math.PI * 2
    this.players.forEach((p, i) => {
      const a = start + (i / n) * Math.PI * 2
      p.body.x = CX + Math.cos(a) * ring
      p.body.y = CY + Math.sin(a) * ring
      p.body.vx = 0
      p.body.vy = 0
      p.facing = this.random() * Math.PI * 2
      p.onStage = true
      p.respawnLeft = 0
      p.guardLeft = 0
      p.lastHitBy = null
      p.lastHitAt = -99
      p.growLeft = 0
      p.shrinkLeft = 0
      p.bombLeft = 0
      p.quakeLeft = 0
      p.fling = null
      p.spinSince = this.now
      p.body.r = PLAYER_R * this.scale(p.id)
    })
    this.holder = null
    this.spotLocked.clear()
    this.spotStealAt.clear()
    this.items = []
    this.nextItemAt = this.now + ITEM_FIRST_SEC
    this.placeSpotRandom(this.radius * 0.45)
  }

  private placeSpotRandom(maxR: number) {
    // 避開玩家正腳下，讓大家都得走過去搶
    const clearance = (x: number, y: number) =>
      Math.min(...this.players.filter((p) => p.onStage).map((p) => Math.hypot(p.body.x - x, p.body.y - y) - p.body.r))
    let best = { x: CX, y: CY, d: -Infinity }
    for (let k = 0; k < 24; k++) {
      const a = this.random() * Math.PI * 2
      const r = Math.sqrt(this.random()) * maxR
      const x = CX + Math.cos(a) * r
      const y = CY + Math.sin(a) * r
      const d = clearance(x, y)
      if (d > best.d) best = { x, y, d }
      if (d > this.spotR + 8) break
    }
    // 小舞台隨機點都太靠近人時，中央是離大家最遠的位置
    const mid = clearance(CX, CY)
    if (best.d <= this.spotR && mid > best.d) best = { x: CX, y: CY, d: mid }
    this.spotX = best.x
    this.spotY = best.y
  }

  /** 第三幕：分數最低者當魔王；同分時維持現任，否則取名單順序較前者 */
  private updateBoss(events: StarEvent[]) {
    if (this.act !== ACT_COUNT || this.phase !== 'act') return
    const lowest = Math.min(...this.players.map((p) => p.score))
    const cur = this.boss ? this.byId.get(this.boss) : undefined
    if (cur && roundTenth(cur.score) <= roundTenth(lowest)) return
    const next = this.players.find((p) => roundTenth(p.score) <= roundTenth(lowest))
    if (!next || next.id === this.boss) return
    const prev = this.boss
    this.boss = next.id
    this.syncSizes()
    events.push({ type: 'boss', playerId: next.id, prev })
  }

  /** 依魔王／變大／變小狀態更新碰撞半徑；變大時若超出舞台邊緣就往內收，不要一變身就掉下去 */
  private syncSizes() {
    for (const p of this.players) {
      const r = PLAYER_R * this.scale(p.id)
      const grew = r > p.body.r + 1e-6
      p.body.r = r
      if (!grew || !p.onStage) continue
      const d = Math.hypot(p.body.x - CX, p.body.y - CY)
      const maxD = this.radius - r * 0.6
      if (d > maxD && d > 1e-6) {
        p.body.x = CX + ((p.body.x - CX) / d) * maxD
        p.body.y = CY + ((p.body.y - CY) / d) * maxD
      }
    }
  }

  /**
   * 推進邏輯時間。慢機器（一格超過 0.05 秒）拆成多個小步，
   * 遊戲時間才會跟真實時間同步、不會拖過伺服器的回合時限，碰撞也不會穿透。
   */
  step(dt: number): StarEvent[] {
    const events: StarEvent[] = []
    let left = Math.min(Math.max(0, dt), 1)
    while (left > 1e-9 && !this.ended) {
      const h = Math.min(left, 0.05)
      events.push(...this.stepOnce(h))
      left -= h
    }
    return events
  }

  private stepOnce(dt: number): StarEvent[] {
    const events: StarEvent[] = []
    if (this.ended || dt <= 0) return events
    const prevNow = this.now
    this.now = Math.min(TOTAL_SEC, this.now + dt)

    // 幕與休息的切換
    const cycle = ACT_SEC + BREAK_SEC
    const actIdx = Math.min(ACT_COUNT - 1, Math.floor(this.now / cycle))
    const inBreak = this.now - actIdx * cycle >= ACT_SEC && actIdx < ACT_COUNT - 1
    if (this.now >= TOTAL_SEC) {
      this.phase = 'ended'
      this.ended = true
      this.players.forEach((p) => (p.holding = false))
      events.push({ type: 'end' })
      return events
    }
    if (this.phase === 'act' && inBreak) {
      this.phase = 'break'
      this.players.forEach((p) => {
        p.body.vx = 0
        p.body.vy = 0
      })
      events.push({ type: 'break', act: this.act })
      return events
    }
    if (this.phase === 'break' && !inBreak) {
      this.phase = 'act'
      this.act = actIdx + 1
      this.setupAct()
      events.push({ type: 'act-start', act: this.act })
      this.updateBoss(events)
      return events
    }
    if (this.phase === 'break') return events

    const actDt = this.now - prevNow
    this.updateBoss(events)
    this.tickEffects(actDt, events)
    this.movePlayers(actDt)
    this.resolveCollisions(events)
    this.updateItems(events)
    this.checkFalls(events)
    this.updateRespawns(actDt, events)
    this.updateSpotlight(actDt, events)
    return events
  }

  /** 變大／變小倒數、炸彈引信 */
  private tickEffects(dt: number, events: StarEvent[]) {
    let sizeChanged = false
    for (const p of this.players) {
      if (p.growLeft > 0) {
        p.growLeft = Math.max(0, p.growLeft - dt)
        if (p.growLeft === 0) {
          sizeChanged = true
          events.push({ type: 'effect-end', playerId: p.id, kind: 'grow' })
        }
      }
      if (p.shrinkLeft > 0) {
        p.shrinkLeft = Math.max(0, p.shrinkLeft - dt)
        if (p.shrinkLeft === 0) {
          sizeChanged = true
          events.push({ type: 'effect-end', playerId: p.id, kind: 'shrink' })
        }
      }
      if (p.bombLeft > 0) {
        p.bombLeft = Math.max(0, p.bombLeft - dt)
        if (p.bombLeft === 0) this.explodeBomb(p, events)
      }
    }
    if (sizeChanged) this.syncSizes()
  }

  /** 定時炸彈：時間到只有拿著的人出局，其他人不受影響 */
  private explodeBomb(p: StarPlayer, events: StarEvent[]) {
    if (!p.onStage) return
    events.push({ type: 'bomb', playerId: p.id, x: p.body.x, y: p.body.y })
    this.knockOut(p, null, true, events)
  }

  /** 大聲公：全場其他人（不分距離、體型、有沒有拿燈）先震動，再一路飛出舞台 */
  private blastMegaphone(p: StarPlayer, events: StarEvent[]) {
    const hits: string[] = []
    for (const q of this.players) {
      if (q === p || !q.onStage || this.isFlung(q)) continue
      const x = q.body.x - CX
      const y = q.body.y - CY
      let dx = q.body.x - p.body.x
      let dy = q.body.y - p.body.y
      const d = Math.hypot(dx, dy)
      if (d < 1e-6) {
        dx = 1
        dy = 0
      } else {
        dx /= d
        dy /= d
      }
      // 沿著遠離大聲公的方向到舞台邊緣還有多遠
      const along = x * dx + y * dy
      const toEdge = -along + Math.sqrt(Math.max(0, along * along + this.radius * this.radius - x * x - y * y))
      const speed = Math.max(FLING_SPEED, (toEdge + q.body.r) / FLING_MAX_SEC)
      q.quakeLeft = QUAKE_SEC
      q.fling = { vx: dx * speed, vy: dy * speed }
      q.body.vx = 0
      q.body.vy = 0
      q.lastHitBy = p.id
      q.lastHitAt = this.now
      hits.push(q.id)
    }
    events.push({ type: 'megaphone', playerId: p.id, x: p.body.x, y: p.body.y, hits })
  }

  /** 道具：定時出現在舞台上、過期消失、碰到就撿起並立刻發動 */
  private updateItems(events: StarEvent[]) {
    if (!this.itemsEnabled) return
    this.items = this.items.filter((it) => {
      if (this.now - it.bornAt < ITEM_LIFE) return true
      events.push({ type: 'item-gone', itemId: it.id })
      return false
    })
    if (this.now >= this.nextItemAt) {
      this.nextItemAt = this.now + ITEM_EVERY
      if (this.items.length < ITEM_MAX) this.spawnItem(events)
    }
    for (const p of this.players) {
      if (!p.onStage || this.isFlung(p)) continue
      const it = this.items.find((i) => Math.hypot(i.x - p.body.x, i.y - p.body.y) <= p.body.r + ITEM_R)
      if (!it) continue
      this.items = this.items.filter((i) => i !== it)
      events.push({ type: 'item-pick', playerId: p.id, kind: it.kind, itemId: it.id })
      this.applyItem(p, it.kind, events)
    }
  }

  private spawnItem(events: StarEvent[]) {
    // 這一幕剩下的時間不夠炸彈倒數完，就不出炸彈
    const kinds = this.phaseLeft() > BOMB_FUSE + 2 ? ITEM_KINDS : ITEM_KINDS.filter((k) => k !== 'bomb')
    const kind = kinds[Math.floor(this.random() * kinds.length) % kinds.length]
    let best = { x: CX, y: CY, d: -Infinity }
    for (let k = 0; k < 40; k++) {
      const a = this.random() * Math.PI * 2
      const r = Math.sqrt(this.random()) * this.radius * 0.72
      const x = CX + Math.cos(a) * r
      const y = CY + Math.sin(a) * r
      let d = Math.min(this.radius - Math.hypot(x - CX, y - CY), Math.hypot(x - this.spotX, y - this.spotY) - this.spotR)
      for (const p of this.players) if (p.onStage) d = Math.min(d, Math.hypot(p.body.x - x, p.body.y - y) - p.body.r)
      for (const i of this.items) d = Math.min(d, Math.hypot(i.x - x, i.y - y) - ITEM_R)
      if (d > best.d) best = { x, y, d }
      if (d > 140) break
    }
    // 不在玩家腳下或其他道具圈內生成；太擠就 1 秒後再試
    if (best.d <= ITEM_R) {
      this.nextItemAt = this.now + 1
      return
    }
    const item: StageItem = { id: ++this.itemSeq, kind, x: best.x, y: best.y, bornAt: this.now }
    this.items.push(item)
    events.push({ type: 'item-spawn', item })
  }

  /** 立刻發動撿到的道具（測試也直接呼叫） */
  applyItem(p: StarPlayer, kind: ItemKind, events: StarEvent[] = []) {
    // 身上已經有炸彈時再撿一顆，不會重新倒數
    if (kind === 'bomb') {
      if (p.bombLeft <= 0) {
        p.bombLeft = BOMB_FUSE
        p.bombAt = this.now
      }
    } else if (kind === 'megaphone') this.blastMegaphone(p, events)
    else if (kind === 'grow') {
      p.growLeft = GROW_SEC
      p.shrinkLeft = 0
    } else {
      // 變小的是撿到的人自己
      p.shrinkLeft = SHRINK_SEC
      p.growLeft = 0
    }
    this.syncSizes()
    return events
  }

  private movePlayers(dt: number) {
    for (const p of this.players) {
      if (!p.onStage) continue
      p.guardLeft = Math.max(0, p.guardLeft - dt)
      if (p.quakeLeft > 0) {
        p.quakeLeft = Math.max(0, p.quakeLeft - dt)
        continue
      }
      if (p.fling) {
        p.body.vx = p.fling.vx
        p.body.vy = p.fling.vy
        p.body.x += p.body.vx * dt
        p.body.y += p.body.vy * dt
        continue
      }
      // 走路時不轉，直線前進；放開才繼續自轉
      if (!p.holding) p.facing += p.spinDir * this.spinSpeed * dt
      if (p.facing > Math.PI) p.facing -= Math.PI * 2
      if (p.facing < -Math.PI) p.facing += Math.PI * 2
      const b = p.body
      const before = Math.hypot(b.vx, b.vy)
      if (p.holding) {
        b.vx += Math.cos(p.facing) * ACCEL * dt
        b.vy += Math.sin(p.facing) * ACCEL * dt
      }
      const f = Math.exp(-(p.holding ? FRICTION * 0.5 : FRICTION) * dt)
      b.vx *= f
      b.vy *= f
      const sp = Math.hypot(b.vx, b.vy)
      // 只限制「自己走」的速度：被撞飛時的高速照常隨摩擦衰減，按住也不會再加速
      const cap = Math.max(MAX_SPEED, before * f)
      if (sp > cap) {
        b.vx = (b.vx / sp) * cap
        b.vy = (b.vy / sp) * cap
      }
      b.x += b.vx * dt
      b.y += b.vy * dt
    }
  }

  attack(id: string) {
    return (this.isBig(id) ? BOSS_ATTACK : 1) * (this.isShrunk(id) ? SHRINK_ATTACK : 1)
  }

  defense(id: string) {
    return this.isBig(id) ? BOSS_DEFENSE : 1
  }

  /**
   * 互撞：先分開重疊，再依「誰衝向誰」給擊退。
   * 給對方的擊退＝(基本＋自己衝過去的速度×倍率)×自己的攻擊倍率×對方的防禦倍率。
   */
  private resolveCollisions(events: StarEvent[]) {
    const live = this.players.filter((p) => p.onStage && p.guardLeft <= 0 && !this.isFlung(p))
    const locked = new Set<string>()
    let stolen = false
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i]
        const b = live[j]
        const dx = b.body.x - a.body.x
        const dy = b.body.y - a.body.y
        const dist = Math.hypot(dx, dy)
        const minDist = a.body.r + b.body.r
        const key = a.index < b.index ? `${a.id}|${b.id}` : `${b.id}|${a.id}`
        // 這一對剛交換過、還貼著（含 2px 遲滯）：分開後再碰才算下一次，避免貼住時每格互換
        if (dist <= minDist + 2 && this.spotLocked.has(key)) locked.add(key)
        if (dist > minDist) continue
        const from = this.holder === a.id ? a : this.holder === b.id ? b : null
        if (from && !stolen && !this.spotLocked.has(key) && this.now - (this.spotStealAt.get(key) ?? -99) >= STEAL_COOLDOWN) {
          const to = from === a ? b : a
          stolen = true
          this.holder = to.id
          this.spotStealAt.set(key, this.now)
          locked.add(key)
          events.push({ type: 'steal', playerId: to.id, from: from.id })
        }
        if (dist >= minDist) continue
        const nx = dist > 1e-6 ? dx / dist : 1
        const ny = dist > 1e-6 ? dy / dist : 0
        // 體型大的人比較推不動
        const wa = a.body.r
        const wb = b.body.r
        const overlap = minDist - dist
        a.body.x -= nx * overlap * (wb / (wa + wb))
        a.body.y -= ny * overlap * (wb / (wa + wb))
        b.body.x += nx * overlap * (wa / (wa + wb))
        b.body.y += ny * overlap * (wa / (wa + wb))
        const ua = Math.max(0, a.body.vx * nx + a.body.vy * ny)
        const ub = Math.max(0, -(b.body.vx * nx + b.body.vy * ny))
        if (ua + ub < 25) continue
        if (this.now - (this.pairHitAt.get(key) ?? -99) < BUMP_COOLDOWN) continue
        this.pairHitAt.set(key, this.now)
        // 去掉彼此靠近的分量，再加上擊退
        const ra = a.body.vx * nx + a.body.vy * ny
        if (ra > 0) {
          a.body.vx -= ra * nx
          a.body.vy -= ra * ny
        }
        const rb = b.body.vx * nx + b.body.vy * ny
        if (rb < 0) {
          b.body.vx -= rb * nx
          b.body.vy -= rb * ny
        }
        const toB = (BUMP_BASE + ua * BUMP_GAIN) * this.attack(a.id) * this.defense(b.id)
        const toA = (BUMP_BASE + ub * BUMP_GAIN) * this.attack(b.id) * this.defense(a.id)
        b.body.vx += nx * toB
        b.body.vy += ny * toB
        a.body.vx -= nx * toA
        a.body.vy -= ny * toA
        if (ua >= ub * 0.6) {
          b.lastHitBy = a.id
          b.lastHitAt = this.now
        }
        if (ub >= ua * 0.6) {
          a.lastHitBy = b.id
          a.lastHitAt = this.now
        }
        this.passBomb(a, b, events)
        events.push({
          type: 'bump',
          a: a.id,
          b: b.id,
          impact: ua + ub,
          x: (a.body.x + b.body.x) / 2,
          y: (a.body.y + b.body.y) / 2,
        })
      }
    }
    this.spotLocked = locked
  }

  /** 撞到別人就把炸彈傳過去，倒數接著算；兩人都有炸彈時各拿各的 */
  private passBomb(a: StarPlayer, b: StarPlayer, events: StarEvent[]) {
    if ((a.bombLeft > 0) === (b.bombLeft > 0)) return
    const [from, to] = a.bombLeft > 0 ? [a, b] : [b, a]
    if (this.now - from.bombAt < BOMB_PASS_COOLDOWN) return
    to.bombLeft = from.bombLeft
    to.bombAt = this.now
    from.bombLeft = 0
    events.push({ type: 'bomb-pass', from: from.id, to: to.id })
  }

  private checkFalls(events: StarEvent[]) {
    for (const p of this.players) {
      if (!p.onStage) continue
      // 身體中心越過舞台邊緣就掉下去
      if (Math.hypot(p.body.x - CX, p.body.y - CY) <= this.radius) continue
      const credited = p.lastHitBy && this.now - p.lastHitAt <= CREDIT_SEC ? p.lastHitBy : null
      this.knockOut(p, credited && this.byId.get(credited)?.onStage ? credited : null, false, events)
    }
  }

  /** 出局（被撞下舞台、自己走下去、炸彈爆炸）：等復活；持燈者出局時交出聚光燈 */
  private knockOut(p: StarPlayer, by: string | null, bombed: boolean, events: StarEvent[]) {
    p.onStage = false
    // 不清掉 holding：玩家還按著的話，回場就直接往中央走，不用放開重按
    p.respawnLeft = RESPAWN_SEC
    p.bombLeft = 0
    p.quakeLeft = 0
    p.fling = null
    p.falls++
    p.fallX = p.body.x
    p.fallY = p.body.y
    p.fallVx = p.body.vx
    p.fallVy = p.body.vy
    p.body.vx = 0
    p.body.vy = 0
    if (by) this.byId.get(by)!.knockouts++
    events.push({ type: 'fall', playerId: p.id, by, x: p.fallX, y: p.fallY, bombed })
    if (this.holder !== p.id) return
    if (by) {
      this.holder = by
      events.push({ type: 'steal', playerId: by, from: p.id })
    } else {
      // 沒有人撞他：聚光燈留在舞台上，落在隨機位置讓大家搶
      this.holder = null
      this.placeSpotRandom(this.radius * 0.6)
      events.push({ type: 'drop', from: p.id, x: this.spotX, y: this.spotY })
    }
  }

  private updateRespawns(dt: number, events: StarEvent[]) {
    for (const p of this.players) {
      if (p.onStage) continue
      p.respawnLeft -= dt
      if (p.respawnLeft > 0) continue
      // 從掉下去那一側的舞台邊緣回場，面向中央
      const a = Math.atan2(p.fallY - CY, p.fallX - CX)
      const r = this.radius - p.body.r - 12
      p.body.x = CX + Math.cos(a) * r
      p.body.y = CY + Math.sin(a) * r
      p.body.vx = 0
      p.body.vy = 0
      p.facing = a + Math.PI
      p.onStage = true
      p.respawnLeft = 0
      p.guardLeft = SPAWN_GUARD_SEC
      p.spinSince = this.now
      p.lastHitBy = null
      events.push({ type: 'respawn', playerId: p.id })
    }
  }

  private updateSpotlight(dt: number, events: StarEvent[]) {
    if (this.holder === null) {
      let best: StarPlayer | null = null
      let bestD = Infinity
      for (const p of this.players) {
        if (!p.onStage || this.isFlung(p)) continue
        const d = Math.hypot(p.body.x - this.spotX, p.body.y - this.spotY)
        if (d <= this.spotR + p.body.r && d < bestD) {
          best = p
          bestD = d
        }
      }
      if (best) {
        this.holder = best.id
        events.push({ type: 'grab', playerId: best.id })
      }
      return
    }
    const h = this.byId.get(this.holder)
    if (!h || !h.onStage) return
    h.score += dt
    this.spotX = h.body.x
    this.spotY = h.body.y
  }

  /** 玩家斷線：停止前進（聚光燈仍留在他身上，等人來撞） */
  disconnect(id: string) {
    this.setHolding(id, false)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const p of this.players) out[p.id] = roundTenth(p.score)
    return out
  }

  getResult() {
    const details: Record<string, string> = {}
    for (const p of this.players) details[p.id] = `${roundTenth(p.score).toFixed(1)} 秒`
    return { scores: this.scores(), details }
  }
}
