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
import { FINISH, RowingLogic, TARGET_MAX, TARGET_MIN, type RhythmTag } from './logic'
import { buildRowingScene, COURSE_LEN, holdOars, type RowingSceneRefs } from './scene3d'

const PODIUM_SEC = 5.5
const FINISH_RUNOUT_X = COURSE_LEN + 2.6

const TAG_TEXT: Record<RhythmTag, string> = {
  first: '出發！',
  fast: '太快了，放慢一點',
  good: '節奏剛好！',
  slow: '太慢了，再快一點',
}

interface BoatVisual {
  x: number
  strokeAge: number
  slipTimer: number
  goodStreak: number
  goldGlow: number
  wakeCooldown: number
  lastTag: RhythmTag
}

class RowingRace implements MiniGame {
  private logic!: RowingLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: RowingSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private visuals = new Map<string, BoatVisual>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false
  private lastSent = new Map<string, number>()
  private finishedSent = new Set<string>()

  // 演出狀態
  private ribbonAnim = 0
  private firstBannerAt: number | null = null
  private firstBannerName = ''
  private podiumStartAt: number | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new RowingLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.options?.finishMeters ?? FINISH,
    )

    // 1. 建立陽光湖畔 Three.js 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0284c7,
      skyBottom: 0xbae6fd,
      fogColor: 0xd0f0fd,
      fogNear: 78,
      fogFar: 220,
      fov: 44,
    })

    // 2. 建立 1～8 條水道的陽光湖畔賽道與雙槳輕艇
    this.scene3d = buildRowingScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)

    // 3. 3D 粒子系統（彩紙、金光火花）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 建立玩家專屬 3D 動物角色並坐進各自輕艇
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(0.78)
      ch.setFacing(Math.PI / 2) // 面向 +X（船頭方向）
      ch.setAnimation('idle', 1)
      const rig = this.scene3d.boats.get(p.id)!
      rig.seatAnchor.add(ch.root)
      this.chars.set(p.id, ch)
      this.visuals.set(p.id, {
        x: 0,
        strokeAge: 9,
        slipTimer: 0,
        goodStreak: 0,
        goldGlow: 0,
        wakeCooldown: 0,
        lastTag: 'first',
      })
    })

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始鏡頭設在湖畔高處俯瞰賽道全景
    const w = this.scene3d.waterWidth
    this.camPos.set(-12, 13.5 + w * 0.34, 15.5 + w * 0.62)
    this.camLook.set(COURSE_LEN * 0.36, 1.4, 0)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前預覽運鏡（倒數階段）
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.scene3d.updateAmbient(dt, this.preTime, false)
      this.updateIntroBoats(this.preTime)
      this.updateIntroCamera(dt)
      this.chars.forEach((ch, id) => { holdOars(ch, this.scene3d.boats.get(id)!); ch.update(dt) })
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
    this.ctx.sendToPlayers({ prompt: `大約每 ${TARGET_MIN}～${TARGET_MAX} 秒揮一下划槳！`, score: '0 m', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'swing') return
    if (this.podiumStartAt !== null) return
    const power = Number(input.inputData?.power)
    if (!this.logic.stroke(input.playerId, this.ctx.inputTime(input), power, this.now)) return

    const b = this.logic.boats.get(input.playerId)!
    const vis = this.visuals.get(input.playerId)
    const rig = this.scene3d.boats.get(input.playerId)

    if (vis && rig) {
      vis.strokeAge = 0
      vis.lastTag = b.lastTag
      const bx = rig.root.position.x
      const bz = rig.laneZ

      if (b.lastTag === 'good') {
        vis.goodStreak += 1
        vis.goldGlow = Math.min(1, 0.72 + vis.goodStreak * 0.14)
        vis.slipTimer = 0
        // 連擊節奏音階微揚 + 船尾浪花與金色星光
        const pitch = 620 + Math.min(6, vis.goodStreak - 1) * 55
        this.ctx.audio.beep(pitch, 0.085, 'triangle', 0.34)
        this.scene3d.spawnSplash(bx - 1.5, 0.12, bz, 8, 1.5, 2.7)
        this.scene3d.spawnSplash(bx + 0.1, 0.1, bz - 1.25, 4, 1.1, 2.0)
        this.scene3d.spawnSplash(bx + 0.1, 0.1, bz + 1.25, 4, 1.1, 2.0)
        this.particles.spawnSparks(bx, 0.9, bz, 0xfacc15, vis.goodStreak >= 2 ? 10 : 6)
      } else if (b.lastTag === 'fast') {
        vis.goodStreak = 0
        vis.slipTimer = 0.42
        vis.goldGlow = 0
        // 太快打滑：低悶拍水聲 + 大量四濺水花
        this.ctx.audio.beep(210, 0.08, 'sawtooth', 0.18)
        this.scene3d.spawnSplash(bx + 0.15, 0.15, bz - 1.2, 8, 2.4, 3.6)
        this.scene3d.spawnSplash(bx + 0.15, 0.15, bz + 1.2, 8, 2.4, 3.6)
      } else {
        vis.goodStreak = 0
        vis.slipTimer = 0
        this.ctx.audio.tick()
        this.scene3d.spawnSplash(bx - 1.4, 0.1, bz, 5, 1.2, 2.1)
      }
    } else {
      if (b.lastTag === 'good') this.ctx.audio.beep(660, 0.08, 'triangle', 0.35)
      else this.ctx.audio.tick()
    }

    const last = this.lastSent.get(input.playerId) ?? -1
    if (this.now - last >= 0.3) {
      this.lastSent.set(input.playerId, this.now)
      this.ctx.sendToPlayers({ prompt: TAG_TEXT[b.lastTag], score: `${b.x.toFixed(0)} / ${this.logic.finish} m` }, [input.playerId])
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      // 3.0 秒 3D 頒獎台階段
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(safeDt, now, true)
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
      this.engine.render()
      this.renderHud()
      return
    }

    if (this.started) {
      this.logic.step(safeDt, now)

      // 檢查抵達終點的玩家
      this.logic.boats.forEach((b, id) => {
        if (b.finishedAt !== null && !this.finishedSent.has(id)) {
          this.finishedSent.add(id)
          const rig = this.scene3d.boats.get(id)
          const z = rig?.laneZ ?? 0
          // 第一名衝線爆出彩帶與彩紙
          if (!this.scene3d.ribbonBroken) {
            this.scene3d.ribbonBroken = true
            this.firstBannerAt = now
            this.firstBannerName = this.ctx.player(id)?.name ?? '冠軍'
            this.ctx.audio.finish()
            this.particles.spawnConfetti(COURSE_LEN, 2.6, z, 72)
            this.particles.spawnSparks(COURSE_LEN, 1.8, z, 0xfacc15, 20)
          } else {
            this.ctx.audio.success()
            this.particles.spawnConfetti(COURSE_LEN, 2.2, z, 24)
          }
          this.ctx.sendToPlayers({ prompt: `🏁 抵達終點！${b.finishedAt.toFixed(2)} 秒`, locked: true }, [id])
        }
      })

      // 更新所有 3D 輕艇、雙槳、浪花、金光與動物動畫
      this.updateRacingBoats(safeDt, now)

      // 終點彩帶斷裂飄飛動畫
      if (this.scene3d.ribbonBroken && this.ribbonAnim < 1) {
        this.ribbonAnim = Math.min(1, this.ribbonAnim + safeDt * 2.5)
        const a = this.ribbonAnim
        this.scene3d.ribbonLeft.position.x = COURSE_LEN + a * 3.0
        this.scene3d.ribbonLeft.position.y = Math.max(0.2, 1.45 - a * 1.1)
        this.scene3d.ribbonLeft.rotation.y = a * 1.25
        this.scene3d.ribbonRight.position.x = COURSE_LEN + a * 3.0
        this.scene3d.ribbonRight.position.y = Math.max(0.2, 1.45 - a * 1.1)
        this.scene3d.ribbonRight.rotation.y = -a * 1.25
      }

      this.scene3d.updateAmbient(safeDt, now, this.scene3d.ribbonBroken)
      this.updateRaceCamera(safeDt)
      this.particles.update(safeDt)

      // 判斷是否結束 → 進入 3.0 秒 3D 頒獎台
      if (this.logic.isOver(now)) {
        this.enterPodium(now)
      }
    } else {
      this.scene3d.updateAmbient(0, 0, false)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private updateIntroBoats(t: number) {
    this.scene3d.boats.forEach((rig) => {
      rig.hullGroup.position.y = Math.sin(t * 2.6 + rig.phase) * 0.06
      rig.hullGroup.rotation.x = Math.sin(t * 2.1 + rig.phase) * 0.04
      rig.hullGroup.rotation.z = 0
    })
  }

  private updateRacingBoats(dt: number, t: number) {
    this.ctx.players.forEach((p) => {
      const b = this.logic.boats.get(p.id)!
      const rig = this.scene3d.boats.get(p.id)!
      const vis = this.visuals.get(p.id)!
      const ch = this.chars.get(p.id)!

      vis.strokeAge += dt
      vis.slipTimer = Math.max(0, vis.slipTimer - dt)
      vis.goldGlow = Math.max(0, vis.goldGlow - dt * 0.65)
      vis.wakeCooldown -= dt

      // 船身位置平滑推進
      const targetX = b.finishedAt !== null ? FINISH_RUNOUT_X : (b.x / this.logic.finish) * COURSE_LEN
      vis.x = THREE.MathUtils.lerp(vis.x, targetX, Math.min(1, dt * 11))
      rig.root.position.x = vis.x

      // 船身隨速度前衝微仰 + 波浪浮動 + 打滑左右搖晃
      const speedNorm = Math.min(1, b.v / 14)
      const bobY = Math.sin(t * 3.4 + rig.phase) * 0.055 + speedNorm * 0.07
      const surgePitch = speedNorm * 0.14 + (vis.strokeAge < 0.35 ? Math.sin((vis.strokeAge / 0.35) * Math.PI) * 0.08 : 0)
      const slipRoll = vis.slipTimer > 0 ? Math.sin(t * 34 + rig.phase) * 0.24 * (vis.slipTimer / 0.42) : 0
      const gentleRoll = Math.sin(t * 2.5 + rig.phase) * 0.045

      rig.hullGroup.position.y = bobY
      rig.hullGroup.rotation.z = THREE.MathUtils.lerp(rig.hullGroup.rotation.z, surgePitch, Math.min(1, dt * 10))
      rig.hullGroup.rotation.x = THREE.MathUtils.lerp(rig.hullGroup.rotation.x, gentleRoll + slipRoll, Math.min(1, dt * 12))

      // 雙槳前後劃水動畫（正常劃水弧線 vs 打滑急促亂晃）
      let sweep = 0
      let dip = 0
      if (vis.slipTimer > 0) {
        sweep = Math.sin(t * 38) * 0.65
        dip = 0.22 + Math.cos(t * 38) * 0.25
      } else if (vis.strokeAge < 0.48) {
        const u = vis.strokeAge / 0.48
        sweep = Math.sin(u * Math.PI * 2) * 0.72
        dip = u < 0.5 ? -0.18 : 0.28
      } else {
        sweep = Math.sin(t * 2.0 + rig.phase) * 0.08
        dip = 0.08
      }
      rig.leftOarPivot.rotation.y = sweep
      rig.rightOarPivot.rotation.y = -sweep
      rig.leftOarPivot.rotation.x = 0.34 - dip
      rig.rightOarPivot.rotation.x = -0.34 + dip

      // 金光加速光環
      const glow = vis.goldGlow * (0.78 + 0.22 * Math.sin(t * 14))
      rig.goldAuraMat.opacity = glow * 0.85
      rig.goldAuraMesh.visible = glow > 0.03
      rig.goldAuraMesh.scale.set(1.45 + glow * 0.14, 0.65 + glow * 0.08, 1)

      // 船尾 V 型浪花尾跡 + 連續白色水花粒子
      rig.wakeMat.opacity = b.finishedAt !== null ? 0.08 : Math.min(0.72, speedNorm * 0.78)
      const wakeScaleX = 0.45 + speedNorm * 1.1
      rig.wakeLeft.scale.set(wakeScaleX, 1, 1)
      rig.wakeRight.scale.set(wakeScaleX, 1, 1)

      if (b.v > 2.2 && vis.wakeCooldown <= 0) {
        vis.wakeCooldown = Math.max(0.06, 0.18 - speedNorm * 0.11)
        this.scene3d.spawnSplash(vis.x - 1.85, 0.08, rig.laneZ, speedNorm > 0.6 ? 3 : 2, 0.9, 1.4)
      }

      // 角色動畫切換
      if (b.finishedAt !== null) {
        ch.setAnimation('victory', 1.15)
      } else if (vis.slipTimer > 0) {
        ch.setAnimation('hit', 1.4)
      } else if (vis.strokeAge < 0.5) {
        ch.setAnimation('swing', 1.35 + speedNorm * 0.6)
      } else {
        ch.setAnimation('idle', 1)
      }
      if (b.finishedAt === null) holdOars(ch, rig)
      else ch.pin(null)
      ch.update(dt)
    })
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    // 把角色從船艙移回主場景並恢復原始比例，交給共用 3D PodiumRig 排版
    this.chars.forEach((ch) => {
      ch.pin(null)
      this.engine.scene.add(ch.root)
      ch.root.scale.setScalar(1)
      ch.root.rotation.set(0, 0, 0)
    })

    const ranks = this.getRanks()
    this.scene3d.podium.placeCharacters(ranks, this.chars, this.particles)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const w = this.scene3d.waterWidth
    const startPos = new THREE.Vector3(-12, 13.5 + w * 0.34, 15.5 + w * 0.62)
    const readyPos = new THREE.Vector3(-7.0, 5.8 + w * 0.28, 9.0 + w * 0.55)
    const startLook = new THREE.Vector3(COURSE_LEN * 0.36, 1.4, 0)
    const readyLook = new THREE.Vector3(7.0, 1.1, 0)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateRaceCamera(dt: number) {
    let minX = Infinity
    let maxX = -Infinity
    this.visuals.forEach((v) => {
      if (v.x < minX) minX = v.x
      if (v.x > maxX) maxX = v.x
    })
    if (!Number.isFinite(minX)) {
      minX = 0
      maxX = 0
    }

    // 領先者接近終點時，平滑把終點拱門帶進畫面
    const focusMax = maxX > COURSE_LEN * 0.72 ? Math.max(maxX, COURSE_LEN) : maxX
    const midX = (minX + focusMax) * 0.5
    const spread = focusMax - minX
    const w = this.scene3d.waterWidth

    const zoom = Math.max(w * 0.64, spread * 0.46)
    const desiredPos = new THREE.Vector3(
      midX - 6.0 - zoom * 0.32,
      6.2 + w * 0.22 + zoom * 0.36,
      10.0 + w * 0.46 + zoom * 0.66,
    )
    const desiredLook = new THREE.Vector3(Math.min(COURSE_LEN + 2, midX + 3.4), 1.0, 0)

    const k = Math.min(1, dt * 5.2)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 太陽陰影跟隨賽艇重心
    this.engine.sun.position.set(midX + 18, 38, 22)
    this.engine.sun.target.position.set(midX, 0, 0)
  }

  private getRanks(): three.RankItem[] {
    return three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.getRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '划船競速頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 右上節奏提示膠囊（y >= 86，絕不與主持人頂部工具列重疊）
    const beatPeriod = (TARGET_MIN + TARGET_MAX) * 0.5
    const beatPhase = ((this.started ? this.now : this.preTime) % beatPeriod) / beatPeriod
    const pulse = Math.max(0, 1 - beatPhase * 2.8)
    const pillW = 368
    const pillH = 54
    const pillX = width - pillW - 36
    const pillY = 92
    draw.roundRect(g, pillX, pillY, pillW, pillH, 27, 'rgba(15, 23, 42, 0.78)', '#38bdf8', 3)
    // 節奏脈衝圓點
    g.save()
    g.fillStyle = pulse > 0.35 ? '#facc15' : 'rgba(250, 204, 21, 0.38)'
    g.beginPath()
    g.arc(pillX + 30, pillY + pillH / 2, 10 + pulse * 5, 0, Math.PI * 2)
    g.fill()
    g.restore()
    draw.text(g, `黃金節奏 ${TARGET_MIN}～${TARGET_MAX} 秒一槳`, pillX + 54, pillY + pillH / 2 + 1, 22, '#ffffff', 'left')

    // 3. 第一名衝線橫幅
    if (this.firstBannerAt !== null) {
      const age = this.now - this.firstBannerAt
      if (age < 2.2) {
        const alpha = age > 1.7 ? Math.max(0, (2.2 - age) / 0.5) : 1
        g.save()
        g.globalAlpha = alpha
        draw.roundRect(g, 610, 96, 700, 74, 37, 'rgba(15, 23, 42, 0.84)', '#facc15', 5)
        draw.text(g, `🏁 ${this.firstBannerName} 搶先衝線！`, 960, 134, 40, '#facc15')
        g.restore()
      }
    }

    // 4. 底部即時排名條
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
    // 揮動是一次性的輸入；斷線的人船靠慣性慢慢停下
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
    this.scene3d?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '015-rowing-race',
  thumbnail: '🚣',
  instructions: [
    '每揮一下手機就划一槳，力道越大推得越遠',
    `節奏最重要：大約每 ${TARGET_MIN}～${TARGET_MAX} 秒一槳最快，連續好節奏還會發金光加速！`,
    `先划完 200（預設） 公尺衝破終點彩帶的人獲勝，時間到則比距離`,
  ],
  controller: { type: 'swing', swingDirection: 'any', safetyNotice: true },
  scoring: { unit: 'm' },
  create: (ctx) => new RowingRace(ctx),
})
