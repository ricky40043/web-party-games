import { shuffle } from '@/sdk/random'
import { resolveTrack3D, type Track3DDefinition } from './tracks'

export type KartItemType = 'water_fly' | 'water_bomb' | 'banana' | 'nitro' | 'shield' | 'magnet'

export interface ItemBox3D {
  id: number
  x: number
  y: number
  z: number
  respawnTimer: number
}

export interface Hazard3D {
  id: number
  type: 'banana' | 'water_bomb'
  ownerId: string
  x: number
  y: number
  z: number
  fuse: number
  life: number
  radius: number
}

export interface Projectile3D {
  id: number
  type: 'water_fly'
  ownerId: string
  targetId: string
  x: number
  y: number
  z: number
  speed: number
  life: number
}

export interface KartPlayer3D {
  id: string
  isBot: boolean
  slot: number
  x: number
  y: number
  z: number
  /** 車頭方向角（Three.js Y 軸旋轉：前進方向為 (sin(heading), 0, cos(heading))） */
  heading: number
  /** 車身坡度俯仰角（上坡抬頭、下坡俯衝） */
  pitch: number
  /** 視覺甩尾側滑角 */
  driftSlip: number
  speed: number
  vx: number
  vz: number
  /** -1 (左轉) .. +1 (右轉) */
  steer: number
  driftHeld: boolean
  drifting: boolean
  driftActiveSec: number
  driftDir: number // -1 或 +1
  nitroGauge: number // 0..100
  nitroStock: number // 0..2 顆已集滿的氮氣
  boostTimer: number
  miniBoostTimer: number
  shieldTimer: number
  bubbleTimer: number
  spinTimer: number
  magnetTimer: number
  magnetTargetId: string | null
  item: KartItemType | null
  lap: number
  sampleIndex: number
  progress: number
  finished: boolean
  finishTime: number | null
  hitsDealt: number
  itemsUsed: number
  botLaneOffset: number
  botItemDelay: number
}

export interface KartRenderSnapshot {
  trackId: number
  now: number
  duration: number
  lapCount: number
  itemsEnabled: boolean
  over: boolean
  finishCountdown: number | null
  karts: {
    id: string
    x: number
    y: number
    z: number
    h: number
    pitch: number
    slip: number
    spd: number
    drift: boolean
    boost: boolean
    boostLv: 0 | 1 | 2
    shield: boolean
    bubble: boolean
    spin: boolean
    rank: number
    lap: number
    item: KartItemType | null
    gauge: number
    stock: number
    fin: boolean
  }[]
  boxes: { id: number; x: number; y: number; z: number; active: boolean }[]
  hazards: { id: number; type: 'banana' | 'water_bomb'; x: number; y: number; z: number; fuse: number; r: number }[]
  projectiles: { id: number; x: number; y: number; z: number }[]
}

export interface BubbleKart3DOptions {
  track?: number
  lapCount?: number
  itemsEnabled?: boolean
}

export type BubbleKart3DEvent =
  | { type: 'pickup'; playerId: string; item: KartItemType; x: number; y: number; z: number }
  | { type: 'useItem'; playerId: string; item: KartItemType; x: number; y: number; z: number }
  | { type: 'nitro'; playerId: string; x: number; y: number; z: number }
  | { type: 'miniBoost'; playerId: string; x: number; y: number; z: number }
  | { type: 'boostPad'; playerId: string; x: number; y: number; z: number }
  | { type: 'bubbleHit'; targetId: string; attackerId: string | null; x: number; y: number; z: number }
  | { type: 'spinHit'; targetId: string; attackerId: string | null; x: number; y: number; z: number }
  | { type: 'shieldBlock'; playerId: string; x: number; y: number; z: number }
  | { type: 'waterSplash'; x: number; y: number; z: number; radius: number }
  | { type: 'lap'; playerId: string; lap: number }
  | { type: 'finish'; playerId: string; rank: number; time: number }

