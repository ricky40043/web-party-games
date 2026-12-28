import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type ControllerState,
  type GameContext,
  type GameResult,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { CLIFF, CliffStopLogic } from './logic'
import { holdWheel } from '@/animations/holds'
import { buildCliffScene, CLIFF_3D, START_PAD, WORLD_PER_M, type CliffSceneRefs } from './scene3d'

const SEND_GAP_MS = 320 // 同一人手機更新的最小間隔
const PODIUM_SEC = 5.5 // 賽後 3D 頒獎台展示秒數
const FALL_GRAVITY = 28 // 3D 墜落深淵重力加速度

/** Steering wheel and pelvis in the driver's seat. */
const WHEEL_HUB = { x: 0.42, y: 0.6, z: 0 }, SEAT = { x: 0.02, y: 0.4, z: 0 }

class CliffStop implements MiniGame {
  private logic!: CliffStopLogic
  private engine!: three.PartyThreeEngine
  private cliffScene!: CliffSceneRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private hud!: Canvas2D

  private now = 0
  private started = false
  private startMs = 0
  private preTime = 0
  private preLastMs = 0
  private destroyed = false

  private announced = new Set<string>() // 已播放停止／掉落音效並通知手機的人
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private fxCooldown = new Map<string, number>()

  // 演出與頒獎台狀態
  private perfectBannerAt: number | null = null
  private perfectBannerText = ''
  private podiumStartAt: number | null = null
  private finalScores: Record<string, number> = {}
  private finalDetails: Record<string, string> = {}
  private finalRanks: three.RankItem[] = []
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new CliffStopLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.options?.decel,
    )

    // 1. 建立 Three.js 3D 引擎（晴朗藍天白雲峽谷氛圍）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0284c7,
      skyBottom: 0xbae6fd,
      fogColor: 0xcbeafe,
      fogNear: 95,
      fogFar: 250,
      fov: 44,
    })

    // 2. 建立 3D 峽谷懸崖衝刺賽道與玩家卡丁車
    this.cliffScene = buildCliffScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.cliffScene.root)

    // 3. 3D 粒子系統（排氣白煙、火焰、煞車煙霧、極限彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 共用 3D 頒獎台（置於偏遠區域，賽後切鏡）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 110))
    this.engine.scene.add(this.podium.group)

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽鏡頭位置（俯瞰峽谷懸崖全貌）
    const w = this.cliffScene.trackWidth
    this.camPos.set(CLIFF_3D * 0.28, 22 + w * 0.48, 30 + w * 0.78)
    this.camLook.set(CLIFF_3D * 0.56, -2.5, 0)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 太陽陰影對準賽道中央
    this.engine.sun.position.set(CLIFF_3D * 0.5 + 16, 42, 26)
    this.engine.sun.target.position.set(CLIFF_3D * 0.5, 0, 0)

    // 賽前預覽運鏡與動物呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.updateAmbient(dt, this.preTime)
      this.updateIntroCamera(dt)
      this.cliffScene.chars.forEach((ch, id) => { holdWheel(ch, this.cliffScene.karts.get(id)!.driverMount, WHEEL_HUB, 0.17, SEAT); ch.update(dt) })
      this.engine.render()
      this.renderHud(this.ctx.now())
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.startMs = this.ctx.now()
    this.ctx.audio.go()
    this.ctx.audio.startBgm(138)
    this.ctx.sendToPlayers({ prompt: '按住加速、放開煞車！只有一次機會', locked: false })
  }

  /** 同一人至少間隔 SEND_GAP_MS 才送一次；太密集就合併後延遲送出 */
  private send(id: string, state: ControllerState) {
    const nowMs = this.ctx.now()
    const last = this.lastSent.get(id) ?? -Infinity
    const queued = this.pending.get(id)
    if (queued) {
      Object.assign(queued, state)
      return
    }
    if (nowMs - last >= SEND_GAP_MS) {
      this.lastSent.set(id, nowMs)
      this.ctx.sendToPlayers(state, [id])
      return
    }
    this.pending.set(id, { ...state })
    this.ctx.setTimeout(() => {
      const s = this.pending.get(id)
      this.pending.delete(id)
      if (!s) return
      this.lastSent.set(id, this.ctx.now())
      this.ctx.sendToPlayers(s, [id])
    }, SEND_GAP_MS - (nowMs - last))
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.podiumStartAt !== null || this.logic.isOver(this.ctx.now(), this.now)) return
    const at = Math.max(this.startMs, this.ctx.inputTime(input))
    if (input.inputType === 'press') {
      if (!this.logic.press(input.playerId, at)) return
      // 引擎轟鳴啟動音效
      this.ctx.audio.beep(260, 0.14, 'sawtooth', 0.13)
      this.ctx.audio.beep(360, 0.09, 'triangle', 0.08)
      this.send(input.playerId, { prompt: '🚗 加速中…看準時機放開！' })
    } else if (input.inputType === 'release') {
      if (!this.logic.release(input.playerId, at)) return
      this.ctx.audio.whoosh()
      this.send(input.playerId, { prompt: '🛑 煞車中…', locked: true })
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    const nowMs = this.ctx.now()

    if (this.started && this.podiumStartAt === null) {
      for (const id of this.logic.tick(nowMs)) {
        this.send(id, { prompt: '😱 一直按著，衝下懸崖了！', locked: true })
      }
      this.checkSettled(nowMs)

      if (this.logic.isOver(nowMs, now)) {
        this.logic.finishAll(nowMs)
        this.checkSettled(nowMs)
        this.enterPodium(now)
      }
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.updateAmbient(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.cliffScene.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      this.updateKarts(safeDt, nowMs)
      this.updateAmbient(safeDt, now)
      this.updateRaceCamera(safeDt, nowMs)
      this.particles.update(safeDt)
    } else {
      this.updateAmbient(0, 0)
      this.cliffScene.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud(nowMs)
  }

  /** 車子停下或越過崖邊的瞬間：播音效、噴發特效、通知手機 */
  private checkSettled(nowMs: number) {
    this.ctx.players.forEach((p) => {
      if (this.announced.has(p.id)) return
      const v = this.logic.view(p.id, nowMs)
      const kart = this.cliffScene.karts.get(p.id)
      if (v.phase === 'falling') {
        this.announced.add(p.id)
        this.ctx.audio.fail()
        if (kart) {
          this.particles.spawnDust(CLIFF_3D, 0.5, kart.laneZ, 12)
          this.particles.spawnSparks(CLIFF_3D + 0.5, 1.2, kart.laneZ, 0xef4444, 14)
        }
        this.send(p.id, { prompt: '💥 掉下去了！', score: '掉下去了', locked: true })
      } else if (v.phase === 'stopped') {
        this.announced.add(p.id)
        const gap = CLIFF - v.x
        const wx = Math.min(v.x, CLIFF) * WORLD_PER_M
        if (gap < 5) {
          this.ctx.audio.success()
          this.ctx.audio.score()
          if (kart) {
            this.particles.spawnSparks(wx - 0.8, 1.4, kart.laneZ, 0xfacc15, 18)
            this.particles.spawnConfetti(wx - 0.8, 2.2, kart.laneZ, gap < 2 ? 42 : 24)
          }
          if (gap < 3) {
            this.perfectBannerAt = this.now
            this.perfectBannerText = `🔥 ${p.name} 極限急停！僅離崖邊 ${gap.toFixed(2)} m！`
          }
        } else {
          this.ctx.audio.hit()
          if (kart) {
            this.particles.spawnDust(wx - 1.2, 0.2, kart.laneZ, 6)
          }
        }
        this.send(p.id, {
          prompt: gap < 2 ? '😎 完美急停！' : '✅ 停住了',
          score: `離崖邊 ${gap.toFixed(2)} m`,
          locked: true,
        })
      }
    })
  }

  /** 更新所有 3D 卡丁車、輪胎、排氣粒子、煞車痕、動物動作與浮空標籤 */
  private updateKarts(dt: number, nowMs: number) {
    const lerp = Math.min(1, dt * 12)
    this.ctx.players.forEach((p) => {
      const kart = this.cliffScene.karts.get(p.id)
      const ch = this.cliffScene.chars.get(p.id)
      if (!kart || !ch) return

      const v = this.logic.view(p.id, nowMs)
      const worldX = Math.min(v.x, CLIFF) * WORLD_PER_M

      // 煞車焦黑胎痕
      if (v.releaseX !== null) {
        const startX = Math.max(-START_PAD + 0.2, v.releaseX * WORLD_PER_M - 1.85)
        const endX = Math.min(CLIFF_3D - 0.15, worldX - 0.5)
        const len = endX - startX
        if (len > 0.1) {
          kart.skidGroup.visible = true
          kart.skidLeft.scale.x = len
          kart.skidRight.scale.x = len
          kart.skidLeft.position.x = startX + len / 2
          kart.skidRight.position.x = startX + len / 2
        }
      }

      if (v.phase === 'falling') {
        const t = v.fallFor
        const fx = CLIFF_3D + v.v * WORLD_PER_M * t
        const fy = -0.5 * FALL_GRAVITY * t * t
        kart.root.position.set(fx, fy, kart.laneZ)
        kart.root.rotation.z = -Math.min(Math.PI * 1.45, t * 2.9)
        kart.root.rotation.x = Math.sin(t * 7.5) * 0.45
        kart.bodyGroup.rotation.z = 0
        kart.bodyGroup.position.y = 0
        kart.goldRing.visible = false

        // 輪子懸空旋轉
        kart.wheelAngle -= v.v * WORLD_PER_M * dt * 2.0
        for (const w of kart.wheels) w.rotation.z = kart.wheelAngle

        // 出局標籤固定在崖邊上方不跟著掉下去
        kart.statusSprite.position.set(CLIFF_3D - 2.0, 3.3, kart.laneZ)
        kart.setStatusBadge('💥 出局！', '#f87171', true)

        ch.setAnimation('fall', 1.2)
        ch.pin(null)
        ch.update(dt)
        return
      }

      // 一般在賽道上（idle / accel / brake / stopped）
      kart.root.position.set(worldX, 0, kart.laneZ)
      kart.root.rotation.set(0, 0, 0)

      // 輪胎隨速度旋轉
      if (v.v > 0.05) {
        kart.wheelAngle -= v.v * WORLD_PER_M * dt * 2.6
        for (const w of kart.wheels) w.rotation.z = kart.wheelAngle
      }

      const lastFx = this.fxCooldown.get(p.id) ?? -1

      if (v.phase === 'accel') {
        // 加速：車身微仰 + 排氣管噴出白煙與橘焰 + 動物興奮揮手
        kart.bodyGroup.rotation.z = THREE.MathUtils.lerp(kart.bodyGroup.rotation.z, 0.09, lerp)
        kart.bodyGroup.position.y = Math.sin(nowMs * 0.06) * 0.03
        kart.goldRing.visible = false
        kart.setStatusBadge(null)

        if (this.now - lastFx >= 0.075) {
          this.fxCooldown.set(p.id, this.now)
          const exX = worldX + kart.exhaustPos.x
          this.particles.spawnDust(exX, 0.55, kart.laneZ, 2)
          this.particles.spawnSparks(exX, 0.58, kart.laneZ, 0xff7b00, 2)
        }
        ch.setAnimation('swing', 1.45)
      } else if (v.phase === 'brake') {
        // 煞車：車頭微點 + 震動 + 輪胎冒出濃密煞車白煙
        kart.bodyGroup.rotation.z = THREE.MathUtils.lerp(kart.bodyGroup.rotation.z, -0.1, lerp)
        kart.bodyGroup.position.y = Math.sin(nowMs * 0.1) * 0.045
        kart.goldRing.visible = false
        kart.setStatusBadge(null)

        if (this.now - lastFx >= 0.055) {
          this.fxCooldown.set(p.id, this.now)
          this.particles.spawnDust(worldX - 1.85, 0.18, kart.laneZ - 0.72, 2)
          this.particles.spawnDust(worldX - 1.85, 0.18, kart.laneZ + 0.72, 2)
        }
        ch.setAnimation('hit', 1.05)
      } else if (v.phase === 'stopped') {
        // 停穩：車身回正、極限距離亮起金色光圈與精確距離標籤
        kart.bodyGroup.rotation.z = THREE.MathUtils.lerp(kart.bodyGroup.rotation.z, 0, lerp)
        kart.bodyGroup.position.y = 0

        const gap = Math.max(0, CLIFF - v.x)
        const isExtreme = gap < 5
        kart.goldRing.visible = isExtreme
        if (isExtreme) {
          kart.goldRing.rotation.z = this.now * 2.4
          const pulse = 1 + Math.sin(this.now * 7) * 0.08
          kart.goldRing.scale.set(pulse, pulse, 1)
        }

        kart.statusSprite.position.set(Math.max(2.2, worldX - 1.1), 3.45, kart.laneZ)
        kart.setStatusBadge(
          isExtreme ? `✨ ${gap.toFixed(2)} m` : `✅ ${gap.toFixed(2)} m`,
          isExtreme ? '#facc15' : p.hex,
          false,
        )
        ch.setAnimation(isExtreme || gap < 15 ? 'victory' : 'idle', isExtreme ? 1.2 : 0.95)
      } else {
        // idle 等待出發：輕微引擎怠速震動
        kart.bodyGroup.rotation.z = THREE.MathUtils.lerp(kart.bodyGroup.rotation.z, 0, lerp)
        kart.bodyGroup.position.y = Math.sin(nowMs * 0.025 + kart.laneZ) * 0.015
        kart.goldRing.visible = false
        kart.setStatusBadge(null)
        ch.setAnimation('idle', 1)
      }

      if (ch.currentAction === 'victory') ch.pin(null)
      else holdWheel(ch, kart.driverMount, WHEEL_HUB, 0.17, SEAT)
      ch.update(dt)
    })
  }

  /** 進入 3.0 秒 3D 頒獎台典禮 */
  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    this.finalScores = this.logic.scores()
    this.finalDetails = this.logic.details()
    this.finalRanks = three.rankByScores(this.ctx.players, this.finalScores, this.finalDetails, false)

    // 將所有動物從卡丁車駕駛座移出並站上 3D 頒獎台
    this.ctx.players.forEach((p) => {
      const kart = this.cliffScene.karts.get(p.id)
      const ch = this.cliffScene.chars.get(p.id)
      if (!kart || !ch) return
      ch.pin(null)
      kart.driverMount.remove(ch.root)
      ch.root.scale.setScalar(1)
      ch.root.rotation.set(0, 0, 0)
      this.engine.scene.add(ch.root)
    })

    // 太陽陰影對準頒獎台
    this.engine.sun.position.set(14, 30, 126)
    this.engine.sun.target.position.set(0, 0, 110)

    this.podium.placeCharacters(this.finalRanks, this.cliffScene.chars, this.particles)
  }

  /** 環境動態：彩旗飄揚、天空雲朵與深谷雲海飄動 */
  private updateAmbient(dt: number, t: number) {
    for (const f of this.cliffScene.flags) {
      f.mesh.rotation.y = Math.sin(t * 5.2 + f.phase) * 0.28
    }
    for (const cl of this.cliffScene.clouds) {
      cl.mesh.position.x += cl.speed * dt
      if (cl.mesh.position.x > CLIFF_3D + 70) cl.mesh.position.x = -35
    }
    for (const sc of this.cliffScene.seaClouds) {
      sc.mesh.position.x = sc.baseX + Math.sin(t * 0.45 + sc.phase) * 3.5
    }
    this.cliffScene.seaMesh.position.y = -31 + Math.sin(t * 1.4) * 0.28
  }

  /** 開場倒數預覽運鏡：從高空峽谷滑向比賽斜俯視全景 */
  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.5)
    const ease = 1 - Math.pow(1 - p, 3)
    const w = this.cliffScene.trackWidth
    const startPos = new THREE.Vector3(CLIFF_3D * 0.28, 22 + w * 0.48, 30 + w * 0.78)
    const readyPos = new THREE.Vector3(CLIFF_3D * 0.48, 15.5 + w * 0.42, 21.5 + w * 0.68)
    const startLook = new THREE.Vector3(CLIFF_3D * 0.56, -2.5, 0)
    const readyLook = new THREE.Vector3(CLIFF_3D * 0.54, -1.2, 0)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  /** 比賽鏡頭：斜俯視確保所有 1～8 條賽道與懸崖邊線一覽無遺，衝刺靠近崖邊時微微推焦 */
  private updateRaceCamera(dt: number, nowMs: number) {
    let maxCarM = 0
    this.ctx.players.forEach((p) => {
      const v = this.logic.view(p.id, nowMs)
      const clamped = Math.min(CLIFF, Math.max(0, v.x))
      if (clamped > maxCarM) maxCarM = clamped
    })

    const w = this.cliffScene.trackWidth
    const focusBias = Math.max(0, (maxCarM - 50) / 50) * 3.2
    const desiredPos = new THREE.Vector3(
      CLIFF_3D * 0.48 + focusBias,
      15.5 + w * 0.42 - focusBias * 0.35,
      21.5 + w * 0.68 - focusBias * 0.3,
    )
    const desiredLook = new THREE.Vector3(CLIFF_3D * 0.54 + focusBias * 0.7, -1.2, 0)

    const k = Math.min(1, dt * 4.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  /** 計算比賽中即時排名供底部 HUD 膠囊顯示 */
  private buildLiveRanks(nowMs: number): three.RankItem[] {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const v = this.logic.view(p.id, nowMs)
      if (v.phase === 'falling') {
        scores[p.id] = -1
        details[p.id] = '💥 出局'
      } else if (v.phase === 'stopped') {
        scores[p.id] = v.x
        details[p.id] = `${Math.max(0, CLIFF - v.x).toFixed(2)}m`
      } else if (v.phase === 'accel') {
        scores[p.id] = v.x
        details[p.id] = `${Math.round(v.v * 3.6)}km/h`
      } else if (v.phase === 'brake') {
        scores[p.id] = v.x
        details[p.id] = `🛑${Math.round(v.v * 3.6)}`
      } else {
        scores[p.id] = 0
        details[p.id] = '等待中'
      }
    })
    return three.rankByScores(this.ctx.players, scores, details, false)
  }

  /** 透明 2D HUD 疊加層 */
  private renderHud(nowMs: number) {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '懸崖急停頒獎典禮', this.ctx.players, this.finalRanks, width, height)
      return
    }

    // 1. 頂部倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 2. 左上與右上提示膠囊（y = 90 >= 86，絕不與主持人頂部工具列重疊）
    draw.roundRect(g, 36, 90, 440, 56, 28, 'rgba(15, 23, 42, 0.78)', 'rgba(255,255,255,0.3)', 2.5)
    draw.text(g, '🚗 按住加速、放開煞車停在崖邊！', 256, 119, 24, '#f8fafc')

    draw.roundRect(g, width - 296, 90, 260, 56, 28, 'rgba(153, 27, 27, 0.85)', '#facc15', 3)
    draw.text(g, `⚠️ ${CLIFF} m 懸崖`, width - 166, 119, 26, '#fef08a')

    // 3. 極限急停快訊橫幅（短暫浮現於 y = 90 中央）
    if (this.perfectBannerAt !== null) {
      const age = this.now - this.perfectBannerAt
      if (age < 2.2) {
        const alpha = age > 1.6 ? Math.max(0, (2.2 - age) / 0.6) : 1
        g.save()
        g.globalAlpha = alpha
        draw.roundRect(g, 560, 90, 800, 62, 31, 'rgba(15, 23, 42, 0.86)', '#facc15', 4)
        draw.text(g, this.perfectBannerText, 960, 122, 30, '#fde047')
        g.restore()
      }
    }

    // 4. 底部即時排名膠囊條（2～8 人緊湊防重疊）
    const ranks = this.buildLiveRanks(nowMs)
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
    // 斷線收不到 release：視為在斷線當下放開（輸入歸零），開始煞車
    if (this.logic.release(playerId, this.ctx.now())) this.ctx.audio.whoosh()
  }

  getResult(): GameResult | null {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.finalScores, details: this.finalDetails }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '007-cliff-stop',
  thumbnail: '🚗',
  instructions: [
    '按住手機按鈕：驅動你的 3D 卡丁車全速加速衝向峽谷懸崖！',
    '放開：立即煞車滑行（每人只有一次機會）',
    `停得越靠近 ${CLIFF} m 黃黑懸崖邊線越高分，衝過頭就翻落深淵！`,
  ],
  controller: { type: 'hold-release', label: '按住加速' },
  scoring: { unit: 'm' },
  create: (ctx) => new CliffStop(ctx),
})
