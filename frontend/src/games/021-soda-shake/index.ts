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
import { BURST, SAFE_HIGH, SAFE_LOW, SodaShakeLogic, zoneOf, type Zone } from './logic'
import { buildBeachSodaScene, ZONE_CSS, ZONE_HEX, type BeachSodaSceneRefs } from './scene3d'
import { palmsOn } from '@/animations/holds'

const PODIUM_SEC = 5.5

class SodaShake implements MiniGame {
  private logic!: SodaShakeLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: BeachSodaSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false

  private wobbleAt = new Map<string, number>()
  private wobblePower = new Map<string, number>()
  private prevZone = new Map<string, Zone>()
  private foamTrailUntil = new Map<string, number>()
  private foamTrailAcc = new Map<string, number>()

  private podiumStartAt: number | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private camShake = 0

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new SodaShakeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    this.ctx.options?.leakRate,
    )

    // 1. 建立共用 Three.js 3D 引擎（夏日海灘晴空）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0ea5e9,
      skyBottom: 0xe0f2fe,
      fogColor: 0xdbeafe,
      fogNear: 55,
      fogFar: 175,
      fov: 44,
    })

    // 2. 建立 3D 夏日海灘派對汽水吧場景（1～4 單排、5～8 雙排階梯式）
    this.scene3d = buildBeachSodaScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)

    // 3. 共用 3D 粒子系統（星光、頒獎台彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 建立每位玩家的 Low Poly 3D 動物角色站在吧台旁
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const st = this.scene3d.stations.get(p.id)!
      ch.root.position.copy(st.charPos)
      // 面向 +Z 鏡頭並微轉向身旁的汽水瓶
      ch.setFacing(1.42)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.prevZone.set(p.id, 'low')
    })

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始鏡頭設於海灘斜上方全景（賽前預覽運鏡起點）
    const { startPos, startLook } = this.computeIntroVectors()
    this.camPos.copy(startPos)
    this.camLook.copy(startLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前倒數期間啟動預覽運鏡與海灘動態
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.scene3d.updateAmbient(dt, this.preTime)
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
    this.ctx.audio.startBgm(144)
    this.ctx.sendToPlayers({ prompt: '搖晃汽水！看大螢幕的壓力計，快爆之前停手', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'shake') return
    if (this.podiumStartAt !== null) return
    const power = Number(input.inputData?.power ?? 0.6)
    const r = this.logic.shake(input.playerId, power, this.ctx.inputTime(input), this.now)
    if (!r) return

    this.wobbleAt.set(input.playerId, this.now)
    this.wobblePower.set(input.playerId, Number.isFinite(power) ? Math.max(0.2, Math.min(1, power)) : 0.6)
    const st = this.scene3d.stations.get(input.playerId)

    if (r === 'burst') {
      // 爆開！轟隆音效 + 瓶蓋衝天 + 沖天白色泡沫噴泉 + 鏡頭微震 + 動物嚇暈
      this.ctx.audio.fail()
      this.ctx.audio.hit()
      this.ctx.audio.whoosh()
      this.camShake = Math.min(0.65, this.camShake + 0.42)

      if (st) {
        st.capLaunched = true
        st.capVel.set((this.ctx.random() - 0.5) * 3.2, 13.5 + this.ctx.random() * 2.5, 1.5 + this.ctx.random() * 2.0)
        this.scene3d.spawnFoamBurst(st.mouthWorldPos, 30, 1.15)
        this.particles.spawnSparks(st.mouthWorldPos.x, st.mouthWorldPos.y, st.mouthWorldPos.z, 0xff4d6d, 14)
        this.foamTrailUntil.set(input.playerId, this.now + 1.45)
        this.foamTrailAcc.set(input.playerId, 0)
      }

      const ch = this.chars.get(input.playerId)
      if (ch) ch.setAnimation('hit', 1.2)

      this.ctx.sendToPlayers({ prompt: '💥 爆開了！這回合 0 分', locked: true }, [input.playerId])
      return
    }

    const b = this.logic.bottles.get(input.playerId)!
    const zone = zoneOf(b)
    const prev = this.prevZone.get(input.playerId) ?? 'low'
    if (zone === 'safe' && prev !== 'safe') {
      this.ctx.audio.score()
      if (st) {
        this.particles.spawnSparks(st.mouthWorldPos.x, st.mouthWorldPos.y - 0.5, st.mouthWorldPos.z, 0xfacc15, 10)
      }
    } else {
      // 壓力刻意不送到手機，只在大螢幕顯示；隨壓力提高氣泡音效音高
      this.ctx.audio.beep(300 + b.pressure * 6, 0.04, 'sine', 0.035)
    }
    this.prevZone.set(input.playerId, zone)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.podiumStartAt === null) {
      this.logic.tick(safeDt, now)
      if (this.logic.isOver(now)) {
        this.enterPodium(now)
      }
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(safeDt, now)
      this.scene3d.updateFoam(safeDt)
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      this.updateStations(safeDt, now)
      this.scene3d.updateAmbient(safeDt, now)
      this.scene3d.updateFoam(safeDt)
      this.particles.update(safeDt)
      this.updatePlayCamera(safeDt, now)
    } else {
      this.scene3d.updateAmbient(0, 0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private updateStations(dt: number, now: number) {
    this.ctx.players.forEach((p) => {
      const b = this.logic.bottles.get(p.id)!
      const st = this.scene3d.stations.get(p.id)!
      const ch = this.chars.get(p.id)!
      const zone = zoneOf(b)
      this.prevZone.set(p.id, zone)

      const sinceShake = now - (this.wobbleAt.get(p.id) ?? -9)
      const isShaking = !b.burst && sinceShake < 0.28
      const shakePower = this.wobblePower.get(p.id) ?? 0.6

      // ── 1. 汽水瓶震動、膨脹、發紅與氣泡 ──
      if (b.burst) {
        st.bottlePivot.position.y = THREE.MathUtils.lerp(st.bottlePivot.position.y, st.bottleBaseY, Math.min(1, dt * 10))
        st.bottlePivot.rotation.z = THREE.MathUtils.lerp(st.bottlePivot.rotation.z, 0, Math.min(1, dt * 10))
        st.bottlePivot.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, dt * 10))
        st.liquidMesh.scale.y = THREE.MathUtils.lerp(st.liquidMesh.scale.y, 0.26, Math.min(1, dt * 6))
        st.glassMat.emissive.setHex(0x000000)
        st.glassMat.emissiveIntensity = 0
        st.liquidMat.emissiveIntensity = 0.08
      } else {
        // 壓力越高、剛搖晃時震動越劇烈
        const activeAmp = isShaking ? (1 - sinceShake / 0.28) * (0.14 + shakePower * 0.14) : 0
        const dangerAmp = zone === 'danger' ? 0.085 : zone === 'safe' ? 0.025 : 0
        const totalAmp = Math.max(activeAmp, dangerAmp)

        const bobY = isShaking ? Math.abs(Math.sin(now * 38)) * (0.16 + shakePower * 0.14) : 0
        st.bottlePivot.position.y = st.bottleBaseY + bobY
        st.bottlePivot.rotation.z = Math.sin(now * 52) * totalAmp * 1.15
        st.bottlePivot.rotation.x = Math.cos(now * 44) * totalAmp * 0.65

        // 接近爆裂時劇烈膨脹 + 發紅脈動
        const pressureRatio = Math.min(1, b.pressure / BURST)
        const pulse = zone === 'danger' ? 0.08 * (0.5 + 0.5 * Math.sin(now * 26)) : 0
        const bulge = 1 + pressureRatio * 0.08 + (zone === 'danger' ? 0.08 : 0) + pulse
        st.bottlePivot.scale.set(bulge, 1 + pressureRatio * 0.04, bulge)

        // 液面隨壓力略微翻湧升高
        const targetLiquidY = 0.92 + pressureRatio * 0.34
        st.liquidMesh.scale.y = THREE.MathUtils.lerp(st.liquidMesh.scale.y, targetLiquidY, Math.min(1, dt * 8))

        if (zone === 'danger') {
          const redGlow = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(now * 24))
          st.glassMat.emissive.setHex(0xff2a2a)
          st.glassMat.emissiveIntensity = redGlow
          st.liquidMat.emissive.setHex(0xff3b30)
          st.liquidMat.emissiveIntensity = 0.4 + redGlow * 0.5
        } else {
          st.glassMat.emissive.setHex(0x000000)
          st.glassMat.emissiveIntensity = 0
          st.liquidMat.emissive.copy(st.liquidMat.color)
          st.liquidMat.emissiveIntensity = zone === 'safe' ? 0.32 : 0.16
        }
      }

      // 瓶內翻騰氣泡球更新
      const bubbleSpeedMul = b.burst ? 0.4 : 0.6 + (b.pressure / 100) * 3.4 + (isShaking ? 1.8 : 0)
      const liquidHeight = st.liquidMesh.scale.y
      for (let k = 0; k < st.bubbles.length; k++) {
        const bub = st.bubbles[k]
        bub.y += bub.speed * bubbleSpeedMul * dt
        if (bub.y > 1) bub.y -= 1
        const showCount = b.burst ? 3 : Math.max(2, Math.floor(2 + (b.pressure / 100) * st.bubbles.length))
        bub.mesh.visible = k < showCount
        bub.mesh.position.y = 0.1 + bub.y * Math.max(0.22, liquidHeight - 0.06)
        const wob = Math.sin(now * 7 + bub.angle) * 0.03
        bub.mesh.position.x = Math.cos(bub.angle) * bub.radius + wob
        bub.mesh.position.z = Math.sin(bub.angle) * bub.radius - wob
      }

      // ── 2. 瓶蓋飛出物理與爆後泡沫噴泉尾流 ──
      if (st.capLaunched) {
        st.capVel.y -= 18 * dt
        st.capGroup.position.x += st.capVel.x * dt
        st.capGroup.position.y += st.capVel.y * dt
        st.capGroup.position.z += st.capVel.z * dt
        st.capGroup.rotation.x += 12 * dt
        st.capGroup.rotation.z += 9 * dt
        if (st.capGroup.position.y < -1.5) st.capGroup.visible = false
      }

      const trailUntil = this.foamTrailUntil.get(p.id) ?? 0
      if (now < trailUntil) {
        const acc = (this.foamTrailAcc.get(p.id) ?? 0) + dt
        if (acc >= 0.08) {
          this.foamTrailAcc.set(p.id, 0)
          const remain = (trailUntil - now) / 1.45
          this.scene3d.spawnFoamBurst(st.mouthWorldPos, 4, 0.55 + remain * 0.55)
        } else {
          this.foamTrailAcc.set(p.id, acc)
        }
      }

      // ── 3. 安全高區金色光環 ──
      if (zone === 'safe') {
        st.haloMesh.visible = true
        st.haloMesh.rotation.z = now * 2.2
        st.haloMesh.position.y = st.bottleBaseY + 0.08 + Math.sin(now * 5) * 0.04
        st.haloMat.emissiveIntensity = 0.75 + 0.35 * Math.sin(now * 8)
      } else {
        st.haloMesh.visible = false
      }

      // ── 4. 3D 壓力標尺更新 ──
      const shownPressure = b.burst ? 110 : b.pressure
      const fillRatio = Math.max(0.015, Math.min(1, shownPressure / 110))
      st.gaugeFill.scale.y = fillRatio * 2.05
      st.gaugeFillMat.color.setHex(ZONE_HEX[zone])
      st.gaugeFillMat.emissive.setHex(ZONE_HEX[zone])
      st.gaugeFillMat.emissiveIntensity = zone === 'safe' || zone === 'danger' ? 0.75 : 0.45

      const badgeText = b.burst ? '💥 爆!' : b.pressure.toFixed(1)
      this.scene3d.updateReadout(st, badgeText, ZONE_CSS[zone])

      // ── 5. 動物角色動畫 ──
      if (b.burst) {
        const burstAge = now - (b.burstAt ?? now)
        if (burstAge < 0.75) {
          ch.setAnimation('hit', 1.2)
        } else {
          ch.setAnimation('fall', 0.9)
        }
      } else if (isShaking) {
        if (shakePower >= 0.8) ch.setAnimation('jump', 1.8)
        else ch.setAnimation('swing', 1.6 + shakePower * 0.8)
      } else if (zone === 'safe') {
        ch.setAnimation('victory', 1.05)
      } else {
        ch.setAnimation('idle', 1)
      }
      if (b.burst || zone === 'safe') ch.pin(null)
      else { const at = st.bottlePivot.getWorldPosition(new THREE.Vector3()); ch.stepUp(at.y + 0.75, st.charPos.y); palmsOn(ch, at, 0.46, at.y + 0.62, 0.75) }
      ch.update(dt)
    })
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 時間到！頒獎典禮！', locked: true })

    const ranks = this.currentRanks()
    this.scene3d.podium.placeCharacters(ranks, this.chars, this.particles)

    // 把太陽與陰影中心移至頒獎台位置 (0, 0, 80)
    this.engine.sun.position.set(18, 36, 98)
    this.engine.sun.target.position.set(0, 0, 80)
  }

  private computePlayVectors() {
    const n = this.ctx.players.length
    const span = this.scene3d.spanX
    if (this.scene3d.isTwoRows) {
      // 雙排階梯式（5～8 人）：微高俯角，前後兩排全部清楚不遮擋
      const dist = Math.max(15.2, span * 0.92)
      return {
        pos: new THREE.Vector3(0, 7.6, dist),
        look: new THREE.Vector3(0, 2.15, 0.25),
      }
    }
    // 單排（1～4 人）：依人數寬度動態縮放，1 人近景不空、4 人滿版不裁切
    const dist = n === 1 ? 6.8 : n === 2 ? 9.6 : n === 3 ? 12.2 : 14.6
    const camY = n === 1 ? 3.2 : n === 2 ? 3.8 : 4.4
    return {
      pos: new THREE.Vector3(0, camY, dist),
      look: new THREE.Vector3(0, 1.85, 0.1),
    }
  }

  private computeIntroVectors() {
    const { pos: readyPos, look: readyLook } = this.computePlayVectors()
    const startPos = new THREE.Vector3(readyPos.x + 6.5, readyPos.y + 4.2, readyPos.z + 4.8)
    const startLook = new THREE.Vector3(readyLook.x, readyLook.y + 0.4, readyLook.z - 1.5)
    return { startPos, startLook, readyPos, readyLook }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const { startPos, startLook, readyPos, readyLook } = this.computeIntroVectors()
    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, now: number) {
    const { pos, look } = this.computePlayVectors()
    const swayX = Math.sin(now * 0.45) * 0.32
    const desiredPos = new THREE.Vector3(pos.x + swayX, pos.y, pos.z)

    const k = Math.min(1, dt * 6)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(look, k)

    // 爆裂微震衰減
    let ox = 0
    let oy = 0
    if (this.camShake > 0.005) {
      this.camShake = Math.max(0, this.camShake - dt * 1.4)
      ox = Math.sin(now * 68) * this.camShake
      oy = Math.cos(now * 54) * this.camShake * 0.7
    }

    this.engine.camera.position.set(this.camPos.x + ox, this.camPos.y + oy, this.camPos.z)
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const details: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const b = this.logic.bottles.get(p.id)!
      details[p.id] = b.burst ? '💥 爆開' : `${b.pressure.toFixed(1)}`
    })
    return three.rankByScores(this.ctx.players, scores, details)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '夏日汽水王頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 規則提示膠囊（y = 88 >= 86，絕不與主持人工具列重疊）
    draw.roundRect(g, 520, 88, 880, 52, 26, 'rgba(15, 23, 42, 0.76)', '#38bdf8', 3)
    draw.text(
      g,
      `🥤 搖到綠色安全區（${SAFE_LOW}～${SAFE_HIGH}）就停手！超過 ${BURST} 會爆開！`,
      960,
      115,
      27,
      '#ffffff',
    )

    // 3. 底部即時排名條（2～8 人緊湊防重疊）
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
    // 搖晃是離散輸入；斷線的人汽水會自然洩壓
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.scene3d?.disposeExtras()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '021-soda-shake',
  thumbnail: '🥤',
  instructions: [
    '搖晃手機（或連打按鈕）幫汽水加壓，壓力會慢慢自己洩掉',
    `壓力只顯示在大螢幕：綠色安全高區是 ${SAFE_LOW}～${SAFE_HIGH}，超過 ${BURST} 會爆開變 0 分`,
    '時間到時的壓力就是分數，搖到高區就要停手！',
  ],
  controller: { type: 'shake', safetyNotice: true },
  scoring: { unit: '壓力' },
  create: (ctx) => new SodaShake(ctx),
})
