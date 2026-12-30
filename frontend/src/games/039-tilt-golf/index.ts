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
import {
  HOLE_LIMIT,
  HOLES,
  makeCourses,
  SEC_PER_STROKE,
  TiltGolfLogic,
  TIMEOUT_PENALTY,
} from './logic'
import { BOARD_W,
  BALL_R3,
  BOARD_D,
  BOARD_SCALE,
  BOARD_Y,
  buildGolfClub,
  logicToLocal,
  type BoardRefs,
  type GolfClubRefs,
} from './scene3d'
import { edgePins } from '@/animations/holds'

const PODIUM_SEC = 5.5
const MAX_TILT_RAD = 0.16
const PODIUM_ORIGIN = new THREE.Vector3(0, 0, 95)

class TiltGolf implements MiniGame {
  private logic!: TiltGolfLogic
  private engine!: three.PartyThreeEngine
  private club!: GolfClubRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null

  private prompts = new Map<string, string>()
  private lastSent = new Map<string, number>()
  private prevSpeed = new Map<string, number>()
  private bounceSfxAt = new Map<string, number>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private playCamPos = new THREE.Vector3()
  private playCamLook = new THREE.Vector3()
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    const courses = makeCourses(this.ctx.random)
    this.logic = new TiltGolfLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      courses,
      this.ctx.options?.holeSeconds,
    )

    // 1. 建立陽光高爾夫俱樂部 Three.js 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x2563eb,
      skyBottom: 0xbae6fd,
      fogColor: 0xd8f3dc,
      fogNear: 95,
      fogFar: 245,
      fov: 42,
    })

    // 2. 建立高爾夫俱樂部與 1～8 人立體迷你高爾夫球場
    this.club = buildGolfClub(this.ctx.players, courses, this.ctx.random)
    this.engine.scene.add(this.club.root)

    // 調整太陽光陰影涵蓋整個球場陣列
    const shadowSpan = Math.max(36, this.club.gridW * 0.65)
    this.engine.sun.shadow.camera.left = -shadowSpan
    this.engine.sun.shadow.camera.right = shadowSpan
    this.engine.sun.shadow.camera.top = shadowSpan
    this.engine.sun.shadow.camera.bottom = -shadowSpan
    this.engine.sun.shadow.camera.updateProjectionMatrix()

    // 3. 3D 粒子系統（進洞金色星光、彩紙、頒獎煙火）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 場邊 Low Poly 3D 動物選手
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const board = this.club.boards.get(p.id)
      if (board) {
        ch.root.position.copy(board.charAnchor)
        ch.setFacing(board.charFacing)
      }
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.prevSpeed.set(p.id, 0)
    })

    // 5. 賽後 3D 頒獎台（置於草坪遠端頒獎區）
    this.podium = new three.PodiumRig(PODIUM_ORIGIN)
    this.engine.scene.add(this.podium.group)

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 7. 依人數計算最佳俯視相機位置（絕無大片空白）
    this.computePlayCamera()
    this.camPos.set(this.playCamPos.x - 6, this.playCamPos.y + 7, this.playCamPos.z + 8)
    this.camLook.copy(this.playCamLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 8. 賽前倒數預覽（動態運鏡 + 旗幟微風 + 動物呼吸）
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.updateAmbient(dt, this.preTime)
      const p = Math.min(1, this.preTime / 2.4)
      const ease = 1 - Math.pow(1 - p, 3)
      const introStart = new THREE.Vector3(this.playCamPos.x - 6, this.playCamPos.y + 7, this.playCamPos.z + 8)
      this.camPos.lerpVectors(introStart, this.playCamPos, ease)
      this.engine.camera.position.copy(this.camPos)
      this.engine.camera.lookAt(this.playCamLook)
      this.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private computePlayCamera() {
    const vFov = THREE.MathUtils.degToRad(42)
    const tanV = Math.tan(vFov / 2)
    const tanH = tanV * (16 / 9)
    const pitch = THREE.MathUtils.degToRad(52)
    const sinP = Math.sin(pitch)
    const cosP = Math.cos(pitch)

    const distW = (this.club.gridW * 0.56) / tanH
    const distD = (this.club.gridD * 0.64 * sinP) / tanV
    const dist = Math.max(13.5, distW, distD)

    this.playCamLook.set(0, 0.75, this.club.gridCenterZ + 0.45)
    this.playCamPos.set(0, this.playCamLook.y + dist * sinP, this.playCamLook.z + dist * cosP)
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(124)
    this.ctx.sendToPlayers({ prompt: '第 1 洞：傾斜手機讓球滾進 ⛳', locked: false, score: '0 桿' })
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

    // 比賽結束 → 進入 3.0 秒 3D 頒獎台演出
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.updateAmbient(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      const ev = this.logic.step(dt, now)

      ev.sunk.forEach((id) => {
        this.ctx.audio.success()
        this.ctx.audio.score()
        const g = this.logic.golfers.get(id)!
        const k = g.strokes.length - 1
        this.prompts.set(id, `⛳ 第 ${k + 1} 洞進洞！${g.seconds[k].toFixed(1)} 秒 = ${g.strokes[k]} 桿`)
        // 在球洞世界座標噴發金色星光與彩色紙花
        const board = this.club.boards.get(id)
        if (board) {
          board.sinkAnim = 0.001
          const holeVis = board.holes[board.activeHole]
          if (holeVis) {
            const worldCup = holeVis.cupLocal.clone()
            board.tiltPivot.localToWorld(worldCup)
            this.particles.spawnSparks(worldCup.x, worldCup.y + 0.3, worldCup.z, 0xfacc15, 18)
            this.particles.spawnConfetti(worldCup.x, worldCup.y + 0.5, worldCup.z, 26)
          }
        }
      })

      ev.timeout.forEach((id) => {
        this.ctx.audio.fail()
        const g = this.logic.golfers.get(id)!
        this.prompts.set(id, `⏰ 第 ${g.strokes.length} 洞超時，罰 +${TIMEOUT_PENALTY} 桿`)
      })

      this.prompts.forEach((prompt, id) => {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
        this.prompts.delete(id)
        this.lastSent.set(id, now)
        const g = this.logic.golfers.get(id)!
        const done = g.hole >= HOLES
        const strokes = g.strokes.reduce((a, b) => a + b, 0)
        this.ctx.sendToPlayers(
          { prompt: done ? `${prompt}｜全部打完！` : prompt, locked: done, score: `${strokes} 桿` },
          [id],
        )
      })

      // 更新每座 3D 球場傾斜、球體滾動、洞口切換與場邊動物動畫
      this.ctx.players.forEach((pl) => {
        const g = this.logic.golfers.get(pl.id)
        const board = this.club.boards.get(pl.id)
        const ch = this.chars.get(pl.id)
        if (!g || !board || !ch) return

        this.syncBoard(board, g, safeDt, now)

        const done = g.hole >= HOLES
        const tilting = Math.abs(g.tx) + Math.abs(g.ty) > 0.16
        const speed = Math.hypot(g.vx, g.vy)
        if (done || (g.restUntil !== null && g.lastEvent === 'sunk')) {
          ch.setAnimation('victory', 1.15)
        } else if (g.restUntil !== null && g.lastEvent === 'timeout') {
          ch.setAnimation('lose', 1)
        } else if (tilting || speed > 1.4) {
          ch.setAnimation('swing', 1.1 + Math.min(0.8, speed * 0.1))
        } else {
          ch.setAnimation('idle', 1)
        }
        ch.stepUp(1.6)
        const edge = board.tiltPivot.worldToLocal(board.charAnchor.clone())
        ch.pin(['victory', 'lose'].includes(ch.currentAction) ? null : edgePins(board.tiltPivot, { x: -BOARD_W / 2 - 0.28, y: 0.52, z: edge.z }, 0.32, 'x'))
        ch.update(safeDt)
      })

      // 相機平順鎖定比賽俯視視角
      const k = Math.min(1, safeDt * 6)
      this.camPos.lerp(this.playCamPos, k)
      this.camLook.lerp(this.playCamLook, k)
      this.engine.camera.position.copy(this.camPos)
      this.engine.camera.lookAt(this.camLook)

      this.updateAmbient(safeDt, now)
      this.particles.update(safeDt)
    } else {
      this.updateAmbient(0, 0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private syncBoard(
    board: BoardRefs,
    g: {
      hole: number
      x: number
      y: number
      vx: number
      vy: number
      tx: number
      ty: number
      restUntil: number | null
      lastEvent: 'sunk' | 'timeout' | null
    },
    dt: number,
    now: number,
  ) {
    const done = g.hole >= HOLES
    const holeIdx = Math.min(HOLES - 1, g.hole)

    // 切換當前洞的 3D 地形
    if (board.activeHole !== holeIdx) {
      board.holes[board.activeHole].group.visible = false
      board.activeHole = holeIdx
      board.holes[holeIdx].group.visible = true
      board.sinkAnim = 0
    }

    // 球場底座依傾斜輸入平滑傾側
    const targetTiltZ = done || g.restUntil !== null ? 0 : -g.tx * MAX_TILT_RAD
    const targetTiltX = done || g.restUntil !== null ? 0 : -g.ty * MAX_TILT_RAD
    const tiltLerp = Math.min(1, dt * 10)
    board.curTiltX = THREE.MathUtils.lerp(board.curTiltX, targetTiltX, tiltLerp)
    board.curTiltZ = THREE.MathUtils.lerp(board.curTiltZ, targetTiltZ, tiltLerp)
    board.tiltPivot.rotation.x = board.curTiltX
    board.tiltPivot.rotation.z = board.curTiltZ

    // 高爾夫球位置、滾動旋轉與落洞動畫
    const pos = logicToLocal(g.x, g.y)
    if (done || g.restUntil !== null) {
      if (g.lastEvent === 'sunk') {
        board.sinkAnim = Math.min(1, board.sinkAnim + dt * 3.8)
        const s = Math.max(0.01, 1 - board.sinkAnim * 0.85)
        board.ballGroup.visible = board.sinkAnim < 0.98
        board.ballShadow.visible = false
        board.ballGroup.position.set(pos.lx, BALL_R3 * (1 - board.sinkAnim * 1.4), pos.lz)
        board.ballGroup.scale.setScalar(s)
      } else {
        board.ballGroup.visible = false
        board.ballShadow.visible = false
      }
    } else {
      board.sinkAnim = 0
      board.ballGroup.visible = true
      board.ballShadow.visible = true
      board.ballGroup.scale.setScalar(1)
      board.ballGroup.position.set(pos.lx, BALL_R3 + 0.02, pos.lz)
      board.ballShadow.position.set(pos.lx, 0.03, pos.lz)

      // 依速度真實滾動旋轉
      const distX = g.vx * BOARD_SCALE * dt
      const distZ = g.vy * BOARD_SCALE * dt
      board.ballMesh.rotation.z -= distX / BALL_R3
      board.ballMesh.rotation.x += distZ / BALL_R3

      // 偵測高速撞牆反彈，播放輕脆木頭敲擊聲
      const sp = Math.hypot(g.vx, g.vy)
      const prev = this.prevSpeed.get(board.playerId) ?? 0
      if (prev - sp > 2.2 && now - (this.bounceSfxAt.get(board.playerId) ?? -1) > 0.16) {
        this.bounceSfxAt.set(board.playerId, now)
        this.ctx.audio.beep(260 + Math.min(180, prev * 22), 0.04, 'triangle', 0.035)
      }
      this.prevSpeed.set(board.playerId, sp)
    }
  }

  private updateAmbient(dt: number, t: number) {
    // 飄動的蓬鬆白雲
    for (const cl of this.club.clouds) {
      cl.mesh.position.x += cl.speed * dt
      if (cl.mesh.position.x > cl.wrapX) cl.mesh.position.x = -cl.wrapX
    }

    // 紅旗迎風飄揚 + 坡道箭頭流動提示
    this.club.boards.forEach((board, id) => {
      const holeVis = board.holes[board.activeHole]
      if (!holeVis) return
      const phaseOffset = id.length * 0.7
      holeVis.flagPivot.rotation.y = Math.sin(t * 5.2 + phaseOffset) * 0.28
      const slide = ((t * 1.1) % 1) - 0.5
      for (const ar of holeVis.slopeArrows) {
        const shift = slide * 0.22
        ar.mesh.position.x = ar.baseX + ar.dirX * shift
        ar.mesh.position.z = ar.baseZ + ar.dirZ * shift
      }
    })
  }

  private currentRanks(): three.RankItem[] {
    const scores: Record<string, number> = {}
    const stats: Record<string, string> = {}
    const finished = this.podiumStartAt !== null
    this.ctx.players.forEach((p) => {
      const g = this.logic.golfers.get(p.id)!
      if (finished) {
        scores[p.id] = this.logic.total(p.id)
        stats[p.id] = `${this.logic.total(p.id)} 桿`
      } else {
        const curStrokes = g.strokes.reduce((a, b) => a + b, 0)
        // 進行中依已完成洞數多者優先、同洞數則桿數少者優先
        scores[p.id] = (HOLES - g.strokes.length) * 100 + curStrokes
        stats[p.id] = g.hole >= HOLES ? `🏁 ${curStrokes}桿` : `洞${g.hole + 1}・${curStrokes}桿`
      }
    })
    return three.rankByScores(this.ctx.players, scores, stats, true)
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！高爾夫頒獎典禮！', locked: true })

    // 太陽光追焦頒獎台
    this.engine.sun.position.set(PODIUM_ORIGIN.x + 16, 28, PODIUM_ORIGIN.z + 18)
    this.engine.sun.target.position.copy(PODIUM_ORIGIN)

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details(), true)
    this.podium.placeCharacters(ranks, this.chars, this.particles)
  }

  private projectToHud(worldPos: THREE.Vector3, width: number, height: number): { x: number; y: number } | null {
    this.projVec.copy(worldPos).project(this.engine.camera)
    if (this.projVec.z > 1) return null
    return {
      x: (this.projVec.x * 0.5 + 0.5) * width,
      y: (-this.projVec.y * 0.5 + 0.5) * height,
    }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details(), true)
      three.drawPodiumHud(g, '滾球高爾夫頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部總倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 2. 每座 3D 球場上方的投影精簡狀態標籤 & 進洞/超時橫幅
    const compact = this.ctx.players.length >= 5
    this.ctx.players.forEach((pl) => {
      const p = this.logic.golfers.get(pl.id)
      const board = this.club.boards.get(pl.id)
      if (!p || !board) return

      const done = p.hole >= HOLES
      const strokes = p.strokes.reduce((a, b) => a + b, 0)
      const rem = this.logic.remaining(pl.id, this.now)
      const used = this.logic.holeSeconds - rem
      const curEst = Math.max(1, Math.ceil(used / SEC_PER_STROKE))

      // 球場頂緣投影：顯示「玩家名・洞數・剩餘秒數」
      const topAnchor = new THREE.Vector3(
        board.worldCenter.x,
        BOARD_Y + 0.65,
        board.worldCenter.z - BOARD_D / 2 - 0.55,
      )
      const topPt = this.projectToHud(topAnchor, width, height)
      if (topPt) {
        const pillW = compact ? 275 : 350
        const pillH = compact ? 36 : 44
        const fs = compact ? 18 : 22
        const px = Math.max(12, Math.min(width - pillW - 12, topPt.x - pillW / 2))
        const py = Math.max(76, Math.min(height - 140, topPt.y - pillH))
        draw.roundRect(g, px, py, pillW, pillH, pillH / 2, 'rgba(15, 23, 42, 0.78)', pl.hex, 3)
        draw.text(g, pl.name, px + 14, py + pillH / 2 + 1, fs, '#ffffff', 'left', 800, pillW - 36 - fs * 7)
        const rightLabel = done
          ? `🏁 ${strokes} 桿`
          : p.restUntil !== null
            ? `洞 ${p.hole + 1}/${HOLES}・${strokes}桿`
            : `洞${p.hole + 1}・${rem.toFixed(0)}s(${curEst}桿)`
        draw.text(
          g,
          rightLabel,
          px + pillW - 14,
          py + pillH / 2 + 1,
          fs - 1,
          !done && p.restUntil === null && rem < 4 ? '#fca5a5' : '#fde047',
          'right',
        )
      }

      // 進洞／超時／完成時在球場中央顯示醒目膠囊提示
      if (done || p.restUntil !== null) {
        const centerPt = this.projectToHud(
          new THREE.Vector3(board.worldCenter.x, BOARD_Y + 0.5, board.worldCenter.z),
          width,
          height,
        )
        if (centerPt) {
          const k = p.strokes.length - 1
          const holeNext = Math.min(HOLES, p.hole + 2)
          const msg = done
            ? `🏆 完成！${strokes} 桿`
            : p.lastEvent === 'sunk'
              ? `⛳ 進洞 ${p.strokes[k]} 桿 → 洞 ${holeNext}`
              : `⏰ 超時 +${TIMEOUT_PENALTY} 桿 → 洞 ${holeNext}`
          const bw = compact ? 280 : 370
          const bh = compact ? 46 : 56
          const fs = compact ? 21 : 27
          const bx = Math.max(16, Math.min(width - bw - 16, centerPt.x - bw / 2))
          const by = Math.max(96, Math.min(height - 150, centerPt.y - bh / 2))
          const border = p.lastEvent === 'timeout' ? '#ef4444' : '#facc15'
          draw.roundRect(g, bx, by, bw, bh, bh / 2, 'rgba(15, 23, 42, 0.88)', border, 3.5)
          draw.text(g, msg, bx + bw / 2, by + bh / 2 + 1, fs, p.lastEvent === 'timeout' ? '#fca5a5' : '#fde047')
        }
      }
    })

    // 3. 底部即時排名膠囊條（2～8 人自動緊湊不重疊）
    three.drawHudRankBar(g, this.ctx.players, this.currentRanks(), width, height)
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
    return { scores: this.logic.scores(), lowerIsBetter: true, details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '039-tilt-golf',
  thumbnail: '⛳',
  instructions: [
    '傾斜手機（或推搖桿）讓整座 3D 球場傾斜，把高爾夫球滾進紅旗果嶺洞 ⛳',
    `共 ${HOLES} 洞，每 ${SEC_PER_STROKE} 秒算 1 桿；每洞預設限時 ${HOLE_LIMIT} 秒，超時再罰 ${TIMEOUT_PENALTY} 桿`,
    '黃色沙坑箭頭區會推球，球太快會滑過洞口；總桿數最少的人登上 3D 頒獎台！',
  ],
  controller: { type: 'tilt' },
  scoring: { lowerIsBetter: true, unit: '桿' },
  create: (ctx) => new TiltGolf(ctx),
})
