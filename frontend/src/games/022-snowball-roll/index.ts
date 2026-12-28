import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { makeRocks, SnowballLogic, START_R } from './logic'
import {
  buildSnowSlope,
  createSnowman,
  createSnowPine,
  WORLD_SCALE,
  type SnowSlopeRefs,
} from './scene3d'
import { palmsOn } from '@/animations/holds'

const PODIUM_SEC = 5.5
const PODIUM_ORIGIN = new THREE.Vector3(140, 0, 60)

interface EventBanner {
  text: string
  color: string
  at: number
}

class SnowballRoll implements MiniGame {
  private logic!: SnowballLogic
  private engine!: three.PartyThreeEngine
  private slope!: SnowSlopeRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null

  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()
  private lastShakeNow = new Map<string, number>()
  private lastShakePower = new Map<string, number>()
  private hitAnimUntil = new Map<string, number>()
  private sprayCooldown = new Map<string, number>()
  private sfxCooldown = new Map<string, number>()
  private eventBanner: EventBanner | null = null

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    const ids = this.ctx.players.map((p) => p.id)
    this.logic = new SnowballLogic(ids, this.ctx.duration, makeRocks(this.ctx.random), (this.ctx.options?.crushPercent ?? 105) / 100)

    // 1. 建立陽光冬日藍天 Three.js 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x2563eb,
      skyBottom: 0xdbeafe,
      fogColor: 0xe0f2fe,
      fogNear: 70,
      fogFar: 210,
      fov: 44,
    })

    // 2. 建立 1～8 人動態適配 3D 滑雪場雪坡
    this.slope = buildSnowSlope(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.slope.root)

    // 3. 建立冬日主題 3D 頒獎台（置於偏遠位置，賽後無縫切換）
    this.podium = new three.PodiumRig(PODIUM_ORIGIN)
    this.podium.group.add(createSnowPine(-6.5, -3.8, 1.15))
    this.podium.group.add(createSnowPine(6.5, -3.8, 1.1))
    this.podium.group.add(createSnowman(-4.8, 1.6, 0xef4444))
    this.podium.group.add(createSnowman(4.8, 1.6, 0x38bdf8))
    this.engine.scene.add(this.podium.group)

    // 4. 3D 粒子系統（飛濺雪粉、撞石火花、頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 5. 建立 1～8 隻 Low Poly 3D 動物選手站在各自大雪球後方
    const initR = this.slope.worldRadius(START_R)
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const lx = this.slope.laneX[i] ?? 0
      ch.root.position.set(lx, 0, initR + 0.92)
      ch.setFacing(Math.PI) // 面向 -Z 往前推雪球
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)

      // 初始放置石頭位置，賽前預覽即可看見雪道前方的石頭
      this.slope.updateRockSlots(p.id, this.logic.rocks, 0, START_R, (k) =>
        this.logic.rockSize(p.id, k),
      )
    })

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽鏡頭（高空斜前方俯瞰陽光滑雪場）
    const w = this.slope.trackWidth
    this.camPos.set(w * 0.42 + 4, 12.5 + w * 0.28, 16 + w * 0.55)
    this.camLook.set(0, 1.2, -12)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前倒數預覽迴圈
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.slope.updateEnvironment(dt, this.preTime, -6)
      this.updateIntroCamera(dt)
      this.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(138)
    this.ctx.sendToPlayers({
      prompt: '搖！大石頭前輕輕搖先養大',
      locked: false,
      score: '直徑 20.0 cm',
    })
  }

  private inputGameTime(input: PlayerInput) {
    const lag = Math.max(0, this.ctx.now() - this.ctx.inputTime(input)) / 1000
    return Math.max(0, this.ctx.gameTime() - lag)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'shake') return
    if (this.podiumStartAt !== null) return
    const d = input.inputData ?? {}
    const rawPower = Number(d.power)
    const res = this.logic.shake(
      input.playerId,
      rawPower,
      d.fallback === true,
      this.inputGameTime(input),
      this.ctx.gameTime(),
    )
    if (!res.ok) return

    const id = input.playerId
    const p = this.logic.players.get(id)
    const rig = this.slope.ballRigs.get(id)
    const pl = this.ctx.player(id)
    this.lastShakeNow.set(id, this.now)
    this.lastShakePower.set(id, d.fallback === true ? 0.6 : Math.max(0, Math.min(1, Number.isFinite(rawPower) ? rawPower : 0.4)))

    if (rig && p) {
      const lx = rig.root.position.x
      const bz = rig.root.position.z

      // 滾雪飛濺雪粉粒子（加冷卻避免過密）
      const lastSpray = this.sprayCooldown.get(id) ?? -1
      if (this.now - lastSpray >= 0.075) {
        this.sprayCooldown.set(id, this.now)
        this.particles.spawnSparks(lx, 0.22, bz + rig.visualR * 0.55, 0xe0f2fe, 3)
        this.particles.spawnDust(lx, 0.1, bz + rig.visualR * 0.6, 2)
      }

      if (res.smashed.length) {
        rig.wobbleTimer = 0.48
        this.hitAnimUntil.set(id, this.now + 0.42)
        this.particles.spawnSparks(lx, rig.visualR, bz, 0xe0f2fe, 16)
        this.ctx.audio.fail()
        this.eventBanner = {
          text: `💥 ${pl?.name ?? '選手'} 雪球碎掉一半！`,
          color: '#f87171',
          at: this.now,
        }
      } else if (res.crushed.length) {
        rig.crushPopTimer = 0.36
        this.particles.spawnSparks(lx, rig.visualR, bz, 0x4ade80, 14)
        this.ctx.audio.score()
        this.eventBanner = {
          text: `✨ ${pl?.name ?? '選手'} 壓過大石！沾滿更多雪！`,
          color: '#4ade80',
          at: this.now,
        }
      } else {
        // 輕快滾雪聲（隨雪球變大音高微升）
        const lastSfx = this.sfxCooldown.get(id) ?? -1
        if (this.now - lastSfx >= 0.095) {
          this.sfxCooldown.set(id, this.now)
          this.ctx.audio.beep(260 + Math.min(340, p.r * 5.2), 0.04, 'triangle', 0.032)
        }
      }
    }

    this.dirty.add(id)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    // 節流同步手機端直徑顯示
    this.dirty.forEach((id) => {
      if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
      this.dirty.delete(id)
      this.lastSent.set(id, now)
      this.ctx.sendToPlayers({ score: `直徑 ${this.logic.diameter(id).toFixed(1)} cm` }, [id])
    })

    // 判斷是否進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      // 找出目前最大雪球領先者（需超過起始直徑才戴金色皇冠）
      let maxR = START_R + 0.05
      let leaderId: string | null = null
      this.logic.players.forEach((p, id) => {
        if (p.r > maxR) {
          maxR = p.r
          leaderId = id
        }
      })

      let minZ = Infinity
      let maxZ = -Infinity

      this.ctx.players.forEach((pl, i) => {
        const p = this.logic.players.get(pl.id)!
        const rig = this.slope.ballRigs.get(pl.id)!
        const ch = this.chars.get(pl.id)!
        const lx = this.slope.laneX[i] ?? 0

        // 平滑推進距離與雪球翻滾
        const prevX = rig.visualX
        const nextX = prevX + (p.x - prevX) * Math.min(1, safeDt * 11)
        rig.visualX = nextX
        const deltaDist = (nextX - prevX) * WORLD_SCALE

        // 平滑體積長大／縮小
        const targetR = this.slope.worldRadius(p.r)
        rig.visualR = THREE.MathUtils.lerp(rig.visualR, targetR, Math.min(1, safeDt * 9))

        // 球體往前翻滾角度
        rig.rollAngle += deltaDist / Math.max(0.3, rig.visualR)
        rig.rollPivot.rotation.x = -rig.rollAngle

        // 撞碎晃動與壓過彈跳效果
        let wobbleX = 0
        let scalePop = 1
        if (rig.wobbleTimer > 0) {
          rig.wobbleTimer = Math.max(0, rig.wobbleTimer - safeDt)
          wobbleX = Math.sin(rig.wobbleTimer * 52) * 0.24 * (rig.wobbleTimer / 0.48)
        }
        if (rig.crushPopTimer > 0) {
          rig.crushPopTimer = Math.max(0, rig.crushPopTimer - safeDt)
          scalePop = 1 + Math.sin((rig.crushPopTimer / 0.36) * Math.PI) * 0.16
        }

        const ballZ = -nextX * WORLD_SCALE
        rig.root.position.set(lx + wobbleX, rig.visualR * scalePop, ballZ)
        rig.root.scale.setScalar(rig.visualR * scalePop)
        rig.crownGroup.visible = leaderId === pl.id

        // 3D 動物站在雪球正後方推球奔跑
        const charZ = ballZ + rig.visualR + 0.62
        ch.root.position.set(lx, 0, charZ)
        ch.setFacing(Math.PI)

        const hitUntil = this.hitAnimUntil.get(pl.id) ?? -1
        const recentlyShook = now - (this.lastShakeNow.get(pl.id) ?? -9) < 0.42
        const moving = Math.abs(p.x - nextX) > 0.35 || recentlyShook

        if (now < hitUntil) {
          ch.setAnimation('hit', 1.2)
        } else if (moving) {
          const pw = this.lastShakePower.get(pl.id) ?? 0.5
          ch.setAnimation('run', 1.1 + pw * 1.45)
        } else {
          ch.setAnimation('idle', 1)
        }
        const r = rig.visualR * scalePop, hands = Math.min((ch.shoulderHeight ?? 1.4) * 0.8, r * 1.5)
        if (ch.currentAction === 'hit') ch.pin(null)
        else palmsOn(ch, rig.root.position, Math.sqrt(Math.max(0.01, r * r - (hands - r) ** 2)), hands, Math.min(0.6, 0.24 / r))
        ch.update(safeDt)

        // 更新該雪道上的 3D 石頭障礙物
        this.slope.updateRockSlots(pl.id, this.logic.rocks, p.nextRock, p.r, (k) =>
          this.logic.rockSize(pl.id, k),
        )

        if (ballZ < minZ) minZ = ballZ
        if (charZ > maxZ) maxZ = charZ
      })

      if (!Number.isFinite(minZ)) {
        minZ = 0
        maxZ = 2
      }
      const focusZ = (minZ + maxZ) * 0.5
      this.slope.updateEnvironment(safeDt, now, focusZ)
      this.updateRaceCamera(safeDt, minZ, maxZ)
      this.particles.update(safeDt)
    } else {
      // 尚未 start（例如 runtime.init() 初始繪製）
      this.slope.updateEnvironment(0, 0, -6)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 時間到！雪球頒獎典禮！', locked: true })

    const ranks = this.currentRanks()
    this.podium.placeCharacters(ranks, this.chars, this.particles)

    // 將太陽陰影對準 3D 頒獎台
    this.engine.sun.position.set(PODIUM_ORIGIN.x + 18, 36, PODIUM_ORIGIN.z + 22)
    this.engine.sun.target.position.copy(PODIUM_ORIGIN)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const w = this.slope.trackWidth
    const startPos = new THREE.Vector3(w * 0.42 + 4, 12.5 + w * 0.28, 16 + w * 0.55)
    const readyPos = new THREE.Vector3(0, 8.2 + w * 0.26, 13.5 + w * 0.58)
    const startLook = new THREE.Vector3(0, 1.2, -12)
    const readyLook = new THREE.Vector3(0, 1.2, -7.5)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateRaceCamera(dt: number, minZ: number, maxZ: number) {
    const w = this.slope.trackWidth
    const spreadZ = Math.max(0, maxZ - minZ)
    const midZ = (minZ + maxZ) * 0.5

    // 依雪道寬度（1～8 人）與玩家前後拉距動態縮放，確保全員與前方石頭清晰入鏡
    const zoomW = w * 0.58
    const zoomSpread = Math.min(26, spreadZ * 0.52)
    const desiredPos = new THREE.Vector3(
      0,
      7.8 + w * 0.24 + zoomSpread * 0.36,
      maxZ + 10.5 + zoomW + zoomSpread * 0.45,
    )
    const desiredLook = new THREE.Vector3(0, 1.0, midZ - 8.5 - zoomSpread * 0.15)

    const k = Math.min(1, dt * 5.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 太陽光追焦比賽重心以保持銳利陰影
    this.engine.sun.position.set(22, 38, midZ + 20)
    this.engine.sun.target.position.set(0, 0, midZ - 6)
  }

  private currentRanks() {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      stats[p.id] = `⌀ ${this.logic.diameter(p.id).toFixed(1)}cm`
    })
    return three.rankByScores(this.ctx.players, scores, stats, false)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '雪球滾滾頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部倒數計時條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 左上操作策略小膠囊（置於 y = 92，絕不與主持人工具列重疊）
    draw.roundRect(g, 36, 92, 412, 46, 23, 'rgba(15, 23, 42, 0.72)', 'rgba(147, 197, 253, 0.65)', 2.5)
    draw.text(g, '⛄ 輕搖養大雪球・綠環石頭直接壓過！', 242, 116, 20, '#e0f2fe')

    // 壓過 / 撞碎即時事件提示（置於 y = 92 中央偏上）
    if (this.eventBanner) {
      const age = this.now - this.eventBanner.at
      if (age < 1.5) {
        const alpha = age > 1.1 ? Math.max(0, (1.5 - age) / 0.4) : 1
        g.save()
        g.globalAlpha = alpha
        draw.roundRect(g, 660, 92, 600, 56, 28, 'rgba(15, 23, 42, 0.84)', this.eventBanner.color, 3.5)
        draw.text(g, this.eventBanner.text, 960, 121, 28, this.eventBanner.color)
        g.restore()
      }
    }

    // 底部 2～8 人緊湊即時排名條
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null) {
      this.ctx.audio.resumeBgm()
    }
  }

  onPlayerDisconnected() {
    // 搖晃是一下一下的離散輸入，斷線的人雪球就停在原地
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '022-snowball-roll',
  thumbnail: '⛄',
  instructions: [
    '搖晃手機讓雪球往前滾，每滾一下就長大一點',
    '搖越用力滾越遠，但長大的速度一樣——看到大石頭先輕輕搖養大',
    '比石頭大就壓過去沾更多雪，比石頭小會碎掉一半；時間到，雪球最大的人獲勝',
  ],
  controller: { type: 'shake' },
  scoring: { unit: 'cm' },
  create: (ctx) => new SnowballRoll(ctx),
})
