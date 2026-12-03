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
  normalizeAnswerSeconds,
  roundDurationSeconds,
  STAGE_QUESTIONS,
  STAGE_TRANSITION_SEC,
  PODIUM_SEC,
  BUTTON_HEX,
  COLOR_HEX,
  COLOR_NAME,
  makeRound,
  QUESTIONS,
  REVEAL_SEC,
  StroopLogic,
  WRONG_PENALTY,
  type Question,
} from './logic'

type Phase = 'wait' | 'ask' | 'reveal' | 'transition' | 'podium' | 'done'

class StroopColor implements MiniGame {
  private logic!: StroopLogic
  private round: Question[] = []
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  // 霓虹舞台額外燈光與裝飾
  private leftSpot!: THREE.PointLight
  private rightSpot!: THREE.PointLight
  private neonPillars: THREE.MeshStandardMaterial[] = []

  // 狀態與計時
  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private phase: Phase = 'wait'
  private phaseAt = 0
  private askAtMs = 0
  private pausedAtMs: number | null = null
  private answerMs = 5000
  private podiumStartAt: number | null = null
  private closeTimer: (() => void) | null = null
  private revealTimer: (() => void) | null = null
  private hitUntil = new Map<string, number>()

  // 相機插值
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    const seconds = normalizeAnswerSeconds(this.ctx.options?.answerSeconds)
    this.answerMs = seconds * 1000
    this.ctx.duration = roundDurationSeconds(seconds)
    this.logic = new StroopLogic(this.ctx.players.map((p) => p.id), this.answerMs)
    this.round = makeRound(this.ctx.random)

