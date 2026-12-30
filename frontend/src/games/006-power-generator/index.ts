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
import { BULBS, bulbsLit, KJ_PER_BULB, PowerLogic, TAU } from './logic'
import { buildPowerPlantStage, type PowerPlantStage } from './scene3d'

const PODIUM_SEC = 5.5
const MAX_VISUAL_ENERGY = BULBS * KJ_PER_BULB

class PowerGenerator implements MiniGame {
  private logic!: PowerLogic
  private engine!: three.PartyThreeEngine
  private stage!: PowerPlantStage
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null

  private spin = new Map<string, number>()
  private lastSent = new Map<string, { at: number; kj: number }>()
  private litShown = new Map<string, number>()
  private sparkCooldown = new Map<string, number>()
  private lastHum = -9
  private lastTick = -9

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmpColorA = new THREE.Color()
  private tmpColorB = new THREE.Color()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new PowerLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.options?.energyPerTurn,
    )
    this.ctx.players.forEach((p) => {
      this.spin.set(p.id, 0)
      this.litShown.set(p.id, 0)
      this.sparkCooldown.set(p.id, -9)
    })

    // 1. 深藍星夜 Three.js 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x090f24,
      skyBottom: 0x1e2c5c,
      fogColor: 0x131d40,
      fogNear: 52,
      fogFar: 165,
      fov: 44,
    })

    // 2. 可愛發電廠派對舞台（1～8 人動態單/雙排）
    this.stage = buildPowerPlantStage(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.stage.root)

    // 3. 3D 粒子系統（電弧星光 + 頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽高空鏡頭
    const { readyPos, readyLook, introStartPos, introStartLook } = this.computeCameraTargets()
    this.camPos.copy(introStartPos)
    this.camLook.copy(introStartLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      const p = Math.min(1, this.preTime / 2.6)
      const ease = 1 - Math.pow(1 - p, 3)
      this.camPos.lerpVectors(introStartPos, readyPos, ease)
      this.camLook.lerpVectors(introStartLook, readyLook, ease)
      this.engine.camera.position.copy(this.camPos)
      this.engine.camera.lookAt(this.camLook)

      this.stage.updateAmbient(dt, this.preTime, 0.12)
      this.stage.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.logic.begin(this.ctx.now())
    this.ctx.audio.go()
    this.ctx.audio.startBgm(146)
    this.ctx.sendToPlayers({ prompt: '順時針畫圓發電！越快越多電 ⚡', score: '0.0 kJ', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.podiumStartAt !== null || input.inputType !== 'drag') return
    const angle = Number(input.inputData?.angle)
    this.logic.crank(input.playerId, angle, this.ctx.inputTime(input), this.now)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    const nowMs = this.ctx.now()

    // 首次時間到：進入 3.0 秒 3D 頒獎台
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.stage.updateAmbient(safeDt, now, 1)
      this.stage.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
      this.engine.render()
      this.renderHud()
      return
    }

    let maxSpeed = 0
    let totalEnergy = 0
    const leaders = new Set(this.logic.leaders())

    this.ctx.players.forEach((p) => {
      const sp = this.logic.speed(p.id, nowMs)
      const energy = this.logic.gens.get(p.id)?.energy ?? 0
      totalEnergy += energy
      if (sp > maxSpeed) maxSpeed = sp

      // 累計曲柄旋轉角度
      const nextSpin = (this.spin.get(p.id) ?? 0) + sp * TAU * safeDt
      this.spin.set(p.id, nextSpin)

      const st = this.stage.stations.get(p.id)
      const ch = this.stage.chars.get(p.id)

      // 新燈泡亮起：電光粒子爆閃 + 清脆得分音效
      const lit = bulbsLit(energy)
      if (lit > (this.litShown.get(p.id) ?? 0)) {
        this.litShown.set(p.id, lit)
        if (st) {
          st.flashPulse = 1
          this.particles.spawnSparks(st.bulbWorldPos.x, st.bulbWorldPos.y + 0.1, st.bulbWorldPos.z, 0xfacc15, 7)
          this.particles.spawnSparks(st.bulbWorldPos.x, st.bulbWorldPos.y + 0.1, st.bulbWorldPos.z, 0x38bdf8, 5)
        }
        if (now - this.lastTick > 0.22) {
          this.lastTick = now
          this.ctx.audio.score()
        }
      }

      // 更新 3D 發電機台狀態
      if (st) {
        st.crankPivot.rotation.z = -nextSpin

        // 透明發光能量蓄電柱高度與顏色
        const fillRatio = Math.max(0.03, Math.min(1, energy / MAX_VISUAL_ENERGY))
        st.currentFill = THREE.MathUtils.lerp(st.currentFill, fillRatio, Math.min(1, safeDt * 8))
        st.energyBar.scale.y = st.currentFill
        this.tmpColorA.setHex(0x38bdf8)
        this.tmpColorB.setHex(0xfacc15)
        this.tmpColorA.lerp(this.tmpColorB, Math.min(1, fillRatio * 1.15))
        st.energyMat.color.copy(this.tmpColorA)
        st.energyMat.emissive.copy(this.tmpColorA)
        st.energyMat.emissiveIntensity = 0.4 + fillRatio * 0.95 + Math.min(0.6, sp * 0.22)

        // 頂端巨型 3D 燈泡亮度與脈衝
        st.flashPulse = Math.max(0, st.flashPulse - safeDt * 2.8)
        const bulbLevel = Math.min(1, lit / BULBS + fillRatio * 0.25)
        this.tmpColorA.setHex(0x64748b)
        this.tmpColorB.setHex(0xfef08a)
        this.tmpColorA.lerp(this.tmpColorB, Math.min(1, bulbLevel * 1.2 + st.flashPulse * 0.5))
        st.bulbMat.color.copy(this.tmpColorA)
        st.bulbMat.emissiveIntensity = 0.08 + bulbLevel * 1.35 + st.flashPulse * 1.4
        st.filamentMat.emissiveIntensity = 0.15 + bulbLevel * 1.6 + st.flashPulse * 1.2

        const pulseScale = 1 + st.flashPulse * 0.22 + (bulbLevel >= 0.95 ? Math.sin(now * 9) * 0.04 : 0)
        st.bulbMesh.scale.setScalar(pulseScale)
        st.bulbGlowMat.opacity = Math.min(0.55, bulbLevel * 0.34 + st.flashPulse * 0.32)
        st.bulbGlow.scale.setScalar(0.85 + bulbLevel * 0.45 + st.flashPulse * 0.35)

        // 發光電纜隨轉速脈動
        st.cableMat.emissiveIntensity = 0.2 + Math.min(1.3, sp * 0.45) + 0.15 * Math.sin(now * 8 + st.worldPos.x)

        // 領先者金色發光環
        const isLeader = leaders.has(p.id)
        st.leaderRing.visible = isLeader
        if (isLeader) {
          st.leaderRing.rotation.z = now * 1.8
          const s = 1 + Math.sin(now * 6) * 0.04
          st.leaderRing.scale.set(s, s, 1)
        }

        // 高速發電時於飛輪與燈泡周圍噴出藍黃電弧星光
        if (this.started && sp >= 1.1) {
          const lastSp = this.sparkCooldown.get(p.id) ?? -9
          const cd = Math.max(0.11, 0.32 / Math.max(1, sp))
          if (now - lastSp >= cd) {
            this.sparkCooldown.set(p.id, now)
            const sparkColor = this.ctx.random() > 0.45 ? 0x38bdf8 : 0xfacc15
            this.particles.spawnSparks(st.crankWorldPos.x, st.crankWorldPos.y, st.crankWorldPos.z, sparkColor, 3)
            if (sp >= 2.2) {
              this.particles.spawnSparks(st.bulbWorldPos.x, st.bulbWorldPos.y, st.bulbWorldPos.z, 0xfef08a, 2)
            }
          }
        }
      }

      // 3D 動物選手動畫：依轉速從 idle -> swing -> run 加速賣力搖轉
      if (ch) {
        if (!this.started || sp <= 0.08) {
          ch.setAnimation('idle', 1)
        } else if (sp < 2.1) {
          ch.setAnimation('swing', 1.0 + sp * 0.85)
        } else {
          ch.setAnimation('run', 1.45 + Math.min(2.2, (sp - 1.5) * 0.7))
        }
        ch.update(safeDt)
      }

      // 手機個人電量：同一人最多每 300ms 一次，有變化才送
      if (this.started) {
        const kj = this.logic.energyOf(p.id)
        const last = this.lastSent.get(p.id)
        if (!last || (now - last.at >= 0.3 && kj !== last.kj)) {
          this.lastSent.set(p.id, { at: now, kj })
          this.ctx.sendToPlayers({ score: `${kj.toFixed(1)} kJ` }, [p.id])
        }
      }
    })

    // 低沉電流嗡嗡聲：轉越快越密
    if (this.started && maxSpeed > 0.3) {
      const gap = Math.max(0.2, 0.9 / maxSpeed)
      if (now - this.lastHum >= gap) {
        this.lastHum = now
        this.ctx.audio.beep(80 + Math.min(4, maxSpeed) * 30, 0.07, 'sawtooth', 0.02)
      }
    }

    // 更新環境（遠景亮燈城市隨總電量越來越亮！）
    const avgRatio = Math.min(1, totalEnergy / Math.max(1, this.ctx.players.length * MAX_VISUAL_ENERGY * 0.5))
    this.stage.updateAmbient(safeDt, now, avgRatio)
    this.updateRaceCamera(safeDt, now, maxSpeed)
    this.particles.update(safeDt)

    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.players.forEach((p) => {
      const kj = this.logic.energyOf(p.id).toFixed(1)
      this.ctx.sendToPlayers({ prompt: `⏱ 時間到！你發了 ${kj} kJ`, score: `${kj} kJ`, locked: true }, [p.id])
    })

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.stage.podium.placeCharacters(ranks, this.stage.chars, this.particles)
  }

  private computeCameraTargets() {
    const span = this.stage.spanX
    const twoRows = this.stage.twoRows
    const distZ = twoRows ? Math.max(15.2, span * 0.72) : Math.max(10.8, span * 0.72)
    const camY = twoRows ? 8.2 : Math.max(5.2, span * 0.28)
    const lookY = twoRows ? 2.15 : 2.05
    return {
      readyPos: new THREE.Vector3(0, camY, distZ),
      readyLook: new THREE.Vector3(0, lookY, twoRows ? -0.3 : -0.4),
      introStartPos: new THREE.Vector3(-4.5, camY + 6.5, distZ + 7.5),
      introStartLook: new THREE.Vector3(0, lookY + 1.2, -2.5),
    }
  }

  private updateRaceCamera(dt: number, t: number, maxSpeed: number) {
    const { readyPos, readyLook } = this.computeCameraTargets()
    const swayX = Math.sin(t * 0.65) * 0.55
    const boostZ = -Math.min(0.9, maxSpeed * 0.22)
    const desiredPos = new THREE.Vector3(readyPos.x + swayX, readyPos.y + Math.sin(t * 0.9) * 0.16, readyPos.z + boostZ)
    const k = Math.min(1, dt * 4.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(readyLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '發電大賽頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 左上與右上補充資訊膠囊（嚴格置於 y >= 86，避免重疊主持人頂部工具列）
    draw.roundRect(g, 36, 92, 340, 56, 28, 'rgba(15, 23, 42, 0.78)', '#38bdf8', 3)
    draw.text(g, `⚡ 發電大賽｜每圈 ${this.logic.energyPerTurn} kJ`, 206, 121, 24, '#fef08a')

    let totalKj = 0
    this.ctx.players.forEach((p) => (totalKj += this.logic.energyOf(p.id)))
    draw.roundRect(g, width - 340, 92, 304, 56, 28, 'rgba(15, 23, 42, 0.78)', '#facc15', 3)
    draw.text(g, `城市供電 ${totalKj.toFixed(1)} kJ`, width - 188, 121, 24, '#7dd3fc')

    // 3. 底部即時排名條（2～8 人不重疊）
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
    this.logic.disconnect(playerId)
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
  gameId: '006-power-generator',
  thumbnail: '⚡',
  instructions: ({ energyPerTurn }) => [
    '手機是發電機搖桿：手指按住在圓盤上順時針畫圓，驅動 3D 動物賣力搖轉發電！',
    (energyPerTurn ? `每圈發 ${energyPerTurn} kJ，` : '') + `每 ${KJ_PER_BULB} kJ 點亮一顆燈泡`,
    '時間到時總電量最多的人登上 3D 頒獎台獲勝（穩穩地轉最划算）',
  ],
  controller: { type: 'touchpad', mode: 'crank' },
  scoring: { unit: 'kJ' },
  create: (ctx) => new PowerGenerator(ctx),
})