export const BASE_SPEED = 66 // m/s (~225 km/h 巡航)
export const MINI_BOOST_SPEED = 84 // m/s (~285 km/h 小噴)
export const NITRO_SPEED = 104 // m/s (~355 km/h 超級氮氣)
export const ACCEL = 58
export const DRIFT_CHARGE_PER_SEC = 58
export const MINI_BOOST_MIN_DRIFT = 0.32
export const MINI_BOOST_DURATION = 0.68
export const NITRO_DURATION = 2.6
export const BOOST_PAD_DURATION = 1.0
export const SHIELD_DURATION = 3.8
export const BUBBLE_DURATION = 1.75
export const SPIN_DURATION = 1.15
export const MAGNET_DURATION = 2.2
export const ITEM_BOX_RESPAWN = 4.5
export const FINISH_COUNTDOWN = 12.0
export const MAX_NITRO_STOCK = 2

export const BOT_PROFILES = [
  { id: 'bot-1', name: '藍寶 AI', hex: '#38bdf8', emoji: '🏎️' },
  { id: 'bot-2', name: '痞子妹 AI', hex: '#f472b6', emoji: '🎀' },
  { id: 'bot-3', name: '睏寶 AI', hex: '#facc15', emoji: '😴' },
] as const

function normalizeAngle(a: number): number {
  let r = a
  while (r > Math.PI) r -= Math.PI * 2
  while (r < -Math.PI) r += Math.PI * 2
  return r
}

export class BubbleKart3DLogic {
  readonly track: Track3DDefinition
  readonly lapCount: number
  readonly itemsEnabled: boolean
  readonly duration: number
  readonly humanIds: string[]
  readonly players: KartPlayer3D[] = []

  itemBoxes: ItemBox3D[] = []
  hazards: Hazard3D[] = []
  projectiles: Projectile3D[] = []

  over = false
  firstFinishAt: number | null = null
  private finishOrder: string[] = []
  private nextId = 1
  private now = 0

  constructor(
    playerIds: string[],
    duration: number,
    private random: () => number,
    opts: BubbleKart3DOptions = {},
  ) {
    this.humanIds = [...playerIds]
    this.duration = Math.max(45, duration)
    this.track = resolveTrack3D(opts.track ?? 0, random)
    this.lapCount = Math.max(1, Math.min(5, opts.lapCount ?? 2))
    this.itemsEnabled = opts.itemsEnabled ?? true

    const participants: { id: string; isBot: boolean }[] = playerIds.map((id) => ({ id, isBot: false }))
    if (playerIds.length === 1) {
      for (const b of BOT_PROFILES) {
        participants.push({ id: b.id, isBot: true })
      }
    }

    const samples = this.track.samples
    const n = samples.length

    const racers = participants.slice(0, 8)
    // 前後排會影響名次，起跑格用本局亂數抽籤，不照名單順序
    const grid = shuffle(racers.map((_, i) => i), random)

    racers.forEach((entry, idx) => {
      const slot = grid[idx]!
      const row = Math.floor(slot / 2)
      const col = slot % 2 === 0 ? -1 : 1
      const backStep = (n - ((row * 2 + 2) % n)) % n
      const sp = samples[backStep]!
      const lateral = col * 4.5
      const heading = Math.atan2(sp.tx, sp.tz)

      this.players.push({
        id: entry.id,
        isBot: entry.isBot,
        slot,
        x: sp.x + sp.rx * lateral,
        y: sp.y,
        z: sp.z + sp.rz * lateral,
        heading,
        pitch: sp.pitch,
        driftSlip: 0,
        speed: 0,
        vx: 0,
        vz: 0,
        steer: 0,
        driftHeld: false,
        drifting: false,
        driftActiveSec: 0,
        driftDir: 0,
        nitroGauge: 0,
        nitroStock: 0,
        boostTimer: 0,
        miniBoostTimer: 0,
        shieldTimer: 0,
        bubbleTimer: 0,
        spinTimer: 0,
        magnetTimer: 0,
        magnetTargetId: null,
        item: null,
        lap: 0,
        sampleIndex: 0,
        progress: -row * 2 - slot * 0.1,
        finished: false,
        finishTime: null,
        hitsDealt: 0,
        itemsUsed: 0,
        botLaneOffset: ((idx % 3) - 1) * 4.5,
        botItemDelay: 1.5 + idx * 0.4,
      })
    })

    this.initItemBoxes()
  }

  private initItemBoxes() {
    this.itemBoxes = []
    if (!this.itemsEnabled) return
    const samples = this.track.samples
    for (const idx of this.track.itemBoxIndices) {
      const s = samples[idx]!
      // 每組橫向 4 顆發光 3D 道具箱
      for (const off of [-7.5, -2.5, 2.5, 7.5]) {
        this.itemBoxes.push({
          id: this.nextId++,
          x: s.x + s.rx * off,
          y: s.y + 1.4,
          z: s.z + s.rz * off,
          respawnTimer: 0,
        })
      }
    }
  }

