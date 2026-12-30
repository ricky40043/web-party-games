import { realSeconds } from '@/sdk/time-scale'
import { PhoneVisualSync, type PhoneVisual } from '@/sdk/phone-visual'
import * as THREE from 'three'
import {
  defineGame,
  draw,
  shuffle,
  three,
  type Canvas2D,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { COLS, POINTS, QUESTIONS, REVEAL_TIME, RotateLogic, ROUND_TIME, ROWS, TILES } from './logic'
import { SCENES } from './scenes'
import { buildWorkshopScene, updateStationBadge, type WorkshopSceneRefs } from './scene3d'

const PIC = 400
const PODIUM_SEC = 5.5
const LIFT_FLOAT = 0.34
const LIFT_SEATED = 0.1

interface PreparedPic {
  name: string
  canvas: HTMLCanvasElement
  tileTextures: THREE.CanvasTexture[]
}

class RotateFit implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.podiumStartAt !== null) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx, .25)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(id: string): PhoneVisual | null {
    const b=this.logic.boards.get(id),pic=this.pics[Math.min(this.logic.q,this.pics.length-1)];if(!b||!pic||this.logic.phase!=='playing')return null
return {kind:'grid',title:'點擊圖塊順時針旋轉',rows:ROWS,cols:COLS,art:{kind:'rotate',name:pic.name},cells:b.map((r,piece)=>({piece,rotation:r*90}))}
  }
  private logic!: RotateLogic
  private engine!: three.PartyThreeEngine
  private workshop!: WorkshopSceneRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private hud!: Canvas2D
  private pics: PreparedPic[] = []

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private podiumRanks: three.RankItem[] = []
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new RotateLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
      this.ctx.options?.questionCount ?? QUESTIONS,
    )

    // 1. 建立明亮積木工坊 Three.js 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xfef3c7,
      fogColor: 0xfef9e7,
      fogNear: 68,
      fogFar: 185,
      fov: 42,
    })

    // 2. 建立木工積木工坊與 1～8 座 3D 對位轉盤
    this.workshop = buildWorkshopScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.workshop.root)

    // 3. 建立 3D 粒子系統與賽後 3D 頒獎台（置於偏遠處）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 4. 預繪 5 題原創圖並切出 2×2 高清積木正面貼圖
    this.pics = shuffle(SCENES, this.ctx.random)
      .slice(0, this.logic.questionCount)
      .map((s) => {
        const canvas = document.createElement('canvas')
        canvas.width = PIC
        canvas.height = PIC
        const g = canvas.getContext('2d')
        if (g) s.draw(g, PIC)

        const half = PIC / COLS
        const tileTextures: THREE.CanvasTexture[] = []
        for (let cell = 0; cell < TILES; cell++) {
          const sub = document.createElement('canvas')
          sub.width = half
          sub.height = half
          const sg = sub.getContext('2d')
          if (sg) {
            sg.drawImage(canvas, (cell % COLS) * half, Math.floor(cell / COLS) * half, half, half, 0, 0, half, half)
          }
          const tex = new THREE.CanvasTexture(sub)
          tex.colorSpace = THREE.SRGBColorSpace
          tileTextures.push(tex)
        }
        return { name: s.name, canvas, tileTextures }
      })

    // 套用第一題積木貼圖與初始歪斜角度
    this.applyQuestionToStations(0)

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 開場鏡頭從稍高全景俯瞰工坊緩緩拉近
    this.camPos.copy(this.workshop.camBasePos).add(new THREE.Vector3(0, 4.2, 4.5))
    this.camLook.copy(this.workshop.camBaseLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 倒數階段（start 前）啟動 3D 預覽運鏡與動物呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.updateAmbient(dt, this.preTime)
      this.updateIntroCamera(dt)
      this.workshop.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private applyQuestionToStations(q: number) {
    const pic = this.pics[Math.min(q, this.pics.length - 1)]
    if (!pic) return

    this.workshop.stations.forEach((st, playerId) => {
      const board = this.logic.boards.get(playerId)
      st.wasSolved = false
      st.swingUntil = -1
      st.frameMat.emissive.setHex(0x000000)
      st.frameMat.emissiveIntensity = 0
      st.ringMat.emissiveIntensity = 0.18
      updateStationBadge(st, null)

      for (let cell = 0; cell < TILES; cell++) {
        const tile = st.tiles[cell]
        const rot = board ? board[cell] : 0
        tile.faceMat.map = pic.tileTextures[cell]
        tile.faceMat.needsUpdate = true
        tile.targetAngle = -rot * (Math.PI / 2)
        tile.curAngle = tile.targetAngle
        tile.curLift = rot === 0 ? LIFT_SEATED : LIFT_FLOAT + 0.42
        tile.snapFlash = 0
        tile.glowMat.emissive.setHex(0x000000)
        tile.glowMat.emissiveIntensity = 0
        tile.group.rotation.z = tile.curAngle
        tile.group.position.z = tile.curLift
        tile.labelMesh.visible = true
      }
    })
  }

  start() {
    this.started = true
    this.logic.begin(this.now, this.ctx.now())
    this.ctx.audio.startBgm(132)
    this.announce()
  }

  private announce(targets?: string[]) {
    this.ctx.sendToPlayers(
      { prompt: `第 ${this.logic.q + 1} / ${this.logic.questionCount} 題：點圖塊轉 90°，四塊都轉正！`, locked: false, rows: ROWS, cols: COLS },
      targets,
    )
    if (!targets) this.ctx.audio.whoosh()
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tap') return
    if (this.podiumStartAt !== null) return
    const id = input.playerId
    const res = this.logic.tap(id, Number(input.inputData?.cell), this.ctx.inputTime(input), this.now)
    if (res.result === 'ignored') return

    const st = this.workshop.stations.get(id)
    const board = this.logic.boards.get(id)
    if (st && board) {
      const tile = st.tiles[res.cell]
      // 永遠順時針平滑旋轉 90°
      tile.targetAngle -= Math.PI / 2
      st.swingUntil = this.now + 0.45

      const aligned = board[res.cell] === 0
      if (aligned) {
        tile.snapFlash = 1.0
        const wp = new THREE.Vector3()
        tile.group.getWorldPosition(wp)
        this.particles.spawnSparks(wp.x, wp.y + 0.2, wp.z + 0.25, 0xfacc15, 7)
      }
    }

    if (res.result === 'finish') {
      this.ctx.audio.success()
      this.ctx.audio.score()
      if (st) {
        st.wasSolved = true
        const pts = POINTS[Math.min(res.rank, POINTS.length) - 1]
        updateStationBadge(st, `✅ 第 ${res.rank}　+${pts}`)
        st.tiles.forEach((t) => {
          t.snapFlash = 1.0
          t.labelMesh.visible = false
        })
        const c = st.worldBoardCenter
        this.particles.spawnConfetti(c.x, c.y + 0.9, c.z, 54)
        this.particles.spawnSparks(c.x, c.y + 0.4, c.z + 0.3, 0xfacc15, 16)
      }
      this.ctx.sendToPlayers(
        { prompt: `✅ 轉正了！這題第 ${res.rank} 個完成`, locked: true, score: `${this.logic.total(id)} 分` },
        [id],
      )
    } else {
      const aligned = board ? board[res.cell] === 0 : false
      this.ctx.audio.beep(520 + res.cell * 75, 0.055, 'triangle', 0.13)
      if (aligned) {
        this.ctx.audio.beep(880, 0.075, 'sine', 0.13)
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      // 頒獎台演出階段（3.0 秒）
      const elapsed = now - this.podiumStartAt
      this.updateAmbient(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.workshop.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      const ev = this.logic.advance(now, this.ctx.now())
      if (ev === 'reveal') {
        this.ctx.audio.tick()
        this.ctx.sendToPlayers({ prompt: '時間到！看大螢幕', locked: true })
        // 沒轉完的玩家顯示狀態徽章
        this.workshop.stations.forEach((st, id) => {
          if (this.logic.rank(id) === null) {
            updateStationBadge(st, '⏰ 沒轉完', 'rgba(30, 41, 59, 0.88)', '#94a3b8', '#e2e8f0')
          }
        })
      } else if (ev === 'next') {
        this.applyQuestionToStations(this.logic.q)
        this.announce()
      } else if (ev === 'over' || this.logic.isOver(now)) {
        this.enterPodium(now)
      }

      if (this.podiumStartAt === null) {
        this.updateStations(safeDt, now)
        this.updateAmbient(safeDt, now)
        this.updatePlayCamera(safeDt, now)
        this.particles.update(safeDt)
      }
    } else {
      // 尚未 start（例如 runtime.init() 初始繪製）
      this.updateAmbient(0, 0)
      this.workshop.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
    this.syncPhoneVisual()
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    this.podiumRanks = this.buildRanks()
    // 遊戲中名牌縮小並抬高到拼圖板上方，頒獎時回到自己頭上
    this.workshop.chars.forEach((ch) => {
      ch.zoomLabel(1)
      ch.liftLabel(0)
    })
    this.podium.placeCharacters(this.podiumRanks, this.workshop.chars, this.particles)
  }

  private buildRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      stats[p.id] = `${scores[p.id] ?? 0} 分`
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private updateStations(dt: number, now: number) {
    const L = this.logic
    const rotLerp = Math.min(1, dt * 18)
    const liftLerp = Math.min(1, dt * 12)

    this.workshop.stations.forEach((st, playerId) => {
      const board = L.boards.get(playerId)
      const rank = L.rank(playerId)
      const solved = rank !== null

      // 外框與金色進度燈條發光演出
      if (solved) {
        const pulse = 0.55 + 0.35 * Math.sin(now * 8)
        st.frameMat.emissive.setHex(0xfacc15)
        st.frameMat.emissiveIntensity = pulse * 0.38
        st.ringMat.emissiveIntensity = 0.75 + pulse * 0.45
      } else {
        st.frameMat.emissive.setHex(0x000000)
        st.frameMat.emissiveIntensity = 0
        st.ringMat.emissiveIntensity = 0.16
      }

      // 更新四塊立體積木的旋轉、懸浮 / 喀噠嵌入凹槽與金光回饋
      for (let cell = 0; cell < TILES; cell++) {
        const tile = st.tiles[cell]
        const aligned = board ? board[cell] === 0 : false

        tile.curAngle = THREE.MathUtils.lerp(tile.curAngle, tile.targetAngle, rotLerp)
        const hoverBob = aligned ? 0 : Math.sin(now * 4.2 + cell * 1.4) * 0.032
        const desiredLift = (aligned ? LIFT_SEATED : LIFT_FLOAT) + hoverBob
        tile.curLift = THREE.MathUtils.lerp(tile.curLift, desiredLift, liftLerp)

        tile.group.rotation.z = tile.curAngle
        tile.group.position.z = tile.curLift

        // 轉正嵌合瞬間的彈性微縮放與金光閃爍
        if (tile.snapFlash > 0) {
          tile.snapFlash = Math.max(0, tile.snapFlash - dt * 2.8)
          tile.glowMat.emissive.setHex(0xfacc15)
          tile.glowMat.emissiveIntensity = tile.snapFlash * 0.85
          const pop = 1 + Math.sin(tile.snapFlash * Math.PI) * 0.08
          tile.group.scale.set(pop, pop, 1)
        } else {
          tile.glowMat.emissive.setHex(0x000000)
          tile.glowMat.emissiveIntensity = 0
          tile.group.scale.set(1, 1, 1)
        }

        tile.labelMesh.visible = !solved
      }

      // 更新動物角色動畫：轉動中 swing、完成 victory、沒轉完 lose、平時 idle
      const ch = st.character
      if (solved) {
        ch.setAnimation('victory', 1.15)
      } else if (L.phase === 'reveal') {
        ch.setAnimation('lose', 1)
      } else if (now < st.swingUntil) {
        ch.setAnimation('swing', 1.4)
      } else {
        ch.setAnimation('idle', 1)
      }
      ch.update(dt)
    })
  }

  private updateAmbient(dt: number, t: number) {
    for (const cl of this.workshop.clouds) {
      cl.mesh.position.x += cl.speed * dt
      if (cl.mesh.position.x > 40) cl.mesh.position.x = -40
    }
    for (const b of this.workshop.balloons) {
      b.group.rotation.z = Math.sin(t * 2.2 + b.phase) * 0.04
    }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    const startPos = this.workshop.camBasePos.clone().add(new THREE.Vector3(0, 4.2, 4.5))
    this.camPos.lerpVectors(startPos, this.workshop.camBasePos, ease)
    this.camLook.copy(this.workshop.camBaseLook)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.18))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, t: number) {
    // 非常輕微的活潑呼吸運鏡，確保 2×2 圖案始終穩固清晰可辨識
    const swayX = Math.sin(t * 0.45) * 0.25
    const swayY = Math.cos(t * 0.6) * 0.12
    const desired = new THREE.Vector3(
      this.workshop.camBasePos.x + swayX,
      this.workshop.camBasePos.y + swayY,
      this.workshop.camBasePos.z,
    )
    this.camPos.lerp(desired, Math.min(1, dt * 4.5))
    this.camLook.lerp(this.workshop.camBaseLook, Math.min(1, dt * 4.5))
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '旋轉對位頒獎典禮', this.ctx.players, this.podiumRanks, width, height)
      return
    }

    const L = this.logic
    const pic = this.pics[Math.min(L.q, this.pics.length - 1)]

    // 1. 頂部總倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 2. 左上題目資訊與本題倒數膠囊
    if (pic) {
      draw.roundRect(g, 36, 20, 560, 68, 34, 'rgba(15, 23, 42, 0.8)', '#fde047', 3.5)
      draw.text(g, `🔄 第 ${Math.min(L.q + 1, this.logic.questionCount)} / ${this.logic.questionCount} 題：${pic.name}`, 62, 55, 30, '#ffffff', 'left')

      const left =
        L.phase === 'playing'
          ? ROUND_TIME - (this.now - L.phaseStart)
          : REVEAL_TIME - (this.now - L.phaseStart)
      const roundLabel = L.phase === 'playing' ? `本題剩 ${Math.max(0, Math.ceil(realSeconds(left, this.ctx.timeScale)))} 秒` : '下一題…'
      draw.roundRect(g, 612, 20, 210, 68, 34, 'rgba(15, 23, 42, 0.8)', '#38bdf8', 3.5)
      draw.text(g, roundLabel, 717, 55, 28, '#fde047')

      // 3. 右上角目標原圖對照縮圖卡（清楚對照正確朝向）
      const right = draw.safeRight(18, 196)
      draw.roundRect(g, right - 160, 18, 160, 178, 20, 'rgba(15, 23, 42, 0.84)', '#facc15', 4)
      draw.text(g, '目標原圖', right - 80, 40, 20, '#fde047')
      g.drawImage(pic.canvas, right - 144, 56, 128, 128)
    }

    // 4. 底部即時排名膠囊條（2～8 人不重疊）
    three.drawHudRankBar(g, this.ctx.players, this.buildRanks(), width, height)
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
    // 點選類遊戲沒有連續狀態；離線的人不擋「全員完成」提前公布
    this.logic.connected.delete(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.connected.add(playerId)
    if (this.logic.phase === 'playing' && !this.logic.hasFinished(playerId)) this.announce([playerId])
    else this.ctx.sendToPlayers({ prompt: '等下一題…', locked: true, rows: ROWS, cols: COLS }, [playerId])
    this.syncPhoneVisual([playerId])
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.pics.forEach((p) => p.tileTextures.forEach((tex) => tex.dispose()))
    this.pics = []
    this.workshop?.dispose()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '053-rotate-fit',
  thumbnail: '🔄',
  instructions: ({ questionCount }) => [
    '大螢幕上每人一座 3D 對位轉盤，四塊立體積木都被轉歪了',
    '在手機點對應的格子（A1/A2/B1/B2），積木順時針轉 90° 喀噠嵌入凹槽',
    (questionCount ? `共 ${questionCount} 題，` : '') + `每題 ${ROUND_TIME} 秒，越早全部對齊分數越高（100/80/65…）`,
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: ROWS, cols: COLS },
  scoring: { unit: '分' },
  create: (ctx) => new RotateFit(ctx),
})
