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
import { MAX_SPEED, RockDodgeLogic, type Rock } from './logic'
import { buildRockDodgeScene, toWorldX, toWorldZ, type RockDodgeSceneRefs } from './scene3d'

const PODIUM_SEC = 5.5

interface Popup {
  x: number
  z: number
  text: string
  color: string
  bornAt: number
}

class RockDodge implements MiniGame {
  private logic!: RockDodgeLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: RockDodgeSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private podiumEnded = false
  private endMessage = ''

  private popups: Popup[] = []
  private shakeMag = 0
  private shakeUntil = 0
  private lastHudSent = -1
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projV = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new RockDodgeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.survivorBonus,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x4fa8e8,
      skyBottom: 0xffe2b8,
      fogColor: 0xf5d7a8,
      fogNear: 70,
      fogFar: 200,
      fov: 42,
    })

    this.scene3d = buildRockDodgeScene(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
    )
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(18, 36, 20)
    this.engine.sun.target.position.copy(this.scene3d.center)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const st = this.logic.players.get(p.id)!
      ch.root.position.set(toWorldX(st.x), 0, toWorldZ(st.y))
      ch.setFacing(0)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
    this.engine.render()
    this.renderHud()

    // 倒數期間：開場運鏡＋角色 idle
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.updateIntroCamera(dt)
      this.chars.forEach((ch) => ch.update(dt))
      this.scene3d.update(dt, this.preTime)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(132)
    this.ctx.sendToPlayers({
      prompt: '推搖桿閃開紅圈與黑影！活到最後就贏！',
      score: '存活中 · 0.0 秒',
      locked: false,
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.podiumStartAt !== null || input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.setInput(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  private stateForPlayer(id: string): ControllerState {
    const p = this.logic.players.get(id)
    if (!p) return { locked: true }
    const sec = this.logic.survivedSec(id).toFixed(1)
    if (p.alive) {
      return { prompt: '推搖桿閃開紅圈與黑影！', score: `存活中 · ${sec} 秒`, locked: false }
    }
    return { prompt: '💥 被落石砸中淘汰！', score: `存活 ${sec} 秒`, locked: true }
  }

  private onImpact(rock: Rock, now: number) {
    this.scene3d.landRock(rock, now)
    const isGiant = rock.size === 'giant'
    const isLarge = rock.size === 'large'
    const mag = isGiant ? 0.55 : isLarge ? 0.28 : 0.13
    if (mag >= this.shakeMag || now > this.shakeUntil) {
      this.shakeMag = mag
      this.shakeUntil = now + (isGiant ? 0.34 : 0.18)
    }
    if (isGiant) {
      this.ctx.audio.beep(85, 0.24, 'sawtooth', 0.24)
      this.ctx.audio.beep(55, 0.3, 'triangle', 0.28)
    } else if (isLarge) {
      this.ctx.audio.beep(115, 0.14, 'triangle', 0.18)
    } else {
      this.ctx.audio.beep(150, 0.09, 'triangle', 0.13)
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.podiumStartAt === null) {
      const res = this.logic.step(dt, now)

      for (const rock of res.spawned) {
        if (rock.size === 'giant') this.ctx.audio.whoosh()
      }

      for (const imp of res.impacts) {
        this.onImpact(imp.rock, now)
        for (const id of imp.eliminated) {
          const pl = this.ctx.player(id)
          const st = this.logic.players.get(id)!
          this.popups.push({
            x: toWorldX(st.x),
            z: toWorldZ(st.y),
            text: `💥 ${pl?.name ?? ''} 淘汰！`,
            color: '#ff3b30',
            bornAt: now,
          })
          this.particles.spawnSparks(toWorldX(st.x), 1.2, toWorldZ(st.y), 0xffd23f, 10)
          this.ctx.audio.hit()
          this.ctx.audio.fail()
          this.ctx.sendToPlayers(this.stateForPlayer(id), [id])
        }
      }

      // 存活玩家手機每秒更新一次存活秒數
      if (!res.ended && now - this.lastHudSent >= 1) {
        this.lastHudSent = now
        const aliveIds = this.logic.alivePlayers().map((p) => p.id)
        if (aliveIds.length > 0) {
          this.ctx.sendToPlayers({ score: `存活中 · ${now.toFixed(1)} 秒` }, aliveIds)
        }
      }

      this.popups = this.popups.filter((p) => now - p.bornAt < 1.2)

      if (res.ended || this.logic.isOver(now)) {
        this.enterPodium(now)
      } else {
        this.scene3d.syncRocks(this.logic.rocks, now)
        this.syncCharacters(safeDt, now)
        this.scene3d.update(safeDt, now)
        this.particles.update(safeDt)
        this.updatePlayCamera(safeDt, now)
      }
    } else if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.scene3d.update(safeDt, now)
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC && !this.podiumEnded) {
        this.podiumEnded = true
        this.ctx.end()
      }
    } else {
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private syncCharacters(dt: number, now: number) {
    this.ctx.players.forEach((p) => {
      const st = this.logic.players.get(p.id)
      const ch = this.chars.get(p.id)
      if (!st || !ch) return
      const wx = toWorldX(st.x)
      const wz = toWorldZ(st.y)
      const dz = this.scene3d.dizzy.get(p.id)

      if (st.alive) {
        // 角色腳底 = 邏輯判定中心點
        ch.root.position.set(wx, 0, wz)
        const sp = Math.hypot(st.vx, st.vy)
        if (sp > 40) {
          ch.setFacing(Math.atan2(st.vx, st.vy))
          ch.setAnimation('run', 0.7 + (sp / MAX_SPEED) * 1.1)
        } else {
          ch.setAnimation('idle', 1)
        }
        ch.update(dt)
        return
      }

      // 被砸中：倒地（側躺）＋頭上暈眩星星
      const since = now - (st.eliminatedAt ?? now)
      const side = p.id.charCodeAt(p.id.length - 1) % 2 === 0 ? 1 : -1
      const targetRot = side * 1.45
      ch.root.rotation.z = THREE.MathUtils.lerp(ch.root.rotation.z, targetRot, Math.min(1, dt * 10))
      const rz = ch.root.rotation.z
      ch.root.position.set(wx + Math.sin(rz) * 0.85, Math.abs(Math.sin(rz)) * 0.32, wz)
      ch.setAnimation(since < 0.45 ? 'hit' : 'lose', 1)
      ch.setLabelVisible(since < 2.5)
      if (dz) {
        dz.visible = since < 4
        dz.position.set(wx, 1.0, wz)
      }
      ch.update(dt)
    })
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.success()
    this.ctx.audio.victory()
    const alive = this.logic.alivePlayers()
    this.endMessage =
      alive.length === 1 && this.ctx.players.length >= 2
        ? `🏆 ${this.ctx.player(alive[0].id)?.name ?? ''} 最後生還！`
        : '⏱️ 時間到！'
    this.ctx.sendToPlayers({ prompt: this.endMessage, locked: true })

    this.scene3d.dizzy.forEach((g) => {
      g.visible = false
    })
    this.chars.forEach((ch) => {
      ch.root.rotation.set(0, 0, 0)
      ch.setLabelVisible(true)
    })
    this.scene3d.podium.placeCharacters(this.currentRanks(), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.scene3d.introCamPos, this.scene3d.camPos, ease)
    this.camLook.lerpVectors(this.scene3d.introCamLook, this.scene3d.camLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, now: number) {
    const k = Math.min(1, dt * 6)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    let sx = 0
    let sy = 0
    if (now < this.shakeUntil && this.shakeMag > 0) {
      const amp = this.shakeMag * Math.min(1, (this.shakeUntil - now) / 0.34)
      sx = (Math.sin(now * 95) * 0.7 + Math.cos(now * 143) * 0.3) * amp
      sy = Math.cos(now * 115) * amp
    }
    this.engine.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z)
    this.engine.camera.lookAt(this.camLook.x + sx * 0.5, this.camLook.y + sy * 0.5, this.camLook.z)
  }

  private currentRanks(): three.RankItem[] {
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const st = this.logic.players.get(p.id)
      const sec = this.logic.survivedSec(p.id).toFixed(1)
      stats[p.id] = st?.alive ? `存活 ${sec}s` : `💀 ${sec}s`
    })
    if (this.podiumStartAt !== null) {
      return three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    }
    return three.rankByScores(this.ctx.players, this.logic.scores(), stats)
  }

  /** 3D 世界座標 → HUD（1920×1080）座標 */
  private project(x: number, y: number, z: number) {
    this.projV.set(x, y, z).project(this.engine.camera)
    return { x: (this.projV.x + 1) * 960, y: (1 - this.projV.y) * 540, visible: this.projV.z < 1 }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()
    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '落石閃避頒獎典禮', this.ctx.players, ranks, width, height)
      if (this.endMessage) {
        draw.roundRect(g, 660, 116, 600, 56, 28, 'rgba(15,23,42,0.8)', '#fde047', 3)
        draw.text(g, this.endMessage, 960, 144, 28, '#fde047')
      }
      return
    }

    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 左上：標題＋存活人數
    draw.roundRect(g, 28, 22, 520, 52, 26, 'rgba(42,24,12,0.78)', '#ffc12e', 3)
    draw.text(g, '🪨 落石閃避', 52, 48, 28, '#fff', 'left', 900)
    draw.text(g, `存活 ${this.logic.aliveCount()} / ${this.ctx.players.length} 人`, 526, 48, 24, '#3ddc84', 'right', 800)

    // 巨型落石警告
    for (const rock of this.logic.rocks) {
      if (rock.size !== 'giant') continue
      const t = (this.now - rock.spawnAt) / rock.warnDur
      if (t > 0.85) continue
      const sp = this.project(toWorldX(rock.x), 0.1, toWorldZ(rock.y))
      if (!sp.visible) continue
      draw.text(g, '⚠️', sp.x, sp.y, 52 + Math.sin(this.now * 18) * 6, '#fff')
    }

    // 淘汰浮動文字
    for (const pp of this.popups) {
      const age = (this.now - pp.bornAt) / 1.2
      const sp = this.project(pp.x, 2.4 + age * 1.6, pp.z)
      if (!sp.visible) continue
      g.save()
      g.globalAlpha = Math.max(0, 1 - age)
      draw.text(g, pp.text, sp.x, sp.y, 38, '#fff')
      draw.text(g, pp.text, sp.x, sp.y, 35, pp.color)
      g.restore()
    }

    if (!this.started) {
      draw.roundRect(g, 560, 420, 800, 140, 28, 'rgba(42,24,12,0.82)', '#ffc12e', 5)
      draw.text(g, '🪨 閃開紅圈與落石黑影！', 960, 472, 46, '#fff')
      draw.text(g, `活到最後或最後生還者額外 +${this.logic.survivorBonus} 分`, 960, 524, 28, '#ffd23f')
    }

    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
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

  onPlayerReconnected(playerId: string) {
    if (!this.started) return
    if (this.podiumStartAt !== null) {
      this.ctx.sendToPlayers({ prompt: this.endMessage, locked: true }, [playerId])
      return
    }
    this.ctx.sendToPlayers(this.stateForPlayer(playerId), [playerId])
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
  gameId: '061-rock-dodge',
  thumbnail: '🪨',
  instructions: ({ survivorBonus }) => [
    '推手機搖桿在峽谷裡自由閃避，別被別人擠進危險區！',
    '地面出現逐漸變紅的落點陰影時，岩石馬上就要從天上砸下來',
    '隨時間推移落石越來越密，還會有巨型落石從天而降',
    `存活秒數即為分數，撐到最後或最後生還者${survivorBonus === undefined ? '另有加分' : survivorBonus ? `額外 +${survivorBonus} 分` : '沒有額外加分'}！`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new RockDodge(ctx),
})
