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
  ConstellationLogic,
  FIELD_ASPECT,
  FINISH_POINTS,
  QUESTION_TIME,
  QUESTIONS,
  REVEAL_TIME,
  type Puzzle,
} from './logic'
import { buildObservatoryScene, starToWorld, type ObservatorySceneRefs } from './scene3d'

interface Cursor {
  x: number
  y: number
  down: boolean
  at: number
}

interface ActionState {
  anim: 'swing' | 'jump' | 'hit'
  until: number
}

const PODIUM_SEC = 5.5

class Constellation implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.podiumStartAt !== null) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(id: string): PhoneVisual | null {
    const L=this.logic;if(L.phase!=='playing')return null
const pz=L.puzzle,linked=pz.order.slice(0,L.progress.get(id)??0)
return {kind:'stars',aspect:FIELD_ASPECT,title:pz.shape.name,points:pz.stars.map((p,i)=>({x:p.x,y:p.y,lit:linked.includes(i)})),linked,round:L.round,target:pz.shape.points.map(([x,y])=>({x,y}))}
  }
  private logic!: ConstellationLogic
  private engine!: three.PartyThreeEngine
  private world!: ObservatorySceneRefs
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
  private renderedRound = -1

  private cursors = new Map<string, Cursor>()
  private flash = new Map<string, { at: number; ok: boolean; star: number }>()
  private actions = new Map<string, ActionState>()
  private status = new Map<string, string>()
  private lastSent = new Map<string, number>()
  private rimFlashAt = -9
  private rimFlashOk = true

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmpA = new THREE.Vector3()
  private tmpB = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ConstellationLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
      undefined,
      this.ctx.options?.questionCount ?? QUESTIONS,
    )

    // 1. 建立深藍星空 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x050824,
      skyBottom: 0x1a2666,
      fogColor: 0x0b1236,
      fogNear: 50,
      fogFar: 175,
      fov: 44,
    })
    // 調整為柔和月光照明
    this.engine.sun.color.setHex(0xc7d2fe)
    this.engine.sun.intensity = 1.05
    this.engine.sun.position.set(18, 32, 20)

    // 2. 建立天文台與星座祭壇 3D 場景
    this.world = buildObservatoryScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.world.root)
    this.syncRoundPuzzle()

    // 3. 3D 粒子系統（星塵火花與彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 共用 3D 頒獎台（置於偏遠區域）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 建立 1～8 隻 3D 動物選手圍繞星座祭壇觀星
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const slot = this.world.playerSlots.get(p.id)
      if (slot) {
        ch.root.position.copy(slot.pos)
        ch.setFacing(slot.facing)
      }
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 賽前預覽初始鏡頭
    this.camPos.set(9.5, 17.5, 20.5)
    this.camLook.set(-1.5, 1.8, 0)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 倒數階段啟動預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.world.updateAmbient(dt, this.preTime, false)
      this.syncStarsAndBeams(this.preTime)
      this.updateIntroCamera(dt)
      this.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private syncRoundPuzzle() {
    if (this.renderedRound === this.logic.round) return
    this.renderedRound = this.logic.round
    this.world.syncPuzzle(this.logic.puzzle)
  }

  private roundPrompt() {
    const L = this.logic
    const pz = L.puzzle
    return `第 ${L.round + 1} / ${this.logic.questionCount} 題：找出「${pz.shape.name}」，依 1→${pz.order.length} 的順序點星星（觸控板 = 大螢幕上你的星空）`
  }

  start() {
    this.started = true
    this.logic.phaseStart = this.now
    this.ctx.audio.go()
    this.ctx.audio.startBgm(128)
    this.announce()
  }

  private announce(targets?: string[]) {
    const n = this.logic.puzzle.order.length
    this.ctx.sendToPlayers({ prompt: this.roundPrompt(), locked: false, score: `已連 0 / ${n} 顆` }, targets)
    if (!targets) this.ctx.audio.whoosh()
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null) return
    const id = input.playerId
    const d = input.inputData ?? {}
    const x = Number(d.x)
    const y = Number(d.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    if (input.inputType === 'drag') {
      this.cursors.set(id, { x, y, down: Number(d.down) === 1, at: this.now })
      return
    }
    if (input.inputType !== 'tap') return
    this.cursors.set(id, { x, y, down: true, at: this.now })
    const L = this.logic
    const n = L.puzzle.order.length
    // Time of the actual tap on the phone (network delay removed).
    const res = L.tap(id, x, y, Math.max(0, this.ctx.gameTime() - Math.min(0.5, Math.max(0, (this.ctx.now() - this.ctx.inputTime(input)) / 1000))))
    const player = this.ctx.player(id)
    const colorHex = player ? new THREE.Color(player.hex).getHex() : 0xfacc15
    const ch = this.chars.get(id)

    switch (res.kind) {
      case 'empty':
        this.status.set(id, `沒點到星星，點準一點（已連 ${L.progress.get(id)} / ${n}）`)
        break
      case 'next': {
        this.flash.set(id, { at: this.now, ok: true, star: res.star })
        const prog = L.progress.get(id)!
        this.ctx.audio.beep(520 + prog * 90, 0.08, 'sine', 0.18)
        this.status.set(id, `✨ 已連 ${prog} / ${n} 顆`)
        this.actions.set(id, { anim: prog % 2 === 0 ? 'jump' : 'swing', until: this.now + 0.45 })
        const star = L.puzzle.stars[res.star]
        if (star) {
          starToWorld(star.x, star.y, 0.2, this.tmpA)
          this.particles.spawnSparks(this.tmpA.x, this.tmpA.y, this.tmpA.z, colorHex, 10)
        }
        break
      }
      case 'wrong': {
        this.flash.set(id, { at: this.now, ok: false, star: res.star })
        this.ctx.audio.fail()
        this.status.set(id, `❌ 不是這顆，再找找（已連 ${L.progress.get(id)} / ${n}）`)
        this.actions.set(id, { anim: 'hit', until: this.now + 0.55 })
        this.rimFlashAt = this.now
        this.rimFlashOk = false
        const star = L.puzzle.stars[res.star]
        if (star) {
          starToWorld(star.x, star.y, 0.2, this.tmpA)
          this.particles.spawnSparks(this.tmpA.x, this.tmpA.y, this.tmpA.z, 0xff3b5c, 8)
        }
        break
      }
      case 'done': {
        this.ctx.audio.success()
        this.ctx.audio.score()
        this.status.delete(id)
        this.actions.delete(id)
        this.rimFlashAt = this.now
        this.rimFlashOk = true
        this.ctx.sendToPlayers(
          { prompt: `🌟 連成了！第 ${res.rank} 名 +${res.points}，等其他人…`, locked: true, score: `共 ${L.totals.get(id)} 分` },
          [id],
        )
        this.lastSent.set(id, this.now)
        // 星盤與角色雙重星光＋彩紙慶祝
        const lastStar = L.puzzle.stars[L.puzzle.order[L.puzzle.order.length - 1]]
        if (lastStar) {
          starToWorld(lastStar.x, lastStar.y, 0.35, this.tmpA)
          this.particles.spawnSparks(this.tmpA.x, this.tmpA.y, this.tmpA.z, 0xfde047, 18)
          this.particles.spawnConfetti(this.tmpA.x, this.tmpA.y + 0.6, this.tmpA.z, 28)
        }
        if (ch) {
          this.particles.spawnConfetti(ch.root.position.x, ch.root.position.y + 2.4, ch.root.position.z, 26)
        }
        break
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      // 3D 頒獎台演出階段
      const elapsed = now - this.podiumStartAt
      this.world.updateAmbient(safeDt, now, true)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
      this.engine.render()
      this.renderHud()
      return
    }

    // 驗收機器人用：每人下一顆要點的星星（只在主畫面，不會送到手機）
    this.engine.canvas.dataset.previewStars = JSON.stringify(this.logic.ids.map((id) => {
      const { stars, order } = this.logic.puzzle
      return this.logic.phase === 'playing' && !this.logic.hasFinished(id) ? stars[order[this.logic.progress.get(id)!]] ?? null : null
    }))
    if (this.started) {
      const ev = this.logic.advance(now)
      if (ev === 'reveal') {
        this.status.clear()
        this.ctx.audio.tick()
        this.ctx.sendToPlayers({ prompt: `答案揭曉：${this.logic.puzzle.shape.emoji} ${this.logic.puzzle.shape.name}`, locked: true })
        // 答案揭曉時在星盤中央灑落金色星塵
        this.particles.spawnSparks(0, 2.5, 0, 0xfde047, 16)
      } else if (ev === 'next') {
        this.flash.clear()
        this.status.clear()
        this.actions.clear()
        this.syncRoundPuzzle()
        this.announce()
      } else if (ev === 'over') {
        this.enterPodium(now)
        this.engine.render()
        this.renderHud()
        return
      }

      this.status.forEach((text, id) => {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
        this.status.delete(id)
        this.lastSent.set(id, now)
        this.ctx.sendToPlayers({ score: text }, [id])
      })

      this.syncRoundPuzzle()
      this.syncStarsAndBeams(now)
      this.updateCharacters(safeDt, now)
      this.world.updateAmbient(safeDt, now, this.logic.phase === 'reveal')
      this.updatePlayCamera(safeDt, now)
      this.particles.update(safeDt)
    } else {
      this.syncStarsAndBeams(0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
    this.syncPhoneVisual()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })
    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.podium.placeCharacters(ranks, this.chars, this.particles)
  }

  private syncStarsAndBeams(t: number) {
    const L = this.logic
    const pz = L.puzzle
    const reveal = L.phase !== 'playing'
    const targetSet = new Set(pz.order)

    // 收集所有玩家目前連到哪些星星
    const linkedStarColor = new Map<number, number>()
    this.ctx.players.forEach((p) => {
      const done = L.hasFinished(p.id)
      const prog = done ? pz.order.length : (L.progress.get(p.id) ?? 0)
      const hexNum = new THREE.Color(p.hex).getHex()
      for (let k = 0; k < prog; k++) {
        linkedStarColor.set(pz.order[k], hexNum)
      }
    })

    // 1. 更新 16 顆 3D 發光星辰狀態
    for (let i = 0; i < this.world.starNodes.length; i++) {
      const node = this.world.starNodes[i]
      if (!node.group.visible) continue

      const isTarget = targetSet.has(i)
      const linkedHex = linkedStarColor.get(i)

      // 檢查是否剛被某位玩家點錯或點對
      let flashState: 'ok' | 'wrong' | null = null
      this.flash.forEach((fl) => {
        if (t - fl.at < 0.45 && fl.star === i) {
          flashState = fl.ok ? 'ok' : 'wrong'
        }
      })

      const pulse = 1 + 0.12 * Math.sin(t * 3.4 + node.phase)
      node.coreMesh.rotation.y = t * 1.1 + node.phase
      node.coreMesh.rotation.x = Math.sin(t * 0.9 + node.phase) * 0.25

      if (flashState === 'wrong') {
        node.coreMat.color.setHex(0xff6b81)
        node.coreMat.emissive.setHex(0xff3b5c)
        node.coreMat.emissiveIntensity = 1.6
        node.ringMat.color.setHex(0xff3b5c)
        node.ringMat.opacity = 0.9
        node.coreMesh.scale.setScalar(1.35)
        node.glowSprite.scale.setScalar(2.1)
      } else if (reveal && isTarget) {
        const idxInOrder = pz.order.indexOf(i)
        const wave = 1.25 + 0.22 * Math.sin(t * 7 - idxInOrder * 0.6)
        node.coreMat.color.setHex(idxInOrder === 0 ? 0x86efac : 0xfffbeb)
        node.coreMat.emissive.setHex(idxInOrder === 0 ? 0x4ade80 : 0xfacc15)
        node.coreMat.emissiveIntensity = 1.55
        node.ringMat.color.setHex(idxInOrder === 0 ? 0x4ade80 : 0xfde047)
        node.ringMat.opacity = 0.95
        node.coreMesh.scale.setScalar(wave)
        node.glowSprite.scale.setScalar(2.35)
      } else if (linkedHex !== undefined) {
        node.coreMat.color.setHex(0xfffbeb)
        node.coreMat.emissive.setHex(flashState === 'ok' ? 0x4ade80 : 0xfacc15)
        node.coreMat.emissiveIntensity = flashState === 'ok' ? 1.65 : 1.35
        node.ringMat.color.setHex(linkedHex)
        node.ringMat.opacity = 0.9
        node.coreMesh.scale.setScalar(flashState === 'ok' ? 1.45 : 1.22 * pulse)
        node.glowSprite.scale.setScalar(2.0)
      } else {
        node.coreMat.color.setHex(0xf8fafc)
        node.coreMat.emissive.setHex(0xfef08a)
        node.coreMat.emissiveIntensity = 0.65 + 0.2 * Math.sin(t * 2.8 + node.phase)
        node.ringMat.color.setHex(0x93c5fd)
        node.ringMat.opacity = 0.36
        node.coreMesh.scale.setScalar(0.95 * pulse)
        node.glowSprite.scale.setScalar(1.3)
      }
    }

    // 2. 更新答案揭曉的金色立體星座光束
    for (let k = 0; k < this.world.revealBeams.length; k++) {
      const beam = this.world.revealBeams[k]
      if (reveal && k + 1 < pz.order.length) {
        const sA = pz.stars[pz.order[k]]
        const sB = pz.stars[pz.order[k + 1]]
        starToWorld(sA.x, sA.y, 0.22, this.tmpA)
        starToWorld(sB.x, sB.y, 0.22, this.tmpB)
        this.world.updateBeamSegment(beam, this.tmpA, this.tmpB)
      } else {
        beam.visible = false
      }
    }

    // 3. 更新每位玩家的 3D 發光星座光束與 3D 星光游標
    this.ctx.players.forEach((p, idx) => {
      const beamSet = this.world.playerBeams.get(p.id)
      if (!beamSet) return
      const done = L.hasFinished(p.id)
      const prog = done ? pz.order.length : (L.progress.get(p.id) ?? 0)
      const yOff = 0.1 + idx * 0.018

      for (let k = 0; k < beamSet.segments.length; k++) {
        const seg = beamSet.segments[k]
        if (k + 1 < prog && k + 1 < pz.order.length) {
          const sA = pz.stars[pz.order[k]]
          const sB = pz.stars[pz.order[k + 1]]
          starToWorld(sA.x, sA.y, yOff, this.tmpA)
          starToWorld(sB.x, sB.y, yOff, this.tmpB)
          this.world.updateBeamSegment(seg, this.tmpA, this.tmpB)
        } else {
          seg.visible = false
        }
      }

      // 3D 星光游標
      const cur = this.cursors.get(p.id)
      const activeCursor = cur && !reveal && !done && (cur.down || t - cur.at < 0.8)
      if (activeCursor && cur) {
        const alpha = cur.down ? 1 : Math.max(0, 1 - (t - cur.at) / 0.8)
        starToWorld(cur.x, cur.y, 0.08, this.tmpA)
        beamSet.cursorGroup.position.copy(this.tmpA)
        beamSet.cursorGroup.visible = true
        beamSet.cursorRing.rotation.z = t * 2.2
        beamSet.cursorMat.opacity = alpha * 0.95
        beamSet.cursorBeamMat.opacity = alpha * 0.28
      } else {
        beamSet.cursorGroup.visible = false
      }
    })

    // 4. 星盤邊框閃光回饋（完成閃金、點錯閃紅）
    const rimAge = t - this.rimFlashAt
    if (rimAge >= 0 && rimAge < 0.5) {
      const k = 1 - rimAge / 0.5
      if (this.rimFlashOk) {
        this.world.boardRimMat.emissive.setHex(0xfde047)
        this.world.boardRimMat.emissiveIntensity = 0.4 + k * 1.1
      } else {
        this.world.boardRimMat.emissive.setHex(0xff3b5c)
        this.world.boardRimMat.emissiveIntensity = 0.4 + k * 1.2
      }
    } else {
      this.world.boardRimMat.emissive.setHex(0xfacc15)
      this.world.boardRimMat.emissiveIntensity = reveal ? 0.85 : 0.38
    }
  }

  private updateCharacters(dt: number, now: number) {
    const L = this.logic
    const reveal = L.phase !== 'playing'
    this.ctx.players.forEach((p) => {
      const ch = this.chars.get(p.id)
      const slot = this.world.playerSlots.get(p.id)
      if (!ch) return

      const done = L.hasFinished(p.id)
      const act = this.actions.get(p.id)
      if (done) {
        ch.setAnimation('victory', 1.1)
        if (slot) {
          slot.haloMat.emissiveIntensity = 1.2
          slot.discMat.opacity = 0.36
        }
      } else if (reveal) {
        ch.setAnimation('lose', 1.0)
        if (slot) {
          slot.haloMat.emissiveIntensity = 0.35
          slot.discMat.opacity = 0.12
        }
      } else if (act && now < act.until) {
        ch.setAnimation(act.anim, 1.25)
        if (slot) {
          slot.haloMat.emissiveIntensity = act.anim === 'hit' ? 0.25 : 1.0
          slot.discMat.opacity = 0.28
        }
      } else {
        ch.setAnimation('idle', 1.0)
        if (slot) {
          slot.haloMat.emissiveIntensity = 0.55
          slot.discMat.opacity = 0.18
        }
      }
      ch.update(dt)
    })
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const startPos = new THREE.Vector3(9.5, 17.5, 20.5)
    const readyPos = new THREE.Vector3(-2.4, 15.8, 13.8)
    const startLook = new THREE.Vector3(-1.5, 1.8, 0)
    const readyLook = new THREE.Vector3(-2.4, 1.2, 0.35)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, now: number) {
    // 保持極致穩定的俯瞰星盤視角（避免晃動影響觸控板對位），僅微幅呼吸感
    const swayX = Math.sin(now * 0.45) * 0.14
    const desiredPos = new THREE.Vector3(-2.4 + swayX, 15.8, 13.8)
    const desiredLook = new THREE.Vector3(-2.4, 1.2, 0.35)
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  /** 在左側半透明星圖卡中繪製清晰目標星座輪廓（綠色 1 號起點→N 號） */
  private drawTarget(g: CanvasRenderingContext2D, pz: Puzzle, x: number, y: number, w: number, h: number) {
    const pts = pz.shape.points
    const pad = 42
    const s = Math.min(w - pad * 2, h - pad * 2)
    const ox = x + (w - s) / 2
    const oy = y + (h - s) / 2
    const at = (i: number) => [ox + pts[i][0] * s, oy + pts[i][1] * s] as const

    g.save()
    g.setLineDash([10, 9])
    g.strokeStyle = 'rgba(255, 232, 140, 0.9)'
    g.lineWidth = 4.5
    g.beginPath()
    pts.forEach((_, i) => (i ? g.lineTo(...at(i)) : g.moveTo(...at(i))))
    g.stroke()
    g.restore()

    pts.forEach((_, i) => {
      const [px, py] = at(i)
      g.beginPath()
      g.arc(px, py, i === 0 ? 15 : 11, 0, Math.PI * 2)
      g.fillStyle = i === 0 ? '#4ade80' : '#fff6c8'
      g.fill()
      draw.text(g, `${i + 1}`, px + 22, py - 18, 25, i === 0 ? '#86efac' : '#ffe27a')
    })
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const L = this.logic
    const ranks = three.rankByScores(this.ctx.players, L.scores(), L.details())

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '星空觀測大賽頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部總倒數條與題號／本題計時
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)
    const pz = L.puzzle
    draw.roundRect(g, 28, 22, 260, 52, 26, 'rgba(15, 23, 42, 0.78)', 'rgba(250, 204, 21, 0.65)', 2.5)
    draw.text(g, `第 ${Math.min(L.round + 1, this.logic.questionCount)} / ${this.logic.questionCount} 題`, 158, 49, 28, '#fde047')

    const left =
      L.phase === 'playing'
        ? QUESTION_TIME - (this.now - L.phaseStart)
        : REVEAL_TIME - (this.now - L.phaseStart)
    const timerText = L.phase === 'playing' ? `本題剩 ${Math.max(0, Math.ceil(realSeconds(left, this.ctx.timeScale)))} 秒` : '✨ 答案揭曉！'
    const right = draw.safeRight(22, 74)
    draw.roundRect(g, right - 270, 22, 270, 52, 26, 'rgba(15, 23, 42, 0.78)', L.phase === 'playing' ? 'rgba(147, 197, 253, 0.65)' : '#facc15', 2.5)
    draw.text(g, timerText, right - 135, 49, 27, L.phase === 'playing' ? '#ffffff' : '#fde047')

    // 2. 左側半透明星圖面板（目標星座形狀 + 每位玩家即時連線進度，不遮擋中右側 3D 星盤）
    const lx = 28
    const ly = 92
    const lw = 436
    const lh = height - 196
    draw.roundRect(g, lx, ly, lw, lh, 24, 'rgba(10, 16, 46, 0.8)', 'rgba(147, 197, 253, 0.45)', 3)
    draw.text(g, '目標星座', lx + lw / 2, ly + 32, 22, '#93c5fd')
    draw.text(g, `${pz.shape.emoji} ${pz.shape.name}`, lx + lw / 2, ly + 76, 42, '#ffffff')

    // 目標星圖輪廓區
    const chartH = 340
    draw.roundRect(g, lx + 22, ly + 110, lw - 44, chartH, 18, 'rgba(15, 23, 62, 0.72)', 'rgba(250, 204, 21, 0.35)', 2)
    this.drawTarget(g, pz, lx + 22, ly + 110, lw - 44, chartH)

    draw.text(g, '從綠色 1 號依序點星星', lx + lw / 2, ly + 474, 21, '#cfe3ff')

    // 本題玩家即時連線進度條（1～8 人緊湊列表）
    const listTop = ly + 500
    const listAvail = ly + lh - listTop - 16
    const totalStars = pz.order.length
    const n = Math.max(1, this.ctx.players.length)
    const rowH = Math.min(44, Math.floor(listAvail / n))
    const fin = L.finishes[L.round] ?? []

    this.ctx.players.forEach((p, idx) => {
      const ry = listTop + idx * rowH
      const done = L.hasFinished(p.id)
      const prog = done ? totalStars : (L.progress.get(p.id) ?? 0)
      const rankIdx = fin.indexOf(p.id)

      draw.roundRect(g, lx + 18, ry + 2, lw - 36, rowH - 6, 12, 'rgba(255, 255, 255, 0.07)', p.hex, 2)
      // 進度小條與右側結果保持淨空，名字依剩餘寬度縮字省略
      const barX = lx + 178
      const barW = Math.min(120, Math.max(88, lw - 332))
      const nameMaxW = Math.max(48, barX - (lx + 32) - 10)
      draw.text(g, p.name, lx + 32, ry + rowH / 2 - 1, Math.min(20, rowH * 0.52), '#ffffff', 'left', 800, nameMaxW)

      const barH = Math.max(10, Math.min(14, rowH * 0.34))
      const barY = ry + (rowH - barH) / 2 - 1
      draw.roundRect(g, barX, barY, barW, barH, barH / 2, 'rgba(255,255,255,0.14)')
      if (prog > 0) {
        draw.roundRect(g, barX, barY, Math.max(barH, (barW * prog) / totalStars), barH, barH / 2, done ? '#4ade80' : p.hex)
      }

      const statText = done
        ? `🌟#${rankIdx + 1} +${FINISH_POINTS[rankIdx] ?? 1}`
        : `${prog}/${totalStars} 顆`
      draw.text(g, statText, lx + lw - 28, ry + rowH / 2 - 1, Math.min(19, rowH * 0.48), done ? '#fde047' : '#cbd5e1', 'right')
    })

    // 3. 底部總分即時排名膠囊條（2～8 人緊湊防重疊）：膠囊只放得下短分數，「連成幾個星座」留給頒獎台
    three.drawHudRankBar(g, this.ctx.players, three.rankByScores(this.ctx.players, L.scores()), width, height)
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
    this.logic.connected.delete(playerId)
    this.cursors.delete(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.connected.add(playerId)
    const L = this.logic
    if (L.phase === 'playing' && !L.hasFinished(playerId)) {
      this.ctx.sendToPlayers(
        { prompt: this.roundPrompt(), locked: false, score: `已連 ${L.progress.get(playerId)} / ${L.puzzle.order.length} 顆` },
        [playerId],
      )
    } else {
      this.ctx.sendToPlayers({ prompt: '等下一題…', locked: true }, [playerId])
    }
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
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '057-constellation',
  thumbnail: '✨',
  instructions: [
    '手機的觸控板就是大螢幕上中央的 3D 星座星盤，手指放上去可以看到自己的星光游標',
    '找出左邊的目標星座，從綠色 1 號開始依序點星星；點對連出立體星光束，點錯不用重來，再找下一顆就好',
    `共 ${QUESTIONS}（預設） 題，越早連完分數越高（${FINISH_POINTS.slice(0, 3).join('／')}…）`,
  ],
  controller: { type: 'touchpad', mode: 'free' },
  scoring: { unit: '分' },
  create: (ctx) => new Constellation(ctx),
})
