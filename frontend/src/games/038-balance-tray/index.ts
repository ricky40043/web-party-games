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
import { BalanceTrayLogic, CUP_EVERY, makeDrops, makeGusts, MAX_ANGLE } from './logic'
import { buildCafeScene, type CafeSceneRefs } from './scene3d'
import { edgePins } from '@/animations/holds'

const PODIUM_SEC = 5.5

class BalanceTray implements MiniGame {
  private logic!: BalanceTrayLogic
  private engine!: three.PartyThreeEngine
  private cafe!: CafeSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false
  private podiumStartAt: number | null = null

  private prompts = new Map<string, string>()
  private lastSent = new Map<string, number>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  private get cupInterval() { return this.ctx.options?.cupInterval ?? CUP_EVERY }

  initialize() {
    const ids = this.ctx.players.map((p) => p.id)
    this.logic = new BalanceTrayLogic(
      ids,
      this.ctx.duration,
      makeGusts(this.ctx.random, this.ctx.duration),
      makeDrops(this.ctx.random, this.ctx.duration, this.cupInterval),
    )

    // 1. 建立 Three.js 暖陽派對露天咖啡廳引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xfef3c7,
      fogColor: 0xfde68a,
      fogNear: 48,
      fogFar: 135,
      fov: 42,
    })

    // 2. 建立動態適配 1～8 人的露天咖啡廳舞台與平衡托盤工位
    this.cafe = buildCafeScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.cafe.root)

    // 3. 3D 粒子系統（水花、星光、彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 建立 1～8 隻 Low Poly 3D 動物角色，站在各自托盤正後方
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const st = this.cafe.stations.get(p.id)!
      ch.root.position.set(st.origin.x, st.baseHeight, st.origin.z - 0.55)
      ch.setFacing(0) // 面向 +Z（托盤與鏡頭方向）
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 同步初始 1 杯飲料狀態
    this.syncAllStations(0)

    // 開場鏡頭起點（暖陽高空斜俯瞰）
    const { introPos, introLook } = this.computeCameraTargets()
    this.camPos.copy(introPos)
    this.camLook.copy(introLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 倒數階段（start 前）啟動預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.cafe.updateAmbient(dt, this.preTime, { ax: 0, ay: 0, active: false })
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
    this.ctx.audio.startBgm(128)
    this.ctx.sendToPlayers({ prompt: '傾斜手機穩住托盤，別讓杯子滑出去！', locked: false, score: '1 杯' })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tilt' && input.inputType !== 'axis') return
    if (this.podiumStartAt !== null) return
    const d = input.inputData ?? {}
    this.logic.tilt(input.playerId, d.x, d.y)
  }

  update(dt: number, now: number) {
    const prev = this.now
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.podiumStartAt === null) {
      const ev = this.logic.step(dt, now)

      ev.dropped.forEach((id) => {
        this.ctx.audio.hit()
        this.prompts.set(id, '💥 杯子掉了！')
        const st = this.cafe.stations.get(id)
        if (st) {
          st.hitTimer = 0.65
          this.particles.spawnSparks(
            st.trayCenterWorld.x,
            st.trayCenterWorld.y + 0.35,
            st.trayCenterWorld.z,
            0x38bdf8,
            10,
          )
        }
      })

      ev.added.forEach((id) => {
        this.ctx.audio.beep(660, 0.08, 'sine', 0.07)
        this.prompts.set(id, '☕ 又來一杯！')
        const st = this.cafe.stations.get(id)
        if (st) {
          this.particles.spawnSparks(
            st.trayCenterWorld.x,
            st.trayCenterWorld.y + 0.8,
            st.trayCenterWorld.z,
            0xffd23f,
            8,
          )
        }
      })

      ev.out.forEach((id) => {
        this.ctx.audio.fail()
        this.prompts.set(id, '😵 杯子全掉光，出局了')
        const st = this.cafe.stations.get(id)
        if (st) {
          this.particles.spawnDust(
            st.trayCenterWorld.x,
            st.trayCenterWorld.y + 0.2,
            st.trayCenterWorld.z,
            6,
          )
        }
      })

      if (this.logic.gustAt(now).active && !this.logic.gustAt(prev).active) {
        this.ctx.audio.whoosh()
      }

      // 同步手機狀態（保留原本節流與鎖定邏輯）
      this.ctx.players.forEach(({ id }) => {
        const last = this.lastSent.get(id) ?? -9
        const prompt = this.prompts.get(id)
        if (now - last < (prompt ? 0.3 : 1)) return
        this.lastSent.set(id, now)
        this.prompts.delete(id)
        const t = this.logic.trays.get(id)!
        const st: Record<string, unknown> = { score: `${t.cups.length} 杯・${t.score.toFixed(0)} 分` }
        if (prompt) st.prompt = prompt
        if (t.outAt !== null) st.locked = true
        this.ctx.sendToPlayers(st, [id])
      })

      if (this.logic.isOver(now)) {
        this.enterPodium(now)
      }
    }

    if (this.podiumStartAt !== null) {
      // 3D 頒獎台演出階段（3.0 秒）
      const elapsed = now - this.podiumStartAt
      this.cafe.updateAmbient(safeDt, now, { ax: 0, ay: 0, active: false })
      this.cafe.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      // 正式比賽 3D 更新
      const gust = this.logic.gustAt(now)
      this.syncAllStations(safeDt)
      this.updateCharacterAnims(safeDt)
      this.cafe.updateAmbient(safeDt, now, gust)
      this.updatePlayCamera(safeDt)
      this.particles.update(safeDt)
    } else {
      // 尚未 start（例如 runtime.init() 初次渲染）
      this.cafe.updateAmbient(0, 0, { ax: 0, ay: 0, active: false })
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private syncAllStations(dt: number) {
    this.ctx.players.forEach((p) => {
      const tray = this.logic.trays.get(p.id)
      if (!tray) return
      this.cafe.syncStation(p.id, tray, this.now, dt, this.particles)
    })
  }

  private updateCharacterAnims(dt: number) {
    this.ctx.players.forEach((p) => {
      const tray = this.logic.trays.get(p.id)
      const ch = this.chars.get(p.id)
      const st = this.cafe.stations.get(p.id)
      if (!tray || !ch || !st) return

      if (st.hitTimer > 0) st.hitTimer = Math.max(0, st.hitTimer - dt)

      if (tray.outAt !== null) {
        ch.setAnimation('lose', 1)
      } else if (st.hitTimer > 0) {
        ch.setAnimation('hit', 1.2)
      } else {
        const tiltMag = Math.hypot(tray.angX, tray.angY) / MAX_ANGLE
        if (tiltMag > 0.28) {
          ch.setAnimation('swing', 0.85 + Math.min(1.1, tiltMag))
        } else {
          ch.setAnimation('idle', 1)
        }
      }
      ch.stepUp(1.95, st.baseHeight) // 站高一點，上半身才不會被托盤擋住
      ch.pin(tray.outAt === null ? edgePins(st.trayPivot, { x: 0, y: 0.1, z: -1.55 }, 0.45) : null)
      ch.update(dt)
    })
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    const ranks = this.buildRankItems()
    this.cafe.podium.placeCharacters(ranks, this.chars, this.particles)
    // 頒獎台陽光補位
    this.engine.sun.position.set(16, 32, 98)
    this.engine.sun.target.position.set(0, 0, 80)
  }

  private computeCameraTargets() {
    const n = this.ctx.players.length
    const twoRows = n > 4
    const { width, centerZ } = this.cafe.bounds

    // 依人數動態縮放，確保 1～8 人托盤與角色都清晰滿版
    const playDistZ = twoRows
      ? 14.5 + Math.max(0, width - 16) * 0.42
      : 8.8 + Math.max(0, width - 11) * 0.48
    const playHeight = twoRows
      ? 11.2 + Math.max(0, width - 16) * 0.22
      : 7.4 + Math.max(0, width - 11) * 0.24

    const playPos = new THREE.Vector3(0, playHeight, centerZ + playDistZ)
    const playLook = new THREE.Vector3(0, twoRows ? 1.15 : 1.05, centerZ + 0.85)

    const introPos = new THREE.Vector3(playPos.x + 5.5, playPos.y + 4.8, playPos.z + 5.2)
    const introLook = new THREE.Vector3(0, 1.2, centerZ)

    return { introPos, introLook, playPos, playLook }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.5)
    const ease = 1 - Math.pow(1 - p, 3)
    const { introPos, introLook, playPos, playLook } = this.computeCameraTargets()
    this.camPos.lerpVectors(introPos, playPos, ease)
    this.camLook.lerpVectors(introLook, playLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const { playPos, playLook } = this.computeCameraTargets()
    const gust = this.logic.gustAt(this.now)
    // 陣風來襲時鏡頭有輕微自然晃動感
    const swayX = gust.active ? Math.sin(this.now * 11) * 0.14 : Math.sin(this.now * 0.6) * 0.12
    const desiredPos = new THREE.Vector3(playPos.x + swayX, playPos.y, playPos.z)
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(playLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private buildRankItems(): three.RankItem[] {
    const scores = this.logic.scores()
    const details: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const t = this.logic.trays.get(p.id)
      if (!t) return
      details[p.id] =
        t.outAt !== null ? `😵 ${t.score.toFixed(0)}分` : `☕${t.cups.length}・${t.score.toFixed(0)}分`
    })
    return three.rankByScores(this.ctx.players, scores, details, false)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.buildRankItems()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '平衡托盤大賽頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 右上補杯倒數提示膠囊
    const nextCup = Math.ceil((this.now + 1e-6) / this.cupInterval) * this.cupInterval
    const cupText =
      nextCup < this.ctx.duration
        ? `☕ 下一杯 ${Math.max(0, nextCup - this.now).toFixed(0)}s`
        : '🔥 最後衝刺！'
    const right = draw.safeRight(22, 72)
    draw.roundRect(g, right - 270, 22, 270, 50, 25, 'rgba(15, 23, 42, 0.78)', '#fbbf24', 3)
    draw.text(g, cupText, right - 135, 48, 26, '#fef08a')

    // 3. 左上陣風方向警告膠囊
    const gust = this.logic.gustAt(this.now)
    if (gust.active) {
      const ang = Math.atan2(gust.ay, gust.ax)
      draw.roundRect(g, 40, 22, 340, 50, 25, 'rgba(14, 116, 144, 0.88)', '#7dd3fc', 3)
      draw.text(g, '🌬️ 陣風來襲！', 180, 48, 28, '#ffffff')
      g.save()
      g.translate(332, 47)
      g.rotate(ang)
      g.fillStyle = '#fde047'
      g.beginPath()
      g.moveTo(18, 0)
      g.lineTo(-12, -12)
      g.lineTo(-12, 12)
      g.closePath()
      g.fill()
      g.restore()
    }

    // 4. 底部即時排名膠囊條（2～8 人不重疊）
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

  onPlayerDisconnected(playerId: string) {
    this.logic.release(playerId)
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
  gameId: '038-balance-tray',
  thumbnail: '🍽️',
  instructions: [
    '傾斜手機（或推搖桿）控制 3D 銀色托盤角度，立體飲料杯會往低的一邊滑',
    `隔一段時間會多放一杯飲料，還會有陣風吹襲咖啡廳！`,
    '每秒得到「托盤上杯數」的分數，杯子全掉光就出局',
  ],
  controller: { type: 'tilt' },
  scoring: { unit: '分' },
  create: (ctx) => new BalanceTray(ctx),
})
