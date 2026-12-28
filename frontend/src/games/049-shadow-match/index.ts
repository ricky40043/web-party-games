import { realSeconds } from '@/sdk/time-scale'
import { PhoneVisualSync, type PhoneVisual } from '@/sdk/phone-visual'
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
  ANSWER_SEC,
  figureParts,
  FRAME,
  LETTERS,
  makeQuestions,
  QUESTIONS,
  REVEAL_SEC,
  ShadowMatchLogic,
  VARIANT_LABEL,
  type Figure,
} from './logic'

const OPTION_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ff9f1c']
const PODIUM_SEC = 5.5

type Phase = 'wait' | 'ask' | 'reveal' | 'podium' | 'done'

interface SpotlightRig {
  headPivot: THREE.Group
  beamMat: THREE.MeshBasicMaterial
  lensMat: THREE.MeshStandardMaterial
  baseYaw: number
  basePitch: number
  phase: number
}

/** 把圖形畫在 (x, y) 起、邊長 size 的正方形內；fill 指定時整個塗成同一色（剪影） */
function drawFigure(g: CanvasRenderingContext2D, f: Figure, x: number, y: number, size: number, fill?: string) {
  const k = size / FRAME
  for (const p of figureParts(f)) {
    g.beginPath()
    if (p.kind === 'circle') g.arc(x + p.cx * k, y + p.cy * k, p.r * k, 0, Math.PI * 2)
    else if (p.kind === 'rect') g.rect(x + p.x * k, y + p.y * k, p.w * k, p.h * k)
    else {
      g.moveTo(x + p.pts[0][0] * k, y + p.pts[0][1] * k)
      g.lineTo(x + p.pts[1][0] * k, y + p.pts[1][1] * k)
      g.lineTo(x + p.pts[2][0] * k, y + p.pts[2][1] * k)
      g.closePath()
    }
    g.fillStyle = fill ?? p.color
    g.fill()
    if (!fill) {
      g.lineWidth = Math.max(2, k * 0.14)
      g.strokeStyle = 'rgba(15, 23, 42, 0.35)'
      g.stroke()
    }
  }
}