  getPlayer(id: string): KartPlayer3D | undefined {
    return this.players.find((p) => p.id === id)
  }

  setSteer(playerId: string, steer: number) {
    const p = this.getPlayer(playerId)
    if (!p || p.isBot) return
    p.steer = Math.max(-1, Math.min(1, steer))
  }

  setDrift(playerId: string, held: boolean): BubbleKart3DEvent[] {
    const p = this.getPlayer(playerId)
    if (!p || p.isBot) return []
    const wasHeld = p.driftHeld
    p.driftHeld = held
    // 放開甩尾鍵且已有效甩尾超過門檻 → 觸發經典「小噴（Mini-Boost）」！
    if (wasHeld && !held && p.driftActiveSec >= MINI_BOOST_MIN_DRIFT && !p.finished && p.bubbleTimer <= 0 && p.spinTimer <= 0) {
      p.driftActiveSec = 0
      p.drifting = false
      p.miniBoostTimer = MINI_BOOST_DURATION
      return [{ type: 'miniBoost', playerId: p.id, x: p.x, y: p.y, z: p.z }]
    }
    if (!held) {
      p.driftActiveSec = 0
      p.drifting = false
    }
    return []
  }

  onDisconnect(playerId: string) {
    const p = this.getPlayer(playerId)
    if (!p) return
    p.steer = 0
    p.driftHeld = false
    p.drifting = false
  }

  /** 使用氮氣存格 */
  triggerNitro(playerId: string): BubbleKart3DEvent[] {
    const p = this.getPlayer(playerId)
    if (!p || p.finished || p.bubbleTimer > 0 || p.spinTimer > 0) return []
    if (p.nitroStock <= 0) return []
    p.nitroStock--
    p.boostTimer = Math.max(p.boostTimer, NITRO_DURATION)
    return [{ type: 'nitro', playerId: p.id, x: p.x, y: p.y, z: p.z }]
  }

  /** 使用道具；若沒有道具且有氮氣存格，則代為發動氮氣 */
  triggerItem(playerId: string): BubbleKart3DEvent[] {
    const p = this.getPlayer(playerId)
    if (!p || p.finished || p.bubbleTimer > 0 || p.spinTimer > 0) return []
    if (!p.item) return this.triggerNitro(playerId)

    const item = p.item
    p.item = null
    p.itemsUsed++
    const events: BubbleKart3DEvent[] = [{ type: 'useItem', playerId: p.id, item, x: p.x, y: p.y, z: p.z }]

    const fwdX = Math.sin(p.heading)
    const fwdZ = Math.cos(p.heading)

    if (item === 'nitro') {
      p.boostTimer = Math.max(p.boostTimer, NITRO_DURATION)
      events.push({ type: 'nitro', playerId: p.id, x: p.x, y: p.y, z: p.z })
    } else if (item === 'shield') {
      p.shieldTimer = SHIELD_DURATION
    } else if (item === 'banana') {
      this.hazards.push({
        id: this.nextId++,
        type: 'banana',
        ownerId: p.id,
        x: p.x - fwdX * 4.5,
        y: p.y + 0.5,
        z: p.z - fwdZ * 4.5,
        fuse: 0,
        life: 18,
        radius: 2.8,
      })
    } else if (item === 'water_bomb') {
      const tx = p.x + fwdX * 36
      const tz = p.z + fwdZ * 36
      const near = this.findNearestSample(tx, tz, p.sampleIndex)
      const sp = this.track.samples[near.index]!
      this.hazards.push({
        id: this.nextId++,
        type: 'water_bomb',
        ownerId: p.id,
        x: tx,
        y: sp.y,
        z: tz,
        fuse: 0.8,
        life: 1.5,
        radius: 13,
      })
    } else if (item === 'water_fly') {
      const target = this.findAheadTarget(p.id)
      if (target) {
        this.projectiles.push({
          id: this.nextId++,
          type: 'water_fly',
          ownerId: p.id,
          targetId: target.id,
          x: p.x,
          y: p.y + 2.5,
          z: p.z,
          speed: 118,
          life: 5.5,
        })
      } else {
        p.miniBoostTimer = Math.max(p.miniBoostTimer, 1.0)
        events.push({ type: 'miniBoost', playerId: p.id, x: p.x, y: p.y, z: p.z })
      }
    } else if (item === 'magnet') {
      const target = this.findAheadTarget(p.id)
      p.magnetTimer = MAGNET_DURATION
      p.magnetTargetId = target ? target.id : null
      p.miniBoostTimer = Math.max(p.miniBoostTimer, 1.2)
    }

    return events
  }

