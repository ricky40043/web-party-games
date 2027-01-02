import { PhoneVisualSync, type PhoneVisual } from '@/sdk/phone-visual'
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
import { DRAW_TIME, LineDrawLogic, REVEAL_TIME, ROUNDS, type Pt, type ShapeDef } from './logic'

/** 手機觸控板大約的寬高比（直式），大螢幕畫布用這個比例畫玩家的筆跡 */
const PAD_ASPECT = 0.6
const PODIUM_SEC = 5.5

function strokePath(g: CanvasRenderingContext2D, pts: Pt[], x: number, y: number, w: number, h: number) {
  g.beginPath()
  pts.forEach((p, i) => (i ? g.lineTo(x + p.x * w, y + p.y * h) : g.moveTo(x + p.x * w, y + p.y * h)))
}

function shapePath(g: CanvasRenderingContext2D, s: ShapeDef, x: number, y: number, size: number) {
  strokePath(g, s.points, x, y, size, size)
  if (s.closed) g.closePath()
}

/** 沿目標圖形取一個動態引導光點位置（t in [0, 1)） */
function sampleGuidePoint(s: ShapeDef, t: number): Pt {
  const pts = s.closed ? [...s.points, s.points[0]] : s.points
  if (pts.length < 2) return pts[0] ?? { x: 0.5, y: 0.5 }
  const totalIdx = t * (pts.length - 1)
  const i = Math.min(pts.length - 2, Math.floor(totalIdx))
  const f = totalIdx - i
  return {
    x: pts[i].x + (pts[i + 1].x - pts[i].x) * f,
    y: pts[i].y + (pts[i + 1].y - pts[i].y) * f,
  }
}

/** 在綜藝舞台兩側添加畫室主題 Low Poly 裝飾（巨型彩色鉛筆與調色盤柱） */
function addStudioProps(root: THREE.Group, screenW: number) {
  const toon = (color: number, roughness = 0.5) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.08, flatShading: true })

  const pencilColors = [0xff4d6d, 0xfacc15, 0x38bdf8, 0x4ade80]
  const sides = [-1, 1]
  sides.forEach((side, sIdx) => {
    const baseX = side * (screenW / 2 + 1.35)
    for (let k = 0; k < 2; k++) {
      const g = new THREE.Group()
      const h = 3.2 + k * 0.9
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, h, 6),
        toon(pencilColors[(sIdx * 2 + k) % pencilColors.length], 0.45),
      )
      body.position.y = h / 2
      body.castShadow = true
      const wood = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.65, 6), toon(0xfde68a, 0.7))
      wood.position.y = h + 0.325
      wood.castShadow = true
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 6), toon(0x1e293b, 0.4))
      tip.position.y = h + 0.56
      g.add(body, wood, tip)
      g.position.set(baseX + side * k * 0.62, 0, -2.6 + k * 0.9)
      g.rotation.z = -side * (0.08 + k * 0.06)
      root.add(g)
    }

    // 浮空 Low Poly 調色盤裝飾
    const palGroup = new THREE.Group()
    const board = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.16, 12), toon(0xfef3c7, 0.65))
    board.rotation.x = Math.PI / 2
    board.castShadow = true
    palGroup.add(board)
    const dots = [0xff4d6d, 0xfacc15, 0x38bdf8, 0x4ade80, 0xc084fc]
    dots.forEach((col, i) => {
      const a = (i / dots.length) * Math.PI * 1.5 - 0.6
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.18, 7, 5), toon(col, 0.35))
      dot.position.set(Math.cos(a) * 0.68, Math.sin(a) * 0.68, 0.12)
      palGroup.add(dot)
    })
    palGroup.position.set(side * (screenW / 2 + 2.3), 7.6, -4.3)
    palGroup.rotation.z = side * 0.22
    root.add(palGroup)
  })
}

