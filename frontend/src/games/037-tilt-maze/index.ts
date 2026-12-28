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
import { BALL_R, FALL_TIME, makeMaze, TiltMazeLogic } from './logic'
import { buildTiltMazeScene, CELL, MAX_TILT_RAD, type TiltMazeSceneRefs } from './scene3d'
import { edgePins } from '@/animations/holds'

const PODIUM_SEC = 5.5

class TiltMaze implements MiniGame {
  private logic!: TiltMazeLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: TiltMazeSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false

  private pending = new Map<string, string>() // 要送到手機的提示（每人 ≥0.3 秒一次）
  private lastSent = new Map<string, number>()

  // 演出狀態
  private podiumStartAt: number | null = null
  private firstBannerAt: number | null = null
  private firstBannerName = ''
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    const maze = makeMaze(this.ctx.random)
    this.logic = new TiltMazeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      maze,
    this.ctx.options?.finishBonus,
    )

    // 1. 建立共用 Three.js 3D 引擎（明亮陽光天空）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xdbeafe,
      fogColor: 0xdbeafe,
      fogNear: 70,
      fogFar: 210,
      fov: 42,
    })

    // 2. 建立陽光草地公園與 1～8 座 3D 可傾斜迷宮台
    this.scene3d = buildTiltMazeScene(this.ctx.players, maze, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)

    // 太陽陰影對焦到迷宮群中央
    this.engine.sun.position.set(this.scene3d.boundsCenter.x + 20, 36, this.scene3d.boundsCenter.z + 18)
    this.engine.sun.target.position.copy(this.scene3d.boundsCenter)

    // 3. 3D 粒子系統（彩紙、星光火花、煙塵）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 建立每位玩家的 Low Poly 3D 動物角色（站立於自己迷宮台後方）
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const rig = this.scene3d.boards.get(p.id)
      if (rig) {
        ch.root.position.copy(rig.charHome)
      }
      ch.setFacing(0) // 面向 +Z（面向自己的迷宮台與鏡頭）
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始相機設於開場運鏡起點
    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.engine.render()
    this.renderHud()

    // 賽前倒數階段預覽運鏡與角色呼吸動畫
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
    this.ctx.audio.startBgm(134)
    this.ctx.sendToPlayers({ prompt: '傾斜手機，把彈珠滾到 🏁！小心黑洞', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null) return
    if (input.inputType !== 'tilt' && input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.tilt(input.playerId, d.x, d.y)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    // 比賽結束首次觸發 → 進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(safeDt, now)
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      const ev = this.logic.step(dt, now)

      ev.fell.forEach((id) => {
        this.ctx.audio.fail()
        this.pending.set(id, '😱 掉進洞了！回到起點')
        const rig = this.scene3d.boards.get(id)
        const m = this.logic.marbles.get(id)
        if (rig && m) {
          const wx = rig.centerWorld.x + (m.fallX - this.logic.maze.cols / 2) * CELL
          const wz = rig.centerWorld.z + (m.fallY - this.logic.maze.rows / 2) * CELL
          this.particles.spawnDust(wx, rig.centerWorld.y + 0.15, wz, 5)
          this.particles.spawnSparks(wx, rig.centerWorld.y + 0.25, wz, 0xff4d6d, 8)
        }
      })

      ev.finished.forEach((id) => {
        this.ctx.audio.success()
        this.ctx.audio.score()
        this.pending.set(id, `🏁 抵達終點！${now.toFixed(2)} 秒`)
        if (this.firstBannerAt === null) {
          this.firstBannerAt = now
          this.firstBannerName = this.ctx.player(id)?.name ?? '冠軍'
        }
        const rig = this.scene3d.boards.get(id)
        if (rig) {
          const gx = rig.centerWorld.x + (this.logic.maze.goal.x + 0.5 - this.logic.maze.cols / 2) * CELL
          const gz = rig.centerWorld.z + (this.logic.maze.goal.y + 0.5 - this.logic.maze.rows / 2) * CELL
          this.particles.spawnConfetti(gx, rig.centerWorld.y + 1.4, gz, 42)
          this.particles.spawnSparks(gx, rig.centerWorld.y + 0.8, gz, 0xfacc15, 14)
        }
      })

      // 節流推播手機提示
      this.pending.forEach((prompt, id) => {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
        this.pending.delete(id)
        this.lastSent.set(id, now)
        const done = this.logic.marbles.get(id)?.finishedAt != null
        this.ctx.sendToPlayers({ prompt, locked: done, score: `距終點 ${this.logic.distance(id)} 格` }, [id])
      })

      this.syncBoardsAndCharacters(safeDt, now)
      this.scene3d.updateAmbient(safeDt, now)
      this.updatePlayCamera(safeDt)
      this.particles.update(safeDt)
    } else {
      this.scene3d.updateAmbient(0, 0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private syncBoardsAndCharacters(dt: number, now: number) {
    const maze = this.logic.maze
    const ballR = BALL_R * CELL * 1.12
    const lerpK = Math.min(1, dt * 12)

    this.ctx.players.forEach((pl) => {
      const m = this.logic.marbles.get(pl.id)
      const rig = this.scene3d.boards.get(pl.id)
      const ch = this.chars.get(pl.id)
      if (!m || !rig || !ch) return

      // 1. 迷宮底座隨玩家傾斜角度平滑微傾
      // tx > 0 (向右) → 繞 Z 軸負向旋轉讓右側降低
      // ty > 0 (往前/畫面上方 -Z) → 繞 X 軸負向旋轉讓遠側降低
      const activeTilt = m.finishedAt === null ? 1 : 0
      const targetRotZ = -m.tx * MAX_TILT_RAD * activeTilt
      const targetRotX = -m.ty * MAX_TILT_RAD * activeTilt
      rig.tiltX = THREE.MathUtils.lerp(rig.tiltX, targetRotX, lerpK)
      rig.tiltZ = THREE.MathUtils.lerp(rig.tiltZ, targetRotZ, lerpK)
      rig.boardPivot.rotation.x = rig.tiltX
      rig.boardPivot.rotation.z = rig.tiltZ

      // 2. 彈珠位置、掉洞下沉縮小動畫與滾動旋轉
      let bx = m.x
      let by = m.y
      let scale = 1
      let dropY = 0
      if (m.fallingUntil !== null) {
        const k = Math.max(0, Math.min(1, 1 - (m.fallingUntil - now) / FALL_TIME))
        bx = m.fallX
        by = m.fallY
        scale = Math.max(0.15, 1 - k * 0.85)
        dropY = -k * 0.55
      }

      const lx = (bx - maze.cols / 2) * CELL
      const lz = (by - maze.rows / 2) * CELL
      rig.marbleGroup.position.set(lx, ballR * scale + dropY, lz)
      rig.marbleGroup.scale.setScalar(scale)

      // 依速度旋轉球體（產生真實滾動視覺）
      if (m.fallingUntil === null && m.finishedAt === null) {
        rig.marbleMesh.rotation.z -= (m.vx * CELL * dt) / Math.max(0.05, ballR)
        rig.marbleMesh.rotation.x += (m.vy * CELL * dt) / Math.max(0.05, ballR)
      }

      // 底部陰影
      rig.marbleShadow.position.set(lx, 0.018, lz)
      rig.marbleShadow.visible = m.fallingUntil === null

      // 終點發光環動畫
      if (m.finishedAt !== null) {
        rig.goalMat.emissiveIntensity = 0.7 + 0.35 * Math.sin(now * 8)
        rig.goalRing.scale.setScalar(1.06 + 0.08 * Math.sin(now * 8))
      } else {
        rig.goalMat.emissiveIntensity = 0.3 + 0.12 * Math.sin(now * 3.5)
        rig.goalRing.scale.setScalar(1)
      }

      // 3. 後方 3D 動物角色動畫
      if (m.finishedAt !== null) {
        ch.setFacing(0)
        ch.setAnimation('victory', 1.15)
      } else if (m.fallingUntil !== null) {
        ch.setFacing(0)
        ch.setAnimation('hit', 1.2)
      } else {
        const tiltMag = Math.hypot(m.tx, m.ty)
        if (tiltMag > 0.15) {
          ch.setFacing(0)
          ch.setAnimation('swing', 0.9 + tiltMag * 0.65)
        } else {
          ch.setFacing(0)
          ch.setAnimation('idle', 1)
        }
      }
      ch.stepUp(1.55, rig.charHome.y)
      ch.pin(m.finishedAt === null ? edgePins(rig.boardPivot, rig.grab, 0.34) : null)
      ch.update(dt)
    })
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    const ranks = this.currentRanks()
    this.scene3d.podium.placeCharacters(ranks, this.chars, this.particles)

    // 太陽陰影切換聚焦至頒獎台
    const pOrigin = this.scene3d.podium.group.position
    this.engine.sun.position.set(pOrigin.x + 16, 30, pOrigin.z + 18)
    this.engine.sun.target.position.copy(pOrigin)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.scene3d.introCamPos, this.scene3d.camPos, ease)
    this.camLook.lerpVectors(this.scene3d.introCamLook, this.scene3d.camLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const k = Math.min(1, dt * 6)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(): three.RankItem[] {
    const shortDetails: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const m = this.logic.marbles.get(p.id)
      if (!m) return
      shortDetails[p.id] = m.finishedAt !== null ? `🏁${m.finishedAt.toFixed(1)}s` : `剩${this.logic.distance(p.id)}格`
    })
    return three.rankByScores(this.ctx.players, this.logic.scores(), shortDetails)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '傾斜迷宮頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 第一名抵達終點橫幅
    if (this.firstBannerAt !== null) {
      const age = this.now - this.firstBannerAt
      if (age < 2.2) {
        const alpha = age > 1.7 ? Math.max(0, (2.2 - age) / 0.5) : 1
        g.save()
        g.globalAlpha = alpha
        draw.roundRect(g, 610, 96, 700, 72, 36, 'rgba(15,23,42,0.82)', '#facc15', 5)
        draw.text(g, `🏁 ${this.firstBannerName} 搶先滾進終點！`, 960, 132, 38, '#facc15')
        g.restore()
      }
    }

    // 底部即時排名膠囊條（2～8 人緊湊防重疊）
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
  gameId: '037-tilt-maze',
  thumbnail: '🌀',
  instructions: ['傾斜手機（或推搖桿），讓彈珠在迷宮裡滾動', '路上有黑洞，掉進去就回到起點', '最先滾到 🏁 的人獲勝；時間到比誰離終點最近'],
  controller: { type: 'tilt' },
  scoring: { unit: '分' },
  create: (ctx) => new TiltMaze(ctx),
})