  private findAheadTarget(playerId: string): KartPlayer3D | null {
    const ranked = this.getRankedPlayers()
    const myRank = ranked.findIndex((p) => p.id === playerId)
    if (myRank <= 0) return null
    for (let i = myRank - 1; i >= 0; i--) {
      if (!ranked[i]!.finished) return ranked[i]!
    }
    return null
  }

  private rollItemFor(player: KartPlayer3D): KartItemType {
    const ranked = this.getRankedPlayers()
    const rank = Math.max(0, ranked.findIndex((p) => p.id === player.id))
    const ratio = ranked.length <= 1 ? 0.5 : rank / (ranked.length - 1)
    const r = this.random()

    if (ratio <= 0.25) {
      if (r < 0.34) return 'banana'
      if (r < 0.64) return 'shield'
      if (r < 0.86) return 'water_bomb'
      return 'nitro'
    }
    if (ratio >= 0.7) {
      if (r < 0.34) return 'nitro'
      if (r < 0.62) return 'water_fly'
      if (r < 0.82) return 'magnet'
      if (r < 0.92) return 'water_bomb'
      return 'shield'
    }
    if (r < 0.2) return 'water_fly'
    if (r < 0.38) return 'water_bomb'
    if (r < 0.56) return 'nitro'
    if (r < 0.72) return 'banana'
    if (r < 0.86) return 'shield'
    return 'magnet'
  }

  step(dt: number, now: number): BubbleKart3DEvent[] {
    if (this.over) return []
    this.now = now
    const events: BubbleKart3DEvent[] = []

    for (const box of this.itemBoxes) {
      if (box.respawnTimer > 0) box.respawnTimer = Math.max(0, box.respawnTimer - dt)
    }

    for (const p of this.players) {
      if (p.isBot && !p.finished) {
        events.push(...this.updateBot(p, dt))
      }
    }

    for (const p of this.players) {
      this.updateKart(p, dt, now, events)
    }

    this.resolveKartCollisions()
    this.updateHazards(dt, events)
    this.updateProjectiles(dt, events)

    if (this.players.every((p) => p.finished)) {
      this.over = true
    } else if (this.firstFinishAt !== null && now - this.firstFinishAt >= FINISH_COUNTDOWN) {
      this.over = true
    } else if (now >= this.duration) {
      this.over = true
    }

    return events
  }

  private updateBot(bot: KartPlayer3D, dt: number): BubbleKart3DEvent[] {
    const samples = this.track.samples
    const n = samples.length
    const look = samples[(bot.sampleIndex + 5) % n]!
    const tx = look.x + look.rx * bot.botLaneOffset
    const tz = look.z + look.rz * bot.botLaneOffset
    const desiredHeading = Math.atan2(tx - bot.x, tz - bot.z)
    const diff = normalizeAngle(desiredHeading - bot.heading)
    // 注意：Three.js 中左轉為 +heading，右轉為 -heading，所以 steer = -diff
    bot.steer = Math.max(-1, Math.min(1, -diff * 1.9))

    const events: BubbleKart3DEvent[] = []
    const shouldDrift = Math.abs(diff) > 0.42 && bot.speed > 36
    if (shouldDrift && !bot.driftHeld) {
      bot.driftHeld = true
    } else if (!shouldDrift && bot.driftHeld) {
      bot.driftHeld = false
      if (bot.driftActiveSec >= MINI_BOOST_MIN_DRIFT) {
        bot.miniBoostTimer = MINI_BOOST_DURATION
        events.push({ type: 'miniBoost', playerId: bot.id, x: bot.x, y: bot.y, z: bot.z })
      }
      bot.driftActiveSec = 0
      bot.drifting = false
    }

    if (bot.item || bot.nitroStock > 0) {
      bot.botItemDelay -= dt
      if (bot.botItemDelay <= 0) {
        bot.botItemDelay = 1.4 + this.random() * 1.6
        if (bot.item) events.push(...this.triggerItem(bot.id))
        else if (bot.nitroStock > 0) events.push(...this.triggerNitro(bot.id))
      }
    }
    return events
  }