class LineDraw implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.podiumStartAt !== null) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(_id: string): PhoneVisual | null {
    if(this.logic.phase!=='draw')return null
const s=this.logic.shape;return {kind:'draw',title:s.name,points:s.points.map(p=>({x:p.x,y:p.y})),closed:s.closed,round:this.logic.round}
  }
  private logic!: LineDrawLogic
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false
  private podiumStartAt: number | null = null

  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private flash = new Map<string, number>()
  private sparkCooldown = new Map<string, number>()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new LineDrawLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
      this.ctx.options?.rounds ?? ROUNDS,
    )

    // 1. 建立 Three.js 3D 引擎（藝術綜藝畫室紫藍氛圍）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x311b92,
      skyBottom: 0x1e1650,
      fogColor: 0x1e1650,
      fogNear: 48,
      fogFar: 135,
      fov: 44,
    })

    // 2. 建立 3D 綜藝畫室舞台（前排 1～8 隻動物 + 彩色畫台 + 中央巨型 3D LED 大螢幕）
    const screenW = 14.2
    const screenH = 7.8
    this.stage = three.buildShowStage(this.ctx.players, {
      floorColor: 0x2b1d5e,
      wallColor: 0x1a1242,
      screenW,
      screenH,
    })
    addStudioProps(this.stage.root, screenW)
    this.engine.scene.add(this.stage.root)

    // 3. 共用 3D 頒獎台（置於遠方區域，賽後平滑切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 4. 3D 粒子系統（作畫星光、高分慶祝、頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽運鏡起點
    this.camPos.set(-4.5, 8.2, 19.5)
    this.camLook.set(0, 4.4, -3.5)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 先畫一次大螢幕初始預覽畫面
    this.renderScreen(0)

    // 倒數階段（start 前）啟動預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.stage.updateAmbient(dt, this.preTime)
      this.stage.chars.forEach((ch) => ch.update(dt))
      this.updateIntroCamera(dt)
      this.renderScreen(this.preTime)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.logic.phaseStart = this.now
    this.ctx.audio.go()
    this.ctx.audio.startBgm(128)
    this.announce()
  }

  private announce() {
    const s = this.logic.shape
    this.ctx.sendToPlayers({
      prompt: `第 ${this.logic.round + 1} / ${this.logic.rounds} 題：一筆畫出「${s.name}」${s.emoji}`,
      locked: false,
      score: '手指按下到放開為一筆，可重畫',
    })
    this.ctx.audio.whoosh()
  }

  /** 手機個人狀態：同一人 300ms 內最多一次，太快的先排隊 */
  private sendTo(id: string, state: ControllerState) {
    const last = this.lastSent.get(id) ?? -9
    if (this.now - last >= 0.3) {
      this.lastSent.set(id, this.now)
      this.pending.delete(id)
      this.ctx.sendToPlayers(state, [id])
    } else {
      this.pending.set(id, { ...this.pending.get(id), ...state })
    }
  }

  private scored(id: string, score: number | null) {
    if (score === null) return
    this.flash.set(id, this.now)
    if (score >= 75) {
      this.ctx.audio.score()
      const ch = this.stage.chars.get(id)
      const p = this.ctx.player(id)
      if (ch) {
        const pos = ch.root.position
        this.particles.spawnSparks(pos.x, 2.3, pos.z, p ? new THREE.Color(p.hex).getHex() : 0xfacc15, 14)
      }
    } else {
      this.ctx.audio.beep(400 + score * 6, 0.12, 'triangle', 0.2)
    }
    this.sendTo(id, { score: `這一筆 ${score} 分（可再畫一次）` })
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null) return
    const d = input.inputData ?? {}
    const x = Number(d.x)
    const y = Number(d.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const p = { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) }
    if (input.inputType === 'tap') {
      this.logic.penDown(input.playerId, p, this.now)
    } else if (input.inputType === 'drag') {
      this.scored(input.playerId, this.logic.penMove(input.playerId, p, Number(d.down) === 1, this.now))
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      // 3D 頒獎台演出階段
      const elapsed = now - this.podiumStartAt
      this.stage.updateAmbient(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
      this.engine.render()
      this.renderHud()
      return
    }

    if (this.started) {
      const before = new Map([...this.logic.drawers].map(([id, d]) => [id, d.roundScore]))
      const { ev, stale } = this.logic.advance(now)
      if (ev !== 'reveal' && ev !== 'over') {
        stale.forEach((id) => this.scored(id, this.logic.drawers.get(id)!.roundScore))
      }
      if (ev === 'reveal' || ev === 'over') {
        this.pending.clear()
        this.ctx.audio.tick()
        this.logic.drawers.forEach((d, id) => {
          const s = d.history[d.history.length - 1] ?? 0
          if (before.get(id) !== d.roundScore) this.flash.set(id, now)
          this.lastSent.set(id, now)
          if (ev === 'reveal' && s >= 75) {
            const ch = this.stage.chars.get(id)
            if (ch) this.particles.spawnConfetti(ch.root.position.x, 2.8, ch.root.position.z, 18)
          }
          if (ev !== 'over') {
            this.ctx.sendToPlayers(
              {
                prompt: `本題 ${s} 分，準備下一題…`,
                locked: true,
                score: `總分 ${d.total}`,
              },
              [id],
            )
          }
        })
        if (ev === 'over') {
          this.enterPodium(now)
          this.engine.render()
          this.renderHud()
          return
        }
      } else if (ev === 'next') {
        this.flash.clear()
        this.pending.clear()
        this.announce()
      }

      this.pending.forEach((state, id) => {
        if (now - (this.lastSent.get(id) ?? -9) >= 0.3) {
          this.pending.delete(id)
          this.lastSent.set(id, now)
          this.ctx.sendToPlayers(state, [id])
        }
      })

      this.updateCharacters(safeDt, now)
      this.stage.updateAmbient(safeDt, now)
      this.updateStageCamera(safeDt, now)
      this.particles.update(safeDt)
      this.renderScreen(now)
    } else {
      this.stage.updateAmbient(0, 0)
      this.stage.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
    this.syncPhoneVisual()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.logic.drawers.forEach((d, id) => {
      this.ctx.sendToPlayers(
        {
          prompt: '🏆 比賽結束！看頒獎典禮！',
          locked: true,
          score: `總分 ${d.total}`,
        },
        [id],
      )
    })

    const ranks = this.computeRanks()
    this.podium.placeCharacters(ranks, this.stage.chars, this.particles)
  }

  private computeRanks() {
    const scores = this.logic.scores()
    const shortStats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      shortStats[p.id] = `${scores[p.id] ?? 0} 分`
    })
    return three.rankByScores(this.ctx.players, scores, shortStats)
  }

  private updateCharacters(dt: number, now: number) {
    const L = this.logic
    this.ctx.players.forEach((p) => {
      const ch = this.stage.chars.get(p.id)
      const light = this.stage.deskLights.get(p.id)
      const d = L.drawers.get(p.id)
      if (!ch || !d) return

      const playerCol = new THREE.Color(p.hex)
      if (L.phase === 'reveal') {
        const s = d.history[d.history.length - 1] ?? 0
        if (s >= 75) {
          ch.setAnimation('victory', 1.15)
          if (light) {
            light.emissive.setHex(0x4ade80)
            light.emissiveIntensity = 1.2
          }
        } else if (s >= 45) {
          ch.setAnimation('jump', 1.0)
          if (light) {
            light.emissive.setHex(0xfacc15)
            light.emissiveIntensity = 0.9
          }
        } else {
          ch.setAnimation('lose', 1.0)
          if (light) {
            light.emissive.setHex(0xf87171)
            light.emissiveIntensity = 0.85
          }
        }
      } else if (d.current && d.current.length > 0) {
        // 作畫中：揮筆動畫 + 畫台發光 + 偶爾噴出作畫星光
        ch.setAnimation('swing', 1.65)
        if (light) {
          light.emissive.copy(playerCol)
          light.emissiveIntensity = 1.15
        }
        const lastSpark = this.sparkCooldown.get(p.id) ?? -1
        if (now - lastSpark >= 0.24) {
          this.sparkCooldown.set(p.id, now)
          this.particles.spawnSparks(ch.root.position.x, 1.5, ch.root.position.z + 0.65, playerCol.getHex(), 3)
        }
      } else if (d.roundScore !== null && now - (this.flash.get(p.id) ?? -9) < 1.35) {
        // 剛放開評分的即時反應
        if (d.roundScore >= 75) {
          ch.setAnimation('victory', 1.1)
          if (light) {
            light.emissive.setHex(0x4ade80)
            light.emissiveIntensity = 1.1
          }
        } else if (d.roundScore >= 45) {
          ch.setAnimation('jump', 1.0)
          if (light) {
            light.emissive.setHex(0xfacc15)
            light.emissiveIntensity = 0.85
          }
        } else {
          ch.setAnimation('lose', 1.0)
          if (light) {
            light.emissive.setHex(0xf87171)
            light.emissiveIntensity = 0.8
          }
        }
      } else {
        ch.setAnimation('idle', 1.0)
        if (light) {
          light.emissive.copy(playerCol)
          light.emissiveIntensity = 0.42
        }
      }
      ch.update(dt)
    })
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    const n = this.ctx.players.length
    const targetZ = 14.6 + Math.max(0, n - 4) * 0.28
    const startPos = new THREE.Vector3(-4.5, 8.2, 19.5)
    const readyPos = new THREE.Vector3(0, 4.9, targetZ)
    const startLook = new THREE.Vector3(0, 4.4, -3.5)
    const readyLook = new THREE.Vector3(0, 4.15, -3.8)
    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number, now: number) {
    const n = this.ctx.players.length
    const baseZ = 14.6 + Math.max(0, n - 4) * 0.28
    const revealZoom = this.logic.phase === 'reveal' ? -0.65 : 0
    const swayX = Math.sin(now * 0.45) * 0.35
    const desiredPos = new THREE.Vector3(swayX, 4.85, baseZ + revealZoom)
    const desiredLook = new THREE.Vector3(0, 4.15, -3.8)
    const k = Math.min(1, dt * 4.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  /** 將目標一筆畫圖形與全員即時霓虹筆跡繪製到中央 3D LED 大螢幕（1280×720） */
  private renderScreen(t: number) {
    const g = this.stage.screenCtx
    if (!g) return
    const W = 1280
    const H = 720
    const L = this.logic
    const s = L.shape

    // 深邃霓虹畫室背景
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#130e36')
    bg.addColorStop(1, '#231454')
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)

    // 淡淡畫室參考格線
    g.save()
    g.strokeStyle = 'rgba(167, 139, 250, 0.08)'
    g.lineWidth = 1.5
    for (let x = 40; x < W; x += 48) {
      g.beginPath()
      g.moveTo(x, 76)
      g.lineTo(x, H)
      g.stroke()
    }
    for (let y = 80; y < H; y += 48) {
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(W, y)
      g.stroke()
    }
    g.restore()

    // 頂部標題帶
    draw.roundRect(g, 20, 14, W - 40, 58, 22, 'rgba(15, 23, 42, 0.72)', 'rgba(250, 204, 21, 0.55)', 3)
    draw.text(g, `✍️ 第 ${Math.min(L.round + 1, this.logic.rounds)} / ${this.logic.rounds} 題`, 46, 44, 30, '#fde047', 'left')
    draw.text(g, `一筆畫出「${s.emoji} ${s.name}」`, W / 2, 44, 34, '#ffffff', 'center', 900)

    const left =
      L.phase === 'draw' ? DRAW_TIME - (this.now - L.phaseStart) : REVEAL_TIME - (this.now - L.phaseStart)
    const timeLabel = !this.started
      ? '準備下筆…'
      : L.phase === 'draw'
        ? `剩 ${Math.max(0, Math.ceil(left))} 秒`
        : L.phase === 'reveal'
          ? '✨ 計分揭曉！'
          : '結束'
    const timeColor = this.started && L.phase === 'draw' && left < 3 ? '#fb7185' : '#38bdf8'
    draw.text(g, timeLabel, W - 90, 44, 30, timeColor, 'right', 900)

    // 左側：目標圖形霓虹展示板
    const leftX = 22
    const leftY = 86
    const leftW = 382
    const leftH = 614
    draw.roundRect(g, leftX, leftY, leftW, leftH, 26, 'rgba(15, 23, 42, 0.76)', '#facc15', 4)
    draw.text(g, '目標圖形', leftX + leftW / 2, leftY + 38, 28, '#cbd5e1')
    draw.text(g, `${s.emoji} ${s.name}`, leftX + leftW / 2, leftY + 86, 46, '#fde047', 'center', 900)

    // 目標圖形雙層霓虹發光線條
    const size = 292
    const tx = leftX + (leftW - size) / 2
    const ty = leftY + 144
    draw.roundRect(g, tx - 20, ty - 20, size + 40, size + 40, 22, 'rgba(30, 20, 72, 0.85)', 'rgba(250, 204, 21, 0.35)', 2)
    g.save()
    g.lineJoin = 'round'
    g.lineCap = 'round'
    shapePath(g, s, tx, ty, size)
    g.strokeStyle = 'rgba(250, 204, 21, 0.35)'
    g.lineWidth = 24
    g.stroke()
    shapePath(g, s, tx, ty, size)
    g.strokeStyle = '#facc15'
    g.lineWidth = 11
    g.stroke()
    shapePath(g, s, tx, ty, size)
    g.strokeStyle = '#ffffff'
    g.lineWidth = 4
    g.stroke()

    // 開放圖形起點標記
    if (!s.closed) {
      const sp = s.points[0]
      g.fillStyle = '#4ade80'
      g.beginPath()
      g.arc(tx + sp.x * size, ty + sp.y * size, 12, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = '#ffffff'
      g.lineWidth = 3
      g.stroke()
    }

    // 沿目標路徑巡航的引導光點
    const guide = sampleGuidePoint(s, (t * 0.28) % 1)
    g.fillStyle = '#38bdf8'
    g.beginPath()
    g.arc(tx + guide.x * size, ty + guide.y * size, 9, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.arc(tx + guide.x * size, ty + guide.y * size, 4, 0, Math.PI * 2)
    g.fill()
    g.restore()

    draw.text(g, '按下到放開＝一筆', leftX + leftW / 2, leftY + 498, 22, '#e2e8f0')
    draw.text(g, '可重畫，以最後一筆計分', leftX + leftW / 2, leftY + 532, 22, '#cbd5e1')
    draw.text(g, '越像越高分（0～100）', leftX + leftW / 2, leftY + 572, 24, '#f472b6', 'center', 800)

    // 右側：全員即時霓虹筆跡對照格
    const cells = draw.grid(this.ctx.players.length, 86, 700, 420, W - 20)
    this.ctx.players.forEach((p, i) => {
      const cell = cells[i]
      const d = L.drawers.get(p.id)!
      const pad = 7
      const head = Math.min(42, cell.h * 0.14)
      const isDrawing = Boolean(d.current && d.current.length)

      draw.roundRect(
        g,
        cell.x + pad,
        cell.y + pad,
        cell.w - pad * 2,
        cell.h - pad * 2,
        20,
        isDrawing ? 'rgba(30, 41, 59, 0.88)' : 'rgba(15, 23, 42, 0.78)',
        p.hex,
        isDrawing ? 4.5 : 3,
      )

      const r = head * 0.4
      draw.avatar(g, p, cell.x + pad + 10 + r, cell.y + pad + 6 + r, r)
      draw.text(
        g,
        p.name,
        cell.x + pad + 18 + r * 2,
        cell.y + pad + 6 + r,
        Math.min(22, head * 0.54),
        '#ffffff',
        'left',
        800,
        cell.w - pad * 2 - 38 - r * 2 - Math.min(20, head * 0.5) * 3.5,
      )
      draw.text(
        g,
        `總 ${d.total}`,
        cell.x + cell.w - pad - 12,
        cell.y + pad + 6 + r,
        Math.min(20, head * 0.5),
        '#fde047',
        'right',
      )

      // 直式觸控板比例畫布
      const areaTop = cell.y + pad + head + 8
      const areaH = cell.y + cell.h - pad - 10 - areaTop
      const areaW = cell.w - pad * 2 - 16
      let h = areaH
      let w = h * PAD_ASPECT
      if (w > areaW) {
        w = areaW
        h = w / PAD_ASPECT
      }
      const x = cell.cx - w / 2
      const y = areaTop + (areaH - h) / 2
      draw.roundRect(g, x, y, w, h, 14, 'rgba(9, 13, 32, 0.92)', 'rgba(148, 163, 184, 0.25)', 1.5)

      // 淡淡的目標輪廓參考線
      g.save()
      g.globalAlpha = 0.18
      shapePath(g, s, x + w * 0.1, y + (h - w * 0.8) / 2, w * 0.8)
      g.strokeStyle = '#cbd5e1'
      g.lineWidth = 4
      g.stroke()
      g.restore()

      // 玩家霓虹筆跡
      g.save()
      g.lineJoin = 'round'
      g.lineCap = 'round'
      const lw = Math.max(3.5, Math.min(8, w / 34))
      if (d.last) {
        g.globalAlpha = d.current ? 0.25 : 0.4
        strokePath(g, d.last, x, y, w, h)
        g.strokeStyle = p.hex
        g.lineWidth = lw * 2.1
        g.stroke()

        g.globalAlpha = d.current ? 0.35 : 1
        strokePath(g, d.last, x, y, w, h)
        g.strokeStyle = p.hex
        g.lineWidth = lw
        g.stroke()

        if (!d.current) {
          strokePath(g, d.last, x, y, w, h)
          g.strokeStyle = '#ffffff'
          g.lineWidth = Math.max(1.5, lw * 0.35)
          g.stroke()
        }
      }
      if (d.current && d.current.length) {
        g.globalAlpha = 0.45
        strokePath(g, d.current, x, y, w, h)
        g.strokeStyle = p.hex
        g.lineWidth = lw * 2.3
        g.stroke()

        g.globalAlpha = 1
        strokePath(g, d.current, x, y, w, h)
        g.strokeStyle = p.hex
        g.lineWidth = lw
        g.stroke()

        strokePath(g, d.current, x, y, w, h)
        g.strokeStyle = '#ffffff'
        g.lineWidth = Math.max(1.8, lw * 0.38)
        g.stroke()

        const tip = d.current[d.current.length - 1]
        g.beginPath()
        g.arc(x + tip.x * w, y + tip.y * h, lw * 1.15, 0, Math.PI * 2)
        g.fillStyle = '#ffffff'
        g.fill()
      }
      g.restore()

      // 分數顯示
      if (d.roundScore !== null && !d.current) {
        const since = this.now - (this.flash.get(p.id) ?? -9)
        const pop = since < 0.3 ? 1 + (0.3 - since) * 1.4 : 1
        const sc = d.roundScore
        const color = sc >= 80 ? '#4ade80' : sc >= 50 ? '#facc15' : '#fb7185'
        draw.text(
          g,
          `${sc}`,
          cell.x + cell.w - pad - 14,
          cell.y + cell.h - pad - Math.min(34, cell.h * 0.11),
          Math.min(54, cell.h * 0.16) * pop,
          color,
          'right',
          900,
        )
      } else if (L.phase === 'reveal' && d.roundScore === null) {
        draw.text(
          g,
          '0',
          cell.x + cell.w - pad - 14,
          cell.y + cell.h - pad - Math.min(34, cell.h * 0.11),
          Math.min(48, cell.h * 0.15),
          '#fb7185',
          'right',
          900,
        )
      } else if (L.phase === 'draw' && !d.current && !d.last) {
        draw.text(g, '等待下筆…', cell.cx, y + h / 2, Math.min(22, w / 6), 'rgba(203, 213, 225, 0.45)')
      }
    })

    this.stage.screenTex.needsUpdate = true
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.computeRanks()
    if (this.podiumStartAt === null) {
      draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)
      three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
    } else {
      three.drawPodiumHud(g, '一筆畫大師頒獎典禮', this.ctx.players, ranks, width, height)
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

  onPlayerReconnected(playerId: string) { this.syncPhoneVisual([playerId]) }

  onPlayerDisconnected(playerId: string) {
    // 斷線＝放開手指，畫到一半的那筆照樣評分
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
  gameId: '042-line-draw',
  thumbnail: '✍️',
  instructions: [
    '大螢幕出現一個圖形，用手指在手機上一筆畫出來',
    `手指按下到放開算一筆，每題 ${DRAW_TIME} 秒，可以重畫，以最後一筆為準`,
    `越像越高分（0～100），4（預設） 題總分最高的人獲勝`,
  ],
  controller: { type: 'touchpad', mode: 'free' },
  scoring: { unit: '分' },
  create: (ctx) => new LineDraw(ctx),
})
