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
import { ANSWER_SEC, pickQuestions, QuickQuizLogic, ROUND_SIZE, WRONG_PENALTY } from './logic'
import { QUESTIONS } from './questions'

/** 選項顏色與符號：主畫面 LED 螢幕與手機按鈕一致 */
const CHOICE_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#f4a100']
const CHOICE_DARK = ['#9f1239', '#1d4ed8', '#15803d', '#b45309']
const CHOICE_MARKS = ['▲', '●', '■', '◆']
const PODIUM_SEC = 5.5

interface CategoryMeta {
  label: string
  color: string
}

/** 依題庫區塊對應綜藝分類標籤（不改動 questions.ts / logic.ts） */
const CATEGORY_MAP = new Map<string, CategoryMeta>()
QUESTIONS.forEach((q, idx) => {
  let meta: CategoryMeta
  if (idx <= 12) meta = { label: '🇹🇼 台灣在地', color: '#0ea5e9' }
  else if (idx <= 22) meta = { label: '🏮 節日生活', color: '#f97316' }
  else if (idx <= 30) meta = { label: '🔢 趣味數學', color: '#8b5cf6' }
  else if (idx <= 36) meta = { label: '🌍 世界地理', color: '#10b981' }
  else if (idx <= 41) meta = { label: '🔬 自然科學', color: '#06b6d4' }
  else if (idx <= 50) meta = { label: '🦁 動物奇觀', color: '#eab308' }
  else meta = { label: '🍜 美食文化', color: '#ec4899' }
  CATEGORY_MAP.set(q.question, meta)
})

function getCategory(question: string): CategoryMeta {
  return CATEGORY_MAP.get(question) ?? { label: '⚡ 綜合常識', color: '#a855f7' }
}

function toonMat(color: number, roughness = 0.5, metalness = 0.1) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

interface StarRig {
  starGroup: THREE.Group
  starMat: THREE.MeshStandardMaterial
  baseY: number
  phase: number
}

interface SpotRig {
  pivot: THREE.Group
  beamMat: THREE.MeshBasicMaterial
  baseRotZ: number
  phase: number
}

/** 建立舞台兩側專屬「綜藝益智搶答秀」Low Poly 3D 霓虹星形燈座 */
function createNeonStarStand(x: number, z: number, colorHex: number, phase: number): { group: THREE.Group; rig: StarRig } {
  const group = new THREE.Group()
  group.position.set(x, 0, z)

  // 圓柱底座與發光環
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.85, 0.45, 8), toonMat(0x1e1b4b, 0.4, 0.25))
  base.position.y = 0.225
  base.castShadow = true
  base.receiveShadow = true
  group.add(base)

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 3.6, 6), toonMat(0x312e81, 0.35, 0.35))
  pole.position.y = 2.1
  pole.castShadow = true
  group.add(pole)

  const ringMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  })
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.08, 6, 18), ringMat)
  baseRing.rotation.x = Math.PI / 2
  baseRing.position.y = 0.48
  group.add(baseRing)

  // Low Poly 3D 五角霓虹星
  const starGroup = new THREE.Group()
  const baseY = 4.65
  starGroup.position.y = baseY

  const starMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: colorHex,
    emissiveIntensity: 1.15,
    roughness: 0.2,
    metalness: 0.15,
    flatShading: true,
  })

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), starMat)
  starGroup.add(core)

  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + Math.PI / 2
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.82, 4), starMat)
    spike.position.set(Math.cos(angle) * 0.56, Math.sin(angle) * 0.56, 0)
    spike.rotation.z = angle - Math.PI / 2
    starGroup.add(spike)
  }

  const halo = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.06, 6, 20), ringMat)
  starGroup.add(halo)

  group.add(starGroup)
  return { group, rig: { starGroup, starMat, baseY, phase } }
}