  private updateKart(p: KartPlayer3D, dt: number, now: number, events: BubbleKart3DEvent[]) {
    if (p.boostTimer > 0) p.boostTimer = Math.max(0, p.boostTimer - dt)
    if (p.miniBoostTimer > 0) p.miniBoostTimer = Math.max(0, p.miniBoostTimer - dt)
    if (p.shieldTimer > 0) p.shieldTimer = Math.max(0, p.shieldTimer - dt)
    if (p.magnetTimer > 0) {
      p.magnetTimer = Math.max(0, p.magnetTimer - dt)
      if (p.magnetTimer === 0) p.magnetTargetId = null
    }

    // 被水泡困住
    if (p.bubbleTimer > 0) {
      p.bubbleTimer = Math.max(0, p.bubbleTimer - dt)
      p.speed *= Math.pow(0.08, dt)
      p.drifting = false
      p.driftSlip *= Math.pow(0.05, dt)
      return
    }

    // 踩到香蕉皮打轉
    if (p.spinTimer > 0) {
      p.spinTimer = Math.max(0, p.spinTimer - dt)
      p.heading = normalizeAngle(p.heading + dt * 11)
      p.speed *= Math.pow(0.18, dt)
      p.drifting = false
      p.driftSlip = 0
      return
    }

    // 衝線後緩速滑行
    if (p.finished) {
      p.speed *= Math.pow(0.25, dt)
      p.x += Math.sin(p.heading) * p.speed * dt
      p.z += Math.cos(p.heading) * p.speed * dt
      p.drifting = false
      p.driftSlip *= Math.pow(0.05, dt)
      return
    }

    // 甩尾狀態與集氣判定
    const steerMag = Math.abs(p.steer)
    if (p.driftHeld && p.speed > 26 && (steerMag > 0.12 || p.drifting)) {
      if (!p.drifting && steerMag > 0.12) {
        p.drifting = true
        p.driftDir = p.steer > 0 ? 1 : -1
      }
      if (p.drifting) {
        p.driftActiveSec += dt
        p.nitroGauge += DRIFT_CHARGE_PER_SEC * dt
        if (p.nitroGauge >= 100) {
          if (p.nitroStock < MAX_NITRO_STOCK) {
            p.nitroGauge -= 100
            p.nitroStock++
          } else {
            p.nitroGauge = 100
          }
        }
      }
    } else if (!p.driftHeld) {
      p.drifting = false
    }

    // 轉向：在 Three.js 座標中，向右轉減少 heading，向左轉增加 heading
    const turnRate = p.drifting ? 2.55 : 1.75
    const steerInput = p.drifting ? p.steer * 0.7 + p.driftDir * 0.45 : p.steer
    p.heading = normalizeAngle(p.heading - steerInput * turnRate * dt)

    // 視覺側滑角（甩尾時車身向彎心橫擺，跑跑感十足）
    const targetSlip = p.drifting ? -p.driftDir * 0.42 : 0
    p.driftSlip += (targetSlip - p.driftSlip) * Math.min(1, dt * 10)

    // 目標速度計算（含下坡重力俯衝加速感）
    let targetSpeed = BASE_SPEED
    if (p.boostTimer > 0) targetSpeed = NITRO_SPEED
    else if (p.miniBoostTimer > 0) targetSpeed = MINI_BOOST_SPEED
    if (p.drifting && p.boostTimer <= 0) targetSpeed *= 0.91
    // 下坡俯衝額外加速、上坡略微吃力，強化真實地形高低手感
    targetSpeed += Math.max(-6, Math.min(14, -Math.sin(p.pitch) * 32))

    // 磁鐵引力加速
    if (p.magnetTimer > 0 && p.magnetTargetId) {
      const target = this.getPlayer(p.magnetTargetId)
      if (target && !target.finished) {
        const md = Math.hypot(target.x - p.x, target.z - p.z)
        if (md > 8 && md < 160) {
          targetSpeed = Math.max(targetSpeed, NITRO_SPEED * 0.94)
          const pullH = Math.atan2(target.x - p.x, target.z - p.z)
          p.heading = normalizeAngle(p.heading + normalizeAngle(pullH - p.heading) * Math.min(1, dt * 2.4))
        }
      }
    }

    if (p.speed < targetSpeed) {
      p.speed = Math.min(targetSpeed, p.speed + ACCEL * dt)
    } else {
      p.speed = Math.max(targetSpeed, p.speed - ACCEL * 0.7 * dt)
    }

    // 速度向量混合（甩尾時抓地力較低產生真實滑移慣性）
    const desiredVx = Math.sin(p.heading) * p.speed
    const desiredVz = Math.cos(p.heading) * p.speed
    const grip = p.drifting ? 0.12 : 0.34
    const blend = 1 - Math.pow(1 - grip, dt * 60)
    p.vx += (desiredVx - p.vx) * blend
    p.vz += (desiredVz - p.vz) * blend

    p.x += p.vx * dt
    p.z += p.vz * dt

    // 貼合 3D 賽道高度、真實坡度俯仰角 pitch & 兩側護欄滑牆防掉出
    const near = this.findNearestSample(p.x, p.z, p.sampleIndex)
    const sp = this.track.samples[near.index]!
    p.y += (sp.y - p.y) * Math.min(1, dt * 16)
    p.pitch += (sp.pitch - p.pitch) * Math.min(1, dt * 10)

    const relX = p.x - sp.x
    const relZ = p.z - sp.z
    const lateral = relX * sp.rx + relZ * sp.rz
    const maxLat = this.track.roadHalfWidth - 1.5
    if (Math.abs(lateral) > maxLat) {
      const clamped = Math.sign(lateral) * maxLat
      const push = clamped - lateral
      p.x += sp.rx * push
      p.z += sp.rz * push
      p.speed *= 0.93
      // 撞護欄微調車頭回切線方向避免卡牆
      const trackHeading = Math.atan2(sp.tx, sp.tz)
      p.heading = normalizeAngle(p.heading + normalizeAngle(trackHeading - p.heading) * 0.22)
    }

    // 更新檢查點與圈數（單向前進防抄近路）
    const n = this.track.samples.length
    const prevIdx = p.sampleIndex
    const delta = (near.index - prevIdx + n) % n
    if (delta > 0 && delta <= Math.floor(n * 0.2)) {
      if (prevIdx > n * 0.75 && near.index < n * 0.25) {
        p.lap++
        if (p.lap >= this.lapCount) {
          p.finished = true
          p.finishTime = now
          this.finishOrder.push(p.id)
          if (this.firstFinishAt === null) this.firstFinishAt = now
          events.push({ type: 'finish', playerId: p.id, rank: this.finishOrder.length, time: now })
        } else {
          events.push({ type: 'lap', playerId: p.id, lap: p.lap + 1 })
        }
      }
      p.sampleIndex = near.index
    }
    p.progress = p.lap * n + p.sampleIndex + (p.finished ? 10000 - (p.finishTime ?? now) : 0)

    // 加速帶檢測
    for (const bIdx of this.track.boostIndices) {
      const bp = this.track.samples[bIdx]!
      const d2 = (p.x - bp.x) ** 2 + (p.z - bp.z) ** 2
      if (d2 <= 9.5 * 9.5 && p.boostTimer < 0.35) {
        p.boostTimer = Math.max(p.boostTimer, BOOST_PAD_DURATION)
        p.nitroGauge = Math.min(100, p.nitroGauge + 18)
        events.push({ type: 'boostPad', playerId: p.id, x: p.x, y: p.y, z: p.z })
      }
    }

    // 道具箱拾取
    if (this.itemsEnabled && !p.item) {
      for (const box of this.itemBoxes) {
        if (box.respawnTimer > 0) continue
        if ((p.x - box.x) ** 2 + (p.z - box.z) ** 2 <= 3.6 * 3.6) {
          box.respawnTimer = ITEM_BOX_RESPAWN
          p.item = this.rollItemFor(p)
          events.push({ type: 'pickup', playerId: p.id, item: p.item, x: box.x, y: box.y, z: box.z })
          break
        }
      }
    }
  }

