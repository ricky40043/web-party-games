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
import { ROUND_DURATION, SledEdgeLogic } from './logic'
import {
  buildSledScene,
  CANYON_DEPTH,
  EDGE_X,
  paintLabel,
  SLOPE_ANGLE,
  SLOPE_H,
  SLOPE_LEN,
  slopePoint,
  Snowfall,
  type SledSceneRefs,
  SLED_GRIP } from './scene3d'
import { holdWheel } from '@/animations/holds'

const SEND_GAP_MS = 320
const PODIUM_SEC = 5.5
const FALL_GRAVITY = 22

interface Popup {
  world: THREE.Vector3
  text: string
  color: string
  at: number
}

class SledEdgeGame implements MiniGame {
  private logic!: SledEdgeLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: SledSceneRefs
  private particles!: three.ParticleSystem
  private snow!: Snowfall
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private shake = 0
  private popups: Popup[] = []
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private fallStart = new Map<string, number>()
  private sprayAt = new Map<string, number>()
  private slipLevel: 1 | 2 | 3 = 1

  private podiumStartAt: number | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private mainCamPos = new THREE.Vector3()
  /** The cliff edge is always in view: judging the distance to it is the game. */
  private raceCamera = new three.SideRaceCamera({ direction: [-0.05, 0.5, 0.86], lead: 0 })
  private raceCameraReady = false
  private mainCamLook = new THREE.Vector3()
  private introCamPos = new THREE.Vector3()
  private introCamLook = new THREE.Vector3()
  private tmpV = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new SledEdgeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.rounds,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x2f7fd6,
      skyBottom: 0xd8efff,
      fogColor: 0xd8efff,
      fogNear: 70,
      fogFar: 190,
      fov: 44,
    })

    this.scene3d = buildSledScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    this.scene3d.setSlipLevel(this.logic.currentProfile.slipLevel)
    this.slipLevel = this.logic.currentProfile.slipLevel

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    const w = this.scene3d.trackWidth
    this.snow = new Snowfall(
      320,
      { x0: -14, x1: EDGE_X + 16, z0: -w / 2 - 14, z1: w / 2 + 16, y0: -6, y1: 22 },
      this.ctx.random,
    )
    this.engine.scene.add(this.snow.points)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const rig = this.scene3d.sleds.get(p.id)
      ch.root.position.set(-0.1, 0.3, 0)
      ch.setAnimation('idle', 1)
      rig?.body.add(ch.root)
      this.chars.set(p.id, ch)
    })
    this.syncSleds(0)

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 相機：主視角從雪坡側前方俯瞰整條雪道到崖邊
    // （以 2／4／8 人實際投影檢查過：起點、崖邊看板與墜落區都在畫面內，且不壓到頂部與底部 HUD）
    this.mainCamPos.set(EDGE_X * 0.53, 19 + w * 0.5, 31 + w * 0.7)
    this.mainCamLook.set(EDGE_X * 0.545, 5, w * 0.1 - 2)
    this.introCamPos.set(-14, SLOPE_H + 9, w * 0.35 + 6)
    this.introCamLook.set(EDGE_X, 0, 0)
    this.engine.sun.position.set(EDGE_X * 0.5 + 18, 38, 24)
    this.engine.sun.target.position.set(EDGE_X * 0.5, 0, 0)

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
      this.snow.update(dt, this.preTime)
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
    this.ctx.audio.startBgm(124)
    this.broadcastRoundStart()
  }

  private broadcastRoundStart() {
    const roundNo = this.logic.roundIndex + 1
    const profile = this.logic.currentProfile
    for (const p of this.ctx.players) {
      const sp = this.logic.players.get(p.id)!
      this.sendImmediate(p.id, {
        locked: false,
        prompt: `第 ${roundNo}/${this.logic.rounds} 輪【${profile.name}】右推加速・左拉煞車！`,
        score: `🛷 準備出發 · 累計 ${sp.totalScore} 分`,
      })
    }
  }

  private sendThrottled(id: string, state: ControllerState) {
    const nowMs = this.ctx.now()
    const last = this.lastSent.get(id) ?? -Infinity
    const queued = this.pending.get(id)
    if (queued) {
      Object.assign(queued, state)
      return
    }
    if (nowMs - last >= SEND_GAP_MS) {
      this.lastSent.set(id, nowMs)
      this.ctx.sendToPlayers(state, [id])
      return
    }
    this.pending.set(id, { ...state })
    this.ctx.setTimeout(() => {
      const s = this.pending.get(id)
      this.pending.delete(id)
      if (!s || this.logic.ended) return
      this.lastSent.set(id, this.ctx.now())
      this.ctx.sendToPlayers(s, [id])
    }, SEND_GAP_MS - (nowMs - last))
  }

  private sendImmediate(id: string, state: ControllerState) {
    this.pending.delete(id)
    this.lastSent.set(id, this.ctx.now())
    this.ctx.sendToPlayers(state, [id])
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null) return
    if (input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    if (this.started && this.podiumStartAt === null && !this.logic.ended) {
      this.stepLogic(safeDt, now)
    }

    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      if (elapsed >= PODIUM_SEC) this.ctx.end()
    } else if (this.started) {
      this.syncSleds(safeDt)
      this.updatePlayCamera(safeDt)
    } else {
      this.chars.forEach((ch) => ch.update(0))
    }

    this.scene3d.updateAmbient(safeDt, now)
    this.snow.update(safeDt, now)
    this.particles.update(safeDt)
    this.shake = Math.max(0, this.shake - safeDt * 3)
    this.popups = this.popups.filter((pp) => now - pp.at < 1.35)

    this.engine.render()
    this.renderHud()
  }

  private stepLogic(safeDt: number, now: number) {
    const events = this.logic.step(safeDt, now)

    for (const ev of events) {
      if (ev.type === 'launch' && ev.playerId) {
        this.ctx.audio.whoosh()
        const sp = this.logic.players.get(ev.playerId)!
        this.sendThrottled(ev.playerId, {
          prompt: '🛷 加速滑行中！靠近崖邊時往左拉煞車！',
          score: `進度 ${Math.round(sp.pos * 100)}% · 累計 ${sp.totalScore} 分`,
        })
      } else if (ev.type === 'stopped' && ev.playerId) {
        const sp = this.logic.players.get(ev.playerId)!
        const sc = ev.score ?? sp.roundScore
        if (sc >= 85) this.ctx.audio.success()
        else this.ctx.audio.beep(740, 0.12, 'triangle', 0.2)
        const rig = this.scene3d.sleds.get(ev.playerId)
        if (rig) {
          const wp = slopePoint(sp.pos, rig.laneZ)
          this.popups.push({
            world: wp.clone().setY(wp.y + 4.6),
            text: sc >= 90 ? `🔥 神煞車 +${sc} 分！` : `🏁 停穩 +${sc} 分`,
            color: sc >= 90 ? '#ffe066' : '#8ef9b8',
            at: now,
          })
          if (sc >= 90) {
            this.particles.spawnConfetti(wp.x, wp.y + 1.5, wp.z, 30)
          }
          this.particles.spawnSparks(wp.x, wp.y + 1, wp.z, sc >= 90 ? 0xffe066 : 0xffffff, 12)
        }
        this.sendImmediate(ev.playerId, {
          locked: true,
          prompt: sc >= 90 ? `🔥 太神了！貼崖停穩 +${sc} 分！` : `🏁 停穩！本輪 +${sc} 分`,
          score: `本輪 +${sc} 分 · 等待其他玩家…`,
        })
      } else if (ev.type === 'fell' && ev.playerId) {
        this.ctx.audio.fail()
        this.shake = Math.min(0.9, this.shake + 0.5)
        this.fallStart.set(ev.playerId, now)
        const rig = this.scene3d.sleds.get(ev.playerId)
        if (rig) {
          this.popups.push({
            world: new THREE.Vector3(EDGE_X, 4, rig.laneZ),
            text: '💥 衝落懸崖！0 分',
            color: '#ff6b6b',
            at: now,
          })
          this.particles.spawnSparks(EDGE_X, 0.6, rig.laneZ, 0xff8787, 16)
          this.particles.spawnDust(EDGE_X, 0.1, rig.laneZ, 6)
        }
        this.sendImmediate(ev.playerId, {
          locked: true,
          prompt: '💥 衝落懸崖！本輪 0 分！',
          score: '本輪 0 分 · 等待下一輪…',
        })
      } else if (ev.type === 'roundSettled') {
        this.ctx.audio.tick()
        for (const rp of this.ctx.players) {
          const sp = this.logic.players.get(rp.id)!
          const lastFell = sp.fellHistory[sp.fellHistory.length - 1]
          const lastSc = sp.roundHistory[sp.roundHistory.length - 1] ?? 0
          this.sendImmediate(rp.id, {
            locked: true,
            prompt: lastFell ? '💥 本輪墜崖 0 分，準備下一輪！' : `✅ 本輪 +${lastSc} 分，累計 ${sp.totalScore} 分`,
            score: `累計總分 ${sp.totalScore} 分`,
          })
        }
      } else if (ev.type === 'roundStart') {
        this.ctx.audio.beep(660, 0.14, 'triangle', 0.22)
        this.fallStart.clear()
        this.raceCameraReady = false // 雪橇瞬間回到起點，鏡頭也直接切回去
        this.broadcastRoundStart()
      }
    }

    const level = this.logic.currentProfile.slipLevel
    if (level !== this.slipLevel) {
      this.slipLevel = level
      this.scene3d.setSlipLevel(level)
    }

    // 滑行中噴雪與手機節流更新
    if (this.logic.phase === 'racing') {
      for (const rp of this.ctx.players) {
        const sp = this.logic.players.get(rp.id)!
        if (sp.status !== 'sliding') continue
        const rig = this.scene3d.sleds.get(rp.id)
        if (rig) {
          const last = this.sprayAt.get(rp.id) ?? -1
          if (now - last >= 0.08) {
            this.sprayAt.set(rp.id, now)
            const wp = slopePoint(sp.pos, rig.laneZ, this.tmpV)
            if (sp.braking) {
              // 煞車揚雪：雪橇前方噴出白雪
              this.particles.spawnSparks(wp.x + 1.0, wp.y + 0.3, wp.z, 0xffffff, 3)
            } else if (sp.boosting) {
              // 加速噴雪：往後方噴雪
              this.particles.spawnDust(wp.x - 0.9, wp.y, wp.z, 2)
            }
          }
        }
        const pct = Math.min(100, Math.round(sp.pos * 100))
        const warn = pct >= 78 ? '⚠️ 快到崖邊！往左煞車！' : sp.braking ? '❄️ 煞車減速中…' : '🛷 右推加速・左拉煞車'
        this.sendThrottled(rp.id, {
          prompt: warn,
          score: `位置 ${pct}% · 累計 ${sp.totalScore} 分`,
        })
      }
    }
  }

  /** 依邏輯進度擺放雪橇（畫面位置 = 判定位置） */
  private syncSleds(dt: number) {
    for (const rp of this.ctx.players) {
      const sp = this.logic.players.get(rp.id)!
      const rig = this.scene3d.sleds.get(rp.id)
      const ch = this.chars.get(rp.id)
      if (!rig || !ch) continue

      const fellAt = this.fallStart.get(rp.id)
      if (sp.status === 'fell' && fellAt !== undefined) {
        // 衝出崖外：保持水平速度往前飛出，受重力墜入冰谷並翻滾
        const t = Math.max(0, this.now - fellAt)
        const x = EDGE_X + 0.3 + sp.fallVel * SLOPE_LEN * 0.5 * t
        const y = -0.5 * FALL_GRAVITY * t * t
        rig.group.position.set(x, y, rig.laneZ)
        rig.group.rotation.z = -SLOPE_ANGLE
        rig.body.rotation.z = -t * 4.2
        rig.group.visible = y > -CANYON_DEPTH + 1.5
        ch.setAnimation('fall', 1.3)
      } else {
        const pos = Math.min(1, Math.max(0, sp.pos))
        slopePoint(pos, rig.laneZ, rig.group.position)
        rig.group.rotation.z = -SLOPE_ANGLE
        rig.group.visible = true
        const pitch = sp.braking ? 0.14 : sp.boosting ? -0.05 : 0
        rig.body.rotation.z = THREE.MathUtils.lerp(rig.body.rotation.z, pitch, Math.min(1, dt * 10))
        if (sp.status === 'stopped') {
          ch.setAnimation(sp.roundScore >= 85 ? 'victory' : 'idle', 1.1)
        } else if (sp.status === 'timeout') {
          ch.setAnimation('lose', 1)
        } else if (sp.status === 'sliding') {
          if (sp.braking) ch.setAnimation('hit', 1)
          else if (sp.boosting) ch.setAnimation('swing', 1.2)
          else ch.setAnimation('idle', 1)
        } else {
          ch.setAnimation('idle', 1)
        }
      }

      // 雪橇軌跡（起點到目前位置）
      const trailLen = Math.min(1, sp.pos) * SLOPE_LEN
      rig.trail.visible = sp.pos > 0.005
      rig.trail.scale.x = Math.max(0.01, trailLen)
      rig.trail.position.set(trailLen / 2, 0.1, rig.laneZ)

      // 頭上分數徽章
      let text = ''
      let high = false
      if (sp.status === 'stopped') {
        text = `${sp.roundScore} 分`
        high = sp.roundScore >= 90
      } else if (sp.status === 'timeout') {
        text = '未出發 0'
      } else if (sp.status === 'fell') {
        text = '💥 0 分'
      }
      if (text !== rig.badgeText) {
        rig.badgeText = text
        if (text) {
          paintLabel(rig.badge, text, {
            fg: high ? '#2a1a00' : sp.status === 'stopped' ? '#8ef9b8' : sp.status === 'fell' ? '#ffb4b4' : '#cfd8dc',
            bg: high ? '#ffc12e' : 'rgba(7, 25, 52, 0.85)',
            border: high ? '#ffffff' : sp.status === 'stopped' ? '#3ddc84' : 'rgba(255,255,255,0.5)',
            font: 40,
          })
        }
      }
      rig.badge.visible = !!text
      if (text) {
        const anchor = sp.status === 'fell' ? slopePoint(1, rig.laneZ, this.tmpV) : slopePoint(Math.min(1, sp.pos), rig.laneZ, this.tmpV)
        rig.badge.position.set(anchor.x, anchor.y + 3.9, anchor.z)
      }

      if (['victory', 'fall', 'lose'].includes(ch.currentAction)) ch.pin(null)
      else holdWheel(ch, rig.body, SLED_GRIP, 0.24, { x: -0.18, y: 0.86, z: 0 })
      ch.update(dt)
    }
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })
    const ranks = this.currentRanks()
    // 角色離開雪橇站上頒獎台
    this.chars.forEach((ch) => {
      ch.pin(null)
      this.engine.scene.add(ch.root)
      ch.root.rotation.set(0, 0, 0)
    })
    this.scene3d.sleds.forEach((rig) => {
      rig.group.visible = false
      rig.badge.visible = false
      rig.trail.visible = false
    })
    this.scene3d.podium.placeCharacters(ranks, this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.introCamPos, this.mainCamPos, ease)
    this.camLook.lerpVectors(this.introCamLook, this.mainCamLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const targets: three.CameraTarget[] = [{ id: 'edge', x: EDGE_X, y: 0, z: 0, height: 3, radius: 2 }]
    this.scene3d.sleds.forEach((rig, id) => {
      const at = rig.group.position
      targets.push({ id, x: Math.min(at.x, EDGE_X), y: Math.max(0, at.y), z: at.z, height: 3, radius: 1.6 })
    })
    this.raceCamera.update(this.engine.camera, targets, dt, { snap: !this.raceCameraReady })
    this.raceCameraReady = true
    if (this.shake > 0.01) {
      this.engine.camera.position.x += Math.sin(this.now * 79) * this.shake
      this.engine.camera.position.y += Math.cos(this.now * 97) * this.shake
    }
  }

  private currentRanks(): three.RankItem[] {
    const stats: Record<string, string> = {}
    const scores = this.logic.scores()
    this.ctx.players.forEach((p) => {
      stats[p.id] = `${scores[p.id] ?? 0} 分`
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private project(world: THREE.Vector3): { x: number; y: number; visible: boolean } {
    const v = this.tmpV.copy(world).project(this.engine.camera)
    return { x: (v.x + 1) * 0.5 * 1920, y: (1 - v.y) * 0.5 * 1080, visible: v.z < 1 }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()
    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '雪橇衝崖頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)

    // 左上：輪次、雪道特性、本輪剩餘時間（避開右上主持人工具列）
    const profile = this.logic.currentProfile
    draw.roundRect(g, 24, 18, 610, 56, 28, 'rgba(7, 25, 52, 0.8)', 'rgba(130, 220, 255, 0.7)', 3)
    draw.text(
      g,
      `第 ${this.logic.roundIndex + 1}/${this.logic.rounds} 輪 · ${profile.badge} · 滑度 ${'⚡'.repeat(profile.slipLevel)}`,
      329,
      47,
      26,
      '#e8f8ff',
    )
    draw.roundRect(g, 24, 84, 610, 50, 25, 'rgba(7, 25, 52, 0.8)', 'rgba(255, 224, 102, 0.7)', 3)
    if (this.logic.phase === 'settle') {
      draw.text(g, `🏆 第 ${this.logic.roundIndex + 1} 輪結算中…`, 329, 110, 26, '#ffe066')
    } else if (this.logic.phase === 'finished') {
      draw.text(g, '🎉 全部輪次完成！', 329, 110, 26, '#8ef9b8')
    } else {
      const roundLeft = Math.max(0, ROUND_DURATION - this.logic.roundElapsed)
      draw.text(g, `⏱ 本輪剩餘 ${roundLeft.toFixed(1)} 秒 · 右加速 / 左煞車`, 329, 110, 24, roundLeft < 3 ? '#ff8787' : '#ffffff')
    }

    // 漂浮事件文字（跟著 3D 位置）
    for (const pp of this.popups) {
      const k = (this.now - pp.at) / 1.35
      const s = this.project(pp.world)
      if (!s.visible) continue
      g.save()
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, draw.clamp(s.x, 200, 1720), s.y - k * 42, 34, pp.color)
      g.restore()
    }

    // 輪次結算橫幅
    if (this.started && this.logic.phase === 'settle') {
      draw.roundRect(g, 610, 300, 700, 126, 30, 'rgba(7, 25, 52, 0.88)', '#ffe066', 4)
      const isLast = this.logic.roundIndex + 1 >= this.logic.rounds
      draw.text(g, `第 ${this.logic.roundIndex + 1} 輪結算完成！`, 960, 343, 38, '#ffe066')
      draw.text(
        g,
        isLast ? '正在統計最終總分…' : `下一輪：${this.logic.profiles[this.logic.roundIndex + 1].badge}`,
        960,
        391,
        28,
        '#d4f2ff',
      )
    }

    if (!this.started) {
      draw.roundRect(g, 490, 300, 940, 136, 32, 'rgba(7, 25, 52, 0.88)', '#8be8ff', 4)
      draw.text(g, '🛷 搖桿往右加速・往左煞車，停在最靠近懸崖邊！', 960, 348, 36, '#ffffff')
      draw.text(g, '小心冰面慣性，衝過紅白線就會掉下懸崖 0 分！', 960, 398, 26, '#ffe066')
    }

    this.drawBottomCards(g, ranks, width, height)
  }

  /** 底部排名膠囊：名次、名字、累計分、各輪紀錄圓點 */
  private drawBottomCards(g: CanvasRenderingContext2D, ranks: three.RankItem[], width: number, height: number) {
    const n = ranks.length
    if (!n) return
    const padX = 48
    const gap = 14
    const cardW = Math.min(280, (width - padX * 2 - gap * (n - 1)) / n)
    const totalW = cardW * n + gap * (n - 1)
    const startX = (width - totalW) / 2
    const y = height - 104
    const compact = cardW < 230
    ranks.forEach((entry, idx) => {
      const p = this.ctx.player(entry.id)
      const sp = this.logic.players.get(entry.id)
      if (!p || !sp) return
      const x = startX + idx * (cardW + gap)
      draw.roundRect(g, x, y, cardW, 84, 18, 'rgba(7, 25, 52, 0.82)', p.hex, 3.5)
      const medal = entry.rank === 1 ? '#facc15' : entry.rank === 2 ? '#e2e8f0' : entry.rank === 3 ? '#f59e0b' : '#94a3b8'
      draw.roundRect(g, x + 10, y + 10, 40, 34, 10, medal)
      draw.text(g, `#${entry.rank}`, x + 30, y + 28, 20, '#0f172a')
      draw.text(g, p.name.slice(0, compact ? 3 : 5), x + 58, y + 28, compact ? 18 : 22, '#ffffff', 'left')
      draw.text(g, entry.stat, x + cardW - 12, y + 28, compact ? 18 : 21, '#fde047', 'right')
      // 各輪紀錄：綠=停穩、紅=墜崖、藍=本輪、灰=未開始
      for (let r = 0; r < this.logic.rounds; r++) {
        const done = r < sp.roundHistory.length
        const fell = done && sp.fellHistory[r]
        const cx = x + 22 + r * ((cardW - 34) / this.logic.rounds)
        const col = !done ? (r === this.logic.roundIndex ? '#4cc9f0' : 'rgba(255,255,255,0.22)') : fell ? '#ff5a5f' : '#3ddc84'
        g.fillStyle = col
        g.beginPath()
        g.arc(cx, y + 64, 7, 0, Math.PI * 2)
        g.fill()
        if (done) {
          draw.text(g, fell ? '💥' : `${sp.roundHistory[r]}`, cx + 12, y + 64, compact ? 14 : 16, '#e8f8ff', 'left')
        }
      }
    })
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null) this.ctx.audio.resumeBgm()
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.clearInput(playerId)
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return {
      scores: this.logic.scores(),
      details: this.logic.details(),
    }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '066-sled-edge',
  thumbnail: '🛷',
  instructions: [
    '搖桿往右推加速下滑，往左拉煞車減速；冰面很滑，放開還會滑一段距離！',
    '目標是停穩在最靠近右側懸崖邊緣（0%～100%），越貼近崖邊分數越高！',
    '一旦衝過紅白警戒線掉下懸崖本輪 0 分！共 3 輪不同滑度雪道，累計總分最高勝',
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new SledEdgeGame(ctx),
})