/** 建立搶答攝影棚兩側聚光燈柱與半透明動態光束 */
function createSpotlightPillar(
  x: number,
  z: number,
  beamColor: number,
  aimDir: number,
  phase: number,
): { group: THREE.Group; rig: SpotRig } {
  const group = new THREE.Group()
  group.position.set(x, 0, z)

  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 6.8, 6), toonMat(0x0f172a, 0.45, 0.45))
  stand.position.y = 3.4
  stand.castShadow = true
  group.add(stand)

  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.06, 6, 12),
    new THREE.MeshStandardMaterial({ color: beamColor, emissive: beamColor, emissiveIntensity: 0.8 }),
  )
  collar.rotation.x = Math.PI / 2
  collar.position.y = 6.6
  group.add(collar)

  const pivot = new THREE.Group()
  pivot.position.y = 6.85
  const baseRotZ = aimDir * 0.48
  pivot.rotation.z = baseRotZ

  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 0.72, 8), toonMat(0x1e293b, 0.35, 0.5))
  head.position.y = -0.15
  pivot.add(head)

  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.36, 10),
    new THREE.MeshBasicMaterial({ color: beamColor }),
  )
  lens.rotation.x = Math.PI / 2
  lens.position.y = -0.52
  pivot.add(lens)

  const beamMat = new THREE.MeshBasicMaterial({
    color: beamColor,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.4, 9.8, 12, 1, true), beamMat)
  beam.position.y = -5.4
  pivot.add(beam)

  group.add(pivot)
  return { group, rig: { pivot, beamMat, baseRotZ, phase } }
}

class QuickQuiz implements MiniGame {
  private logic!: QuickQuizLogic
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private starRigs: StarRig[] = []
  private spotRigs: SpotRig[] = []

  private now = 0
  private started = false
  private destroyed = false
  private finished = false
  private podiumStartAt: number | null = null
  private preTime = 0
  private preLastMs = 0

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private baseCamZ = 15.2

  constructor(private ctx: GameContext) {}