  private findNearestSample(x: number, z: number, hint: number): { index: number; dist: number } {
    const samples = this.track.samples
    const n = samples.length
    let best = hint
    let bestD2 = Infinity
    for (let off = -14; off <= 18; off++) {
      const i = (hint + off + n) % n
      const s = samples[i]!
      const d2 = (x - s.x) ** 2 + (z - s.z) ** 2
      if (d2 < bestD2) {
        bestD2 = d2
        best = i
      }
    }
    if (bestD2 > 42 * 42) {
      for (let i = 0; i < n; i++) {
        const s = samples[i]!
        const d2 = (x - s.x) ** 2 + (z - s.z) ** 2
        if (d2 < bestD2) {
          bestD2 = d2
          best = i
        }
      }
    }
    return { index: best, dist: Math.sqrt(bestD2) }
  }

  private resolveKartCollisions() {
    const minDist = 3.2
    const minDist2 = minDist * minDist
    for (let i = 0; i < this.players.length; i++) {
      const a = this.players[i]!
      if (a.bubbleTimer > 0) continue
      for (let j = i + 1; j < this.players.length; j++) {
        const b = this.players[j]!
        if (b.bubbleTimer > 0) continue
        const dx = b.x - a.x
        const dz = b.z - a.z
        const d2 = dx * dx + dz * dz
        if (d2 > 0.001 && d2 < minDist2) {
          const d = Math.sqrt(d2)
          const push = (minDist - d) * 0.5
          a.x -= (dx / d) * push
          a.z -= (dz / d) * push
          b.x += (dx / d) * push
          b.z += (dz / d) * push
        }
      }
    }
  }

