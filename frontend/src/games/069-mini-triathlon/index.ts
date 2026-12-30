import { tiedRanks } from '@/sdk/ranks'
import { stepToTime } from '@/sdk/physics'
import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type GameContext,
  type GameResult,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { edgePins } from '@/animations/holds'
import { FINISH, STAGE_INFO, SWIM_END, BIKE_END, TriathlonLogic, type FeedbackTag, type TriathlonStage } from './logic'
import { buildTriScene, M, paintText, WATER_Y, type TriSceneRefs } from './scene3d'

const PROMPT_THROTTLE = 0.35
const PODIUM_SEC = 5.5
/** 游泳趴姿時讓身體中心對齊判定距離 */
const SWIM_BODY_SHIFT = 0.85

const FEEDBACK_LABEL: Record<FeedbackTag, { canvas: string; color: string; phone: string }> = {
  first: { canvas: '出發！', color: '#ffffff', phone: '出發！維持穩定節奏！' },
  'swim-good': { canvas: '👍 節奏穩！', color: '#9ef0ff', phone: '👍 節奏剛剛好！繼續保持！' },
  'swim-choke': { canvas: '💦 嗆水！放慢', color: '#ff8787', phone: '💦 太急嗆水了！放慢到 0.35~0.75 秒！' },
  'swim-slow': { canvas: '🌊 再快一點', color: '#ffe066', phone: '🌊 稍微加快節奏（0.35~0.75 秒）！' },
  'bike-boost': { canvas: '🔥 全速衝刺！', color: '#ffd43b', phone: '🔥 踩踏動能全開！繼續連揮！' },
  'bike-cruise': { canvas: '🚴 連揮加速！', color: '#c5f6fa', phone: '🚴 快速連揮累積踩踏動能！' },
  'run-strong': { canvas: '💥 超大步！', color: '#ffe066', phone: '💥 超強大步幅！繼續大力揮！' },
  'run-medium': { canvas: '🏃 不錯！', color: '#b2f2bb', phone: '🏃 再大力一點跨更大步！' },
  'run-weak': { canvas: '💪 再用力！', color: '#ffa8a8', phone: '💪 力道太輕！用力大揮或按久蓄力！' },
}

const MEDALS = ['🥇', '🥈', '🥉']

interface Popup {
  playerId: string
  text: string
  color: string
  at: number
  life: number
}

class MiniTriathlonGame implements MiniGame {
  private logic!: TriathlonLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: TriSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private labels = new Map<string, THREE.Sprite>()
  private hud!: Canvas2D

  private started = false
  private paused = false
  private destroyed = false
  private time = 0
  private preTime = 0
  private preLastMs = 0
  private lastPromptSent = new Map<string, number>()
  private popups: Popup[] = []