  initialize() {
    const items = pickQuestions(QUESTIONS, this.ctx.random, this.ctx.options?.questions ?? ROUND_SIZE)
    this.logic = new QuickQuizLogic(
      this.ctx.players.map((p) => p.id),
      items,
      this.ctx.duration,
      this.ctx.options?.answerSeconds ?? ANSWER_SEC,
      -(this.ctx.options?.wrongPenalty ?? -WRONG_PENALTY),
    )

    // 1. 建立 Three.js Low Poly 霓虹綜藝攝影棚引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1a103c,
      skyBottom: 0x3b1d7a,
      fogColor: 0x1a103c,
      fogNear: 52,
      fogFar: 165,
      fov: 44,
    })

    // 2. 建立 16:9 巨型 LED 大螢幕 + 前排 1～8 人彩色搶答台與 3D 動物角色
    this.stage = three.buildShowStage(this.ctx.players, { buzzers: true,
      floorColor: 0x2a1b66,
      wallColor: 0x191042,
      screenW: 13.8,
      screenH: 7.6,
    })
    this.engine.scene.add(this.stage.root)

    // 3. 舞台兩側專屬「綜藝益智搶答秀」Low Poly 3D 裝飾
    this.buildQuizShowDecor()

    // 4. 賽後 3D 頒獎台（置於遠方區域，賽後切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 3D 粒子系統（搶答星光、答對彩紙、頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 依人數動態調整鏡頭距離，確保 1～8 人與大螢幕完整清晰入鏡
    const n = this.ctx.players.length
    this.baseCamZ = n <= 4 ? 14.6 : n <= 6 ? 15.4 : 16.2
    this.camPos.set(0, 4.9, this.baseCamZ + 1.8)
    this.camLook.set(0, 4.1, -2.2)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 先繪製初始 LED 大螢幕
    this.renderScreen(0)

    // 賽前預覽動畫（倒數期間動物呼吸、霓虹旋轉、柔和運鏡）
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.stage.updateAmbient(dt, this.preTime)
      this.updateShowDecor(this.preTime)
      this.stage.chars.forEach((ch) => ch.update(dt))
      this.updateStageCamera(dt, this.preTime, true)
      this.renderScreen(this.preTime)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private buildQuizShowDecor() {
    // 舞台補光（主暖光 + 左右霓虹粉／青補光）
    const spotWarm = new THREE.PointLight(0xfef08a, 1.4, 30)
    spotWarm.position.set(0, 9.6, 6.2)
    this.stage.root.add(spotWarm)

    const neonLeft = new THREE.PointLight(0xff4d6d, 0.95, 22)
    neonLeft.position.set(-9.5, 5.2, 0.8)
    this.stage.root.add(neonLeft)

    const neonRight = new THREE.PointLight(0x38bdf8, 0.95, 22)
    neonRight.position.set(9.5, 5.2, 0.8)
    this.stage.root.add(neonRight)

    // 兩側立體發光霓虹星形燈座
    const leftStar = createNeonStarStand(-9.5, -2.0, 0xfacc15, 0)
    const rightStar = createNeonStarStand(9.5, -2.0, 0x38bdf8, Math.PI)
    this.stage.root.add(leftStar.group, rightStar.group)
    this.starRigs.push(leftStar.rig, rightStar.rig)

    // 四角搶答聚光燈柱
    const spotConfigs = [
      { x: -10.4, z: 2.2, color: 0xff4d6d, aim: 1, phase: 0 },
      { x: 10.4, z: 2.2, color: 0x38bdf8, aim: -1, phase: 1.5 },
      { x: -8.6, z: -4.2, color: 0xfacc15, aim: 0.75, phase: 2.8 },
      { x: 8.6, z: -4.2, color: 0xc084fc, aim: -0.75, phase: 4.2 },
    ]
    for (const s of spotConfigs) {
      const built = createSpotlightPillar(s.x, s.z, s.color, s.aim, s.phase)
      this.stage.root.add(built.group)
      this.spotRigs.push(built.rig)
    }

    // 外緣額外彩色氣球柱
    this.stage.root.add(three.createBalloonPost(-10.8, -0.2, 1))
    this.stage.root.add(three.createBalloonPost(10.8, -0.2, 4))
  }

  private updateShowDecor(t: number) {
    const isReveal = this.logic.phase === 'reveal'
    for (const st of this.starRigs) {
      st.starGroup.rotation.y = t * (isReveal ? 2.4 : 1.1) + st.phase
      st.starGroup.position.y = st.baseY + Math.sin(t * 2.5 + st.phase) * 0.22
      st.starMat.emissiveIntensity = isReveal ? 1.45 + 0.45 * Math.sin(t * 10 + st.phase) : 1.0 + 0.25 * Math.sin(t * 3 + st.phase)
    }
    for (const sp of this.spotRigs) {
      sp.pivot.rotation.z = sp.baseRotZ + Math.sin(t * 1.15 + sp.phase) * 0.2
      sp.pivot.rotation.x = Math.cos(t * 0.85 + sp.phase) * 0.14
      sp.beamMat.opacity = isReveal ? 0.18 + 0.05 * Math.sin(t * 8 + sp.phase) : 0.12
    }
  }

  start() {
    this.started = true
    this.ctx.audio.startBgm(134)
    this.advance(0)
  }

  private resetStageForQuestion() {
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

  private advance(now: number) {
    const ev = this.logic.tick(now, this.ctx.now())
    if (ev === 'next') this.sendQuestion()
    else if (ev === 'reveal') this.sendReveal()
    else if (ev === 'end') this.enterPodium()
  }

  private sendQuestion() {
    const item = this.logic.current!
    const buttons: ControllerButton[] = item.choices.map((label, i) => ({
      id: String(i),
      label: `${CHOICE_MARKS[i]} ${label}`,
      color: CHOICE_COLORS[i],
    }))
    this.resetStageForQuestion()
    this.ctx.audio.whoosh()
    this.ctx.sendToPlayers({ prompt: item.question, buttons, columns: 1, locked: false })
  }

  private sendReveal() {
    const item = this.logic.current
    if (!item) return
    const right = item.choices[item.answerIndex]
    const anyCorrect = [...this.logic.answers.values()].some((a) => a.correct)
    if (anyCorrect) {
      this.ctx.audio.success()
      this.ctx.audio.score()
    } else {
      this.ctx.audio.fail()
    }

    // 每人一則：正解、本題得分、總分；同步更新 3D 搶答台燈色、動物動畫與彩紙
    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      const total = this.logic.stats.get(p.id)!.score
      const gain = !a ? '沒作答' : a.correct ? `答對 +${a.points}` : `答錯 ${this.logic.wrongPenalty}`
      this.ctx.sendToPlayers({ prompt: `正解：${right}`, locked: true, score: `${gain}｜總分 ${total}` }, [p.id])

      const ch = this.stage.chars.get(p.id)
      const light = this.stage.deskLights.get(p.id)
      if (a?.correct) {
        if (light) {
          light.color.setHex(0x86efac)
          light.emissive.setHex(0x22c55e)
          light.emissiveIntensity = 1.65
        }
        ch?.setAnimation('victory', a.points >= 100 ? 1.25 : 1.1)
        if (ch) {
          const pos = ch.root.position
          this.particles.spawnSparks(pos.x, 2.35, pos.z, 0x4ade80, 14)
          this.particles.spawnConfetti(pos.x, 2.8, pos.z, a.points >= 100 ? 28 : 14)
        }
      } else {
        if (light) {
          light.color.setHex(0xfca5a5)
          light.emissive.setHex(0xef4444)
          light.emissiveIntensity = 1.2
        }
        ch?.setAnimation('lose', 1)
      }
    })
  }

  private enterPodium() {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = this.now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 作答結束！看大螢幕頒獎典禮！', locked: true })
    const ranks = this.getRanks(true)
    this.podium.placeCharacters(ranks, this.stage.chars, this.particles)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    const choice = Number(input.inputData?.id)
    const res = this.logic.answer(input.playerId, choice, this.ctx.inputTime(input))
    if (res === 'ignored') return

    // 按鍵鎖定：搶答台亮金燈 + 動物 swing 拍按鈕動作 + 星光火花（不提前洩漏對錯給其他觀眾）
    const ch = this.stage.chars.get(input.playerId)
    const light = this.stage.deskLights.get(input.playerId)
    if (light) {
      light.color.setHex(0xfef08a)
      light.emissive.setHex(0xfacc15)
      light.emissiveIntensity = 1.35
    }
    ch?.setAnimation('swing', 1.35)
    if (ch) {
      const pos = ch.root.position
      this.particles.spawnSparks(pos.x, 1.45, pos.z + 0.95, 0xfacc15, 14)
    }

    if (res === 'wrong') {
      this.ctx.audio.fail()
      this.ctx.sendToPlayers({ locked: true, score: `答錯了 ${this.logic.wrongPenalty}，等待公布…` }, [input.playerId])
    } else {
      this.ctx.audio.tick()
      this.ctx.sendToPlayers({ locked: true, score: '已作答，等待公布…' }, [input.playerId])
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.stage.updateAmbient(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC && !this.finished) {
        this.finished = true
        this.ctx.end()
      }
    } else {
      if (this.logic.phase !== 'idle') this.advance(now)
      this.stage.updateAmbient(safeDt, now)
      this.updateShowDecor(now)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      this.updateStageCamera(safeDt, now, false)
      this.renderScreen(now)
    }

    this.engine.render()
    this.renderHud()
  }

  private updateStageCamera(dt: number, t: number, isPreview: boolean) {
    const swayX = isPreview ? Math.sin(t * 0.7) * 1.15 : Math.sin(t * 0.45) * 0.35
    const zoomAdjust = this.logic.phase === 'reveal' ? -0.65 : isPreview ? 0.8 : 0
    const desiredPos = new THREE.Vector3(swayX, 4.85, this.baseCamZ + zoomAdjust)
    const desiredLook = new THREE.Vector3(swayX * 0.2, 4.05, -2.2)

    const k = Math.min(1, dt * 4.5 + (dt === 0 ? 1 : 0))
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private getRanks(forPodium = false): three.RankItem[] {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const st = this.logic.stats.get(p.id)!
      if (forPodium || this.podiumStartAt !== null) {
        stats[p.id] = `${st.score} 分（對 ${st.correct} 題）`
      } else {
        const a = this.logic.answers.get(p.id)
        if (this.logic.phase === 'question') {
          stats[p.id] = `${st.score}分 ${a ? '✓' : '…'}`
        } else if (this.logic.phase === 'reveal') {
          stats[p.id] = !a ? `${st.score} 分` : a.correct ? `${st.score}分 +${a.points}` : `${st.score}分 ${a.points}`
        } else {
          stats[p.id] = `${st.score} 分`
        }
      }
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  // ---------- 3D LED 大螢幕繪製 (1280×720) ----------

  private renderScreen(t: number) {
    const g = this.stage.screenCtx
    if (!g) return
    const W = 1280
    const H = 720

    // 深紫藍霓虹攝影棚背景
    const grad = g.createLinearGradient(0, 0, W, H)
    grad.addColorStop(0, '#1e1145')
    grad.addColorStop(0.5, '#31146b')
    grad.addColorStop(1, '#141e4d')
    g.fillStyle = grad
    g.fillRect(0, 0, W, H)

    // 柔和霓虹格線與漂浮光點
    g.save()
    g.strokeStyle = 'rgba(255,255,255,0.05)'
    g.lineWidth = 2
    for (let x = 0; x <= W; x += 64) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x, H)
      g.stroke()
    }
    for (let y = 0; y <= H; y += 64) {
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(W, y)
      g.stroke()
    }
    for (let i = 0; i < 16; i++) {
      const px = (i * 197 + t * 24 * ((i % 3) + 1)) % (W + 60) - 30
      const py = (i * 113) % H
      g.beginPath()
      g.arc(px, py, 6 + (i % 4) * 3, 0, Math.PI * 2)
      g.fillStyle = `rgba(250, 204, 21, ${0.06 + (i % 3) * 0.03})`
      g.fill()
    }
    g.restore()

    const item = this.logic.current
    if (!item || this.logic.phase === 'idle') {
      this.drawScreenIntro(g, t)
    } else {
      this.drawScreenQuestion(g, item.question, t)
      this.drawScreenChoices(g, item.choices, item.answerIndex, t)
    }

    this.stage.screenTex.needsUpdate = true
  }

  private drawScreenIntro(g: CanvasRenderingContext2D, t: number) {
    const cx = 640
    draw.roundRect(g, 90, 68, 1100, 584, 42, 'rgba(15, 23, 42, 0.65)', '#facc15', 5)
    draw.roundRect(g, cx - 170, 108, 340, 50, 25, '#4338ca', '#a5b4fc', 3)
    draw.text(g, `⚡ 共 ${this.logic.items.length} 題限時搶答 ⚡`, cx, 134, 26, '#fde047', 'center', 900)

    draw.text(g, '極 速 搶 答 秀', cx, 245, 92, '#ffffff', 'center', 900)
    draw.text(g, '看大螢幕題目，用手機選出正確顏色！', cx, 336, 36, '#e0e7ff', 'center', 700)

    // 四色動態預覽徽章
    for (let i = 0; i < 4; i++) {
      const bx = 265 + i * 250
      const bob = Math.sin(t * 4 + i * 1.2) * 8
      draw.roundRect(g, bx - 78, 392 + bob, 156, 104, 24, CHOICE_COLORS[i], '#ffffff', 4)
      draw.text(g, CHOICE_MARKS[i], bx, 446 + bob, 54, '#ffffff', 'center', 900)
    }

    draw.roundRect(g, 210, 542, 860, 68, 22, 'rgba(255,255,255,0.1)')
    draw.text(g, `答對依先後得 100 / 70 / 50… 分　｜　答錯 ${this.logic.wrongPenalty} 分`, cx, 577, 28, '#fde047', 'center', 800)
  }

  private drawScreenQuestion(g: CanvasRenderingContext2D, question: string, t: number) {
    const cat = getCategory(question)
    const qNo = Math.min(this.logic.items.length, Math.max(1, this.logic.index + 1))
    const phase = this.logic.phase
    const elapsed = this.now - this.logic.phaseStartedAt

    // 頂部資訊列：左分類 + 題號，右作答進度與狀態
    draw.roundRect(g, 46, 26, 210, 48, 24, cat.color, '#ffffff', 2.5)
    draw.text(g, cat.label, 151, 51, 24, '#ffffff', 'center', 900)

    draw.roundRect(g, 272, 26, 196, 48, 24, 'rgba(15, 23, 42, 0.78)', '#facc15', 2.5)
    draw.text(g, `第 ${qNo} / ${this.logic.items.length} 題`, 370, 51, 24, '#fde047', 'center', 900)

    if (phase === 'question') {
      const left = Math.max(0, this.logic.answerSeconds - elapsed)
      const answered = this.logic.answers.size
      draw.roundRect(g, 836, 26, 240, 48, 24, 'rgba(15, 23, 42, 0.78)', '#38bdf8', 2.5)
      draw.text(g, `已作答 ${answered} / ${this.ctx.players.length}`, 956, 51, 24, '#e0f2fe', 'center', 800)

      const urgent = left < 2
      draw.roundRect(g, 1092, 26, 142, 48, 24, urgent ? '#dc2626' : '#4338ca', '#ffffff', 2.5)
      draw.text(g, `${left.toFixed(1)}s`, 1163, 51, 26, '#ffffff', 'center', 900)
    } else {
      draw.roundRect(g, 990, 26, 244, 48, 24, '#ec4899', '#fde047', 3)
      draw.text(g, '🎉 公布正解！', 1112, 51, 26, '#ffffff', 'center', 900)
    }

    // 題幹白底高對比大卡
    draw.roundRect(g, 46, 88, 1188, 184, 30, '#ffffff', '#facc15', 6)

    let size = 56
    g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
    while (g.measureText(question).width > 1110 && size > 32) {
      size -= 3
      g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
    }
    draw.text(g, question, 640, 166, size, '#1e1b4b', 'center', 900)

    // 題目倒數進度條或揭曉最快排名條
    if (phase === 'question') {
      const left = Math.max(0, this.logic.answerSeconds - elapsed)
      const ratio = Math.max(0, Math.min(1, left / this.logic.answerSeconds))
      const urgent = left < 2
      draw.roundRect(g, 84, 236, 1112, 18, 9, '#e2e8f0')
      draw.roundRect(
        g,
        84,
        236,
        Math.max(18, 1112 * ratio),
        18,
        9,
        urgent ? (Math.sin(t * 18) > 0 ? '#ef4444' : '#f97316') : '#6366f1',
      )
    } else {
      // 揭曉時顯示最快答對前三名
      const winners = [...this.logic.answers.entries()]
        .filter(([, a]) => a.correct)
        .sort((x, y) => x[1].atMs - y[1].atMs)
      if (winners.length > 0) {
        const medals = ['🥇', '🥈', '🥉']
        const top = winners.slice(0, 3)
        const measure = draw.canvasMeasure(g, 900)
        const share = (1030 - measure('⚡ 最快答對：', 24) - measure('　', 24) * (top.length - 1)) / top.length
        const summary = top
          .map(([id, a], idx) => {
            const name = this.ctx.player(id)?.name ?? ''
            return draw.fitNameLine(measure, name, (n) => `${medals[idx]}${n} +${a.points}`, share, 24, 24).text
          })
          .join('　')
        draw.roundRect(g, 110, 218, 1060, 42, 21, '#dcfce7', '#22c55e', 2.5)
        draw.text(g, `⚡ 最快答對：${summary}`, 640, 240, 24, '#14532d', 'center', 900)
      } else {
        draw.roundRect(g, 280, 218, 720, 42, 21, '#ffe4e6', '#fb7185', 2.5)
        draw.text(g, '😅 這題沒人答對，下題加油！', 640, 240, 24, '#9f1239', 'center', 900)
      }
    }
  }

  private drawScreenChoices(g: CanvasRenderingContext2D, choices: string[], answerIndex: number, t: number) {
    const reveal = this.logic.phase !== 'question'
    const boxW = 578
    const boxH = 192
    const lefts = [46, 656]
    const tops = [294, 504]

    choices.forEach((label, i) => {
      const x = lefts[i % 2]
      const y = tops[Math.floor(i / 2)]
      const isRight = i === answerIndex
      const pulse = reveal && isRight ? 1 + Math.sin(t * 10) * 0.018 : 1

      g.save()
      g.translate(x + boxW / 2, y + boxH / 2)
      g.scale(pulse, pulse)
      g.globalAlpha = reveal && !isRight ? 0.34 : 1

      // 立體陰影與選項主卡
      draw.roundRect(g, -boxW / 2, -boxH / 2 + 10, boxW, boxH, 28, CHOICE_DARK[i])
      draw.roundRect(
        g,
        -boxW / 2,
        -boxH / 2,
        boxW,
        boxH,
        28,
        CHOICE_COLORS[i],
        reveal && isRight ? '#fde047' : 'rgba(255,255,255,0.3)',
        reveal && isRight ? 8 : 3,
      )

      // 左側符號圓章
      draw.roundRect(g, -boxW / 2 + 22, -boxH / 2 + 24, 72, 72, 20, 'rgba(0,0,0,0.22)')
      draw.text(g, CHOICE_MARKS[i], -boxW / 2 + 58, -boxH / 2 + 62, 42, '#ffffff', 'center', 900)

      // 選項文字自動縮放
      let size = 48
      g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      while (g.measureText(label).width > boxW - 180 && size > 26) {
        size -= 3
        g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      }
      draw.text(g, label, 30, reveal ? -28 : 2, size, '#ffffff', 'center', 900)

      if (reveal && isRight) {
        draw.roundRect(g, boxW / 2 - 126, -boxH / 2 + 14, 110, 40, 16, '#15803d', '#fde047', 2.5)
        draw.text(g, '✅ 正解', boxW / 2 - 71, -boxH / 2 + 35, 22, '#ffffff', 'center', 900)
      }
      g.restore()

      // 揭曉時顯示選擇此項目的玩家頭像與加扣分
      if (reveal) {
        const pickers = this.ctx.players.filter((p) => this.logic.answers.get(p.id)?.choice === i)
        if (pickers.length > 0) {
          const r = pickers.length > 5 ? 16 : 20
          const step = Math.min(82, (boxW - 60) / Math.max(1, pickers.length))
          const startCx = x + boxW / 2 - ((pickers.length - 1) * step) / 2
          const cy = y + boxH - 46
          pickers.forEach((p, k) => {
            const a = this.logic.answers.get(p.id)!
            const cx = startCx + k * step
            draw.avatar(g, p, cx, cy, r)
            const ptsText = a.points > 0 ? `+${a.points}` : `${a.points}`
            draw.roundRect(g, cx - 28, cy + r + 2, 56, 22, 10, a.points > 0 ? '#15803d' : '#9f1239')
            draw.text(g, ptsText, cx, cy + r + 13, 15, a.points > 0 ? '#fde047' : '#fecdd3', 'center', 900)
          })
        }
      }
    })
  }

  // ---------- 透明 2D HUD 疊加層 ----------

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.getRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '極速搶答頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部總時間條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 左上題號補充膠囊（遵循規範 y >= 86，避免與主持人頂部工具列重疊）
    const qNo = Math.min(this.logic.items.length, Math.max(1, this.logic.index + 1))
    draw.roundRect(g, 36, 90, 260, 50, 25, 'rgba(15, 23, 42, 0.8)', '#facc15', 3)
    draw.text(
      g,
      this.logic.phase === 'idle' ? '⚡ 準備搶答！' : `第 ${qNo} / ${this.logic.items.length} 題`,
      166,
      116,
      26,
      '#fde047',
      'center',
      900,
    )

    // 底部緊湊即時排名膠囊條（2～8 人不重疊、不擋中央 3D 舞台）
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
    // 搶答沒有連續輸入；斷線的人只是這題沒作答，不會卡住流程（7 秒到就公布）
  }

  getResult() {
    if (!this.finished) return null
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
  gameId: '010-quick-quiz',
  thumbnail: '⚡',
  instructions: [
    `共 ${ROUND_SIZE} 題，看大螢幕的題目，在手機上點選同顏色的答案`,
    '答對依搶答先後得 100 / 70 / 50 / 30 / 20… 分',
    `答錯扣 ${-WRONG_PENALTY} 分，每題只能作答一次！`,
  ],
  controller: { type: 'multi-button', buttons: [], columns: 1 },
  scoring: { unit: '分' },
  create: (ctx) => new QuickQuiz(ctx),
})
