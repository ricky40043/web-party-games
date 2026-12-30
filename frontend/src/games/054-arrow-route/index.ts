import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type ControllerButton,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { ArrowRouteLogic, MAZE_SIZES, MAZE_TIME, type Dir, type TickEvent } from './logic'
import { buildArrowRouteScene, CELL, FLOOR_Y, type ArrowRouteSceneRefs } from './scene3d'

const PODIUM_SEC = 5.5

const BUTTONS: ControllerButton[] = [
  { id: 'up', label: '⬆️ 上', color: '#3a86ff' },
  { id: 'down', label: '⬇️ 下', color: '#2ec27e' },
  { id: 'left', label: '⬅️ 左', color: '#ff8c1a' },
  { id: 'right', label: '➡️ 右', color: '#ff4d6d' },
]
const DIRS = new Set<string>(['up', 'down', 'left', 'right'])

const DIR_VEC: Record<Dir, [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
}

const DIR_FACING: Record<Dir, number> = {
  down: 0,
  right: Math.PI / 2,
  up: Math.PI,
  left: -Math.PI / 2,
}

function lerpAngle(current: number, target: number, k: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI
  if (diff < -Math.PI) diff += Math.PI * 2
  return current + diff * k
}

class ArrowRoute implements MiniGame {
  private logic!: ArrowRouteLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: ArrowRouteSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private footRings = new Map<string, THREE.Mesh>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false

  /** 角色 3D 畫面平滑位置（世界 XZ 座標） */
  private worldPos = new Map<string, { x: number; z: number }>()
  private facing = new Map<string, number>()
  private targetFacing = new Map<string, number>()
  private bumpAt = new Map<string, number>()
  private bumpDir = new Map<string, Dir>()
  private dustCooldown = new Map<string, number>()
  private lastSent = new Map<string, number>()