    // 1. 建立 Three.js Low Poly 3D 霓虹綜藝引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0f0728,
      skyBottom: 0x2a145c,
      fogColor: 0x1a0e42,
      fogNear: 55,
      fogFar: 165,
      fov: 46,
    })

    // 2. 建立 3D 綜藝答題舞台（1～8 隻動物 + 搶答台 + 1280x720 LED 巨型大螢幕）
    this.stage = three.buildShowStage(this.ctx.players, {
      floorColor: 0x22185c,
      wallColor: 0x120b38,
      screenW: 14.0,
      screenH: 7.8,
    })
    this.engine.scene.add(this.stage.root)
    this.addNeonDecor()

    // 3. 3D 頒獎台（置於遠處 Z=80，賽後切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 4. 3D 粒子系統（答對星光、答錯火花、頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽鏡頭（高角度斜拍，開場平滑落到主舞台正面）
    const n = this.ctx.players.length
    const baseZ = 13.6 + Math.max(0, n - 4) * 0.55
    this.camPos.set(-4.5, 7.8, baseZ + 4.2)
    this.camLook.set(0, 3.8, -2.0)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.renderScreen()

    // 賽前倒數預覽迴圈：3D 舞台燈光閃爍、動物呼吸、鏡頭平滑入場
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.stage.updateAmbient(dt, this.preTime)
      this.updateNeonLights(this.preTime, false)
      this.stage.chars.forEach((ch) => ch.update(dt))
      this.updatePreviewCamera(dt)
      this.renderScreen()
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  /** 在綜藝舞台兩側添加霓虹光柱與彩色聚光燈，強化電視答題秀質感 */
  private addNeonDecor() {
    this.leftSpot = new THREE.PointLight(0x38bdf8, 22, 32, 1.5)
    this.leftSpot.position.set(-9.5, 8.2, 2.5)
    this.rightSpot = new THREE.PointLight(0xf472b6, 22, 32, 1.5)
    this.rightSpot.position.set(9.5, 8.2, 2.5)
    this.stage.root.add(this.leftSpot, this.rightSpot)

    const pillarGeo = new THREE.CylinderGeometry(0.18, 0.22, 8.6, 8)
    const positions = [
      [-8.2, 4.3, -4.4],
      [8.2, 4.3, -4.4],
      [-10.4, 4.3, -1.6],
      [10.4, 4.3, -1.6],
    ]
    const colors = [0x38bdf8, 0xf472b6, 0xa855f7, 0x22d3ee]
    positions.forEach(([x, y, z], idx) => {
      const mat = new THREE.MeshStandardMaterial({
        color: colors[idx],
        emissive: colors[idx],
        emissiveIntensity: 0.9,
        roughness: 0.25,
      })
      const mesh = new THREE.Mesh(pillarGeo, mat)
      mesh.position.set(x, y, z)
      this.stage.root.add(mesh)
      this.neonPillars.push(mat)
    })
  }

  start() {
    this.started = true
    this.ctx.audio.startBgm(144)
    this.nextQuestion()
  }

  private setPhase(p: Phase) {
    this.phase = p
    this.phaseAt = this.ctx.gameTime()
  }

  private resetStageForQuestion() {
    this.hitUntil.clear()
    this.ctx.players.forEach((p) => {
      const ch = this.stage.chars.get(p.id)
      if (ch) ch.setAnimation('idle', 1)
      const light = this.stage.deskLights.get(p.id)
      if (light) {
        light.color.set(0xffffff)
        light.emissive.set(p.hex)
        light.emissiveIntensity = 0.45
      }
    })
  }

  private nextQuestion() {
    const q = this.round[this.logic.index + 1]
    if (!q) {
      this.enterPodium()
      return
    }
    this.logic.begin(q)
    this.askAtMs = this.ctx.now()
    this.setPhase('ask')
    this.resetStageForQuestion()

    this.ctx.audio.tick()

    this.ctx.sendToPlayers({
      prompt: q.reverse ? '第 2 階段：選文字的意思' : '第 1 階段：選字體的顏色',
      buttons: q.buttons.map((b) => ({ id: b.id, label: COLOR_NAME[b.id], color: BUTTON_HEX[b.bg] })),
      columns: 2,
      locked: false,
    })
    this.closeTimer?.()
    this.closeTimer = this.ctx.after(this.answerMs / 1000, () => this.reveal())
  }

  private reveal() {
    if (this.phase !== 'ask') return
    this.closeTimer?.()
    this.closeTimer = null
    this.logic.close()
    this.setPhase('reveal')

    const q = this.logic.question!
    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      if (!a) {
        // 逾時未作答：搖頭嘆氣 + 橘暗燈
        this.stage.chars.get(p.id)?.setAnimation('lose', 1)
        const light = this.stage.deskLights.get(p.id)
        if (light) {
          light.emissive.set(0xf97316)
          light.emissiveIntensity = 0.9
        }
      }
      const prompt = !a
        ? `太慢了！答案是「${COLOR_NAME[q.answer]}」`
        : a.correct
          ? `答對！+${a.points}`
          : `中陷阱了 ${WRONG_PENALTY}，答案是「${COLOR_NAME[q.answer]}」`
      this.ctx.sendToPlayers({ prompt, locked: true, score: `總分 ${this.logic.totals.get(p.id)}` }, [p.id])
    })

    this.revealTimer?.()
    this.revealTimer = this.ctx.after(REVEAL_SEC, () => {
      this.revealTimer = null
      if (this.phase !== 'reveal') return
      if (this.logic.finished) this.enterPodium()
      else if (this.logic.index === STAGE_QUESTIONS - 1) this.enterStageTwo()
      else this.nextQuestion()
    })
  }

  private enterStageTwo() {
    this.setPhase('transition')
    this.ctx.audio.beep(880, 0.15, 'square', 0.25)
    this.ctx.sendToPlayers({ prompt: '第 2 階段即將開始：改選文字的意思！', buttons: [], locked: true })
    this.revealTimer = this.ctx.after(STAGE_TRANSITION_SEC, () => {
      this.revealTimer = null
      if (this.phase === 'transition') this.nextQuestion()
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
    this.ctx.sendToPlayers({ prompt: '🏆 結束！看大螢幕頒獎典禮', buttons: [], locked: true })

    const ranks = this.currentRanks()
    this.podium.placeCharacters(ranks, this.stage.chars, this.particles)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.phase !== 'ask') return
    const value = String(input.inputData?.id ?? '')
    const res = this.logic.answer(input.playerId, value, this.ctx.inputTime(input) - this.askAtMs)
    if (res === 'ignored') return

    const ch = this.stage.chars.get(input.playerId)
    const light = this.stage.deskLights.get(input.playerId)

    if (res === 'wrong') {
      this.ctx.audio.fail()
      if (light) {
        light.color.set(0xfef2f2)
        light.emissive.set(0xef4444)
        light.emissiveIntensity = 1.9
      }
      if (ch) {
        ch.setAnimation('hit', 1.2)
        this.hitUntil.set(input.playerId, this.now + 0.45)
        const pos = ch.root.position
        this.particles.spawnSparks(pos.x, pos.y + 1.6, pos.z + 0.5, 0xef4444, 10)
      }
    } else {
      this.ctx.audio.score()
      if (light) {
        light.color.set(0xf0fdf4)
        light.emissive.set(0x22c55e)
        light.emissiveIntensity = 1.9
      }
      if (ch) {
        ch.setAnimation('victory', 1.25)
        const pos = ch.root.position
        this.particles.spawnSparks(pos.x, pos.y + 2.0, pos.z + 0.4, 0x4ade80, 14)
        this.particles.spawnSparks(pos.x, pos.y + 2.2, pos.z + 0.4, 0xfacc15, 8)
      }
    }

    const a = this.logic.answers.get(input.playerId)!
    this.ctx.sendToPlayers(
      { prompt: a.correct ? `答對！+${a.points}` : `中陷阱了 ${WRONG_PENALTY}`, locked: true },
      [input.playerId],
    )
    if (this.logic.allAnswered()) this.reveal()
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && now >= this.ctx.duration && this.phase !== 'podium' && this.phase !== 'done') {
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
      // 答錯角色在 hit 動畫播完後切為 lose 搖頭
      this.hitUntil.forEach((until, id) => {
        if (now >= until) {
          this.hitUntil.delete(id)
          if (this.phase === 'ask' || this.phase === 'reveal') {
            this.stage.chars.get(id)?.setAnimation('lose', 1)
          }
        }
      })

      const isReverse = !!this.logic.question?.reverse && this.phase === 'ask'
      this.stage.updateAmbient(safeDt, now)
      this.updateNeonLights(now, isReverse)
      this.updateStageCamera(safeDt, now)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      this.renderScreen()
    }

    this.engine.render()
    this.renderHud()
  }

  private updateNeonLights(t: number, isReverse: boolean) {
    if (isReverse) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 16)
      this.leftSpot.color.setHex(0xff5722)
      this.rightSpot.color.setHex(0xfacc15)
      this.leftSpot.intensity = 20 + pulse * 14
      this.rightSpot.intensity = 20 + (1 - pulse) * 14
      this.neonPillars.forEach((m, i) => {
        m.color.setHex(i % 2 === 0 ? 0xff5722 : 0xfacc15)
        m.emissive.setHex(i % 2 === 0 ? 0xff3d00 : 0xfacc15)
        m.emissiveIntensity = 0.8 + pulse * 0.9
      })
    } else {
      this.leftSpot.color.setHex(0x38bdf8)
      this.rightSpot.color.setHex(0xf472b6)
      this.leftSpot.intensity = 20 + Math.sin(t * 2.5) * 4
      this.rightSpot.intensity = 20 + Math.cos(t * 2.5) * 4
      const baseColors = [0x38bdf8, 0xf472b6, 0xa855f7, 0x22d3ee]
      this.neonPillars.forEach((m, i) => {
        m.color.setHex(baseColors[i])
        m.emissive.setHex(baseColors[i])
        m.emissiveIntensity = 0.75 + 0.35 * Math.sin(t * 4 + i * 1.1)
      })
    }
  }

  private updatePreviewCamera(dt: number) {
    const n = this.ctx.players.length
    const baseZ = 13.6 + Math.max(0, n - 4) * 0.55
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    const desiredPos = new THREE.Vector3(
      THREE.MathUtils.lerp(-4.5, 0, ease),
      THREE.MathUtils.lerp(7.8, 4.65, ease),
      THREE.MathUtils.lerp(baseZ + 4.2, baseZ, ease),
    )
    const desiredLook = new THREE.Vector3(0, 3.65, -1.8)
    this.camPos.lerp(desiredPos, Math.min(1, dt * 6 + 0.12))
    this.camLook.lerp(desiredLook, Math.min(1, dt * 6 + 0.12))
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number, t: number) {
    const n = this.ctx.players.length
    const baseZ = 13.6 + Math.max(0, n - 4) * 0.55
    const desiredPos = new THREE.Vector3(
      Math.sin(t * 0.45) * 0.45,
      4.65 + Math.cos(t * 0.6) * 0.12,
      baseZ,
    )
    const desiredLook = new THREE.Vector3(0, 3.65, -1.8)
    const k = Math.min(1, dt * 6)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  /** 繪製 1280×720 中央巨型 3D LED 大螢幕（高對比 Stroop 顏色陷阱題目） */
  private renderScreen() {
    const g = this.stage.screenCtx
    if (!g) return
    const W = 1280
    const H = 720
    const q = this.logic.question
    const reverse = !!q?.reverse && this.phase === 'ask'

    // 1. 霓虹漸層背景
    const bg = g.createLinearGradient(0, 0, 0, H)
    if (reverse) {
      bg.addColorStop(0, '#5a0c18')
      bg.addColorStop(1, '#24050c')
    } else {
      bg.addColorStop(0, '#130d38')
      bg.addColorStop(1, '#1f1659')
    }
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)

    // 裝飾性細網格與外框發光
    g.save()
    g.strokeStyle = reverse ? 'rgba(255, 140, 26, 0.18)' : 'rgba(56, 189, 248, 0.12)'
    g.lineWidth = 2
    for (let x = 64; x < W; x += 64) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x, H)
      g.stroke()
    }
    for (let y = 64; y < H; y += 64) {
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(W, y)
      g.stroke()
    }
    g.restore()

    // 反轉題四周警示斜紋條
    if (reverse) {
      g.save()
      g.fillStyle = 'rgba(255, 193, 7, 0.85)'
      const offset = (this.now * 90) % 48
      for (let x = -48; x < W + 48; x += 48) {
        g.beginPath()
        g.moveTo(x + offset, 0)
        g.lineTo(x + 22 + offset, 0)
        g.lineTo(x + 6 + offset, 18)
        g.lineTo(x - 16 + offset, 18)
        g.closePath()
        g.fill()
      }
      g.restore()
    }

    if (this.phase === 'transition') {
      draw.roundRect(g, 140, 120, 1000, 480, 44, '#251442', '#fbbf24', 6)
      draw.text(g, '第 2 階段', W / 2, 250, 100, '#fde047', 'center', 900)
      draw.text(g, '改選「文字本身的意思」', W / 2, 385, 64, '#ffffff', 'center', 900)
      draw.text(g, '忽略字體的顏色！', W / 2, 480, 44, '#fbbf24', 'center', 800)
      this.stage.screenTex.needsUpdate = true
      return
    }

    if (!q) {
      // 賽前預覽畫面
      draw.roundRect(g, 190, 120, 900, 480, 44, 'rgba(15, 23, 42, 0.85)', '#38bdf8', 6)
      draw.text(g, '🎨 顏色陷阱', W / 2, 270, 108, '#fde047', 'center', 900)
      draw.text(g, '第 1 階段：選字體的顏色', W / 2, 410, 44, '#ffffff', 'center', 800)
      draw.text(g, '第 2 階段：選文字本身的意思', W / 2, 490, 38, '#fb923c', 'center', 800)
      this.stage.screenTex.needsUpdate = true
      return
    }

    // 2. 上方規則橫幅
    if (q.reverse) {
      const wob = this.phase === 'ask' ? Math.sin(this.now * 18) * 0.02 : 0
      g.save()
      g.translate(W / 2, 92)
      g.rotate(wob)
      draw.roundRect(g, -540, -48, 1080, 96, 48, '#f97316', '#fffbeb', 6)
      draw.text(g, '第 2 階段：選文字的意思', 0, 2, 54, '#ffffff', 'center', 900)
      g.restore()
    } else {
      draw.roundRect(g, 180, 44, 920, 96, 48, 'rgba(255, 255, 255, 0.95)', '#38bdf8', 5)
      draw.text(g, '第 1 階段：選字體的顏色', W / 2, 94, 56, '#1e1650', 'center', 900)
    }

    // 3. 中央超大高對比 Stroop 字卡
    const cardBorder = q.reverse ? '#fbbf24' : '#38bdf8'
    draw.roundRect(g, 290, 168, 700, 384, 42, '#08051a', cardBorder, 8)
    g.save()
    g.shadowColor = COLOR_HEX[q.ink]
    g.shadowBlur = 24
    draw.text(g, COLOR_NAME[q.word], W / 2, 366, 300, COLOR_HEX[q.ink], 'center', 900)
    g.restore()

    // 4. 下方倒數進度條 / 揭曉答案
    if (this.phase === 'ask') {
      const left = Math.max(0, this.answerMs / 1000 - (this.now - this.phaseAt))
      const ratio = left / (this.answerMs / 1000)
      draw.roundRect(g, 240, 584, 800, 32, 16, 'rgba(255, 255, 255, 0.16)')
      draw.roundRect(
        g,
        240,
        584,
        Math.max(32, 800 * ratio),
        32,
        16,
        left < 1 ? '#ef4444' : '#22c55e',
      )
      draw.text(
        g,
        `剩 ${Math.ceil(left)} 秒・已作答 ${this.logic.answers.size} / ${this.ctx.players.length} 人`,
        W / 2,
        662,
        36,
        '#e2e8f0',
        'center',
        800,
      )
    } else {
      const ansHex = COLOR_HEX[q.answer]
      draw.roundRect(g, 330, 582, 620, 94, 47, ansHex, '#ffffff', 6)
      draw.text(
        g,
        `✅ 答案：${COLOR_NAME[q.answer]}`,
        W / 2,
        631,
        54,
        q.answer === 'yellow' ? '#2b1f00' : '#ffffff',
        'center',
        900,
      )
    }

    this.stage.screenTex.needsUpdate = true
  }

  private currentRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const details: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const pts = scores[p.id] ?? 0
      const a = this.logic.answers.get(p.id)
      if (this.phase === 'ask' || this.phase === 'reveal') {
        const tag = !a ? '' : a.correct ? ` +${a.points}` : ` ${a.points}`
        details[p.id] = `${pts}分${tag}`
      } else {
        details[p.id] = `${pts} 分`
      }
    })
    return three.rankByScores(this.ctx.players, scores, details)
  }

  /** 透明 2D HUD（頂部倒數條、題號膠囊、底部即時排名或賽後頒獎台資訊） */
  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()
    if (this.phase === 'podium' || this.phase === 'done') {
      three.drawPodiumHud(g, '顏色陷阱頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 頂部總倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 左上角題號膠囊
    const num = Math.min(QUESTIONS, Math.max(0, this.logic.index) + 1)
    const isRev = this.phase === 'transition' || !!this.logic.question?.reverse
    draw.roundRect(
      g,
      36,
      24,
      360,
      54,
      27,
      isRev ? 'rgba(234, 88, 12, 0.92)' : 'rgba(15, 23, 42, 0.82)',
      isRev ? '#fde047' : '#38bdf8',
      3.5,
    )
    draw.text(
      g,
      this.phase === 'transition' ? '第 2 階段・準備' : `${isRev ? '第 2 階段' : '第 1 階段'}・${num}/${QUESTIONS} 題`,
      216,
      52,
      26,
      '#ffffff',
      'center',
      900,
    )

    // 底部即時排名條（2～8 人緊湊排版）
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() {
    if (this.phase === 'ask') this.pausedAtMs = this.ctx.now()
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.pausedAtMs !== null) {
      this.askAtMs += this.ctx.now() - this.pausedAtMs
      this.pausedAtMs = null
    }
    if (this.started && this.phase !== 'podium' && this.phase !== 'done') {
      this.ctx.audio.resumeBgm()
    }
  }

  onPlayerDisconnected() {
    // 離散作答，沒有連續狀態；斷線的人沒答就是 0 分，作答時間到照樣下一題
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
  gameId: '047-stroop-color',
  thumbnail: '🎨',
  instructions: [
    '大螢幕的字會用「別的顏色」寫，例如用藍色寫「紅」',
    '第 1 階段（前 6 題）選字體顏色，第 2 階段（後 6 題）選文字意思',
    `手機按鈕看文字、不看底色；每題由房主設定 3～5 秒，答對 100～40 分，答錯扣 ${-WRONG_PENALTY} 分`,
  ],
  controller: { type: 'multi-button', buttons: [], columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new StroopColor(ctx),
})