  private podiumStartAt: number | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private introCamPos = new THREE.Vector3()
  private raceCamera = new three.SideRaceCamera({ finishX: FINISH * M, safe: { top: 0.6 } })
  private raceCameraReady = false
  private introCamLook = new THREE.Vector3()
  private tmpV = new THREE.Vector3()
  private desiredPos = new THREE.Vector3()
  private desiredLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TriathlonLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.options?.finishBonusRate,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x2563eb,
      skyBottom: 0xbae6fd,
      fogColor: 0xcbeafe,
      fogNear: 80,
      fogFar: 220,
      fov: 44,
    })

    this.scene3d = buildTriScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const rig = this.scene3d.athletes.get(p.id)!
      rig.pose.add(ch.root)
      // 名牌移到不隨趴姿旋轉的外層，保持直立
      const label = ch.root.children.find((c) => (c as THREE.Sprite).isSprite) as THREE.Sprite | undefined
      if (label) {
        rig.holder.add(label)
        this.labels.set(p.id, label)
      }
      ch.setAnimation('idle', 1)
      this.chars.set(p.id, ch)
    })

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    const w = this.scene3d.trackWidth
    this.introCamPos.set(-10, 6 + w * 0.2, w * 0.6 + 8)
    this.introCamLook.set(14, 0, 0)
    this.computeRaceCamera()
    this.syncAthletes(0)
    this.camPos.copy(this.introCamPos)
    this.camLook.copy(this.introCamLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
    this.engine.render()
    this.renderHud()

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
    this.paused = false
    this.ctx.audio.go()
    this.ctx.audio.startBgm(140)
    const swim = STAGE_INFO.swim
    this.ctx.sendToPlayers({
      prompt: `${swim.icon} ${swim.name}：${swim.tip}`,
      score: `${swim.icon} 0 / ${FINISH} m`,
      locked: false,
    })
  }

  pause() {
    this.paused = true
    this.ctx.audio.pauseBgm()
  }

  resume() {
    this.paused = false
    if (this.started && this.podiumStartAt === null) this.ctx.audio.resumeBgm()
  }

  onPlayerDisconnected(playerId: string) {
    // 揮動為一次性離散事件；斷線後角色靠慣性自然減速停下
    this.logic.markDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.markReconnected(playerId)
    const a = this.logic.getAthlete(playerId)
    if (!a) return
    if (a.finishedAt !== null) {
      this.ctx.sendToPlayers(
        {
          prompt: `🏁 第 ${a.finishRank} 名完賽！${a.finishedAt.toFixed(2)} 秒`,
          score: `${this.logic.scoreOf(a)} 分`,
          locked: true,
        },
        [playerId],
      )
    } else {
      const info = STAGE_INFO[a.stage]
      this.ctx.sendToPlayers(
        {
          prompt: `${info.icon} ${info.name}：${info.tip}`,
          score: `${info.icon} ${Math.floor(a.x)} / ${FINISH} m`,
          locked: false,
        },
        [playerId],
      )
    }
  }

  private athleteWorld(id: string, y: number) {
    const a = this.logic.getAthlete(id)
    const rig = this.scene3d.athletes.get(id)
    return new THREE.Vector3((a?.x ?? 0) * M, y, rig?.z ?? 0)
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.paused || this.podiumStartAt !== null) return
    if (input.inputType !== 'swing') return

    const id = input.playerId
    const power = Number(input.inputData?.power ?? 0.5)
    const fallback = Boolean(input.inputData?.fallback)
    const ev = this.logic.swing(id, this.ctx.inputTime(input), power, fallback)
    if (!ev) return

    const a = this.logic.getAthlete(id)!
    const rig = this.scene3d.athletes.get(id)
    const x = a.x * M
    const z = rig?.z ?? 0

    if (ev.stage === 'swim') {
      if (ev.tag === 'swim-choke') {
        this.ctx.audio.beep(210, 0.12, 'sawtooth', 0.2)
        this.particles.spawnSparks(x + 1, WATER_Y + 0.3, z, 0xb5f3ff, 8)
      } else if (ev.tag === 'swim-good') {
        this.ctx.audio.beep(620 + a.swimStreak * 30, 0.07, 'sine', 0.24)
        this.particles.spawnSparks(x - 0.4, WATER_Y + 0.2, z, 0xffffff, 5)
      } else {
        this.ctx.audio.tick()
        this.particles.spawnSparks(x - 0.4, WATER_Y + 0.2, z, 0xd0f4ff, 3)
      }
    } else if (ev.stage === 'bike') {
      this.ctx.audio.beep(420 + a.cadence * 360, 0.05, 'triangle', 0.2)
      if (a.cadence >= 0.7) this.particles.spawnSparks(x - 0.9, 0.5, z, 0xffd43b, 5)
    } else {
      if (ev.tag === 'run-strong') {
        this.ctx.audio.whoosh()
        this.ctx.audio.beep(740, 0.07, 'triangle', 0.24)
        this.particles.spawnSparks(x - 0.3, 0.4, z, 0xffe066, 8)
        this.particles.spawnDust(x - 0.3, 0.05, z, 3)
      } else if (ev.tag === 'run-medium') {
        this.ctx.audio.beep(520, 0.06, 'triangle', 0.18)
        this.particles.spawnDust(x - 0.3, 0.05, z, 2)
      } else {
        this.ctx.audio.tick()
      }
    }

    if (ev.tag && ev.tag !== 'first') {
      const fb = FEEDBACK_LABEL[ev.tag]
      this.popups.push({ playerId: id, text: fb.canvas, color: fb.color, at: this.time, life: 0.7 })
    }

    const last = this.lastPromptSent.get(id) ?? -1
    if (this.logic.now - last >= PROMPT_THROTTLE && ev.tag) {
      this.lastPromptSent.set(id, this.logic.now)
      const info = STAGE_INFO[a.stage]
      const fb = FEEDBACK_LABEL[ev.tag]
      this.ctx.sendToPlayers(
        {
          prompt: `${info.icon} ${info.name}｜${fb.phone}`,
          score: `${info.icon} ${Math.floor(a.x)} / ${FINISH} m`,
        },
        [id],
      )
    }
  }

  update(dt: number, now: number) {
    const safeDt = Math.min(0.05, Math.max(0, dt))
    const previousFrame = this.time
    this.time = now

    if (this.started && !this.paused && !this.logic.ended && this.podiumStartAt === null) {
      const events = stepToTime(this.logic, now, 0.1, previousFrame)
      for (const ev of events) {
        const rig = this.scene3d.athletes.get(ev.playerId)
        const z = rig?.z ?? 0
        const x = ev.x * M
        if (ev.type === 'stage-change') {
          const info = STAGE_INFO[ev.stage]
          this.ctx.audio.beep(880, 0.12, 'triangle', 0.28)
          this.particles.spawnSparks(x, 1.2, z, ev.stage === 'bike' ? 0xffd43b : 0xff6b6b, 14)
          this.popups.push({ playerId: ev.playerId, text: `${info.icon} 換項：${info.name}！`, color: '#ffe066', at: this.time, life: 1.25 })
          this.lastPromptSent.set(ev.playerId, this.logic.now)
          this.ctx.sendToPlayers(
            {
              prompt: `🔄 進入${info.icon}${info.name}！${info.tip}`,
              score: `${info.icon} ${Math.floor(ev.x)} / ${FINISH} m`,
            },
            [ev.playerId],
          )
        } else if (ev.type === 'finish') {
          const a = this.logic.getAthlete(ev.playerId)!
          const score = this.logic.scoreOf(a)
          this.ctx.audio.success()
          this.particles.spawnConfetti(x, 2, z, 40)
          this.popups.push({
            playerId: ev.playerId,
            text: `${MEDALS[(ev.rank ?? 1) - 1] ?? `#${ev.rank}`} 完賽！`,
            color: '#ffe066',
            at: this.time,
            life: 1.8,
          })
          this.lastPromptSent.set(ev.playerId, this.logic.now)
          this.ctx.sendToPlayers(
            {
              prompt: `🏁 第 ${ev.rank} 名衝線！（${(ev.finishedAt ?? this.logic.now).toFixed(2)} 秒）`,
              score: `${score} 分`,
              locked: true,
            },
            [ev.playerId],
          )
        }
      }
      if (this.logic.ended) this.enterPodium()
    }

    if (this.podiumStartAt !== null) {
      const elapsed = this.time - this.podiumStartAt
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      if (elapsed >= PODIUM_SEC) this.ctx.end()
    } else if (this.started) {
      this.syncAthletes(safeDt)
      this.updateRaceCamera(safeDt)
    } else {
      this.chars.forEach((ch) => ch.update(0))
    }

    this.scene3d.updateAmbient(safeDt, this.time)
    this.particles.update(safeDt)
    this.popups = this.popups.filter((f) => this.time - f.at < f.life)
    if (this.ctx.stage.closest('[data-media-capture]')) {
      const leader = this.logic.getAthlete(this.logic.rankings()[0])
      this.engine.canvas.dataset.previewStage = this.podiumStartAt === null && leader
        ? String(['swim', 'bike', 'run'].indexOf(leader.stage) + 1)
        : 'transition'
    }
    this.engine.render()
    this.renderHud()
  }

  /** 角色位置直接取邏輯距離（公尺 × M），每段換上對應姿勢 */
  private syncAthletes(dt: number) {
    for (const rp of this.ctx.players) {
      const a = this.logic.getAthlete(rp.id)!
      const rig = this.scene3d.athletes.get(rp.id)
      const ch = this.chars.get(rp.id)
      if (!rig || !ch) continue
      const x = a.x * M
      const done = a.finishedAt !== null
      const stage: TriathlonStage = done ? 'run' : a.stage
      const label = this.labels.get(rp.id)
      let holderY = 0
      let holderX = x
      let pitch = 0
      if (stage === 'swim') {
        holderY = -0.6
        holderX = x - SWIM_BODY_SHIFT
        if (a.chokeTimer > 0) ch.setAnimation('hit', 1)
        else ch.setAnimation('swim', 0.55 + Math.min(1.2, a.v / 24))
      } else if (stage === 'bike') {
        holderY = 0.62
        ch.setAnimation('ride', 0.3 + a.cadence * 1.6)
      } else if (done) {
        ch.setAnimation('victory', 1.1)
      } else if (a.v > 0.5) {
        ch.setAnimation('run', 0.7 + Math.min(1.6, a.v / 22))
      } else {
        ch.setAnimation('idle', 1)
      }
      rig.holder.position.set(holderX, holderY, rig.z)
      rig.pose.rotation.z = THREE.MathUtils.lerp(rig.pose.rotation.z, pitch, Math.min(1, dt * 12 + (dt === 0 ? 1 : 0)))
      if (label) {
        label.position.set(stage === 'swim' ? SWIM_BODY_SHIFT : 0, 2.75 - holderY + (stage === 'swim' ? -0.55 : stage === 'bike' ? 0.95 : 0), 0)
        label.material.opacity = a.disconnected ? 0.45 : 1
      }

      rig.bike.visible = stage === 'bike'
      if (rig.bike.visible) {
        rig.bike.position.set(x, 0.04, rig.z)
        rig.bike.updateWorldMatrix(true, false)
        for (const wh of rig.bikeWheels) wh.rotation.z = -x / 0.42
      }

      ch.pin(stage === 'bike' ? edgePins(rig.bike, { x: 0.45, y: 1.16, z: 0 }, 0.24, 'x') : null) // 雙手握車把

      rig.splash.visible = stage === 'swim' && a.chokeTimer > 0
      if (rig.splash.visible) rig.splash.position.set(SWIM_BODY_SHIFT + 0.9, 1.4 + (0.75 - a.chokeTimer) * 0.8, 0)

      rig.medal.sprite.visible = done
      if (done) {
        paintText(rig.medal, `${MEDALS[(a.finishRank ?? 1) - 1] ?? '🏁'} ${a.finishedAt!.toFixed(1)}s`, '#ffe066', 'rgba(15,23,42,0.85)', 44)
        rig.medal.sprite.position.set(0, 3.45, 0)
      }
      ch.update(dt)
    }
  }

  private enterPodium() {
    this.podiumStartAt = this.time
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })
    this.chars.forEach((ch, id) => {
      this.engine.scene.add(ch.root)
      ch.root.rotation.set(0, 0, 0)
      const label = this.labels.get(id)
      if (label) {
        ch.root.add(label)
        label.position.set(0, 2.75, 0)
        label.material.opacity = 1
      }
    })
    this.scene3d.athletes.forEach((rig) => {
      rig.holder.visible = false
      rig.bike.visible = false
    })
    this.scene3d.podium.placeCharacters(this.currentRanks(), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  /** 依全體選手的前後拉距縮放鏡頭，確保所有人都在畫面內 */
  private computeRaceCamera() {
    let minX = Infinity
    let maxX = -Infinity
    for (const id of this.logic.order) {
      const x = this.logic.getAthlete(id)!.x * M
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
    }
    if (!Number.isFinite(minX)) {
      minX = 0
      maxX = 0
    }
    const w = this.scene3d.trackWidth
    const span = Math.max(13, maxX - minX + 8)
    const mid = (minX + maxX) / 2
    this.desiredPos.set(mid, 2.6 + w * 0.4 + span * 0.3, 5.5 + w * 0.74 + span * 0.5)
    this.desiredLook.set(mid + 0.5, 0.6 + span * 0.03, 0)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.introCamPos, this.desiredPos, ease)
    this.camLook.lerpVectors(this.introCamLook, this.desiredLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateRaceCamera(dt: number) {
    const targets = this.logic.order.map((id) => {
      const a = this.logic.getAthlete(id)!
      return { id, x: a.x * M, y: 0, z: this.scene3d.athletes.get(id)?.z ?? 0, height: 3.6, radius: 1.5 }
    })
    this.raceCamera.update(this.engine.camera, targets, dt, { snap: !this.raceCameraReady })
    this.raceCameraReady = true
    this.camLook.set(this.raceCamera.getDiagnostics().lookAtTarget[0], 0, 0)
    this.engine.sun.position.set(this.camLook.x + 18, 36, 22)
    this.engine.sun.target.position.set(this.camLook.x, 0, 0)
  }

  private currentRanks(): three.RankItem[] {
    const ids = this.logic.rankings(), rank = tiedRanks(ids.map((id) => this.logic.scoreOf(this.logic.getAthlete(id)!)))
    return ids.map((id, i) => {
      const a = this.logic.getAthlete(id)!
      const info = STAGE_INFO[a.stage]
      return {
        id,
        rank: rank[i],
        score: this.logic.scoreOf(a),
        stat: a.finishedAt !== null ? `🏁${a.finishedAt.toFixed(2)}s` : a.disconnected ? '⚠️ 斷線' : `${info.icon}${Math.floor(a.x)}m`,
      }
    })
  }

  private project(world: THREE.Vector3) {
    const v = this.tmpV.copy(world).project(this.engine.camera)
    return { x: (v.x + 1) * 0.5 * 1920, y: (1 - v.y) * 0.5 * 1080, visible: v.z < 1 }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '迷你三項頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    const L = this.logic
    draw.timerBar(g, Math.max(0, this.ctx.duration - L.now), this.ctx.duration)

    // 左上：標題與完賽人數（避開右上主持人工具列）
    const finCount = L.finishedPlayersCount()
    draw.roundRect(g, 24, 18, 420, 56, 28, 'rgba(15, 23, 42, 0.8)', 'rgba(165, 216, 255, 0.6)', 3)
    draw.text(g, '🏊 迷你三項', 44, 47, 30, '#ffffff', 'left', 900)
    draw.text(g, `🏁 ${finCount} / ${this.ctx.players.length} 完賽`, 426, 47, 24, finCount > 0 ? '#ffe066' : '#a5d8ff', 'right', 800)

    this.drawCourseStrip(g)

    // 騎車段：頭上踩踏動能條
    for (const rp of this.ctx.players) {
      const a = L.getAthlete(rp.id)!
      if (a.stage !== 'bike' || a.finishedAt !== null) continue
      const s = this.project(this.athleteWorld(rp.id, 3.55 + 0.62))
      if (!s.visible) continue
      const bw = 64
      draw.roundRect(g, s.x - bw / 2, s.y - 5, bw, 10, 5, 'rgba(0,0,0,0.55)')
      draw.roundRect(g, s.x - bw / 2, s.y - 5, Math.max(6, bw * a.cadence), 10, 5, a.cadence >= 0.7 ? '#ffd43b' : '#4cc9f0')
    }

    for (const f of this.popups) {
      const k = (this.time - f.at) / f.life
      const s = this.project(this.athleteWorld(f.playerId, 3.4))
      if (!s.visible) continue
      g.save()
      g.globalAlpha = Math.max(0, 1 - k)
      const fx = draw.clamp(s.x + 20, 120, 1700), fy = s.y - k * 44, fw = [...f.text].length * 25 + 20
      draw.roundRect(g, fx - 12, fy - 20, fw, 40, 20, 'rgba(15, 23, 42, 0.78)')
      draw.text(g, f.text, fx, fy, 26, f.color, 'left', 900)
      g.restore()
    }

    if (!this.started) {
      draw.roundRect(g, 470, 330, 980, 124, 32, 'rgba(15, 23, 42, 0.86)', '#a5d8ff', 4)
      draw.text(g, '🏊 游泳 → 🚴 騎車 → 🏃 跑步，揮動手機前進！', 960, 372, 34, '#ffffff')
      draw.text(g, '游泳穩節奏・騎車快速連揮・跑步大力揮', 960, 418, 26, '#ffe066')
    }

    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  /** 頂部全程路線條：三段要訣與每位選手的位置點 */
  private drawCourseStrip(g: CanvasRenderingContext2D) {
    const x0 = 460
    const x3 = 1460
    const W = x3 - x0
    const xOf = (m: number) => x0 + (W * Math.max(0, Math.min(FINISH, m))) / FINISH
    const y = 90
    const h = 40
    const segs: Array<{ a: number; b: number; bg: string; border: string; stage: TriathlonStage }> = [
      { a: 0, b: SWIM_END, bg: '#0c8599', border: '#66d9e8', stage: 'swim' },
      { a: SWIM_END, b: BIKE_END, bg: '#495057', border: '#ffd43b', stage: 'bike' },
      { a: BIKE_END, b: FINISH, bg: '#c92a2a', border: '#ffa8a8', stage: 'run' },
    ]
    for (const s of segs) {
      const info = STAGE_INFO[s.stage]
      const sx = xOf(s.a) + 2
      const sw = xOf(s.b) - xOf(s.a) - 4
      draw.roundRect(g, sx, y, sw, h, 12, s.bg, s.border, 3)
      draw.text(g, `${info.icon} ${info.name}｜${info.shortTip}`, sx + sw / 2, y + h / 2 + 1, 19, '#ffffff', 'center', 800)
    }
    draw.roundRect(g, x0, y + h + 6, W, 18, 9, 'rgba(15,23,42,0.6)')
    this.ctx.players.forEach((rp) => {
      const a = this.logic.getAthlete(rp.id)!
      const cx = xOf(a.x)
      g.fillStyle = rp.hex
      g.strokeStyle = '#ffffff'
      g.lineWidth = 2.5
      g.beginPath()
      g.arc(cx, y + h + 15, 8, 0, Math.PI * 2)
      g.fill()
      g.stroke()
    })
    draw.text(g, '🏁', x3 + 18, y + h + 15, 22, '#ffffff')
  }

  getResult(): GameResult | null {
    if (this.podiumStartAt === null) return null
    if (this.time - this.podiumStartAt < PODIUM_SEC) return null
    return this.logic.getResult()
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '069-mini-triathlon',
  thumbnail: '🏊',
  instructions: [
    '平行 1000 公尺三項賽道：依序挑戰 🏊 游泳 → 🚴 騎車 → 🏃 跑步',
    '游泳要「穩定節奏（0.35～0.75秒）」避嗆水；騎車「快速連揮」衝刺；跑步「大力揮動」跨大步！',
    '先衝線者依剩餘秒數加分，全員完賽或 60 秒時間到分勝負',
  ],
  controller: { type: 'swing', swingDirection: 'any', safetyNotice: true },
  scoring: { unit: '分' },
  create: (ctx) => new MiniTriathlonGame(ctx),
})
