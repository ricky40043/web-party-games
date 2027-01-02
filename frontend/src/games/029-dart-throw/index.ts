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
import { aimAt, DartThrowLogic, STEADY_MS } from './logic'
import { DartHallScene } from './scene3d'

const PODIUM_SEC = 5.5

interface PopText {
  worldPos: THREE.Vector3
  text: string
  color: string
  age: number
  maxAge: number
  big: boolean
}

interface CharReaction {
  anim: three.CharacterAnim
  speed: number
  until: number
  followAnim?: three.CharacterAnim
  followUntil?: number
}

class DartThrow implements MiniGame {
  private logic!: DartThrowLogic
  private engine!: three.PartyThreeEngine
  private hall!: DartHallScene
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private podiumRanks: three.RankItem[] = []

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private reactions = new Map<string, CharReaction>()
  private pops: PopText[] = []
  private shakyWarn = new Map<string, THREE.Vector3>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new DartThrowLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      this.ctx.options?.darts,
    )

    // 1. 建立 Three.js 3D 派對引擎（溫馨派對飛鏢館暖夜配色）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x3b2667,
      skyBottom: 0x7c4a6b,
      fogColor: 0x4a2f57,
      fogNear: 55,
      fogFar: 165,
      fov: 44,
    })

    // 2. 建立 3D 派對飛鏢館舞台（含 1～8 面飛鏢靶與動物選手）
    this.hall = new DartHallScene(this.ctx.players, this.ctx.random, this.logic.dartCount)
    this.engine.scene.add(this.hall.root)

    // 3. 建立 3D 粒子系統與 3D 頒獎台（置於遠處 z=80）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 4. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 5. 開場運鏡初始鏡頭
    this.camPos.copy(this.hall.camIntroStartPos)
    this.camLook.copy(this.hall.camIntroStartLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前倒數預覽動畫（運鏡 + 彩燈閃爍 + 動物呼吸）
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt

      const p = Math.min(1, this.preTime / 2.4)
      const ease = 1 - Math.pow(1 - p, 3)
      this.camPos.lerpVectors(this.hall.camIntroStartPos, this.hall.camReadyPos, ease)
      this.camLook.lerpVectors(this.hall.camIntroStartLook, this.hall.camReadyLook, ease)
      this.engine.camera.position.copy(this.camPos)
      this.engine.camera.lookAt(this.camLook)

      this.hall.update(dt, this.preTime)
      this.hall.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(138)
    this.ctx.sendToPlayers({ prompt: '按住瞄準，放開射出！', locked: false, score: `第 1/${this.logic.dartCount} 鏢 · 0 分` })
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null) return
    const id = input.playerId
    const at = this.ctx.inputTime(input)

    if (input.inputType === 'press') {
      if (this.logic.press(id, at, this.now)) {
        this.ctx.audio.tick()
      }
      return
    }
    if (input.inputType !== 'release') return

    const dart = this.logic.release(id, at, this.now)
    if (!dart) return

    // 放開瞬間：飛鏢破空聲 + 揮手投擲動畫 + 隱藏準心
    this.ctx.audio.whoosh()
    this.hall.setAim(id, false)
    this.shakyWarn.delete(id)
    this.reactions.set(id, { anim: 'swing', speed: 1.5, until: this.now + 0.25 })

    const t = this.logic.throwers.get(id)!
    const total = this.logic.total(id)
    const left = this.logic.dartCount - t.darts.length
    const pHex = this.ctx.player(id)?.hex ?? '#ffffff'

    // 立即更新手機端狀態
    if (t.darts.length >= this.logic.dartCount) {
      this.ctx.sendToPlayers({ prompt: `🎯 投完了！總分 ${total}`, locked: true, score: `${total} 分` }, [id])
    } else {
      this.ctx.sendToPlayers(
        { prompt: dart.points ? `+${dart.points} 分！` : '脫靶了…', score: `第 ${t.darts.length + 1}/${this.logic.dartCount} 鏢 · ${total} 分` },
        [id],
      )
    }

    // 發射 3D 飛鏢，抵達靶面時觸發插靶/彈落音效、粒子與動物慶祝/懊惱反應
    this.hall.launchDart(id, dart, (impactPos) => {
      if (this.destroyed) return
      const st = this.hall.stations.get(id)
      st?.updateSign(total, left)

      if (dart.points >= 50) {
        this.ctx.audio.score()
        this.ctx.audio.success()
        this.particles.spawnSparks(impactPos.x, impactPos.y, impactPos.z + 0.2, 0xfacc15, 18)
        this.particles.spawnConfetti(impactPos.x, impactPos.y + 0.3, impactPos.z + 0.4, 34)
        this.reactions.set(id, { anim: 'victory', speed: 1.25, until: this.now + 1.25 })
        this.pops.push({
          worldPos: impactPos.clone().add(new THREE.Vector3(0, 0.35, 0.3)),
          text: '🎯 +50 紅心！',
          color: '#fde047',
          age: 0,
          maxAge: 1.25,
          big: true,
        })
      } else if (dart.points >= 25) {
        this.ctx.audio.success()
        this.particles.spawnSparks(impactPos.x, impactPos.y, impactPos.z + 0.2, 0x4ade80, 14)
        this.particles.spawnConfetti(impactPos.x, impactPos.y + 0.2, impactPos.z + 0.3, 18)
        this.reactions.set(id, { anim: 'jump', speed: 1.15, until: this.now + 0.9 })
        this.pops.push({
          worldPos: impactPos.clone().add(new THREE.Vector3(0, 0.3, 0.3)),
          text: `✨ +${dart.points}！`,
          color: '#86efac',
          age: 0,
          maxAge: 1.05,
          big: true,
        })
      } else if (dart.points > 0) {
        this.ctx.audio.hit()
        this.particles.spawnSparks(impactPos.x, impactPos.y, impactPos.z + 0.2, new THREE.Color(pHex).getHex(), 8)
        this.pops.push({
          worldPos: impactPos.clone().add(new THREE.Vector3(0, 0.28, 0.3)),
          text: `+${dart.points}`,
          color: '#ffffff',
          age: 0,
          maxAge: 0.9,
          big: false,
        })
      } else {
        this.ctx.audio.fail()
        this.particles.spawnDust(impactPos.x, impactPos.y, impactPos.z + 0.25, 6)
        this.reactions.set(id, {
          anim: 'hit',
          speed: 1.1,
          until: this.now + 0.38,
          followAnim: 'lose',
          followUntil: this.now + 1.05,
        })
        this.pops.push({
          worldPos: impactPos.clone().add(new THREE.Vector3(0, 0.25, 0.3)),
          text: '💨 脫靶！',
          color: '#ff6b6b',
          age: 0,
          maxAge: 0.95,
          big: false,
        })
      }
    })
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    // 判斷是否進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.hall.update(safeDt, now)
      this.hall.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      this.updateGameplay(safeDt, now)
    } else {
      this.hall.update(0, 0)
      this.hall.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private updateGameplay(dt: number, now: number) {
    const serverNow = this.ctx.now()
    const ranks = this.currentRanks()
    const leaderId = ranks[0]?.score > 0 ? ranks[0].id : null

    this.shakyWarn.clear()

    this.ctx.players.forEach((p) => {
      const t = this.logic.throwers.get(p.id)!
      const ch = this.hall.chars.get(p.id)
      const st = this.hall.stations.get(p.id)
      if (!ch || !st) return

      if (t.pressAt !== null) {
        // 按住瞄準中：準心隨 logic.ts 搖晃移動 + 動物專注抬手蓄力
        const held = Math.max(0, serverNow - t.pressAt)
        const a = aimAt(held, this.logic.phaseFor(p.id))
        const shaky = held > STEADY_MS
        const steadyProgress = Math.min(1, held / STEADY_MS)
        this.hall.setAim(p.id, true, a.x, a.y, shaky, steadyProgress)

        ch.setFacing(-Math.PI * 0.62)
        ch.setAnimation('attack', shaky ? 2.2 : 0.45)
        // 手抖時動物身體微微顫動
        ch.root.position.x = st.charPos.x + (shaky ? Math.sin(now * 46) * 0.045 : 0)

        if (shaky) {
          this.shakyWarn.set(p.id, new THREE.Vector3(st.boardCenter.x, st.boardCenter.y - st.boardRadius - 0.32, st.boardCenter.z + 0.25))
        }
      } else {
        this.hall.setAim(p.id, false)
        ch.root.position.x = st.charPos.x

        const react = this.reactions.get(p.id)
        if (react && now < react.until) {
          ch.setFacing(react.anim === 'swing' ? -Math.PI * 0.55 : 0)
          ch.setAnimation(react.anim, react.speed)
        } else if (react && react.followAnim && react.followUntil && now < react.followUntil) {
          ch.setFacing(0)
          ch.setAnimation(react.followAnim, 1)
        } else {
          this.reactions.delete(p.id)
          ch.setFacing(0)
          if (t.darts.length >= this.logic.dartCount && p.id === leaderId) {
            ch.setAnimation('victory', 0.95)
          } else {
            ch.setAnimation('idle', 1)
          }
        }
      }

      ch.update(dt)
    })

    // 浮動得分文字生命週期
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const pop = this.pops[i]
      pop.age += dt
      pop.worldPos.y += dt * 0.55
      if (pop.age >= pop.maxAge) this.pops.splice(i, 1)
    }

    // 溫和微呼吸鏡頭，讓飛鏢館更有現場感但不影響瞄準判讀
    const swayX = Math.sin(now * 0.45) * 0.14
    const swayY = Math.cos(now * 0.35) * 0.06
    const targetCam = new THREE.Vector3(this.hall.camReadyPos.x + swayX, this.hall.camReadyPos.y + swayY, this.hall.camReadyPos.z)
    this.camPos.lerp(targetCam, Math.min(1, dt * 4.5))
    this.camLook.lerp(this.hall.camReadyLook, Math.min(1, dt * 4.5))
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.hall.update(dt, now)
    this.particles.update(dt)
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    // 隱藏所有準心與提示
    this.ctx.players.forEach((p) => this.hall.setAim(p.id, false))
    this.shakyWarn.clear()
    this.pops = []

    // 還原動物尺寸，站上 3D 頒獎台
    this.hall.chars.forEach((ch) => ch.root.scale.setScalar(1))
    this.podiumRanks = this.currentRanks()
    this.podium.placeCharacters(this.podiumRanks, this.hall.chars, this.particles)
  }

  private currentRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const details: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const t = this.logic.throwers.get(p.id)!
      details[p.id] = `${scores[p.id] ?? 0} 分 (${t.darts.length}/${this.logic.dartCount})`
    })
    return three.rankByScores(this.ctx.players, scores, details, false)
  }

  private projectToHud(worldPos: THREE.Vector3, width: number, height: number): { x: number; y: number } | null {
    const v = worldPos.clone().project(this.engine.camera)
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || v.z > 1) return null
    return {
      x: (v.x * 0.5 + 0.5) * width,
      y: (-v.y * 0.5 + 0.5) * height,
    }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '派對飛鏢王頒獎典禮', this.ctx.players, this.podiumRanks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 左上角補充說明膠囊（嚴格位於 y >= 86，不與主持人工具列重疊）
    draw.roundRect(g, 36, 92, 430, 50, 25, 'rgba(15, 23, 42, 0.78)', 'rgba(250, 204, 21, 0.65)', 2.5)
    draw.text(g, `🎯 按住瞄準放開射出 · 每人 ${this.logic.dartCount} 鏢`, 251, 118, 22, '#fef08a')

    // 3. 3D 投影手抖警示與浮動得分字
    this.engine.camera.updateMatrixWorld()
    this.shakyWarn.forEach((pos) => {
      const pt = this.projectToHud(pos, width, height)
      if (!pt) return
      draw.roundRect(g, pt.x - 74, pt.y - 20, 148, 38, 19, 'rgba(185, 28, 28, 0.9)', '#fca5a5', 2)
      draw.text(g, '⚠️ 手抖了！', pt.x, pt.y, 22, '#ffffff')
    })

    for (const pop of this.pops) {
      const pt = this.projectToHud(pop.worldPos, width, height)
      if (!pt) continue
      const alpha = pop.age > pop.maxAge * 0.65 ? Math.max(0, 1 - (pop.age - pop.maxAge * 0.65) / (pop.maxAge * 0.35)) : 1
      g.save()
      g.globalAlpha = alpha
      draw.text(g, pop.text, pt.x, pt.y, pop.big ? 42 : 30, pop.color)
      g.restore()
    }

    // 4. 底部即時排名膠囊條（2～8 人緊湊不重疊）
    const ranks = this.currentRanks()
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
    this.logic.cancel(playerId)
    this.hall?.setAim(playerId, false)
    this.shakyWarn.delete(playerId)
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
  gameId: '029-dart-throw',
  thumbnail: '🎯',
  instructions: ({ darts }) => [
    '按住按鈕，3D 發光準心會在飛鏢靶上晃動；放開瞬間射出立體飛鏢！',
    '按越久越穩，但超過 3 秒手會開始抖並亮紅警示',
    (darts ? `每人 ${darts} 鏢，` : '') + '紅心 50、內環 25，往外 20/15/10/5，脫靶 0 分，總分最高贏！',
  ],
  controller: { type: 'hold-release', label: '按住瞄準' },
  scoring: { unit: '分' },
  create: (ctx) => new DartThrow(ctx),
})
