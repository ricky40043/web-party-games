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
import {
  FLOOR_Y,
  STOMP_COMBO_BONUS,
  StompBattleLogic,
  type FighterState,
  type StompEvent,
} from './logic'
import { buildStompScene, S, toWorldX, toWorldY, type StompSceneRefs } from './scene3d'

const PHONE_THROTTLE_SEC = 0.35
const PODIUM_SEC = 5.5
const CHAR_SCALE = 0.8

interface FloatingText {
  pos: THREE.Vector3
  text: string
  color: string
  size: number
  age: number
  life: number
}

class StompBattleGame implements MiniGame {
  private logic!: StompBattleLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: StompSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private started = false
  private paused = false
  private destroyed = false
  private endCalled = false
  private now = 0
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null

  private floats: FloatingText[] = []
  private shakeTimer = 0
  private shakeStrength = 0
  private landSquash = new Map<string, number>()
  private lastSentAt = new Map<string, number>()
  private laneZ = new Map<string, number>()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmp = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new StompBattleLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    this.ctx.options?.stompPoints,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x35a7ff,
      skyBottom: 0xd6f0ff,
      fogColor: 0xd6f0ff,
      fogNear: 70,
      fogFar: 190,
      fov: 40,
    })
    this.scene3d = buildStompScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(10, 40, 26)
    this.engine.sun.target.position.set(0, 4, 0)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 每人一隻動物；前後深度只錯開一點點方便辨識（判定只看左右與高度）
    const n = this.ctx.players.length
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(CHAR_SCALE)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.laneZ.set(p.id, (i - (n - 1) / 2) * 0.16)
    })
    this.syncFighters(0)

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introPos)
    this.camLook.copy(this.scene3d.introLook)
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
    this.lastSentAt.clear()
    for (const p of this.ctx.players) {
      this.lastSentAt.set(p.id, -1)
    }
    this.ctx.audio.go()
    this.ctx.audio.startBgm(150)
    this.ctx.sendToPlayers({
      prompt: `左右移動、按「跳！」踩對手頭頂得分！連踩不同人 +${this.logic.stompPoints + STOMP_COMBO_BONUS}！`,
      locked: false,
      score: '0 分',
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

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.paused || this.logic.ended) return
    if (input.inputType === 'axis') {
      const x = Number(input.inputData?.x) || 0
      const y = Number(input.inputData?.y) || 0
      this.logic.setAxis(input.playerId, x, y)
    } else if (input.inputType === 'press') {
      this.logic.pressJump(input.playerId)
    }
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.setDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.setReconnected(playerId)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(safeDt, now)
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC && !this.endCalled) {
        this.endCalled = true
        this.ctx.end()
      }
    } else if (this.started && !this.paused) {
      const events = this.logic.step(dt)
      for (const ev of events) this.handleEvent(ev)
      this.updateEffects(safeDt)
      this.syncFighters(safeDt)
      this.scene3d.updateAmbient(safeDt, now)
      this.particles.update(safeDt)
      this.updatePlayCamera(safeDt)

      if (this.logic.ended || now >= this.ctx.duration) {
        this.logic.ended = true
        this.sendFinalPhoneStates()
        this.enterPodium(now)
      }
    } else if (!this.started) {
      this.scene3d.updateAmbient(0, 0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private laneOf(id: string) {
    return this.laneZ.get(id) ?? 0
  }

  private handleEvent(ev: StompEvent) {
    if (ev.type === 'jump') {
      this.ctx.audio.beep(480, 0.06, 'triangle', 0.1)
      this.scene3d.dust(toWorldX(ev.x), toWorldY(ev.y), this.laneOf(ev.playerId), 5)
    } else if (ev.type === 'land') {
      this.scene3d.dust(toWorldX(ev.x), toWorldY(ev.y), this.laneOf(ev.playerId), 4)
      this.landSquash.set(ev.playerId, 0.16)
    } else if (ev.type === 'stomp') {
      const attacker = this.logic.getFighter(ev.attackerId)
      const victim = this.logic.getFighter(ev.victimId)
      const attackerInfo = this.ctx.player(ev.attackerId)
      const victimInfo = this.ctx.player(ev.victimId)

      if (ev.isCombo) {
        this.ctx.audio.success()
        this.shakeTimer = 0.24
        this.shakeStrength = 0.35
      } else {
        this.ctx.audio.hit()
        this.ctx.audio.beep(760, 0.08, 'triangle', 0.15)
        this.shakeTimer = 0.16
        this.shakeStrength = 0.22
      }

      const wx = toWorldX(ev.x)
      const wy = toWorldY(ev.y)
      const z = this.laneOf(ev.victimId)
      // 星星粒子＋衝擊波
      this.scene3d.starBurst(wx, wy, z, ev.isCombo ? 22 : 14, ev.isCombo ? 7 : 5.4)
      this.particles.spawnSparks(wx, wy, z, ev.isCombo ? 0xffd84d : new THREE.Color(attackerInfo?.hex ?? '#ff5ca8').getHex(), 8)
      this.scene3d.wave(wx, wy, z, ev.isCombo ? 0xffd84d : 0xffffff, ev.isCombo ? 2.6 : 1.9)

      this.floats.push({
        pos: new THREE.Vector3(wx, wy + 0.6, z),
        text: ev.isCombo ? `🔥 ${ev.comboCount}連踩 +${ev.points}!` : `👟 +${ev.points}!`,
        color: ev.isCombo ? '#ffd84d' : '#3ddc84',
        size: ev.isCombo ? 42 : 34,
        age: 0,
        life: 0.95,
      })

      if (attacker) {
        this.syncPhone(
          attacker,
          ev.isCombo
            ? `🔥 ${ev.comboCount} 連踩！獲得 +${ev.points} 分！`
            : `👟 踩中 ${victimInfo?.name ?? '對手'}！+${ev.points} 分`,
          ev.isCombo,
        )
      }
      if (victim) {
        this.syncPhone(victim, `💫 被 ${attackerInfo?.name ?? '對手'} 踩扁了！暈眩中…`, true)
      }
    }
  }

  private syncPhone(f: FighterState, prompt?: string, force = false) {
    const last = this.lastSentAt.get(f.id) ?? -1
    if (!force && this.now - last < PHONE_THROTTLE_SEC) return
    this.lastSentAt.set(f.id, this.now)
    this.ctx.sendToPlayers(
      {
        ...(prompt ? { prompt } : {}),
        score: `${f.score} 分 · 踩頭 ${f.stomps}`,
      },
      [f.id],
    )
  }

  private sendFinalPhoneStates() {
    for (const f of this.logic.fighters) {
      this.ctx.sendToPlayers(
        {
          prompt: `⏰ 時間到！總分 ${f.score} 分（踩頭 ${f.stomps} 次）`,
          locked: true,
          score: `${f.score} 分`,
        },
        [f.id],
      )
    }
  }

  private updateEffects(dt: number) {
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt)
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]
      f.age += dt
      f.pos.y += dt * 78 * S
      if (f.age >= f.life) this.floats.splice(i, 1)
    }
    this.landSquash.forEach((v, id) => {
      const nv = v - dt
      if (nv <= 0) this.landSquash.delete(id)
      else this.landSquash.set(id, nv)
    })
  }

  /** 正下方最近的跳台／地板高度（2D 座標），用來放影子 */
  private findShadowY(f: FighterState): number {
    let bestY = FLOOR_Y
    for (const plat of this.logic.platforms) {
      if (plat.y < f.y + f.r - 4) continue
      if (f.x + f.r * 0.5 > plat.x && f.x - f.r * 0.5 < plat.x + plat.w) {
        if (plat.y < bestY) bestY = plat.y
      }
    }
    return bestY
  }

  private leaderScore() {
    let best = 0
    for (const f of this.logic.fighters) best = Math.max(best, f.score)
    return best
  }

  private syncFighters(dt: number) {
    const leader = this.leaderScore()
    const t = this.now
    for (const f of this.logic.fighters) {
      const ch = this.chars.get(f.id)
      const rig = this.scene3d.rigs.get(f.id)
      if (!ch || !rig) continue
      const z = this.laneOf(f.id)
      const wx = toWorldX(f.x)
      const feetY = toWorldY(f.y + f.r)

      // 壓扁／拉長形變（腳底當錨點）
      const squash = f.squashAmount
      let sx = 1 + squash * 0.48
      let sy = 1 - squash * 0.48
      if (squash < 0.05 && !f.onGround) {
        const stretch = Math.max(0, Math.min(0.16, Math.abs(f.vy) / 1400))
        sx = 1 - stretch * 0.45
        sy = 1 + stretch
      }
      const land = this.landSquash.get(f.id)
      if (land !== undefined && squash < 0.05) {
        const k = Math.sin((land / 0.16) * Math.PI)
        sx *= 1 + k * 0.22
        sy *= 1 - k * 0.25
      }
      ch.root.position.set(wx, feetY, z)
      ch.root.scale.set(CHAR_SCALE * sx, CHAR_SCALE * sy, CHAR_SCALE * sx)
      ch.setFacing(f.facing === 1 ? Math.PI / 2 - 0.35 : -Math.PI / 2 + 0.35)

      const stompingDown = !f.onGround && f.vy > 80 && f.stunTimer <= 0
      if (f.stunTimer > 0) ch.setAnimation('hit', 1)
      else if (!f.onGround) ch.setAnimation('jump', 1)
      else if (Math.abs(f.vx) > 25) ch.setAnimation('run', 0.6 + Math.abs(f.vx) / 320)
      else if (this.podiumStartAt === null && this.logic.ended) ch.setAnimation('victory', 1)
      else ch.setAnimation('idle', 1)
      ch.update(dt)

      // 影子：投在正下方的跳台上，越高越小越淡 → 一眼看出高度
      const shadowY = this.findShadowY(f)
      const dist = Math.max(0, shadowY - (f.y + f.r))
      const shadowScale = Math.max(0.25, Math.min(1, 1 - dist / 420))
      rig.shadow.position.set(wx, toWorldY(shadowY) + 0.02, z)
      rig.shadow.scale.setScalar(shadowScale * (1 + squash * 0.4))
      rig.shadowMat.opacity = 0.38 * shadowScale

      rig.stompGlow.visible = stompingDown
      rig.stompGlow.position.set(wx, feetY + 0.05, z)

      const headY = feetY + 1.8 * CHAR_SCALE * sy
      rig.stars.visible = f.stunTimer > 0
      if (rig.stars.visible) {
        rig.stars.position.set(wx, headY + 0.2, z)
        rig.stars.rotation.y = t * 8
      }
      rig.shield.visible = f.invulnTimer > 0 && Math.floor(f.invulnTimer * 18) % 2 === 0
      rig.shield.position.set(wx, feetY + 0.85 * sy, z)
      rig.shield.scale.set(sx, sy, sx)

      rig.comboRing.visible = f.airCombo >= 2 && f.stunTimer <= 0
      if (rig.comboRing.visible) {
        rig.comboRing.position.set(wx, feetY + 0.9, z)
        rig.comboRing.rotation.set(Math.PI / 2, 0, t * 4)
      }

      rig.crown.visible = leader > 0 && f.score === leader
      rig.crown.position.set(wx, feetY + 2.75 * CHAR_SCALE * sy + 0.45, z)
      rig.crown.rotation.y = t * 1.5
    }
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.scene3d.rigs.forEach((r) => {
      r.shadow.visible = false
      r.stars.visible = false
      r.stompGlow.visible = false
      r.shield.visible = false
      r.comboRing.visible = false
      r.crown.visible = false
    })
    this.chars.forEach((ch) => ch.root.scale.setScalar(1))
    this.scene3d.podium.placeCharacters(this.currentRanks(true), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.scene3d.introPos, this.scene3d.camPos, ease)
    this.camLook.lerpVectors(this.scene3d.introLook, this.scene3d.camLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    let ox = 0
    let oy = 0
    if (this.shakeTimer > 0) {
      const factor = this.shakeTimer / 0.24
      ox = Math.sin(this.now * 95) * this.shakeStrength * factor
      oy = Math.cos(this.now * 110) * this.shakeStrength * factor
    }
    this.engine.camera.position.set(this.camPos.x + ox, this.camPos.y + oy, this.camPos.z)
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(final = false): three.RankItem[] {
    const scores: Record<string, number> = {}
    const stats: Record<string, string> = {}
    const res = final ? this.logic.getResult() : null
    for (const f of this.logic.fighters) {
      scores[f.id] = f.score
      stats[f.id] = res?.details ? res.details[f.id] : `${f.stunTimer > 0 ? '💫' : ''}${f.score}分`
    }
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private project(v: THREE.Vector3) {
    this.tmp.copy(v).project(this.engine.camera)
    return { x: ((this.tmp.x + 1) / 2) * 1920, y: ((1 - this.tmp.y) / 2) * 1080 }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      // 結束：頒獎台＋冠軍橫幅（取代 2D 的結束橫幅）
      three.drawPodiumHud(g, '踩踩大戰頒獎典禮', this.ctx.players, this.currentRanks(true), width, height)
      const best = this.leaderScore()
      const winners = this.ctx.players.filter((p) => (this.logic.getFighter(p.id)?.score ?? 0) === best)
      const msg = winners.length === 1 ? `🏆 ${winners[0].name} 稱霸跳台！（${best} 分）` : `🏆 並列冠軍！（${best} 分）`
      draw.roundRect(g, 36, 900, 700, 72, 36, 'rgba(15,23,42,0.86)', '#ffd84d', 4)
      draw.text(g, msg, 386, 936, 32, '#ffffff', 'center', 900, 640)
      return
    }

    // 頭上：連踩標籤、斷線標記
    for (const f of this.logic.fighters) {
      const label = f.airCombo >= 2 && f.stunTimer <= 0 ? `🔥 ${f.airCombo}連踩` : f.disconnected ? '📴 斷線' : ''
      if (!label) continue
      const s = this.project(this.tmp.set(toWorldX(f.x), toWorldY(f.y + f.r) + 3.0, this.laneOf(f.id)))
      draw.text(g, label, s.x, s.y, 22, f.disconnected ? '#cbd5e1' : '#ffd84d', 'center', 900)
    }

    // 浮動得分文字
    for (const fl of this.floats) {
      const alpha = Math.max(0, 1 - fl.age / fl.life)
      const s = this.project(fl.pos)
      g.save()
      g.globalAlpha = alpha
      g.font = `900 ${fl.size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 6
      g.strokeStyle = 'rgba(15,23,42,0.85)'
      g.strokeText(fl.text, s.x, s.y)
      g.fillStyle = fl.color
      g.fillText(fl.text, s.x, s.y)
      g.restore()
    }

    // 頂部：左上標題與規則（右上留給主持人工具列）、中央倒數
    draw.roundRect(g, 30, 18, 250, 54, 27, 'rgba(15,23,42,0.68)', 'rgba(255,255,255,0.35)', 2)
    draw.text(g, '👟 踩踩大戰', 155, 46, 32, '#ffffff', 'center', 900)
    draw.roundRect(g, 30, 80, 560, 44, 22, 'rgba(15,23,42,0.68)', 'rgba(255,255,255,0.35)', 2)
    draw.text(
      g,
      `👟 踩頭 +${this.logic.stompPoints}   🔥 空中連踩 +${this.logic.stompPoints + STOMP_COMBO_BONUS}`,
      310,
      103,
      22,
      '#ffffff',
      'center',
      800,
    )
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)

    if (!this.started) {
      draw.roundRect(g, 460, 150, 1000, 96, 32, 'rgba(15,23,42,0.86)', '#ffd84d', 4)
      draw.text(g, '左右移動・按「跳！」踩對手頭頂得分！', 960, 198, 38, '#ffffff', 'center', 900)
    }

    // 底部即時排名（分數＋暈眩狀態）
    three.drawHudRankBar(g, this.ctx.players, this.currentRanks(), width, height)
  }

  getResult(): GameResult | null {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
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
  gameId: '080-stomp-battle',
  thumbnail: '👟',
  instructions: ({ stompPoints }) => [
    '左右移動，按「跳！」或往上推。落下時踩對手的頭。',
    stompPoints ? `踩頭得 ${stompPoints} 分，落地前連踩不同人得 ${stompPoints + STOMP_COMBO_BONUS} 分！` : '踩頭會彈起來，落地前連踩不同人分數更高！',
    '被踩會暈 1 秒，無敵 1.6 秒。總分最高的人贏！',
  ],
  controller: { type: 'joystick', actionButton: '跳！' },
  scoring: { unit: '分' },
  create: (ctx) => new StompBattleGame(ctx),
})
