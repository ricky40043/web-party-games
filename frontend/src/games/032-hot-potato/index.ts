import * as THREE from 'three'
import { palmsOn } from '@/animations/holds'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { FUSE_MIN_MS, FUSE_MAX_MS, HotPotatoLogic, type PotatoEvent } from './logic'
import { buildVolcanoArena, type VolcanoArenaRefs } from './scene3d'

const PODIUM_SEC = 5.5
const PASS_DURATION = 0.24

interface BlastAnim {
  at: number
  from: THREE.Vector3
  to: THREE.Vector3
}

class HotPotato implements MiniGame {
  private logic!: HotPotatoLogic
  private engine!: three.PartyThreeEngine
  private arena!: VolcanoArenaRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  // 演出狀態
  private passAnim = { from: '', to: '', at: -9 }
  private boom: { victim: string; at: number; timeUp: boolean; pos: THREE.Vector3 } | null = null
  private roundBanner = -9
  private nextTick = 0
  private sparkAcc = 0
  private shakeTime = 0
  private throwUntil = new Map<string, number>()
  private blastAnims = new Map<string, BlastAnim>()
  private cheerUntil = -9

  // 頒獎台與相機
  private podiumStartAt: number | null = null
  private podiumRanks: three.RankItem[] = []
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private bombWorldPos = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new HotPotatoLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration * 1000,
      this.ctx.random,
      (this.ctx.options?.fusePercent ?? 100) / 100,
    )

    // 1. 建立暖橘暮色火山派對 Three.js 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x7c2d12,
      skyBottom: 0xfdba74,
      fogColor: 0xfb923c,
      fogNear: 58,
      fogFar: 175,
      fov: 45,
    })

    // 2. 建立 3D 火山派對圓形競技場
    this.arena = buildVolcanoArena(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.arena.root)

    // 3. 3D 粒子系統（引信火星、爆炸濃煙與火星、頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 共用 3D 頒獎台（置於遠處，賽後切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 82))
    this.engine.scene.add(this.podium.group)

    // 5. 建立 1～8 隻 Low Poly 3D 動物選手，均勻圍成大圓面向圓心
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const slot = this.arena.slots.get(p.id)
      if (slot) {
        ch.root.position.copy(slot.seatPos)
        ch.setFacing(slot.facing)
      }
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽鏡頭
    const r = this.arena.seatRadius
    this.camPos.set(0, 12.5 + r * 0.95, 13.5 + r * 1.45)
    this.camLook.set(0, 1.0, 0)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前預覽運鏡（倒數期間展示活生生的 3D 火山舞台與呼吸中的動物）
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.arena.updateAmbient(dt, this.preTime)
      this.arena.setHolderHighlight(null, this.logic.alive, this.preTime, 0)
      this.chars.forEach((ch) => ch.update(dt))
      this.updateIntroCamera(dt)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(150)
    this.handle(this.logic.begin(0))
  }

  /** 把輸入發生時刻換算成遊戲時間毫秒（扣掉網路延遲） */
  private inputGameMs(input: PlayerInput) {
    const lag = Math.max(0, this.ctx.now() - this.ctx.inputTime(input))
    return Math.max(0, this.ctx.gameTime() * 1000 - lag)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    if (this.podiumStartAt !== null) return
    const ev = this.logic.press(input.playerId, this.inputGameMs(input))
    if (ev) this.handle([ev])
  }

  private name(id: string) {
    return this.ctx.player(id)?.name ?? ''
  }

  /** 取得玩家手持炸彈時的世界錨點（靠向圓心，避免穿模或擋臉） */
  private bombAnchor(playerId: string): THREE.Vector3 {
    const slot = this.arena.slots.get(playerId)
    if (!slot) return new THREE.Vector3(0, 1.6, 0)
    const dir = new THREE.Vector3(-slot.seatPos.x, 0, -slot.seatPos.z)
    if (dir.lengthSq() > 0.0001) dir.normalize()
    return new THREE.Vector3(
      slot.seatPos.x + dir.x * 1.18,
      slot.seatPos.y + 1.48,
      slot.seatPos.z + dir.z * 1.18,
    )
  }

  private handle(events: PotatoEvent[]) {
    for (const ev of events) {
      if (ev.type === 'round') {
        this.roundBanner = this.now
        this.passAnim = { from: ev.holder, to: ev.holder, at: -9 }
        this.ctx.audio.beep(660, 0.15, 'triangle', 0.12)
        const others = [...this.logic.alive].filter((id) => id !== ev.holder)
        this.ctx.sendToPlayers({ prompt: '💣 快按！傳出去！', locked: false }, [ev.holder])
        if (others.length) {
          this.ctx.sendToPlayers(
            { prompt: `第 ${ev.round} 輪：炸彈在 ${this.name(ev.holder)} 手上…`, locked: true },
            others,
          )
        }
      } else if (ev.type === 'pass') {
        this.passAnim = { from: ev.from, to: ev.to, at: this.now }
        this.throwUntil.set(ev.from, this.now + 0.42)
        this.ctx.audio.whoosh()
        this.ctx.audio.beep(540, 0.055, 'triangle', 0.06)
        this.ctx.sendToPlayers({ prompt: '傳出去了！等一下…', locked: true }, [ev.from])
        this.ctx.sendToPlayers({ prompt: '💣 快按！傳出去！', locked: false }, [ev.to])
      } else if (ev.type === 'explode') {
        const slot = this.arena.slots.get(ev.victim)
        const boomPos = this.bombAnchor(ev.victim)
        this.boom = { victim: ev.victim, at: this.now, timeUp: ev.timeUp, pos: boomPos }
        this.shakeTime = 0.78
        this.cheerUntil = this.now + 1.15

        if (slot) {
          this.blastAnims.set(ev.victim, {
            at: this.now,
            from: slot.seatPos.clone(),
            to: slot.outPos.clone(),
          })
        }

        // 爆炸火星與濃煙粒子噴發
        this.particles.spawnSparks(boomPos.x, boomPos.y + 0.3, boomPos.z, 0xff4500, 26)
        this.particles.spawnSparks(boomPos.x, boomPos.y + 0.45, boomPos.z, 0xfef08a, 18)
        this.particles.spawnDust(boomPos.x, boomPos.y, boomPos.z, 16)

        // 震撼爆炸音效
        this.ctx.audio.fail()
        this.ctx.audio.hit()
        this.ctx.audio.beep(92, 0.36, 'sawtooth', 0.14)

        this.ctx.sendToPlayers({ prompt: `💥 爆炸了！你在第 ${ev.round} 輪出局`, locked: true }, [ev.victim])
        const others = [...this.logic.alive]
        if (others.length && !this.logic.isOver()) {
          this.ctx.sendToPlayers(
            { prompt: `${this.name(ev.victim)} 出局！下一輪準備…`, locked: true },
            others,
          )
        }
      } else if (ev.type === 'over') {
        const alive = [...this.logic.alive]
        if (alive.length) {
          this.ctx.sendToPlayers({ prompt: '🏆 你活下來了！', locked: true }, alive)
        }
        if (this.podiumStartAt === null) {
          this.enterPodium(this.now)
        }
      }
    }
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.arena.bomb.root.visible = false
    this.arena.explosion.root.visible = false
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    this.podiumRanks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    // 重置角色姿態再交由 PodiumRig 擺放
    this.chars.forEach((ch) => {
      ch.root.rotation.set(0, 0, 0)
      ch.root.scale.setScalar(1)
    })
    this.podium.placeCharacters(this.podiumRanks, this.chars, this.particles)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    const ms = now * 1000

    if (this.podiumStartAt === null) {
      this.handle(this.logic.tick(ms))
    }

    if (this.podiumStartAt !== null) {
      // ── 3D 頒獎台演出階段（3.0 秒） ──
      const elapsed = now - this.podiumStartAt
      this.arena.updateAmbient(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      // ── 比賽進行中 ──
      const left = this.logic.fuseLeft(ms)
      const urgency = this.logic.phase === 'playing' ? THREE.MathUtils.clamp(1 - left / (FUSE_MAX_MS * this.logic.fuseFactor), 0, 1) : 0

      // 引信滴答聲：越接近爆炸越急促
      if (this.logic.phase === 'playing' && now >= this.nextTick) {
        if (left < 2000) {
          this.ctx.audio.beep(1120, 0.04, 'square', 0.075)
          this.nextTick = now + 0.16
        } else if (left < 4000) {
          this.ctx.audio.beep(980, 0.045, 'sine', 0.065)
          this.nextTick = now + 0.25
        } else if (left < 6500) {
          this.ctx.audio.tick()
          this.nextTick = now + 0.45
        } else {
          this.ctx.audio.tick()
          this.nextTick = now + 0.7
        }
      }

      this.arena.updateAmbient(safeDt, now)
      this.arena.setHolderHighlight(
        this.logic.phase === 'playing' ? this.logic.holder : null,
        this.logic.alive,
        now,
        urgency,
      )
      this.updateBomb3D(safeDt, urgency)
      this.updateCharacters3D(safeDt, urgency)

      // 爆炸火球衝擊波
      if (this.boom) {
        this.arena.updateExplosion(now - this.boom.at, this.boom.pos)
      } else {
        this.arena.updateExplosion(null, this.bombWorldPos)
      }

      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - safeDt)
      }

      this.particles.update(safeDt)
      this.updateArenaCamera(safeDt)
    } else {
      // 尚未 start（例如初始首幀繪製）
      this.arena.updateAmbient(0, 0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private updateBomb3D(dt: number, urgency: number) {
    const bomb = this.arena.bomb
    if (this.logic.phase !== 'playing' || !this.logic.holder) {
      bomb.root.visible = false
      return
    }
    bomb.root.visible = true

    const toPos = this.bombAnchor(this.logic.holder)
    const fromPos = this.passAnim.from ? this.bombAnchor(this.passAnim.from) : toPos
    const k = THREE.MathUtils.clamp((this.now - this.passAnim.at) / PASS_DURATION, 0, 1)

    if (k < 1) {
      // 高拋物線在 3D 空間飛向目標玩家
      const arcH = 3.1
      this.bombWorldPos.lerpVectors(fromPos, toPos, k)
      this.bombWorldPos.y += Math.sin(k * Math.PI) * arcH
      bomb.root.position.copy(this.bombWorldPos)
      // 空中翻滿兩圈，落到手上時剛好直立，引信不會掃過拿的人
      bomb.root.rotation.x = k * Math.PI * 4
      bomb.root.rotation.z = Math.sin(k * Math.PI) * 0.5
    } else {
      // 持彈者手中上下輕晃 + 隨緊張度劇烈抖動
      const bob = Math.sin(this.now * (5 + urgency * 10)) * 0.14
      const jitterAmp = urgency > 0.45 ? (urgency - 0.45) * 0.34 : 0
      const jx = jitterAmp ? Math.sin(this.now * 58) * jitterAmp : 0
      const jz = jitterAmp ? Math.cos(this.now * 51) * jitterAmp : 0
      this.bombWorldPos.set(toPos.x + jx, toPos.y + bob, toPos.z + jz)
      bomb.root.position.copy(this.bombWorldPos)
      bomb.root.rotation.x = 0
      bomb.root.rotation.z = 0
      bomb.root.rotation.y += dt * (1.8 + urgency * 4.5)
    }

    this.arena.updateBombVisual(this.now, urgency, k >= 1)

    // 持續從引信尖端噴出火星粒子
    this.sparkAcc += dt
    const interval = 0.08 - urgency * 0.045
    if (this.sparkAcc >= interval) {
      this.sparkAcc = 0
      const tipWorld = bomb.tipLocal.clone().applyMatrix4(bomb.root.matrixWorld)
      const color = this.ctx.random() > 0.45 ? 0xfef08a : 0xff5722
      this.particles.spawnSparks(tipWorld.x, tipWorld.y, tipWorld.z, color, urgency > 0.6 ? 3 : 1)
    }
  }

  private updateCharacters3D(dt: number, urgency: number) {
    this.ctx.players.forEach((p) => {
      const ch = this.chars.get(p.id)
      const slot = this.arena.slots.get(p.id)
      if (!ch || !slot) return

      const alive = this.logic.alive.has(p.id)
      const blast = this.blastAnims.get(p.id)

      if (!alive && blast) {
        const age = this.now - blast.at
        if (age < 0.22) {
          ch.root.position.copy(blast.from)
          ch.setAnimation('hit', 1.5)
        } else if (age < 0.95) {
          const k = (age - 0.22) / 0.73
          ch.root.position.lerpVectors(blast.from, blast.to, k)
          ch.root.position.y += Math.sin(k * Math.PI) * 3.1
          ch.setAnimation('fall', 1.4)
        } else {
          ch.root.position.copy(blast.to)
          ch.setAnimation('lose', 1)
        }
        ch.setLabelVisible(false)
      } else if (!alive) {
        ch.root.position.copy(slot.outPos)
        ch.setAnimation('lose', 1)
        ch.setLabelVisible(false)
      } else {
        ch.root.position.copy(slot.seatPos)
        ch.setFacing(slot.facing)
        ch.setLabelVisible(true)

        const throwing = (this.throwUntil.get(p.id) ?? -9) > this.now
        const cheering = this.cheerUntil > this.now
        const holding = this.logic.phase === 'playing' && this.logic.holder === p.id

        if (throwing) {
          ch.setAnimation('release', 1.8)
        } else if (cheering) {
          ch.setAnimation('jump', 1.25)
        } else if (holding) {
          ch.setAnimation('idle', 1.5 + urgency * 2.2)
        } else {
          ch.setAnimation('idle', 1)
        }
        // 炸彈飛到手上後雙手捧住它；丟出去就放開
        if (holding && !throwing && this.now - this.passAnim.at >= PASS_DURATION)
          palmsOn(ch, this.bombWorldPos, 0.68 * Math.min(1.25, this.arena.bomb.root.scale.x), this.bombWorldPos.y)
        else ch.pin(null)
      }

      ch.update(dt)
    })
  }

  private updateIntroCamera(dt: number) {
    const r = this.arena.seatRadius
    const orbit = Math.sin(this.preTime * 0.6) * 0.28
    const dist = 12.8 + r * 1.42
    const height = 10.2 + r * 0.85
    const desiredPos = new THREE.Vector3(Math.sin(orbit) * dist, height, Math.cos(orbit) * dist)
    const desiredLook = new THREE.Vector3(0, 0.9, 0)
    this.camPos.lerp(desiredPos, Math.min(1, dt * 4))
    this.camLook.lerp(desiredLook, Math.min(1, dt * 4))
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private updateArenaCamera(dt: number) {
    const r = this.arena.seatRadius
    const dist = 11.8 + r * 1.4
    const height = 9.6 + r * 0.86

    // 鏡頭微微偏向目前拿炸彈的玩家，保留全景清晰又增加臨場感
    let focusX = 0
    let focusZ = 0
    if (this.logic.phase === 'playing' && this.logic.holder) {
      const slot = this.arena.slots.get(this.logic.holder)
      if (slot) {
        focusX = slot.seatPos.x * 0.16
        focusZ = slot.seatPos.z * 0.14
      }
    }

    const desiredPos = new THREE.Vector3(focusX * 1.15, height, dist + focusZ * 0.55)
    const desiredLook = new THREE.Vector3(focusX * 0.6, 0.85, focusZ * 0.5)
    const k = Math.min(1, dt * 4.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)

    // 爆炸劇烈震動
    let sx = 0
    let sy = 0
    let sz = 0
    if (this.shakeTime > 0) {
      const amp = (this.shakeTime / 0.78) * 0.85
      sx = (this.ctx.random() - 0.5) * 2 * amp
      sy = (this.ctx.random() - 0.5) * 2 * amp
      sz = (this.ctx.random() - 0.5) * 2 * amp
    }

    this.engine.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z + sz)
    this.engine.camera.lookAt(this.camLook.x + sx * 0.35, this.camLook.y + sy * 0.35, this.camLook.z)
  }

  private buildLiveRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const details: Record<string, string> = {}
    for (const p of this.ctx.players) {
      const outR = this.logic.eliminatedRound.get(p.id)
      if (outR !== undefined) {
        details[p.id] = `💀 第${outR}輪`
      } else if (this.logic.phase === 'playing' && this.logic.holder === p.id) {
        details[p.id] = '💣 持彈'
      } else {
        details[p.id] = '❤️ 存活'
      }
    }
    return three.rankByScores(this.ctx.players, scores, details)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '燙手山芋頒獎典禮', this.ctx.players, this.podiumRanks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 左上角狀態膠囊（y >= 86 避免與主持人工具列重疊）
    const total = this.ctx.players.length
    const alive = this.logic.alive.size
    const roundLabel = this.logic.round > 0 ? `第 ${this.logic.round} 輪` : '準備開炸'
    draw.roundRect(g, 36, 92, 340, 54, 27, 'rgba(15, 23, 42, 0.82)', '#fb923c', 3.5)
    draw.text(g, `💣 ${roundLabel} · 存活 ${alive}/${total}`, 206, 120, 24, '#fef08a')

    // 3. 上方事件橫幅（y = 92，不擋住中央 3D 競技場）
    if (this.boom && this.now - this.boom.at < 1.85) {
      const age = this.now - this.boom.at
      const alpha = age > 1.35 ? Math.max(0, (1.85 - age) / 0.5) : 1
      g.save()
      g.globalAlpha = alpha
      draw.roundRect(g, 580, 92, 760, 68, 34, 'rgba(127, 29, 29, 0.88)', '#facc15', 4.5)
      draw.text(
        g,
        `💥 ${this.name(this.boom.victim)} 出局！${this.boom.timeUp ? '（時間到）' : ''}`,
        960,
        127,
        36,
        '#fef08a',
      )
      g.restore()
    } else if (this.now - this.roundBanner < 1.3 && this.logic.phase === 'playing') {
      const age = this.now - this.roundBanner
      const alpha = age > 0.9 ? Math.max(0, (1.3 - age) / 0.4) : 1
      g.save()
      g.globalAlpha = alpha
      draw.roundRect(g, 610, 92, 700, 66, 33, 'rgba(15, 23, 42, 0.84)', '#fb923c', 4)
      draw.text(g, `🔥 第 ${this.logic.round} 輪開始！拿到炸彈快按！`, 960, 126, 34, '#fde047')
      g.restore()
    } else if (this.logic.phase === 'between') {
      draw.roundRect(g, 640, 92, 640, 62, 31, 'rgba(15, 23, 42, 0.8)', '#fb923c', 3.5)
      draw.text(g, `剩 ${alive} 人，下一輪準備中…`, 960, 124, 32, '#fef3c7')
    } else if (!this.started) {
      draw.roundRect(g, 640, 92, 640, 62, 31, 'rgba(15, 23, 42, 0.8)', '#fb923c', 3.5)
      draw.text(g, '🌋 火山競技場就位 · 炸彈準備中…', 960, 124, 30, '#fef08a')
    }

    // 4. 底部即時排名與狀態膠囊條（2～8 人緊湊防重疊）
    three.drawHudRankBar(g, this.ctx.players, this.buildLiveRanks(), width, height)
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
    this.logic.setConnected(playerId, false)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.setConnected(playerId, true)
    const holding = this.logic.phase === 'playing' && this.logic.holder === playerId
    const out = !this.logic.alive.has(playerId)
    this.ctx.sendToPlayers(
      { prompt: out ? '💥 你已出局' : holding ? '💣 快按！傳出去！' : '等炸彈…', locked: !holding },
      [playerId],
    )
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
  gameId: '032-hot-potato',
  thumbnail: '💣',
  instructions: ({ fusePercent }) => [
    '炸彈在大家之間順時針傳遞，手機顯示「快按！」時按一下就傳給下一位',
    (fusePercent ? `引信 ${FUSE_MIN_MS*fusePercent/100000}～${FUSE_MAX_MS*fusePercent/100000} 秒，` : '引信長短隨機，') + '爆炸時拿著的人出局，時間到也會爆炸',
    '每輪重新開始，剩最後一人勝出；出局越晚名次越好',
  ],
  controller: { type: 'single-button', label: '傳！' },
  scoring: { unit: '輪' },
  create: (ctx) => new HotPotato(ctx),
})
