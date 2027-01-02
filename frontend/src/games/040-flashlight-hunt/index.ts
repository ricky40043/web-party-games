import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type ControllerState,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { BEAM_R, FlashlightLogic, HOLD } from './logic'
import {
  arenaToWorld,
  BEAM_WORLD_R,
  buildNightScene,
  createStarVisual,
  disposeStarVisual,
  updateBeamRig,
  type NightSceneRefs,
  type StarVisual,
} from './scene3d'

const SEND_GAP_MS = 320
const PODIUM_SEC = 5.5
const PODIUM_ORIGIN = new THREE.Vector3(0, 0, 80)

interface Popup3D {
  world: THREE.Vector3
  text: string
  color: string
  at: number
}

const tmpVec = new THREE.Vector3()
const tmpProj = new THREE.Vector3()

class FlashlightHunt implements MiniGame {
  private logic!: FlashlightLogic
  private engine!: three.PartyThreeEngine
  private nightScene!: NightSceneRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private chars = new Map<string, three.PartyCharacter>()
  private starVisuals = new Map<number, StarVisual>()
  private celebrateUntil = new Map<string, number>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false
  private podiumStartAt: number | null = null
  private popups: Popup3D[] = []
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private meteorAnnounced = 0

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new FlashlightLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.meteorPoints,
    )

    // 1. 建立深藍夢幻夜空 Three.js 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x04071d,
      skyBottom: 0x1a1e4d,
      fogColor: 0x101438,
      fogNear: 55,
      fogFar: 175,
      fov: 42,
    })
    // 調整主光源為柔和冷月光
    this.engine.sun.color.setHex(0xc7d2fe)
    this.engine.sun.intensity = 0.95
    this.engine.sun.position.set(16, 30, 18)

    // 2. 建立夢幻夜空丘陵場景（彎月、閃爍背景星、多層剪影丘陵、Low Poly 松樹、手電筒光柱）
    this.nightScene = buildNightScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.nightScene.root)

    // 3. 3D 粒子系統（星光火花、彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 建立 1～8 隻 Low Poly 3D 動物角色排在前景山坡上
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const spot = this.nightScene.charSpots[i] ?? new THREE.Vector3(0, 4.15, 4.4)
      ch.root.position.copy(spot)
      ch.root.scale.setScalar(0.84)
      // 面向斜前方（讓玩家看得到可愛表情與勝利跳躍）
      ch.setFacing(0)
      ch.setLabelVisible(false)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      const torch = this.nightScene.beams.get(p.id)?.torchGroup
      if (torch) ch.hold(torch, { aimed: true })
      this.chars.set(p.id, ch)
    })

    // 5. 賽後 3D 頒獎台（置於遠處星空下）
    this.podium = new three.PodiumRig(PODIUM_ORIGIN)
    const podiumLight = new THREE.PointLight(0xfef08a, 1.8, 28)
    podiumLight.position.set(0, 8.5, 9)
    this.podium.group.add(podiumLight)
    this.engine.scene.add(this.podium.group)

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始相機（賽前微距俯仰運鏡起點）
    this.camPos.set(0, 11.2, 23.5)
    this.camLook.set(0, 10.6, -8)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.syncBeams(0)
    this.syncStars(0)

    // 倒數階段（start 前）啟動預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.nightScene.updateAmbient(dt, this.preTime)
      this.updateIntroCamera(dt)
      this.syncBeams(this.preTime)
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
    this.ctx.audio.startBgm(132)
    this.ctx.sendToPlayers({ prompt: '傾斜手機移動手電筒，照住星星 0.6 秒就收集！', score: '0 分', locked: false })
  }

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
    if (input.inputType !== 'tilt') return
    if (this.podiumStartAt !== null) return
    const d = input.inputData ?? {}
    this.logic.setTilt(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    // 判斷是否進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      // 頒獎台演出階段
      const elapsed = now - this.podiumStartAt
      this.nightScene.updateAmbient(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      // 正式遊戲進行中
      for (const c of this.logic.step(dt, now)) {
        const p = this.ctx.player(c.playerId)
        const meteor = c.star.kind === 'meteor'
        const worldPos = arenaToWorld(c.star.x, c.star.y)

        // 3D 星光與彩紙粒子爆發
        const playerColorHex = new THREE.Color(p?.hex ?? '#ffffff').getHex()
        if (meteor) {
          this.particles.spawnSparks(worldPos.x, worldPos.y, worldPos.z + 0.3, 0xffd23f, 24)
          this.particles.spawnSparks(worldPos.x, worldPos.y, worldPos.z + 0.3, playerColorHex, 14)
          this.particles.spawnConfetti(worldPos.x, worldPos.y, worldPos.z + 0.5, 42)
          this.ctx.audio.success()
          this.ctx.audio.score()
        } else {
          this.particles.spawnSparks(worldPos.x, worldPos.y, worldPos.z + 0.3, 0xfff6a8, 12)
          this.particles.spawnSparks(worldPos.x, worldPos.y, worldPos.z + 0.3, playerColorHex, 8)
          this.particles.spawnConfetti(worldPos.x, worldPos.y, worldPos.z + 0.4, 14)
          const starsCount = this.logic.beams.get(c.playerId)?.stars ?? 1
          this.ctx.audio.beep(880 + Math.min(8, starsCount) * 40, 0.12, 'triangle', 0.16)
          this.ctx.audio.score()
        }

        // 該玩家動物跳躍慶祝 victory！
        this.celebrateUntil.set(c.playerId, now + (meteor ? 1.35 : 0.85))

        // 3D 飄字彈出
        this.popups.push({
          world: worldPos.clone(),
          text: `+${c.value}`,
          color: meteor ? '#ffd23f' : p?.hex ?? '#fff',
          at: now,
        })

        const b = this.logic.beams.get(c.playerId)!
        this.send(c.playerId, {
          score: `${b.score} 分`,
          prompt: meteor ? `🌠 抓到流星！+${this.logic.meteorPoints}` : '⭐ 收集一顆星星！',
        })
      }

      const m = this.logic.meteor()
      if (m && m.id !== this.meteorAnnounced) {
        this.meteorAnnounced = m.id
        this.ctx.audio.whoosh()
      }

      this.popups = this.popups.filter((pp) => now - pp.at < 1)
      this.nightScene.updateAmbient(safeDt, now)
      this.syncBeams(now)
      this.syncStars(now)
      this.updateCharacters(safeDt, now)
      this.updatePlayCamera(safeDt, now)
      this.particles.update(safeDt)
    } else {
      // 尚未 start（例如 runtime.init() 初始繪製）
      this.nightScene.updateAmbient(0, 0)
      this.syncBeams(0)
      this.syncStars(0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    // 隱藏夜空手電筒光柱與星星，切換至頒獎台
    this.nightScene.setBeamsVisible(false)
    this.nightScene.starsGroup.visible = false

    // 切換頒獎台暖金色聚光燈
    this.engine.sun.color.setHex(0xfff4d6)
    this.engine.sun.intensity = 1.45
    this.engine.sun.position.set(14, 24, PODIUM_ORIGIN.z + 18)
    this.engine.sun.target.position.copy(PODIUM_ORIGIN)

    const ranks = this.currentRanks()
    this.chars.forEach((ch) => ch.root.scale.setScalar(1))
    this.podium.placeCharacters(ranks, this.chars, this.particles)

    // 鏡頭直接平滑切入頒獎台前方
    this.engine.camera.position.set(PODIUM_ORIGIN.x, PODIUM_ORIGIN.y + 5.6, PODIUM_ORIGIN.z + 14.5)
    this.engine.camera.lookAt(PODIUM_ORIGIN.x, PODIUM_ORIGIN.y + 2.3, PODIUM_ORIGIN.z)
  }

  private syncBeams(t: number) {
    for (const p of this.ctx.players) {
      const b = this.logic.beams.get(p.id)
      const rig = this.nightScene.beams.get(p.id)
      if (!b || !rig) continue
      arenaToWorld(b.x, b.y, tmpVec)
      updateBeamRig(rig, tmpVec, t)
    }
  }

  private syncStars(t: number) {
    const activeIds = new Set<number>()
    for (const s of this.logic.stars) {
      activeIds.add(s.id)
      let vis = this.starVisuals.get(s.id)
      if (!vis) {
        vis = createStarVisual(s.id, s.kind, this.nightScene)
        this.starVisuals.set(s.id, vis)
      }

      arenaToWorld(s.x, s.y, vis.root.position)
      vis.root.position.z += 0.2

      // 檢查是否有任一玩家的光圈照住這顆星
      let lit = false
      let maxProg = 0
      for (const p of this.ctx.players) {
        const b = this.logic.beams.get(p.id)
        if (!b) continue
        if (Math.hypot(b.x - s.x, b.y - s.y) <= BEAM_R) {
          lit = true
          const pr = this.logic.progress(s, p.id)
          if (pr > maxProg) maxProg = pr
        }
      }

      if (s.kind === 'meteor') {
        // 流星在黑暗中只露出閃爍小微光；被光圈照到才完整現形發光
        vis.root.visible = true
        vis.starMesh.visible = lit
        vis.glowSprite.visible = lit
        if (vis.tailGroup) vis.tailGroup.visible = lit
        if (vis.hintSprite) {
          vis.hintSprite.visible = !lit
          const hintPulse = 0.65 + 0.45 * Math.sin(t * 11)
          vis.hintSprite.scale.setScalar(hintPulse)
        }
        if (lit) {
          const scale = 1 + maxProg * 0.42 + Math.sin(t * 10) * 0.06
          vis.starMesh.scale.setScalar(scale)
          vis.starMesh.rotation.y = t * (3.2 + maxProg * 5.0)
          vis.starMesh.rotation.z = t * 2.1
          vis.starMat.emissiveIntensity = 1.15 + maxProg * 1.4
          vis.glowSprite.scale.setScalar(3.8 + maxProg * 1.8)
          if (vis.tailGroup) {
            // 2D y 向下，轉換成 3D y 向上後計算尾跡方向
            vis.tailGroup.rotation.z = Math.atan2(-s.vy, s.vx)
          }
        }
      } else {
        // 一般金星：只有光圈照到才現形！
        vis.root.visible = lit
        if (lit) {
          const pulse = 1 + maxProg * 0.48 + Math.sin(t * 5 + s.id) * 0.08
          vis.starMesh.scale.setScalar(pulse)
          vis.starMesh.rotation.y = t * (2.4 + maxProg * 6.0) + s.id
          vis.starMesh.rotation.x = Math.sin(t * 2 + s.id) * 0.25
          vis.starMat.emissiveIntensity = 0.9 + maxProg * 1.5
          vis.glowSprite.scale.setScalar(2.6 + maxProg * 1.6)
        }
      }
    }

    // 清除已收集或超時消失的星星物件
    for (const [id, vis] of this.starVisuals) {
      if (!activeIds.has(id)) {
        disposeStarVisual(vis, this.nightScene)
        this.starVisuals.delete(id)
      }
    }
  }

  private updateCharacters(dt: number, now: number) {
    // 檢查每位玩家是否正在照射某顆星
    const holdingPlayer = new Set<string>()
    for (const s of this.logic.stars) {
      s.hold.forEach((h, id) => {
        if (h > 0) holdingPlayer.add(id)
      })
    }

    this.ctx.players.forEach((p, i) => {
      const ch = this.chars.get(p.id)
      const b = this.logic.beams.get(p.id)
      if (!ch || !b) return

      // 面向自己照著的光圈，手電筒才會指向身體前方
      const spot = this.nightScene.charSpots[i]
      if (spot) {
        arenaToWorld(b.x, b.y, tmpVec)
        ch.setFacing(Math.atan2(tmpVec.x - spot.x, tmpVec.z - spot.z))
      }

      const celebrating = (this.celebrateUntil.get(p.id) ?? 0) > now
      if (celebrating) {
        ch.setAnimation('victory', 1.25)
      } else if (holdingPlayer.has(p.id)) {
        ch.setAnimation('swing', 1.15)
      } else {
        const tiltMag = Math.hypot(b.tx, b.ty)
        ch.setAnimation('idle', 1 + tiltMag * 0.7)
      }
      ch.update(dt)
    })
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    const startPos = new THREE.Vector3(0, 11.2, 23.5)
    const playPos = new THREE.Vector3(0, 9.2, 19.5)
    const startLook = new THREE.Vector3(0, 10.6, -8)
    const playLook = new THREE.Vector3(0, 10.4, -8)
    this.camPos.lerpVectors(startPos, playPos, ease)
    this.camLook.lerpVectors(startLook, playLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, now: number) {
    // 細微呼吸感漂浮，不影響瞄準精度
    const desiredPos = new THREE.Vector3(Math.sin(now * 0.35) * 0.25, 9.2 + Math.cos(now * 0.4) * 0.12, 19.5)
    const desiredLook = new THREE.Vector3(0, 10.4, -8)
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private projectToHud(world: THREE.Vector3, width: number, height: number): { x: number; y: number } | null {
    tmpProj.copy(world).project(this.engine.camera)
    if (tmpProj.z > 1) return null
    return {
      x: (tmpProj.x * 0.5 + 0.5) * width,
      y: (-tmpProj.y * 0.5 + 0.5) * height,
    }
  }

  private currentRanks() {
    return three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()
    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '夜空手電筒頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    this.engine.camera.updateMatrixWorld()

    // 1. 每個光圈下方的玩家名字膠囊（精準投影自 3D 光圈底部）
    for (const p of this.ctx.players) {
      const b = this.logic.beams.get(p.id)
      if (!b) continue
      arenaToWorld(b.x, b.y, tmpVec)
      tmpVec.y -= BEAM_WORLD_R + 0.32
      const pt = this.projectToHud(tmpVec, width, height)
      if (!pt) continue
      const measure = draw.canvasMeasure(g, 800)
      const label = draw.fitLabel(measure, p.name, 180, 20, 14)
      const pillW = Math.max(84, measure(label.text, label.size) + 28)
      draw.roundRect(g, pt.x - pillW / 2, pt.y - 16, pillW, 32, 16, 'rgba(10, 14, 42, 0.72)', p.hex, 2.5)
      draw.text(g, label.text, pt.x, pt.y + 1, label.size, '#ffffff')
    }

    // 2. 照射進度環（投影自 3D 星星位置，支援多人同照疊環）
    for (const s of this.logic.stars) {
      arenaToWorld(s.x, s.y, tmpVec)
      tmpVec.z += 0.2
      const pt = this.projectToHud(tmpVec, width, height)
      if (!pt) continue

      let ringIdx = 0
      for (const p of this.ctx.players) {
        const pr = this.logic.progress(s, p.id)
        if (pr <= 0) continue
        const baseR = s.kind === 'meteor' ? 54 : 44
        const r = baseR + ringIdx * 10
        ringIdx++
        // 底環微光
        g.save()
        g.strokeStyle = 'rgba(255, 255, 255, 0.22)'
        g.lineWidth = 7
        g.beginPath()
        g.arc(pt.x, pt.y, r, 0, Math.PI * 2)
        g.stroke()

        // 進度弧
        g.strokeStyle = p.hex
        g.lineWidth = 7
        g.lineCap = 'round'
        g.beginPath()
        g.arc(pt.x, pt.y, r, -Math.PI / 2, -Math.PI / 2 + pr * Math.PI * 2)
        g.stroke()
        g.restore()
      }
    }

    // 3. 收集得分飄字
    for (const pp of this.popups) {
      const k = this.now - pp.at
      const pt = this.projectToHud(pp.world, width, height)
      if (!pt) continue
      g.save()
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, pt.x, pt.y - 42 - k * 65, 56, pp.color)
      g.restore()
    }

    // 4. 金色流星出現提示橫幅
    if (this.logic.meteor()) {
      draw.roundRect(g, 700, 92, 520, 56, 28, 'rgba(15, 23, 42, 0.78)', '#ffd23f', 3.5)
      draw.text(g, `🌠 金色流星出現了！+${this.logic.meteorPoints}`, 960, 121, 30, '#ffd23f')
    }

    // 5. 頂部倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 6. 底部即時排名膠囊條（2～8 人不重疊）
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)

    // 7. 倒數預覽提示
    if (!this.started) {
      draw.roundRect(g, 620, 488, 680, 96, 48, 'rgba(10, 14, 42, 0.78)', '#fde047', 4)
      draw.text(g, `🔦 照住星星 ${HOLD} 秒就能收集！`, 960, 537, 44, '#fff6a8')
    }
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
    this.logic.setTilt(playerId, 0, 0)
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    for (const vis of this.starVisuals.values()) {
      disposeStarVisual(vis, this.nightScene)
    }
    this.starVisuals.clear()
    this.nightScene?.starGeo.dispose()
    this.nightScene?.meteorGeo.dispose()
    this.nightScene?.starGlowTex.dispose()
    this.nightScene?.meteorGlowTex.dispose()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '040-flashlight-hunt',
  thumbnail: '🔦',
  instructions: ({ meteorPoints }) => [
    '傾斜手機移動光圈，越斜移得越快。',
    `照到星星就看得見。照住 ${HOLD} 秒得 1 分。`,
    meteorPoints ? `抓到流星得 ${meteorPoints} 分。時間到總分最高的人贏！` : '抓到金色流星分數更高。時間到總分最高的人贏！',
  ],
  controller: { type: 'tilt' },
  scoring: { unit: '分' },
  create: (ctx) => new FlashlightHunt(ctx),
})
