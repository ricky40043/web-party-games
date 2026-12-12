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
import { BASE_SCROLL_SPEED, BOULDER_CY, BoulderEscapeLogic, SURVIVOR_BONUS } from './logic'
import {
  BOULDER_R_W,
  buildBoulderEscapeScene,
  toWorldX,
  toWorldZ,
  WORLD_SCALE,
  type BoulderEscapeSceneRefs,
} from './scene3d'

const SCORE_SYNC_INTERVAL = 0.5
const PODIUM_SEC = 5.5
const END_HOLD_SEC = 1.2

class BoulderEscapeGame implements MiniGame {
  private logic!: BoulderEscapeLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: BoulderEscapeSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private facing = new Map<string, number>()
  /** 被碾扁的角色：跟著路面往後流動 */
  private flattened = new Map<string, { x: number; z: number; age: number }>()
  private itemObjs = new Map<number, THREE.Object3D>()
  private hud!: Canvas2D

  private started = false
  private destroyed = false
  private now = 0
  private preTime = 0
  private preLastMs = 0
  private endedAt: number | null = null
  private podiumStartAt: number | null = null
  private endCalled = false
  private shakeBoost = 0
  private dustAcc = 0
  private lastScroll = 0

  private lastScoreSync = -1
  private lastHitSound = -1
  private lastMudSound = -1
  private lastBoostSound = -1

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmpV = new THREE.Vector3()
  private tmpA = new THREE.Vector3()
  private tmpB = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BoulderEscapeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.survivorBonus,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x4dabf7,
      skyBottom: 0xfff3e0,
      fogColor: 0xfde9d0,
      fogNear: 55,
      fogFar: 150,
      fov: 42,
    })
    this.scene3d = buildBoulderEscapeScene(this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(-14, 34, 10)
    this.engine.sun.target.position.set(0, 0, 0)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const ps = this.logic.players[i]
      if (ps) ch.root.position.set(toWorldX(ps.body.y), 0, toWorldZ(ps.body.x))
      ch.setFacing(Math.PI) // 面向前方（-Z）
      this.facing.set(p.id, Math.PI)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.syncItems()
    this.syncBoulder()
    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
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
      this.updateIntroCamera(dt)
      this.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private alivePrompt() {
    return '往上推搖桿往前狂奔、左右閃避樹樁岩石與泥潭，踩金色箭頭加速！'
  }

  start() {
    this.started = true
    this.lastScoreSync = 0
    this.ctx.audio.go()
    this.ctx.audio.startBgm(140)
    this.ctx.sendToPlayers({ prompt: this.alivePrompt(), locked: false, score: '存活 0.0 秒' })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    const sx = Number(d.x) || 0
    const sy = Number(d.y) || 0
    // 3D 鏡頭在後方：搖桿「上」= 往前（logic 的 +x），搖桿「右」= 畫面右（logic 的 +y 車道）
    // logic 使用 physics.steer（stickY 往上為正、套用時取負），所以車道方向傳入 -sx
    this.logic.setInput(input.playerId, sy, -sx)
  }

  update(dt: number, now: number) {
    this.now = now
    const fxDt = Math.min(Math.max(dt, 0), 0.05)
    this.shakeBoost = Math.max(0, this.shakeBoost - fxDt * 2.8)

    if (this.started && !this.logic.finished) {
      const events = this.logic.step(fxDt, now)

      for (const b of events.boosted) {
        this.particles.spawnSparks(toWorldX(b.y), 0.6, toWorldZ(b.x), 0xffd43b, 10)
        if (now - this.lastBoostSound >= 0.08) {
          this.lastBoostSound = now
          this.ctx.audio.beep(780, 0.1, 'triangle', 0.18)
          this.ctx.audio.whoosh()
        }
      }
      for (const m of events.mudEntered) {
        this.particles.spawnDust(toWorldX(m.y), 0.05, toWorldZ(m.x), 4)
        if (now - this.lastMudSound >= 0.14) {
          this.lastMudSound = now
          this.ctx.audio.beep(180, 0.09, 'sine', 0.14)
        }
      }
      let playHit = events.crateHits.length > 0
      for (const col of events.collisions) {
        if (col.impact > 75) {
          this.particles.spawnSparks(toWorldX(col.y), 1.0, toWorldZ(col.x), 0xfff3bf, 4)
          playHit = true
        }
      }
      if (playHit && now - this.lastHitSound >= 0.12) {
        this.lastHitSound = now
        this.ctx.audio.hit()
      }
      for (const pid of events.eliminated) {
        this.shakeBoost = 1
        this.ctx.audio.fail()
        const ps = this.logic.players.find((p) => p.id === pid)
        const rp = this.ctx.player(pid)
        if (ps) {
          const x = toWorldX(ps.body.y)
          const z = toWorldZ(ps.body.x)
          this.flattened.set(pid, { x, z, age: 0 })
          this.particles.spawnSparks(x, 0.8, z, rp ? new THREE.Color(rp.hex).getHex() : 0xff8787, 14)
          this.particles.spawnDust(x, 0.1, z, 8)
        }
        const sec = ps ? this.logic.survivedSeconds(ps, now).toFixed(1) : '0.0'
        this.ctx.sendToPlayers({ prompt: '被巨石碾過了！等待本局結束…', locked: true, score: `淘汰 ${sec} 秒` }, [pid])
      }
      if (!events.justFinished && now - this.lastScoreSync >= SCORE_SYNC_INTERVAL) {
        this.lastScoreSync = now
        const aliveIds = this.logic.players.filter((p) => p.alive).map((p) => p.id)
        if (aliveIds.length > 0) this.ctx.sendToPlayers({ score: `存活 ${now.toFixed(1)} 秒` }, aliveIds)
      }
      if (events.justFinished) this.ctx.audio.success()
    }

    if (this.started && this.logic.finished && this.endedAt === null) this.endedAt = now
    if (this.endedAt !== null && this.podiumStartAt === null && now - this.endedAt >= END_HOLD_SEC) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.podium.updateCamera(this.engine.camera, fxDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(fxDt))
      this.particles.update(fxDt)
      if (elapsed >= PODIUM_SEC && !this.endCalled) {
        this.endCalled = true
        this.ctx.end()
      }
    } else if (this.started) {
      // 路面流動量 = logic 實際捲動距離
      const dScroll = this.logic.scrollOffset - this.lastScroll
      this.lastScroll = this.logic.scrollOffset
      this.scene3d.scrollDecor(dScroll * WORLD_SCALE)
      this.syncItems()
      this.syncBoulder()
      this.syncCharacters(fxDt, dScroll * WORLD_SCALE)
      if (!this.logic.finished) this.emitDust(fxDt)
      this.updatePlayCamera(fxDt)
      this.particles.update(fxDt)
    } else {
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  /** logic 物件 ↔ 3D 物件（依 id 建立、移動、移除） */
  private syncItems() {
    const seen = new Set<number>()
    for (const item of this.logic.items) {
      seen.add(item.id)
      let obj = this.itemObjs.get(item.id)
      if (!obj) {
        obj = this.scene3d.createItem(item)
        this.itemObjs.set(item.id, obj)
      }
      obj.position.set(toWorldX(item.y + item.h / 2), 0, toWorldZ(item.x + item.w / 2))
      // 滾石碾過障礙：鏡頭震一下、噴碎屑，物件被壓扁
      if (item.x + item.w / 2 < this.logic.boulderFrontX - 40) {
        if (!obj.userData.crushed && item.kind === 'crate' && this.started) {
          obj.userData.crushed = true
          this.shakeBoost = Math.max(this.shakeBoost, 0.45)
          this.particles.spawnDust(obj.position.x, 0.3, obj.position.z, 6)
          this.particles.spawnSparks(obj.position.x, 0.8, obj.position.z, 0xa47148, 6)
        }
        obj.scale.y = Math.max(0.12, obj.scale.y - 0.12)
      }
    }
    for (const [id, obj] of this.itemObjs) {
      if (!seen.has(id)) {
        this.scene3d.itemLayer.remove(obj)
        this.itemObjs.delete(id)
      }
    }
  }

  private syncBoulder() {
    const L = this.logic
    const b = this.scene3d.boulder
    b.position.set(toWorldX(BOULDER_CY), BOULDER_R_W, toWorldZ(L.boulderCenterX()))
    // 往前（-Z）滾動：繞 X 軸負向旋轉
    this.scene3d.boulderSpin.rotation.x = -L.boulderAngle
  }

  private emitDust(dt: number) {
    const L = this.logic
    this.dustAcc += dt * (14 + (L.scrollSpeed(this.now) - BASE_SCROLL_SPEED) * 0.05)
    const frontZ = toWorldZ(L.boulderFrontX)
    while (this.dustAcc >= 1) {
      this.dustAcc -= 1
      const x = (this.ctx.random() - 0.5) * BOULDER_R_W * 1.6
      this.particles.spawnDust(x, 0.1, frontZ + 0.6 + this.ctx.random() * 0.8, 1)
    }
  }

  private syncCharacters(dt: number, dz: number) {
    for (const ps of this.logic.players) {
      const ch = this.chars.get(ps.id)
      if (!ch) continue
      if (ps.alive) {
        ch.root.position.set(toWorldX(ps.body.y), 0, toWorldZ(ps.body.x))
        // 2D 速度 (vx, vy) → 3D (X=vy, Z=-vx)
        const wx = ps.body.vy
        const wz = -ps.body.vx
        const sp = Math.hypot(wx, wz)
        if (sp > 30) {
          const target = Math.atan2(wx, wz)
          const cur = this.facing.get(ps.id) ?? target
          let diff = target - cur
          while (diff > Math.PI) diff -= Math.PI * 2
          while (diff < -Math.PI) diff += Math.PI * 2
          const f = cur + diff * Math.min(1, dt * 12)
          this.facing.set(ps.id, f)
          ch.setFacing(f)
        }
        const speedMul = ps.boostTimer > 0 ? 2.2 : ps.inMud ? 0.6 : 1
        ch.setAnimation(sp > 40 ? 'run' : 'idle', sp > 40 ? (0.8 + Math.min(1.3, sp / 360)) * speedMul : 1)
        if (ps.boostTimer > 0 && this.ctx.random() < 0.4) {
          this.particles.spawnSparks(ch.root.position.x, 0.5, ch.root.position.z + 0.5, 0xffe066, 1)
        }
      } else {
        const f = this.flattened.get(ps.id)
        if (f) {
          // 被碾扁：壓成薄片，跟著路面往鏡頭方向流走
          f.age += dt
          f.z += dz
          const k = Math.min(1, f.age / 0.12)
          ch.root.scale.set(1 + 0.5 * k, 1 - 0.85 * k, 1 + 0.5 * k)
          ch.root.position.set(f.x, 0.02, f.z)
          ch.setAnimation('hit', 1)
          ch.root.visible = f.z < 26
        }
      }
      ch.update(dt)
    }
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })
    this.chars.forEach((ch) => {
      ch.root.visible = true
      ch.root.scale.set(1, 1, 1)
    })
    this.scene3d.podium.placeCharacters(this.currentRanks(), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.8)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.scene3d.introCamPos, this.scene3d.camPos, ease)
    this.camLook.lerpVectors(this.scene3d.introCamLook, this.scene3d.camLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    this.engine.camera.position.copy(this.camPos)
    // 巨石滾動的持續震動（越快越晃）＋碾過時的大震動
    const speedRatio = (this.logic.scrollSpeed(this.now) - BASE_SCROLL_SPEED) / 200
    const amp = this.logic.finished ? this.shakeBoost * 0.5 : 0.05 + speedRatio * 0.06 + this.shakeBoost * 0.5
    this.engine.camera.position.x += Math.sin(this.now * 47.3) * amp * 0.65
    this.engine.camera.position.y += Math.cos(this.now * 59.1) * amp
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(): three.RankItem[] {
    const L = this.logic
    const ref = L.finished ? L.finishedAt : this.started ? this.now : 0
    const final = L.finished ? L.scores() : null
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const p of L.players) {
      const sec = L.survivedSeconds(p, ref)
      scores[p.id] = final ? final[p.id] : sec
      details[p.id] = p.alive ? `${sec.toFixed(1)}s` : `💥${sec.toFixed(1)}s`
    }
    return three.rankByScores(this.ctx.players, scores, details)
  }

  private project(x: number, y: number, z: number) {
    this.tmpV.set(x, y, z).project(this.engine.camera)
    return {
      x: (this.tmpV.x + 1) * 0.5 * this.hud.width,
      y: (1 - this.tmpV.y) * 0.5 * this.hud.height,
      ok: this.tmpV.z < 1,
    }
  }

  /** 角色是否被滾石擋住（鏡頭→角色胸口的線段穿過滾石球體） */
  private occludedByBoulder(x: number, z: number): boolean {
    const cam = this.engine.camera.position
    const c = this.scene3d.boulder.position
    this.tmpA.set(x, 1.2, z).sub(cam) // 線段方向
    this.tmpB.copy(c).sub(cam)
    const len2 = this.tmpA.lengthSq()
    const t = Math.max(0, Math.min(1, this.tmpB.dot(this.tmpA) / Math.max(1e-6, len2)))
    const px = cam.x + this.tmpA.x * t - c.x
    const py = cam.y + this.tmpA.y * t - c.y
    const pz = cam.z + this.tmpA.z * t - c.z
    return px * px + py * py + pz * pz < BOULDER_R_W * BOULDER_R_W
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const L = this.logic
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '滾石逃亡頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    const t = this.started ? this.now : 0
    draw.timerBar(g, Math.max(0, this.ctx.duration - t), this.ctx.duration)

    const speedRatio = L.scrollSpeed(t) / BASE_SCROLL_SPEED
    draw.roundRect(g, 20, 16, 560, 128, 24, 'rgba(15, 23, 42, 0.74)', 'rgba(255,255,255,0.25)', 3)
    draw.text(g, '⛰️ 滾石逃亡', 42, 50, 34, '#ffffff', 'left', 900)
    draw.text(
      g,
      `存活 ${L.aliveCount()}/${L.players.length} 人 · 滾速 ${speedRatio.toFixed(1)}x`,
      42,
      96,
      26,
      speedRatio >= 1.45 ? '#ffe066' : '#ffd8a8',
      'left',
      800,
    )
    draw.text(g, `搖桿往上狂奔 · 倖存 +${this.logic.survivorBonus} 分`, 42, 128, 20, 'rgba(255,255,255,0.7)', 'left', 700)

    if (this.started) {
      for (const ps of L.players) {
        if (!ps.alive) continue
        const x = toWorldX(ps.body.y)
        const z = toWorldZ(ps.body.x)
        const rp = this.ctx.player(ps.id)
        // 被滾石擋住的人：在真實位置畫出標記，判定位置一定看得到
        if (rp && this.occludedByBoulder(x, z)) {
          const s = this.project(x, 1.0, z)
          if (s.ok) {
            g.save()
            g.beginPath()
            g.arc(s.x, s.y, 30, 0, Math.PI * 2)
            g.lineWidth = 6
            g.strokeStyle = rp.hex
            g.fillStyle = 'rgba(15,23,42,0.55)'
            g.fill()
            g.stroke()
            g.restore()
            draw.text(g, '⚠️', s.x, s.y, 26, '#ffffff')
            draw.text(g, rp.name.slice(0, 5), s.x, s.y - 46, 22, '#ffffff', 'center', 900)
          }
        }
        // 加速／減速狀態字樣
        if (ps.boostTimer > 0 || ps.inMud) {
          const s = this.project(x, 0, z + 0.9)
          if (s.ok) {
            if (ps.boostTimer > 0) draw.text(g, '⚡加速!', s.x, s.y + 8, 22, '#fff3bf', 'center', 900)
            else draw.text(g, '💧減速', s.x, s.y + 8, 21, '#ffd8a8', 'center', 900)
          }
        }
      }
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
    const ps = this.logic.players.find((p) => p.id === playerId)
    if (!ps) return
    if (ps.alive) {
      this.ctx.sendToPlayers(
        { prompt: this.alivePrompt(), locked: false, score: `存活 ${this.now.toFixed(1)} 秒` },
        [playerId],
      )
    } else {
      const sec = this.logic.survivedSeconds(ps, this.now).toFixed(1)
      this.ctx.sendToPlayers({ prompt: '被巨石碾過了！等待本局結束…', locked: true, score: `淘汰 ${sec} 秒` }, [playerId])
    }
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
  gameId: '075-boulder-escape',
  thumbnail: '⛰️',
  instructions: [
    '2～8 人共用山道逃亡跑道，搖桿往上推向前狂奔、左右閃避障礙！',
    '避開擋路的樹樁、岩石與減速泥潭（-45%），搶踩金色加速箭頭甩開身後逼近的巨型滾石',
    `落後被巨石碾過即淘汰！存活越久分數越高，最後倖存者或撐滿 50 秒額外 +${SURVIVOR_BONUS}（預設） 分`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new BoulderEscapeGame(ctx),
})
