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
import { fallbackHoldMs, makeWaits, QuickDrawLogic, ROUNDS, type Phase } from './logic'
import { attachWesternGear, buildWesternScene, type PlayerRig, type WesternSceneRefs } from './scene3d'

const PODIUM_SEC = 3.0

class QuickDraw implements MiniGame {
  private logic!: QuickDrawLogic
  private engine!: three.PartyThreeEngine
  private western!: WesternSceneRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private chars = new Map<string, three.PartyCharacter>()
  private rigs = new Map<string, PlayerRig>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  /** 每人最近一次拔槍的遊戲時間 */
  private shotAt = new Map<string, number>()
  /** 每人偷跑發生的遊戲時間 */
  private falseStartAt = new Map<string, number>()
  /** 拔槍訊號瞬間閃光與鏡頭微震 */
  private shakeTimer = 0
  private podiumStartAt: number | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new QuickDrawLogic(
      this.ctx.players.map((p) => p.id),
      makeWaits(this.ctx.random, this.ctx.options?.rounds ?? ROUNDS),
      this.ctx.duration,
    )

    // 1. 暖橘夕陽西部 Three.js 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x7c2d12,
      skyBottom: 0xfdba74,
      fogColor: 0xfed7aa,
      fogNear: 46,
      fogFar: 158,
      fov: 44,
    })
    this.engine.sun.color.setHex(0xffc982)
    this.engine.sun.intensity = 1.45
    this.engine.sun.position.set(22, 26, 18)

    // 2. 夕陽西部荒野小鎮街頭 3D 場景
    this.western = buildWesternScene(this.ctx.players.length, this.ctx.random)
    this.engine.scene.add(this.western.root)

    // 3. 3D 粒子系統（星光火花、煙霧、彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 共用 3D 頒獎台（置於遠處，賽後運鏡切換）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 建立 1～8 隻動物選手並戴上 3D 小牛仔帽與軟木塞玩具槍
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const pos = this.western.playerPositions[i] ?? new THREE.Vector3(0, 0, 2)
      ch.root.position.copy(pos)
      ch.setFacing(0) // 面向 +Z 鏡頭
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)

      const rig = attachWesternGear(this.engine.scene, ch, pos, p.hex)
      this.rigs.set(p.id, rig)
    })

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 開場俯瞰運鏡起點
    const camDist = this.baseCamDistance()
    this.camPos.set(0, 9.5 + camDist * 0.2, camDist + 8)
    this.camLook.set(0, 2.2, -4)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 倒數階段預覽運鏡與動物呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.western.updateAmbient(dt, this.preTime, 0.2, null)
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
    this.ctx.audio.startBgm(134)
    this.ctx.audio.beep(440, 0.16, 'triangle', 0.12)
    this.ctx.sendToPlayers({ prompt: `第 1 / ${this.logic.rounds} 輪：預備…別動！`, score: '0 分', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'swing') return
    if (this.podiumStartAt !== null) return
    const r = this.logic.swing(input.playerId, this.ctx.inputTime(input), fallbackHoldMs(input.inputData))
    if (!r) return

    const ch = this.chars.get(input.playerId)
    const rig = this.rigs.get(input.playerId)

    if (r === 'false-start') {
      this.falseStartAt.set(input.playerId, this.now)
      this.ctx.audio.fail()
      this.ctx.sendToPlayers({ prompt: '💥 偷跑！這輪出局', locked: true }, [input.playerId])
      if (ch && rig) {
        ch.setAnimation('hit', 1.2)
        rig.gun.visible = false
        rig.spotRing.color.setHex(0xff3b30)
        rig.spotRing.emissive.setHex(0xff3b30)
        rig.spotRing.emissiveIntensity = 0.95
        this.particles.spawnSparks(rig.x, 1.8, rig.z + 0.3, 0xff3b30, 14)
        this.particles.spawnDust(rig.x, 0.5, rig.z + 0.2, 6)
      }
    } else {
      this.shotAt.set(input.playerId, this.now)
      // 玩具軟木塞槍「啵砰！」音效
      this.ctx.audio.hit()
      this.ctx.audio.beep(680, 0.06, 'triangle', 0.12)
      const ms = this.logic.players.get(input.playerId)!.reactMs!
      this.ctx.sendToPlayers({ prompt: `🔫 砰！${ms} ms`, locked: true }, [input.playerId])
      if (ch && rig) {
        ch.setAnimation('attack', 1.5)
        rig.gun.visible = true
        rig.gunRecoil = 1
        rig.flashTimer = 0.18
        rig.muzzleFlash.visible = true
        rig.spotRing.color.setHex(0xffe066)
        rig.spotRing.emissive.setHex(0xffe066)
        rig.spotRing.emissiveIntensity = 0.9
        // 噴出金白星光與煙霧
        this.particles.spawnSparks(rig.x + 0.4, 1.35, rig.z + 0.85, 0xffe066, 12)
        this.particles.spawnSparks(rig.x + 0.4, 1.35, rig.z + 0.85, 0xffffff, 8)
        this.particles.spawnDust(rig.x + 0.4, 1.25, rig.z + 0.95, 5)
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.podiumStartAt === null) {
      const changed = this.logic.tick(now, this.ctx.now())
      if (changed) this.onPhase(changed)
      if (this.logic.isOver() && this.podiumStartAt === null) {
        this.enterPodium(now)
      }
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.western.updateAmbient(safeDt, now, 0, null)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      const phase = this.logic.phase
      const phaseElapsed = now - this.logic.phaseStart
      const drawAge = phase === 'draw' ? phaseElapsed : null
      const tension = phase === 'wait' ? Math.min(1, phaseElapsed / Math.max(1, this.logic.currentWait)) : 0

      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - safeDt)

      this.updateCharactersAndRigs(safeDt, now, phase)
      this.western.updateAmbient(safeDt, now, tension, drawAge)
      this.updateDuelCamera(safeDt, phase, tension)
      this.particles.update(safeDt)
    } else {
      this.western.updateAmbient(0, 0, 0, null)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private onPhase(phase: Phase) {
    const round = this.logic.round + 1
    if (phase === 'draw') {
      // 西部銅鐘響起 + 拔槍訊號音效
      this.ctx.audio.beep(1174.66, 0.28, 'triangle', 0.24)
      this.ctx.audio.beep(1567.98, 0.22, 'sine', 0.16)
      this.ctx.audio.beep(1200, 0.2, 'square', 0.16)
      this.shakeTimer = 0.22
      this.ctx.sendToPlayers({ prompt: '🔫 拔槍！快揮！', locked: false })
    } else if (phase === 'wait') {
      this.shotAt.clear()
      this.falseStartAt.clear()
      this.ctx.audio.tick()
      this.ctx.audio.beep(440, 0.14, 'triangle', 0.09)
      this.ctx.players.forEach((p) => {
        const ch = this.chars.get(p.id)
        const rig = this.rigs.get(p.id)
        ch?.setAnimation('idle', 1)
        if (rig) {
          rig.gun.visible = false
          rig.muzzleFlash.visible = false
          rig.winBeam.visible = false
          rig.beamAlpha = 0
          const c = new THREE.Color(p.hex).getHex()
          rig.spotRing.color.setHex(c)
          rig.spotRing.emissive.setHex(c)
          rig.spotRing.emissiveIntensity = 0.35
        }
        const pts = this.logic.players.get(p.id)!.points
        this.ctx.sendToPlayers({ prompt: `第 ${round} / ${this.logic.rounds} 輪：預備…別動！`, score: `${pts} 分`, locked: false }, [p.id])
      })
    } else if (phase === 'result') {
      let hasWinner = false
      this.ctx.players.forEach((p) => {
        const o = this.logic.lastResults[p.id]
        const pts = this.logic.players.get(p.id)!.points
        const ch = this.chars.get(p.id)
        const rig = this.rigs.get(p.id)

        if (o?.kind === 'react' && o.rank === 1) {
          hasWinner = true
          ch?.setAnimation('victory', 1.2)
          if (rig) {
            rig.winBeam.visible = true
            rig.beamAlpha = 0.42
            rig.spotRing.color.setHex(0xfacc15)
            rig.spotRing.emissive.setHex(0xfacc15)
            rig.spotRing.emissiveIntensity = 1.0
            this.particles.spawnConfetti(rig.x, 3.2, rig.z, 26)
            this.particles.spawnSparks(rig.x, 2.2, rig.z, 0xfacc15, 14)
          }
        } else if (o?.kind === 'react') {
          ch?.setAnimation('idle', 1.1)
        } else if (o?.kind === 'false-start') {
          ch?.setAnimation('fall', 0.9)
        } else {
          ch?.setAnimation('lose', 1)
        }

        const msg =
          o?.kind === 'react' ? `第 ${o.rank} 名 +${o.points} 分（${o.ms} ms）` : o?.kind === 'false-start' ? '偷跑 0 分' : '沒拔槍 0 分'
        this.ctx.sendToPlayers({ prompt: msg, score: `${pts} 分`, locked: true }, [p.id])
      })
      if (hasWinner) this.ctx.audio.score()
    } else if (phase === 'done') {
      this.enterPodium(this.now)
    }
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 對決結束！頒獎典禮！', locked: true })

    // 收起玩具槍與勝利光柱
    this.rigs.forEach((rig) => {
      rig.gun.visible = false
      rig.muzzleFlash.visible = false
      rig.winBeam.visible = false
    })

    const ranks = this.computeRanks()
    this.podium.placeCharacters(ranks, this.chars, this.particles)
  }

  private updateCharactersAndRigs(dt: number, now: number, phase: Phase) {
    this.ctx.players.forEach((p) => {
      const ch = this.chars.get(p.id)
      const rig = this.rigs.get(p.id)
      const s = this.logic.players.get(p.id)
      if (!ch || !rig || !s) return

      // 偷跑者先播 hit 再坐地 fall
      const fsAt = this.falseStartAt.get(p.id)
      if (s.falseStart && fsAt !== undefined) {
        if (now - fsAt > 0.42 && ch.currentAnim === 'hit') {
          ch.setAnimation('fall', 0.85)
        }
      }

      // 槍口閃焰與後座力衰減
      if (rig.flashTimer > 0) {
        rig.flashTimer = Math.max(0, rig.flashTimer - dt)
        rig.muzzleFlash.visible = rig.flashTimer > 0
        rig.muzzleFlash.rotation.z += dt * 28
        rig.muzzleFlash.scale.setScalar(0.6 + (rig.flashTimer / 0.18) * 0.9)
      } else {
        rig.muzzleFlash.visible = false
      }

      if (rig.gunRecoil > 0) {
        rig.gunRecoil = Math.max(0, rig.gunRecoil - dt * 5.5)
        rig.gun.rotation.x = Math.PI / 2 - rig.gunRecoil * 0.45
      } else {
        rig.gun.rotation.x = Math.PI / 2
      }

      // 勝利光柱脈動
      if (rig.winBeam.visible) {
        rig.winBeamMat.opacity = rig.beamAlpha * (0.78 + 0.22 * Math.sin(now * 9))
        rig.winBeam.rotation.y += dt * 1.4
      }

      // 拔槍後稍久轉回專注姿態（若還沒進 result）
      const shot = this.shotAt.get(p.id)
      if (phase === 'draw' && shot !== undefined && now - shot > 0.45 && ch.currentAnim === 'attack') {
        ch.setAnimation('idle', 1.1)
      }

      ch.update(dt)
    })
  }

  private baseCamDistance() {
    const n = this.ctx.players.length
    const span = this.western.span
    return Math.max(10.5, span * 0.82 + (n <= 2 ? 7.2 : 5.4))
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.5)
    const ease = 1 - Math.pow(1 - p, 3)
    const dist = this.baseCamDistance()
    const startPos = new THREE.Vector3(0, 9.5 + dist * 0.2, dist + 8)
    const readyPos = new THREE.Vector3(0, 3.6 + dist * 0.14, 2.0 + dist)
    const startLook = new THREE.Vector3(0, 2.2, -4)
    const readyLook = new THREE.Vector3(0, 2.1, -1.5)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.18))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateDuelCamera(dt: number, phase: Phase, tension: number) {
    const dist = this.baseCamDistance()
    let desiredPos: THREE.Vector3
    let desiredLook: THREE.Vector3

    if (phase === 'wait') {
      // 等待時鏡頭緩慢推進，營造西部決鬥緊張感
      const zoomIn = tension * 1.65
      desiredPos = new THREE.Vector3(0, 3.45 + dist * 0.13 - tension * 0.25, 2.0 + dist - zoomIn)
      desiredLook = new THREE.Vector3(0, 2.15, -1.8)
    } else if (phase === 'draw') {
      // 拔槍瞬間略微拉開展現全場與金色光環
      desiredPos = new THREE.Vector3(0, 3.8 + dist * 0.14, 2.0 + dist + 0.6)
      desiredLook = new THREE.Vector3(0, 2.3, -2.5)
    } else {
      // 結果階段微推向該輪第 1 名
      let winX = 0
      let winCount = 0
      this.ctx.players.forEach((p) => {
        const o = this.logic.lastResults[p.id]
        const rig = this.rigs.get(p.id)
        if (o?.kind === 'react' && o.rank === 1 && rig) {
          winX += rig.x
          winCount++
        }
      })
      const focusX = winCount > 0 ? (winX / winCount) * 0.35 : 0
      desiredPos = new THREE.Vector3(focusX, 3.5 + dist * 0.13, 2.0 + dist - 0.6)
      desiredLook = new THREE.Vector3(focusX * 0.6, 2.1, 0.5)
    }

    const k = Math.min(1, dt * 4.8)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)

    // 拔槍瞬間鏡頭微震
    let sx = 0
    let sy = 0
    if (this.shakeTimer > 0) {
      const amp = (this.shakeTimer / 0.22) * 0.28
      sx = Math.sin(this.now * 85) * amp
      sy = Math.cos(this.now * 97) * amp * 0.7
    }
    this.engine.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z)
    this.engine.camera.lookAt(this.camLook)
  }

  private computeRanks() {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const s = this.logic.players.get(p.id)!
      stats[p.id] = `${s.points} 分`
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.computeRanks()

    // 頒獎台階段 HUD
    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '西部快槍手頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    const phase = this.logic.phase
    const sinceDraw = phase === 'draw' ? this.now - this.logic.phaseStart : 99

    // 1. 拔槍瞬間全螢幕暖金閃光
    if (phase === 'draw' && sinceDraw < 0.18) {
      const alpha = (1 - sinceDraw / 0.18) * 0.42
      g.fillStyle = `rgba(255, 244, 190, ${alpha.toFixed(3)})`
      g.fillRect(0, 0, width, height)
    }

    // 2. 頂部中央倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 3. 左上輪次膠囊（y >= 86 避免與主持人頂部工具列重疊）
    const roundLabel = `🤠 第 ${Math.min(this.logic.rounds, this.logic.round + 1)} / ${this.logic.rounds} 輪`
    draw.roundRect(g, 36, 90, 270, 56, 28, 'rgba(62, 26, 8, 0.82)', '#facc15', 3.5)
    draw.text(g, roundLabel, 171, 119, 28, '#fef3c7')

    // 4. 中央上方西部決鬥訊號牌（y = 90，不遮擋中央 3D 動物）
    if (this.started) {
      let sign = ''
      let bg = 'rgba(62, 26, 8, 0.84)'
      let border = '#f59e0b'
      let textColor = '#fef3c7'
      let scale = 1

      if (phase === 'wait') {
        const dots = '．'.repeat(1 + (Math.floor(this.now * 2.2) % 3))
        sign = `預備${dots}別動！`
      } else if (phase === 'draw') {
        sign = '⚡ 拔槍！快揮！ ⚡'
        bg = 'rgba(185, 28, 28, 0.92)'
        border = '#fde047'
        textColor = '#fffbeb'
        scale = 1 + Math.max(0, 0.28 - sinceDraw) * 0.75
      } else if (phase === 'result') {
        sign = `第 ${Math.min(this.logic.rounds, this.logic.round + 1)} 輪結果`
        border = '#fde047'
        textColor = '#fde047'
      }

      if (sign) {
        const bw = 540 * scale
        const bh = 78 * scale
        const bx = (width - bw) / 2
        const by = 90 - (bh - 78) * 0.35
        draw.roundRect(g, bx, by, bw, bh, 39 * scale, bg, border, 5)
        draw.text(g, sign, width / 2, by + bh / 2 + 2, 44 * scale, textColor)
      }
    }

    // 5. 每位動物頭頂 3D 投影狀態徽章（毫秒數 / 偷跑 / 第1名）
    if (this.started) {
      this.engine.camera.updateMatrixWorld()
      this.ctx.players.forEach((p) => {
        const s = this.logic.players.get(p.id)
        const rig = this.rigs.get(p.id)
        if (!s || !rig) return

        let tag = ''
        let tagBg = 'rgba(15, 23, 42, 0.85)'
        let tagBorder = p.hex
        let tagColor = '#ffffff'

        if (phase === 'result') {
          const o = this.logic.lastResults[p.id]
          if (o?.kind === 'react') {
            tag = o.rank === 1 ? `🏆 +${o.points}分 ${o.ms}ms` : `#${o.rank} +${o.points}分 ${o.ms}ms`
            tagBg = o.rank === 1 ? 'rgba(120, 53, 15, 0.92)' : 'rgba(15, 23, 42, 0.86)'
            tagBorder = o.rank === 1 ? '#facc15' : '#4ade80'
            tagColor = o.rank === 1 ? '#fde047' : '#86efac'
          } else if (o?.kind === 'false-start') {
            tag = '💥 偷跑！'
            tagBg = 'rgba(127, 29, 29, 0.9)'
            tagBorder = '#f87171'
            tagColor = '#fecaca'
          } else if (o?.kind === 'miss') {
            tag = '沒拔槍'
            tagBorder = '#94a3b8'
            tagColor = '#cbd5e1'
          }
        } else if (s.falseStart) {
          tag = '💥 偷跑！'
          tagBg = 'rgba(127, 29, 29, 0.9)'
          tagBorder = '#f87171'
          tagColor = '#fecaca'
        } else if (s.reactMs !== null && phase === 'draw') {
          tag = `🔫 ${s.reactMs} ms`
          tagBg = 'rgba(6, 78, 59, 0.9)'
          tagBorder = '#34d399'
          tagColor = '#a7f3d0'
        }

        if (!tag) return

        this.projVec.set(rig.x, 3.35, rig.z)
        this.projVec.project(this.engine.camera)
        if (this.projVec.z > 1) return
        const sx = (this.projVec.x * 0.5 + 0.5) * width
        const sy = (-this.projVec.y * 0.5 + 0.5) * height

        const compact = this.ctx.players.length >= 6
        const fontSize = compact ? 22 : 26
        const badgeW = Math.max(compact ? 148 : 176, tag.length * (compact ? 15 : 18) + 28)
        const badgeH = compact ? 44 : 50
        draw.roundRect(g, sx - badgeW / 2, sy - badgeH / 2, badgeW, badgeH, badgeH / 2, tagBg, tagBorder, 3.5)
        draw.text(g, tag, sx, sy + 1, fontSize, tagColor)
      })
    }

    // 6. 底部即時排名膠囊條（2～8 人緊湊不重疊）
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
    // 揮動是一次性的輸入，沒有連續狀態要清；斷線的人這輪就算沒反應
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
  gameId: '012-quick-draw',
  thumbnail: '🤠',
  instructions: [
    `共 ${ROUNDS} 輪對決，畫面出現「拔槍！」時把手機往上揮`,
    '信號出現前就揮動算偷跑，該輪 0 分（按鍵模式：信號前先按住也算偷跑）',
    '每輪最快 3 分、第二快 2 分、其他有拔槍的 1 分；總分最高獲勝（同分比總反應時間）',
  ],
  controller: { type: 'swing', swingDirection: 'up', safetyNotice: true },
  scoring: { unit: '分' },
  create: (ctx) => new QuickDraw(ctx),
})