function toonMat(color: number, roughness = 0.55, metalness = 0.12) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 建立舞台兩側的低多邊形聚光燈柱與半透明光束 */
function createSpotlightTower(
  x: number,
  z: number,
  height: number,
  beamColor: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  phase: number,
): { group: THREE.Group; rig: SpotlightRig } {
  const group = new THREE.Group()
  group.position.set(x, 0, z)

  // 金屬底座與立柱
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 0.36, 8), toonMat(0x1e293b, 0.4, 0.4))
  base.position.y = 0.18
  base.castShadow = true
  base.receiveShadow = true
  group.add(base)

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, height, 8), toonMat(0x334155, 0.45, 0.45))
  pole.position.y = height / 2 + 0.2
  pole.castShadow = true
  group.add(pole)

  // 燈柱發光環
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.26, 0.05, 6, 12),
    new THREE.MeshStandardMaterial({
      color: beamColor,
      emissive: beamColor,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    }),
  )
  ring.rotation.x = Math.PI / 2
  ring.position.y = height * 0.62
  group.add(ring)

  // 燈頭樞軸（朝向目標）
  const headPivot = new THREE.Group()
  headPivot.position.set(0, height + 0.25, 0)
  group.add(headPivot)

  const dx = targetX - x
  const dy = targetY - (height + 0.25)
  const dz = targetZ - z
  const baseYaw = Math.atan2(dx, dz)
  const horiz = Math.hypot(dx, dz)
  const basePitch = -Math.atan2(dy, horiz)
  headPivot.rotation.set(basePitch, baseYaw, 0, 'YXZ')

  // 聚光燈外殼
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.46, 0.85, 8), toonMat(0x0f172a, 0.35, 0.5))
  housing.rotation.x = Math.PI / 2
  housing.castShadow = true
  headPivot.add(housing)

  // 發光燈鏡
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: beamColor,
    emissiveIntensity: 1.5,
    roughness: 0.15,
  })
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.08, 10), lensMat)
  lens.rotation.x = Math.PI / 2
  lens.position.z = 0.42
  headPivot.add(lens)

  // 體積光錐（向 +Z 延伸）
  const beamLen = Math.min(18, Math.hypot(dx, dy, dz) * 1.15)
  const beamMat = new THREE.MeshBasicMaterial({
    color: beamColor,
    transparent: true,
    opacity: 0.13,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const beamGeo = new THREE.ConeGeometry(2.3, beamLen, 14, 1, true)
  beamGeo.translate(0, -beamLen / 2, 0)
  beamGeo.rotateX(-Math.PI / 2)
  const beam = new THREE.Mesh(beamGeo, beamMat)
  beam.position.z = 0.45
  headPivot.add(beam)

  return {
    group,
    rig: { headPivot, beamMat, lensMat, baseYaw, basePitch, phase },
  }
}

class ShadowMatch implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.podiumStartAt !== null) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(_id: string): PhoneVisual | null {
    const q=this.logic.question;if(this.phase!=='ask'||!q)return null
return {kind:'figures',title:'找出和黑色剪影相符的圖案',figures:[{label:'剪影',parts:figureParts(q.figure).map(p=>({...p,color:'#111827'}))},...q.options.map((o,i)=>({label:LETTERS[i],parts:figureParts(o.figure)}))]}
  }
  private logic!: ShadowMatchLogic
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private spotlights: SpotlightRig[] = []
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  private phase: Phase = 'wait'
  private phaseAt = 0
  private podiumStartAt: number | null = null
  private closeTimer: (() => void) | null = null
  private revealTimer: (() => void) | null = null

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ShadowMatchLogic(
      this.ctx.players.map((p) => p.id),
      makeQuestions(this.ctx.random, this.ctx.options?.questions ?? QUESTIONS),
    )

    // 1. 建立 Three.js 3D 攝影棚引擎（深紫綜藝聚光燈夜色）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0f0826,
      skyBottom: 0x2b195c,
      fogColor: 0x1a1040,
      fogNear: 55,
      fogFar: 175,
      fov: 44,
    })

    // 2. 共用 3D 綜藝答題大螢幕舞台（1～8 隻動物 + 彩色搶答台 + 1280×720 LED 大螢幕）
    this.stage = three.buildShowStage(this.ctx.players, { buzzers: true,
      floorColor: 0x241954,
      wallColor: 0x160f3a,
      screenW: 13.8,
      screenH: 7.76,
    })
    this.engine.scene.add(this.stage.root)

    // 3. 舞台兩側 4 具聚光燈柱（打造剪影綜藝攝影棚氛圍）
    const towerConfigs = [
      { x: -9.3, z: -2.2, h: 7.4, color: 0xfacc15, tx: -1.8, ty: 5.6, tz: -4.6, phase: 0 },
      { x: 9.3, z: -2.2, h: 7.4, color: 0x38bdf8, tx: 1.8, ty: 5.6, tz: -4.6, phase: 1.7 },
      { x: -8.6, z: 4.0, h: 5.6, color: 0xf472b6, tx: -1.5, ty: 1.5, tz: 1.8, phase: 3.1 },
      { x: 8.6, z: 4.0, h: 5.6, color: 0xa78bfa, tx: 1.5, ty: 1.5, tz: 1.8, phase: 4.6 },
    ]
    this.spotlights = []
    for (const tc of towerConfigs) {
      const built = createSpotlightTower(tc.x, tc.z, tc.h, tc.color, tc.tx, tc.ty, tc.tz, tc.phase)
      this.stage.root.add(built.group)
      this.spotlights.push(built.rig)
    }

    // 4. 共用 3D 頒獎台（置於偏遠區域，賽後切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 3D 粒子系統（答對星光火花與頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始相機（開場預覽高角度）
    const camZ = this.stageCamZ()
    this.camPos.set(-4.5, 9.5, camZ + 5.0)
    this.camLook.set(0, 3.8, -1.8)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 先繪製一次大螢幕待機畫面
    this.renderScreen()

    // 賽前預覽循環（倒數期間即可看到活生生的 3D 舞台與動物呼吸）
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.updateStageAmbient(dt, this.preTime)
      this.stage.chars.forEach((ch) => ch.update(dt))
      this.updatePreviewCamera(dt)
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
    this.nextQuestion()
  }

  private stageCamZ() {
    const n = this.ctx.players.length
    return 13.8 + Math.max(0, n - 4) * 0.45
  }

  private setPhase(p: Phase) {
    this.phase = p
    this.phaseAt = this.ctx.gameTime()
  }

  private resetDeskLightsAndAnims() {
    this.ctx.players.forEach((p) => {
      const ch = this.stage.chars.get(p.id)
      ch?.setAnimation('idle', 1)
      const light = this.stage.deskLights.get(p.id)
      if (light) {
        light.color.setHex(0xffffff)
        light.emissive.set(p.hex)
        light.emissiveIntensity = 0.45
      }
    })
  }

  private nextQuestion() {
    if (!this.logic.begin(this.ctx.now())) return this.enterPodium()
    this.setPhase('ask')
    this.resetDeskLightsAndAnims()
    this.ctx.audio.whoosh()
    this.ctx.sendToPlayers({
      phoneVisual: this.buildPhoneVisual(''),
      prompt: `第 ${this.logic.index + 1} 題：哪一個和黑影一模一樣？`,
      buttons: LETTERS.map((l, i) => ({ id: l, label: l, color: OPTION_COLORS[i] })),
      columns: 2,
      locked: false,
    })
    this.closeTimer?.()
    this.closeTimer = this.ctx.after(ANSWER_SEC, () => this.reveal())
  }

  private reveal() {
    if (this.phase !== 'ask') return
    this.closeTimer?.()
    this.closeTimer = null
    this.logic.close()
    this.setPhase('reveal')
    this.ctx.sendToPlayers({phoneVisual:null})

    const q = this.logic.question!
    const letter = LETTERS[q.answerIndex]
    let anyCorrect = false

    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      const ch = this.stage.chars.get(p.id)
      const light = this.stage.deskLights.get(p.id)

      if (a?.correct) {
        anyCorrect = true
        ch?.setAnimation('victory', 1.15)
        if (light) {
          light.color.setHex(0x86efac)
          light.emissive.setHex(0x22c55e)
          light.emissiveIntensity = 1.6
        }
        if (ch) {
          this.particles.spawnSparks(ch.root.position.x, 2.3, ch.root.position.z, 0x4ade80, 12)
          this.particles.spawnSparks(ch.root.position.x, 2.5, ch.root.position.z, 0xfacc15, 8)
        }
      } else if (a && !a.correct) {
        ch?.setAnimation('lose', 1.1)
        if (light) {
          light.color.setHex(0xfca5a5)
          light.emissive.setHex(0xef4444)
          light.emissiveIntensity = 1.4
        }
      } else {
        ch?.setAnimation('lose', 0.9)
        if (light) {
          light.color.setHex(0x94a3b8)
          light.emissive.setHex(0x475569)
          light.emissiveIntensity = 0.2
        }
      }

      const prompt = !a ? `沒作答，答案是 ${letter}` : a.correct ? `答對！+${a.points}` : `答錯，答案是 ${letter}`
      this.ctx.sendToPlayers({ prompt, locked: true, score: `總分 ${this.logic.totals.get(p.id)}` }, [p.id])
    })

    if (anyCorrect) {
      this.ctx.audio.score()
      this.ctx.audio.success()
    } else {
      this.ctx.audio.fail()
    }

    this.revealTimer?.()
    this.revealTimer = this.ctx.after(REVEAL_SEC, () => {
      if (this.phase !== 'reveal') return
      if (this.logic.finished) this.enterPodium()
      else this.nextQuestion()
    })
  }

  private enterPodium() {
    if (this.phase === 'podium' || this.phase === 'done') return
    this.closeTimer?.()
    this.closeTimer = null
    this.revealTimer?.()
    this.revealTimer = null
    this.logic.close()
    this.phase = 'podium'
    this.podiumStartAt = this.now

    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！看頒獎典禮！', buttons: [], locked: true })

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.podium.placeCharacters(ranks, this.stage.chars, this.particles)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.phase !== 'ask') return
    const choice = LETTERS.indexOf(String(input.inputData?.id) as (typeof LETTERS)[number])
    const r = this.logic.answer(input.playerId, choice, this.ctx.inputTime(input))
    if (r === 'ignored') return

    // 按下鎖定作答回饋（不提前洩漏對錯，燈光轉為亮青白鎖定態）
    this.ctx.audio.beep(620 + choice * 55, 0.055, 'triangle', 0.075)
    const ch = this.stage.chars.get(input.playerId)
    const light = this.stage.deskLights.get(input.playerId)
    ch?.setAnimation('swing', 1.2)
    if (light) {
      light.color.setHex(0xe0f2fe)
      light.emissive.setHex(0x38bdf8)
      light.emissiveIntensity = 1.05
    }
    if (ch) {
      const p = this.ctx.player(input.playerId)
      const hex = p ? new THREE.Color(p.hex).getHex() : 0x38bdf8
      this.particles.spawnSparks(ch.root.position.x, 1.35, ch.root.position.z + 0.9, hex, 5)
    }

    this.ctx.sendToPlayers({ prompt: `你選了 ${LETTERS[choice]}，等待公布…`, locked: true }, [input.playerId])
    if (this.logic.allAnswered()) this.reveal()
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.phase !== 'podium' && this.phase !== 'done' && now >= this.ctx.duration) {
      this.enterPodium()
    }

    if (this.phase === 'podium' && this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.phase = 'done'
        this.ctx.end()
      }
    } else {
      this.updateStageAmbient(safeDt, now)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (this.started) {
        this.updateStageCamera(safeDt)
      }
      this.renderScreen()
    }

    this.engine.render()
    this.renderHud()
    this.syncPhoneVisual()
  }

  private updateStageAmbient(dt: number, t: number) {
    this.stage.updateAmbient(dt, t)

    const isReveal = this.phase === 'reveal'
    const isUrgent = this.phase === 'ask' && ANSWER_SEC - (this.now - this.phaseAt) < 1.5

    for (const sp of this.spotlights) {
      const swaySpeed = isReveal ? 3.2 : isUrgent ? 4.5 : 1.15
      const swayAmp = isReveal ? 0.22 : 0.14
      sp.headPivot.rotation.y = sp.baseYaw + Math.sin(t * swaySpeed + sp.phase) * swayAmp
      sp.headPivot.rotation.x = sp.basePitch + Math.cos(t * swaySpeed * 0.8 + sp.phase) * 0.06
      sp.beamMat.opacity = isReveal
        ? 0.2 + 0.06 * Math.sin(t * 10 + sp.phase)
        : isUrgent
          ? 0.14 + 0.07 * Math.sin(t * 14 + sp.phase)
          : 0.12 + 0.03 * Math.sin(t * 2.5 + sp.phase)
      sp.lensMat.emissiveIntensity = isReveal ? 2.1 : 1.4
    }
  }

  private updatePreviewCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const camZ = this.stageCamZ()
    const startPos = new THREE.Vector3(-4.5, 9.5, camZ + 5.0)
    const readyPos = new THREE.Vector3(0, 5.2, camZ)
    const startLook = new THREE.Vector3(0, 3.8, -1.8)
    const readyLook = new THREE.Vector3(0, 4.15, -2.5)
    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 7 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number) {
    const camZ = this.stageCamZ()
    const zoomIn = this.phase === 'reveal' ? -0.9 : 0
    const swayX = Math.sin(this.now * 0.45) * 0.35
    const desiredPos = new THREE.Vector3(swayX, 5.15, camZ + zoomIn)
    const desiredLook = new THREE.Vector3(0, 4.15, -2.5)
    const k = Math.min(1, dt * 4.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  /** 將高對比剪影題目與四個彩色候選繪製到中央巨型 3D LED 大螢幕（1280×720） */
  private renderScreen() {
    const g = this.stage.screenCtx
    if (!g) return
    const W = 1280
    const H = 720

    // 深紫聚光燈劇院背景
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#160d36')
    bg.addColorStop(0.55, '#271759')
    bg.addColorStop(1, '#120a2c')
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)

    // 兩道舞台頂部聚光燈光暈
    g.save()
    const glow = g.createRadialGradient(W * 0.5, 190, 20, W * 0.5, 190, 380)
    glow.addColorStop(0, 'rgba(250, 204, 21, 0.28)')
    glow.addColorStop(0.6, 'rgba(167, 139, 250, 0.10)')
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)')
    g.fillStyle = glow
    g.fillRect(0, 0, W, H)
    g.restore()

    const q = this.logic.question
    if (!q) {
      // 賽前預覽待機畫面
      draw.roundRect(g, 240, 170, 800, 380, 40, 'rgba(15, 23, 42, 0.72)', '#facc15', 6)
      draw.text(g, '👤 影子配對 SHOW', W / 2, 315, 74, '#facc15')
      draw.text(g, '盯緊聚光燈下的黑影，找出唯一完全吻合的圖形！', W / 2, 420, 32, '#e2e8f0')
      this.stage.screenTex.needsUpdate = true
      return
    }

    // 頂部左側題號膠囊
    draw.roundRect(g, 32, 22, 230, 54, 27, 'rgba(15, 23, 42, 0.78)', '#facc15', 3)
    draw.text(g, `第 ${this.logic.index + 1} / ${this.logic.questions.length} 題`, 147, 50, 28, '#fde047')

    // 上半部：純白高對比聚光燈剪影框
    const silBoxX = 430
    const silBoxY = 20
    const silBoxW = 360
    const silBoxH = 310
    draw.roundRect(g, silBoxX, silBoxY, silBoxW, silBoxH, 30, '#ffffff', '#facc15', 7)
    drawFigure(g, q.figure, silBoxX + 40, silBoxY + 15, 280, '#090d16')

    // 右側標題與作答倒數條
    const infoX = 1030
    if (this.phase === 'ask') {
      draw.text(g, '找出這個影子！', infoX, 118, 44, '#fde047')
      draw.text(g, '只有一個完全吻合', infoX, 172, 28, '#e2e8f0')
      const left = Math.max(0, ANSWER_SEC - (this.now - this.phaseAt))
      const ratio = Math.max(0, Math.min(1, left / ANSWER_SEC))
      const barW = 360
      const barX = infoX - barW / 2
      draw.roundRect(g, barX, 218, barW, 26, 13, 'rgba(255,255,255,0.16)')
      draw.roundRect(g, barX, 218, Math.max(26, barW * ratio), 26, 13, left < 1.5 ? '#ff4d6d' : '#2ec27e')
      draw.text(g, `${realSeconds(left, this.ctx.timeScale).toFixed(1)} 秒`, infoX, 274, 28, left < 1.5 ? '#fca5a5' : '#86efac')
    } else {
      const letter = LETTERS[q.answerIndex]
      draw.roundRect(g, infoX - 180, 96, 360, 140, 28, 'rgba(34, 197, 94, 0.22)', '#4ade80', 5)
      draw.text(g, `正解：${letter}`, infoX, 152, 54, '#4ade80')
      draw.text(g, '完全吻合的影子！', infoX, 206, 26, '#dcfce7')
    }

    // 左側已作答人數提示
    const answeredCount = this.logic.answers.size
    const totalCount = this.ctx.players.length
    draw.roundRect(g, 32, 108, 340, 120, 24, 'rgba(15, 23, 42, 0.65)', 'rgba(255,255,255,0.22)', 3)
    draw.text(g, '作答進度', 202, 146, 26, '#cbd5e1')
    draw.text(g, `${answeredCount} / ${totalCount} 人已鎖定`, 202, 192, 34, '#38bdf8')

    // 下半部：四個彩色候選卡片（A～D）
    const showAns = this.phase === 'reveal' || this.phase === 'podium' || this.phase === 'done'
    const cardW = 282
    const cardH = 330
    const gap = 26
    const totalW = cardW * 4 + gap * 3
    const startX = (W - totalW) / 2
    const cardY = 362

    q.options.forEach((o, i) => {
      const x = startX + i * (cardW + gap)
      const isAns = i === q.answerIndex

      g.save()
      if (showAns && !isAns) g.globalAlpha = 0.36
      const borderColor = showAns && isAns ? '#22c55e' : OPTION_COLORS[i]
      const borderW = showAns && isAns ? 10 : 6
      draw.roundRect(g, x, cardY, cardW, cardH, 26, '#ffffff', borderColor, borderW)
      drawFigure(g, o.figure, x + (cardW - 224) / 2, cardY + 26, 224)
      g.restore()

      // 左上角字母圓形徽章
      draw.roundRect(g, x - 10, cardY - 14, 62, 62, 31, OPTION_COLORS[i], '#ffffff', 4)
      draw.text(g, LETTERS[i], x + 21, cardY + 18, 36, '#ffffff')

      // 揭曉結果說明標籤
      if (showAns) {
        const label = isAns ? `✔ ${VARIANT_LABEL[o.variant]}` : VARIANT_LABEL[o.variant]
        draw.roundRect(
          g,
          x + 14,
          cardY + cardH - 54,
          cardW - 28,
          42,
          14,
          isAns ? 'rgba(34, 197, 94, 0.18)' : 'rgba(239, 68, 68, 0.16)',
        )
        draw.text(g, label, x + cardW / 2, cardY + cardH - 32, 24, isAns ? '#15803d' : '#b91c1c')
      }
    })

    this.stage.screenTex.needsUpdate = true
  }

  private buildRankItems(): three.RankItem[] {
    const scores = this.logic.scores()
    const statDetails: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const total = scores[p.id] ?? 0
      const a = this.logic.answers.get(p.id)
      let mark = ''
      if (this.phase === 'ask') mark = a ? ' ✅' : ' 🤔'
      else if (this.phase === 'reveal') mark = !a ? ' 💤' : a.correct ? ` +${a.points}` : ` ✖${LETTERS[a.choice]}`
      statDetails[p.id] = `${total}分${mark}`
    })
    return three.rankByScores(this.ctx.players, scores, statDetails)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.phase === 'podium' || this.phase === 'done') {
      const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
      three.drawPodiumHud(g, '影子配對頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部總倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 左上角題號浮空膠囊
    const qNum = Math.max(0, this.logic.index) + 1
    draw.roundRect(g, 48, 22, 240, 52, 26, 'rgba(15, 23, 42, 0.78)', '#facc15', 3)
    draw.text(g, `👤 第 ${qNum} / ${this.logic.questions.length} 題`, 168, 49, 26, '#fde047')

    // 底部緊湊即時排名膠囊條（2～8 人不重疊、不擋中央 3D 舞台）
    three.drawHudRankBar(g, this.ctx.players, this.buildRankItems(), width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.phase !== 'podium' && this.phase !== 'done') {
      this.ctx.audio.resumeBgm()
    }
  }

  onPlayerReconnected(playerId: string) { this.syncPhoneVisual([playerId]) }

  onPlayerDisconnected() {
    // 離散作答，沒有連續狀態；斷線的人沒答就是 0 分
  }

  getResult() {
    if (this.phase !== 'done') return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.closeTimer?.()
    this.closeTimer = null
    this.revealTimer?.()
    this.revealTimer = null
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '049-shadow-match',
  thumbnail: '👤',
  instructions: [
    '聚光燈大螢幕上方有一個黑色影子，下面有 A～D 四個彩色圖形',
    '只有一個的影子完全吻合！小心少零件、零件換位置、左右相反的陷阱',
    '在手機上選 A～D，答對越早分數越高（100、70、50…），答錯 0 分；共 8 題',
  ],
  controller: { type: 'multi-button', buttons: [], columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new ShadowMatch(ctx),
})