  private updateHazards(dt: number, events: BubbleKart3DEvent[]) {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i]!
      h.life -= dt

      if (h.type === 'water_bomb') {
        h.fuse -= dt
        if (h.fuse <= 0) {
          events.push({ type: 'waterSplash', x: h.x, y: h.y, z: h.z, radius: h.radius })
          for (const p of this.players) {
            if (p.finished || p.bubbleTimer > 0) continue
            if ((p.x - h.x) ** 2 + (p.z - h.z) ** 2 <= h.radius * h.radius) {
              this.applyBubbleHit(p, h.ownerId, events)
            }
          }
          this.hazards.splice(i, 1)
          continue
        }
      } else if (h.type === 'banana') {
        let hit = false
        for (const p of this.players) {
          if (p.finished || p.bubbleTimer > 0 || p.spinTimer > 0) continue
          if (p.id === h.ownerId && h.life > 17.2) continue
          if ((p.x - h.x) ** 2 + (p.z - h.z) ** 2 <= (h.radius + 1.5) ** 2) {
            if (p.shieldTimer > 0) {
              p.shieldTimer = 0
              events.push({ type: 'shieldBlock', playerId: p.id, x: p.x, y: p.y, z: p.z })
            } else {
              p.spinTimer = SPIN_DURATION
              if (h.ownerId !== p.id) {
                const owner = this.getPlayer(h.ownerId)
                if (owner) owner.hitsDealt++
              }
              events.push({ type: 'spinHit', targetId: p.id, attackerId: h.ownerId, x: p.x, y: p.y, z: p.z })
            }
            hit = true
            break
          }
        }
        if (hit) {
          this.hazards.splice(i, 1)
          continue
        }
      }