  // 演出狀態
  private podiumStartAt: number | null = null
  private firstBannerAt: number | null = null
  private firstBannerName = ''
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ArrowRouteLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
      this.ctx.options?.mazeSeconds,
    )

    // 1. 建立 Three.js 3D 引擎（晴朗藍天暖陽花園）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xdbeafe,
      fogColor: 0xdbeafe,
      fogNear: 75,
      fogFar: 220,
      fov: 42,
    })

    // 2. 建立 3D 樹籬花園與第一關迷宮
    this.scene3d = buildArrowRouteScene(this.logic.maze, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)

    this.engine.sun.position.set(18, 36, 20)
    this.engine.sun.target.position.copy(this.scene3d.boundsCenter)

    // 3. 3D 粒子系統
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 建立每位玩家的 3D 動物角色（親自走進迷宮內！）
    const charScale = this.ctx.players.length > 4 ? 0.62 : 0.7
    const ringGeo = new THREE.TorusGeometry(0.46, 0.065, 6, 18)
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(charScale)
      ch.setFacing(0)
      ch.setAnimation('idle', 1)

      // 腳底玩家專屬色光環（多人同格易於辨識）
      const ringMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(p.hex),
        emissive: new THREE.Color(p.hex),
        emissiveIntensity: 0.55,
        roughness: 0.3,
      })
      const ring = new THREE.Mesh(ringGeo, ringMat)
      ring.rotation.x = Math.PI / 2
      ring.position.y = 0.05
      ch.root.add(ring)

      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.footRings.set(p.id, ring)
      this.facing.set(p.id, 0)
      this.targetFacing.set(p.id, 0)
    })

    this.snapPositions()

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
    this.ctx.audio.startBgm(136)
    this.sendMazeStart()
  }

  private sendMazeStart() {
    const L = this.logic
    this.ctx.sendToPlayers({
      prompt: `迷宮 ${L.mazeIdx + 1} / ${L.mazes.length}：帶角色走到 🏁`,
      locked: false,
      buttons: BUTTONS,
      score: `還差 ${L.maze.dist[L.maze.start]} 步`,
    })
  }

  /** 計算每名玩家在目前格子內（含同格多人偏移）的目標世界座標 */
  private computeTargetWorldPositions(): Map<string, { x: number; z: number }> {
    const m = this.logic.maze
    const groups = new Map<number, string[]>()
    this.ctx.players.forEach((p) => {
      const w = this.logic.walkers.get(p.id)!
      groups.set(w.cell, [...(groups.get(w.cell) ?? []), p.id])
    })

    const out = new Map<string, { x: number; z: number }>()
    this.ctx.players.forEach((p) => {
      const w = this.logic.walkers.get(p.id)!
      const group = groups.get(w.cell)!
      const k = group.indexOf(p.id)
      const n = group.length
      const spread = n > 1 ? CELL * 0.27 : 0
      const angle = (k / n) * Math.PI * 2 - Math.PI / 2 + 0.35 // 略轉一點，沒有兩個人前後對齊
      const ox = n > 1 ? Math.cos(angle) * spread : 0
      const oz = n > 1 ? Math.sin(angle) * spread : 0
      const base = this.scene3d.cellToWorld(m, w.cell % m.cols, Math.floor(w.cell / m.cols))
      out.set(p.id, { x: base.x + ox, z: base.z + oz })
    })
    return out
  }

  private snapPositions() {
    const targets = this.computeTargetWorldPositions()
    this.ctx.players.forEach((p) => {
      const t = targets.get(p.id)!
      this.worldPos.set(p.id, { x: t.x, z: t.z })
      const ch = this.chars.get(p.id)
      if (ch) {
        ch.root.position.set(t.x, FLOOR_Y, t.z)
        ch.setFacing(0)
        ch.setAnimation('idle', 1)
      }
      this.facing.set(p.id, 0)
      this.targetFacing.set(p.id, 0)
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.podiumStartAt !== null) return
    if (input.inputType === 'stop') {
      this.logic.stop(input.playerId, this.ctx.inputTime(input))
      // 停下後一定回報目前剩幾步（移動途中的回報有節流，可能漏掉最後一步）
      if (this.logic.phase === 'play' && this.logic.walkers.get(input.playerId)?.finishedMs === null) this.sendSteps(input.playerId)
      return
    }
    if (input.inputType !== 'press') return
    const dirStr = String(input.inputData?.id)
    if (!DIRS.has(dirStr)) return
    const dir = dirStr as Dir
    const id = input.playerId
    const prevCell = this.logic.walkers.get(id)?.cell ?? 0
    const r = this.logic.press(id, dir, this.ctx.inputTime(input), this.now, this.ctx.now())
    if (r === 'ignored') return

    this.targetFacing.set(id, DIR_FACING[dir])

    if (r === 'bump') {
      this.bumpAt.set(id, this.now)
      this.bumpDir.set(id, dir)
      this.ctx.audio.beep(160, 0.08, 'square', 0.15)
      const pos = this.worldPos.get(id)
      if (pos) {
        const [dx, dz] = DIR_VEC[dir]
        this.particles.spawnSparks(pos.x + dx * 0.45, FLOOR_Y + 0.65, pos.z + dz * 0.45, 0xff4d6d, 9)
      }
      return
    }

    // 移動或抵達終點：在原本格子留下玩家專屬色 3D 方向箭頭軌跡
    const pl = this.ctx.player(id)
    if (pl) {
      this.scene3d.spawnStepArrow(this.logic.maze, prevCell, dir, pl.hex, this.now)
    }

    if (r === 'finish') {
      const w = this.logic.walkers.get(id)!
      this.ctx.audio.success()
      this.ctx.audio.score()
      this.ctx.sendToPlayers({ prompt: `🏁 第 ${w.finishOrder} 個到達！等其他人…`, locked: true, score: '到達！' }, [id])

      if (this.firstBannerAt === null) {
        this.firstBannerAt = this.now
        this.firstBannerName = pl?.name ?? '冠軍'
      }

      const m = this.logic.maze
      const exitPos = this.scene3d.cellToWorld(m, m.exit % m.cols, Math.floor(m.exit / m.cols))
      this.particles.spawnConfetti(exitPos.x, FLOOR_Y + 1.8, exitPos.z, 46)
      this.particles.spawnSparks(exitPos.x, FLOOR_Y + 1.0, exitPos.z, 0xfacc15, 14)
      return
    }

    this.ctx.audio.beep(520 + Math.random() * 80, 0.04, 'sine', 0.08)
    const last = this.lastSent.get(id) ?? -1
    if (this.now - last >= 0.3) {
      this.sendSteps(id)
    }
  }

  private sendSteps(id: string) {
    this.lastSent.set(id, this.now)
    const w = this.logic.walkers.get(id)!
    this.ctx.sendToPlayers({ score: `還差 ${this.logic.maze.dist[w.cell]} 步` }, [id])
  }

  private handle(ev: TickEvent) {
    if (ev === 'mazeEnd') {
      this.ctx.audio.whoosh()
      this.ctx.sendToPlayers({ prompt: '下一個迷宮準備中…', locked: true })
    } else if (ev === 'mazeStart') {
      this.firstBannerAt = null
      this.firstBannerName = ''
      this.scene3d.rebuildMaze(this.logic.maze, true)
      this.snapPositions()
      this.lastSent.clear()
      this.sendMazeStart()
    } else if (ev === 'over') {
      this.enterPodium(this.now)
    }
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    // 還原角色標準尺寸並隱藏迷宮腳底圓環
    this.chars.forEach((ch, id) => {
      ch.root.scale.setScalar(1)
      const ring = this.footRings.get(id)
      if (ring) ring.visible = false
    })

    const ranks = this.currentRanks()
    this.scene3d.podium.placeCharacters(ranks, this.chars, this.particles)

    const pOrigin = this.scene3d.podium.group.position
    this.engine.sun.position.set(pOrigin.x + 16, 30, pOrigin.z + 18)
    this.engine.sun.target.position.copy(pOrigin)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.podiumStartAt === null) {
      this.handle(this.logic.tick(now))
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
      this.syncCharacters(safeDt, now)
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

  private syncCharacters(dt: number, now: number) {
    const targets = this.computeTargetWorldPositions()
    const moveK = Math.min(1, dt * 15)
    const rotK = Math.min(1, dt * 16)

    this.ctx.players.forEach((p) => {
      const w = this.logic.walkers.get(p.id)
      const ch = this.chars.get(p.id)
      const pos = this.worldPos.get(p.id)
      const target = targets.get(p.id)
      if (!w || !ch || !pos || !target) return

      const dx = target.x - pos.x
      const dz = target.z - pos.z
      const dist = Math.hypot(dx, dz)

      pos.x += dx * moveK
      pos.z += dz * moveK

      // 撞牆微幅反彈震動
      const bumpAge = now - (this.bumpAt.get(p.id) ?? -9)
      let shakeX = 0
      let shakeZ = 0
      if (bumpAge < 0.28) {
        const bDir = this.bumpDir.get(p.id) ?? 'up'
        const [bx, bz] = DIR_VEC[bDir]
        const wave = Math.sin(bumpAge * 45) * (1 - bumpAge / 0.28) * 0.24
        shakeX = bx * wave
        shakeZ = bz * wave
      }

      ch.root.position.set(pos.x + shakeX, FLOOR_Y, pos.z + shakeZ)

      // 朝向平滑旋轉
      const desiredFacing = w.finishedMs !== null ? 0 : (this.targetFacing.get(p.id) ?? 0)
      const nextFacing = lerpAngle(this.facing.get(p.id) ?? 0, desiredFacing, rotK)
      this.facing.set(p.id, nextFacing)
      ch.setFacing(nextFacing)

      // 角色動畫狀態
      const connected = this.logic.connected.has(p.id)
      if (bumpAge < 0.3) {
        ch.setAnimation('hit', 1.35)
      } else if (w.finishedMs !== null) {
        ch.setAnimation('victory', 1.15)
      } else if (!connected) {
        ch.setAnimation('lose', 0.8)
      } else if (dist > 0.08) {
        ch.setAnimation('run', 1.45)
        const nextDust = this.dustCooldown.get(p.id) ?? 0
        if (now >= nextDust) {
          this.dustCooldown.set(p.id, now + 0.16)
          this.particles.spawnDust(pos.x, FLOOR_Y + 0.05, pos.z, 2)
        }
      } else {
        ch.setAnimation('idle', 1)
      }

      ch.update(dt)
    })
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
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(): three.RankItem[] {
    const L = this.logic
    const last = L.phase === 'play' ? null : L.history[L.history.length - 1]
    const shortDetails: Record<string, string> = {}

    this.ctx.players.forEach((p) => {
      const total = L.totals.get(p.id) ?? 0
      const w = L.walkers.get(p.id)
      if (this.podiumStartAt !== null) {
        shortDetails[p.id] = `${total}分`
      } else if (last) {
        shortDetails[p.id] = `${total}(+${last[p.id] ?? 0})` // 不留空白：膠囊很窄，多一格就會壓到名字
      } else if (w?.finishedMs !== null && w?.finishOrder != null) {
        shortDetails[p.id] = `🏁#${w.finishOrder}`
      } else if (w) {
        shortDetails[p.id] = `剩${L.maze.dist[w.cell]}步`
      } else {
        shortDetails[p.id] = `${total}分`
      }
    })

    return three.rankByScores(this.ctx.players, L.scores(), shortDetails)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const L = this.logic
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '迷宮指路頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部計時條
    const rem = L.phase === 'play' ? L.remaining(this.now) : L.phase === 'break' ? this.logic.mazeSeconds : 0
    draw.timerBar(g, rem, this.logic.mazeSeconds)

    // 關卡與狀態膠囊放右上角：迷宮起點在左上，放那邊會蓋住還沒出發的人
    const arrivedCount = this.ctx.players.filter((p) => L.walkers.get(p.id)?.finishedMs !== null).length
    const right = draw.safeRight(16, 70)
    draw.roundRect(g, right - 390, 16, 390, 54, 27, 'rgba(15, 23, 42, 0.82)', '#4ade80', 3.5)
    draw.text(
      g,
      `🧭 迷宮 ${L.mazeIdx + 1}/${L.mazes.length}（${L.maze.cols}×${L.maze.rows}）`,
      right - 366,
      44,
      24,
      '#ffffff',
      'left',
    )
    draw.text(g, `🏁 ${arrivedCount}/${this.ctx.players.length}`, right - 24, 44, 23, '#fde047', 'right')

    // 首位到達該關終點快報橫幅
    if (this.firstBannerAt !== null && L.phase === 'play') {
      const age = this.now - this.firstBannerAt
      if (age < 2.2) {
        const alpha = age > 1.7 ? Math.max(0, (2.2 - age) / 0.5) : 1
        g.save()
        g.globalAlpha = alpha
        draw.roundRect(g, 610, 96, 700, 70, 35, 'rgba(15, 23, 42, 0.84)', '#facc15', 4.5)
        draw.text(g, `🏁 ${this.firstBannerName} 率先衝出迷宮！`, 960, 131, 36, '#facc15')
        g.restore()
      }
    }

    // 換關休息精緻浮動橫幅（不遮擋 3D 花園全景）
    if (L.phase === 'break') {
      draw.roundRect(g, 560, 340, 800, 220, 36, 'rgba(15, 23, 42, 0.84)', '#facc15', 5)
      draw.text(g, `🎉 迷宮 ${L.mazeIdx + 1} 完成！`, 960, 420, 62, '#ffffff')
      draw.text(
        g,
        `下一個迷宮 ${Math.ceil(L.remaining(this.now))} 秒後開始`,
        960,
        502,
        36,
        '#fde047',
      )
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
    // 斷線的人停在原地，不擋「全員到達」
    this.logic.disconnect(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.reconnect(playerId)
    if (!this.started || this.podiumStartAt !== null) return
    const L = this.logic
    const w = L.walkers.get(playerId)
    const canMove = L.phase === 'play' && w?.finishedMs === null
    this.ctx.sendToPlayers(
      {
        prompt: canMove ? `迷宮 ${L.mazeIdx + 1} / ${L.mazes.length}：帶角色走到 🏁` : '等待中…',
        locked: !canMove,
        buttons: BUTTONS,
      },
      [playerId],
    )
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
  gameId: '054-arrow-route',
  thumbnail: '🧭',
  instructions: [
    '在手機面板往上、下、左、右滑一下，角色會持續沿該方向移動；再滑轉向、輕點停止',
    '撞牆不會穿過，每格仍受 0.3 秒移動間隔限制，滑向通道即可轉彎！',
    `共 ${MAZE_SIZES.length} 個迷宮、每個預設 ${MAZE_TIME} 秒，越早走到 🏁 名次分越高`,
  ],
  controller: { type: 'multi-button', buttons: BUTTONS, swipeRepeatMs: 330 },
  scoring: { unit: '分' },
  create: (ctx) => new ArrowRoute(ctx),
})