      if (h.life <= 0) this.hazards.splice(i, 1)
    }
  }

  private updateProjectiles(dt: number, events: BubbleKart3DEvent[]) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i]!
      pr.life -= dt
      const target = this.getPlayer(pr.targetId)
      if (!target || target.finished || pr.life <= 0) {
        this.projectiles.splice(i, 1)
        continue
      }
      const dx = target.x - pr.x
      const dy = target.y + 1.8 - pr.y
      const dz = target.z - pr.z
      const dist = Math.hypot(dx, dy, dz)
      if (dist <= 3.8) {
        this.applyBubbleHit(target, pr.ownerId, events)
        this.projectiles.splice(i, 1)
        continue
      }
      pr.x += (dx / dist) * pr.speed * dt
      pr.y += (dy / dist) * pr.speed * dt
      pr.z += (dz / dist) * pr.speed * dt
    }
  }

  private applyBubbleHit(target: KartPlayer3D, attackerId: string | null, events: BubbleKart3DEvent[]) {
    if (target.shieldTimer > 0) {
      target.shieldTimer = 0
      events.push({ type: 'shieldBlock', playerId: target.id, x: target.x, y: target.y, z: target.z })
      return
    }
    target.bubbleTimer = BUBBLE_DURATION
    target.boostTimer = 0
    target.miniBoostTimer = 0
    if (attackerId && attackerId !== target.id) {
      const attacker = this.getPlayer(attackerId)
      if (attacker) attacker.hitsDealt++
    }
    events.push({ type: 'bubbleHit', targetId: target.id, attackerId, x: target.x, y: target.y, z: target.z })
  }

  getRankedPlayers(): KartPlayer3D[] {
    return [...this.players].sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTime ?? 9999) - (b.finishTime ?? 9999)
      if (a.finished !== b.finished) return a.finished ? -1 : 1
      return b.progress - a.progress
    })
  }

  remainingFinishCountdown(): number | null {
    if (this.firstFinishAt === null) return null
    return Math.max(0, FINISH_COUNTDOWN - (this.now - this.firstFinishAt))
  }

  getSnapshot(): KartRenderSnapshot {
    const ranked = this.getRankedPlayers()
    const rankMap = new Map<string, number>()
    ranked.forEach((p, idx) => rankMap.set(p.id, idx + 1))

    return {
      trackId: this.track.id,
      now: +this.now.toFixed(2),
      duration: this.duration,
      lapCount: this.lapCount,
      itemsEnabled: this.itemsEnabled,
      over: this.over,
      finishCountdown: this.remainingFinishCountdown(),
      karts: this.players.map((p) => ({
        id: p.id,
        x: +p.x.toFixed(4),
        y: +p.y.toFixed(4),
        z: +p.z.toFixed(4),
        h: +p.heading.toFixed(4),
        pitch: +p.pitch.toFixed(4),
        slip: +p.driftSlip.toFixed(4),
        spd: Math.round(p.speed * 3.4), // 換算為 km/h 顯示
        drift: p.drifting,
        boost: p.boostTimer > 0 || p.miniBoostTimer > 0,
        boostLv: p.boostTimer > 0 ? 2 : p.miniBoostTimer > 0 ? 1 : 0,
        shield: p.shieldTimer > 0,
        bubble: p.bubbleTimer > 0,
        spin: p.spinTimer > 0,
        rank: rankMap.get(p.id) ?? 1,
        lap: Math.min(this.lapCount, p.lap + 1),
        item: p.item,
        gauge: Math.round(p.nitroGauge),
        stock: p.nitroStock,
        fin: p.finished,
      })),
      boxes: this.itemBoxes.map((b) => ({
        id: b.id,
        x: +b.x.toFixed(1),
        y: +b.y.toFixed(1),
        z: +b.z.toFixed(1),
        active: b.respawnTimer <= 0,
      })),
      hazards: this.hazards.map((h) => ({
        id: h.id,
        type: h.type,
        x: +h.x.toFixed(1),
        y: +h.y.toFixed(1),
        z: +h.z.toFixed(1),
        fuse: +h.fuse.toFixed(2),
        r: h.radius,
      })),
      projectiles: this.projectiles.map((pr) => ({
        id: pr.id,
        x: +pr.x.toFixed(1),
        y: +pr.y.toFixed(1),
        z: +pr.z.toFixed(1),
      })),
    }
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    const n = this.track.samples.length
    for (const id of this.humanIds) {
      const p = this.getPlayer(id)
      if (!p) {
        out[id] = 0
        continue
      }
      if (p.finished && p.finishTime !== null) {
        out[id] = Math.round(10000 + Math.max(0, this.duration - p.finishTime) * 100)
      } else {
        const pct = Math.max(0, (p.lap * n + p.sampleIndex) / (this.lapCount * n))
        out[id] = Math.min(9999, Math.round(pct * 9500))
      }
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    const scores = this.scores()
    const ranked = this.getRankedPlayers()
    for (const id of this.humanIds) {
      const p = this.getPlayer(id)
      if (!p) continue
      // 分數相同會並列得獎，說明文字也要寫同一個名次
      const rank = ranked.findIndex((r) => r.id === id || scores[r.id] === scores[id]) + 1
      if (p.finished && p.finishTime !== null) {
        out[id] = `第 ${rank} 名｜完賽 ${p.finishTime.toFixed(2)}s`
      } else {
        out[id] = `第 ${rank} 名｜第 ${Math.min(this.lapCount, p.lap + 1)}/${this.lapCount} 圈`
      }
    }
    return out
  }
}
