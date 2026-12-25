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
import { stickPin } from '@/animations/holds'
import { BEND_COOLDOWN, HammerNailsLogic, NAIL_HEIGHT, type HitResult } from './logic'
import {
  buildWorkshopScene,
  NAILS_PER_BEAM,
  resetBeamNails,
  setNailExposure,
  type StationRig,
  type WorkshopSceneRefs,
} from './scene3d'

interface Fx {
  swingAt: number // 最近一次槌子落下（遊戲秒）
  result: HitResult['kind'] | null
  perfect: boolean
  resultAt: number
  animUntil: number
}

const SEND_GAP = 0.3 // 手機提示同一人最少間隔（秒）
const PODIUM_SEC = 5.5 // 賽後 3D 頒獎台演出秒數

class HammerNails implements MiniGame {
  private logic!: HammerNailsLogic
  private engine!: three.PartyThreeEngine
  private workshop!: WorkshopSceneRefs
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private started = false
  private over = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null

  private fx = new Map<string, Fx>()
  private lastSent = new Map<string, number>()
  private pendingSend = new Set<string>()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmpVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    const ids = this.ctx.players.map((p) => p.id)
    this.logic = new HammerNailsLogic(ids, this.ctx.duration, this.ctx.options?.perfectMargin)
    this.ctx.players.forEach((p) =>
      this.fx.set(p.id, { swingAt: -9, result: null, perfect: false, resultAt: -9, animUntil: -9 }),
    )

    // 1. 建立 Three.js 陽光派對 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xfef3c7,
      fogColor: 0xe0f2fe,
      fogNear: 55,
      fogFar: 175,
      fov: 44,
    })

    // 2. 建立 3D 陽光木工坊場景（1～4 單排、5～8 雙排）
    this.workshop = buildWorkshopScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.workshop.root)

    // 3. 3D 粒子系統（木屑、火花、金星、彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 開場預覽鏡頭起點
    this.camPos.copy(this.workshop.camIntroPos)
    this.camLook.copy(this.workshop.camIntroLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前倒數預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.workshop.updateAmbient(dt, this.preTime)
      this.updateIntroCamera(dt)
      this.workshop.chars.forEach((ch) => ch.update(dt))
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
    this.ctx.players.forEach((p) =>
      this.ctx.sendToPlayers({ prompt: this.logic.hint(p.id), score: '釘平 0 根', locked: false }, [p.id]),
    )
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'swing' || this.over) return
    const power = Number(input.inputData?.power)
    const r = this.logic.swing(input.playerId, power, this.ctx.inputTime(input), this.now)
    if (r.kind === 'ignored') return

    const id = input.playerId
    const fx = this.fx.get(id)!
    const rig = this.workshop.stations.get(id)
    fx.swingAt = this.now

    if (rig) {
      rig.swingAnim = 0
      rig.beamBounce = 1
    }

    const nailPos = rig ? rig.getActiveNailWorldPos(this.tmpVec) : this.tmpVec.set(0, 1.5, 0)

    if (r.kind === 'hit') {
      this.ctx.audio.hit()
      if (rig) {
        rig.char.setAnimation('attack', 1.6)
        fx.animUntil = this.now + 0.28
        this.particles.spawnDust(nailPos.x, nailPos.y - 0.15, nailPos.z, 3)
        this.particles.spawnSparks(nailPos.x, nailPos.y + 0.05, nailPos.z, 0xfbbf24, 5)
      }
    } else {
      fx.result = r.kind
      fx.resultAt = this.now
      fx.perfect = r.kind === 'flush' && r.perfect

      if (r.kind === 'bent') {
        this.ctx.audio.fail()
        if (rig) {
          rig.bentActive = true
          rig.bentAnim = 0
          rig.char.setAnimation('hit', 1.25)
          fx.animUntil = this.now + BEND_COOLDOWN
          this.particles.spawnSparks(nailPos.x, nailPos.y + 0.08, nailPos.z, 0xef4444, 14)
          this.particles.spawnDust(nailPos.x, nailPos.y - 0.1, nailPos.z, 5)
        }
        this.ctx.after(BEND_COOLDOWN, () => {
          this.logic.endCooldown(id)
          this.clearBentVisual(id)
          this.queueSend(id)
        })
      } else {
        // flush（釘平 / 完美釘平）
        this.ctx.audio.success()
        this.ctx.audio.score()
        if (r.perfect) {
          this.ctx.audio.beep(1046, 0.14, 'triangle', 0.1)
        }
        if (rig) {
          const curNail = rig.nails[Math.min(rig.beamIndex, rig.nails.length - 1)]
          if (curNail) {
            setNailExposure(curNail, 0)
            curNail.glowRing.visible = false
            if (r.perfect) {
              curNail.headMat.color.setHex(0xfacc15)
              curNail.headMat.emissive.setHex(0xf59e0b)
              curNail.headMat.emissiveIntensity = 0.95
              rig.perfectFlash = 0.75
            } else {
              curNail.headMat.color.setHex(0x94a3b8)
              curNail.headMat.emissive.setHex(0x4ade80)
              curNail.headMat.emissiveIntensity = 0.3
            }
          }

          if (r.perfect) {
            rig.char.setAnimation('jump', 1.35)
            fx.animUntil = this.now + 0.65
            this.particles.spawnSparks(nailPos.x, nailPos.y + 0.16, nailPos.z, 0xfacc15, 16)
            this.particles.spawnConfetti(nailPos.x, nailPos.y + 0.35, nailPos.z, 10)
          } else {
            rig.char.setAnimation('attack', 1.5)
            fx.animUntil = this.now + 0.3
            this.particles.spawnSparks(nailPos.x, nailPos.y + 0.1, nailPos.z, 0x4ade80, 9)
            this.particles.spawnDust(nailPos.x, nailPos.y - 0.1, nailPos.z, 3)
          }

          // 推進到木樑上的下一根釘子；若 5 根全釘完則自動滑出新木樑
          rig.beamIndex += 1
          rig.visualRemaining = NAIL_HEIGHT
          if (rig.beamIndex >= NAILS_PER_BEAM) {
            rig.swapActive = true
            rig.swapAnim = 0
          } else {
            const nextNail = rig.nails[rig.beamIndex]
            if (nextNail) {
              setNailExposure(nextNail, 1)
              nextNail.glowRing.visible = true
              nextNail.glowMat.color.setHex(0xfacc15)
            }
          }
        }
      }
    }

    this.queueSend(id)
  }

  /** 冷卻結束後把折彎的釘子換成全新筆直銀色釘子 */
  private clearBentVisual(id: string) {
    const rig = this.workshop.stations.get(id)
    if (!rig) return
    rig.bentActive = false
    rig.bentAnim = 0
    rig.visualRemaining = NAIL_HEIGHT
    const curNail = rig.nails[Math.min(rig.beamIndex, rig.nails.length - 1)]
    if (curNail) {
      curNail.bendPivot.rotation.set(0, 0, 0)
      curNail.shaftMat.color.setHex(0xcbd5e1)
      curNail.shaftMat.emissive.setHex(0x000000)
      curNail.headMat.color.setHex(0xe2e8f0)
      curNail.headMat.emissive.setHex(0x000000)
      curNail.headMat.emissiveIntensity = 0
      setNailExposure(curNail, 1)
      curNail.glowRing.visible = true
    }
  }

  /** 手機提示：同一人至少隔 300ms；太快的先排隊，在 update 補送 */
  private queueSend(id: string) {
    const last = this.lastSent.get(id) ?? -9
    if (this.now - last >= SEND_GAP) {
      this.sendHint(id)
    } else {
      this.pendingSend.add(id)
    }
  }

  private sendHint(id: string) {
    this.lastSent.set(id, this.now)
    this.pendingSend.delete(id)
    const b = this.logic.boards.get(id)!
    const fx = this.fx.get(id)!
    let prompt = this.logic.hint(id)
    if (!b.cooling && this.now - fx.resultAt < 0.6) {
      if (fx.result === 'flush') prompt = (fx.perfect ? '✨ 完美釘平！' : '✅ 釘平！') + '　下一根：' + prompt
    }
    this.ctx.sendToPlayers({ prompt, score: `釘平 ${b.flush} 根（完美 ${b.perfect}）` }, [id])
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && !this.over && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.workshop.updateAmbient(safeDt, now)
      this.workshop.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.workshop.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else {
      if (this.started) {
        for (const id of [...this.pendingSend]) {
          if (now - (this.lastSent.get(id) ?? -9) >= SEND_GAP) this.sendHint(id)
        }
      }
      this.workshop.updateAmbient(safeDt, now)
      this.ctx.players.forEach((p, idx) => {
        const rig = this.workshop.stations.get(p.id)
        if (rig) this.updateStation(rig, idx, safeDt, now)
      })
      this.updatePlayCamera(safeDt, now)
      this.particles.update(safeDt)
    }

    this.engine.render()
    this.renderHud()
  }

  private updateStation(rig: StationRig, idx: number, dt: number, now: number) {
    const b = this.logic.boards.get(rig.playerId)!
    const fx = this.fx.get(rig.playerId)!

    // 1. 角色動作到期後切回 idle
    if (now >= fx.animUntil && rig.char.currentAnim !== 'idle') {
      rig.char.setAnimation('idle', 1)
    }
    rig.char.update(dt)

    // 2. 木樑整根滑出換新動畫
    if (rig.swapActive) {
      const prev = rig.swapAnim
      rig.swapAnim = Math.min(1, rig.swapAnim + dt * 2.4)
      if (prev < 0.5 && rig.swapAnim >= 0.5) {
        resetBeamNails(rig)
      }
      if (rig.swapAnim < 0.5) {
        const t = rig.swapAnim / 0.5
        rig.beamGroup.position.x = -t * t * 3.4
      } else {
        const t = (rig.swapAnim - 0.5) / 0.5
        const easeOut = 1 - Math.pow(1 - t, 3)
        rig.beamGroup.position.x = (1 - easeOut) * 3.4
      }
      if (rig.swapAnim >= 1) {
        rig.swapActive = false
        rig.beamGroup.position.x = 0
      }
    }

    // 3. 木樑受擊微震
    if (rig.beamBounce > 0) {
      rig.beamBounce = Math.max(0, rig.beamBounce - dt * 6.5)
      rig.beamCarrier.position.y = 0.86 - Math.sin(rig.beamBounce * Math.PI) * 0.08
    } else {
      rig.beamCarrier.position.y = 0.86
    }

    // 4. 當前釘子高度平滑沉入 & 折彎/閃耀表現
    const activeIdx = Math.min(rig.beamIndex, rig.nails.length - 1)
    const curNail = rig.nails[activeIdx]
    if (curNail && !rig.swapActive) {
      if (rig.bentActive) {
        // 3D 歪斜折彎 + 紅色警示發光
        rig.bentAnim = Math.min(1, rig.bentAnim + dt * 9)
        const bendAngle = rig.bentAnim * 0.96 + Math.sin(now * 32) * 0.04 * (1 - rig.bentAnim * 0.6)
        curNail.bendPivot.rotation.z = -bendAngle
        curNail.shaftMat.color.setHex(0xfca5a5)
        curNail.shaftMat.emissive.setHex(0xdc2626)
        curNail.shaftMat.emissiveIntensity = 0.45
        curNail.headMat.color.setHex(0xf87171)
        curNail.headMat.emissive.setHex(0xdc2626)
        curNail.headMat.emissiveIntensity = 0.45
        curNail.glowRing.visible = false
        setNailExposure(curNail, 0.55)
      } else {
        // 平滑沉入木頭
        rig.visualRemaining = THREE.MathUtils.lerp(rig.visualRemaining, b.remaining, Math.min(1, dt * 18))
        setNailExposure(curNail, rig.visualRemaining / NAIL_HEIGHT)

        // 目標光環依剩餘高度變色提示力道（快敲平時轉橘紅脈衝）
        curNail.glowRing.visible = true
        const pulse = 0.88 + Math.sin(now * 8 + idx) * 0.14
        curNail.glowRing.scale.setScalar(pulse)
        if (b.remaining <= 25) {
          curNail.glowMat.color.setHex(0xf97316)
        } else if (b.remaining <= 55) {
          curNail.glowMat.color.setHex(0xfacc15)
        } else {
          curNail.glowMat.color.setHex(0x4ade80)
        }
      }
    }

    // 完美金光衰減
    if (rig.perfectFlash > 0) {
      rig.perfectFlash = Math.max(0, rig.perfectFlash - dt)
    }

    // 5. 大木槌對準當前釘子並執行揮擊動畫
    const targetHammerX = curNail ? curNail.xOffset : rig.hammerHomeX
    rig.hammerPivot.position.x = THREE.MathUtils.lerp(rig.hammerPivot.position.x, targetHammerX, Math.min(1, dt * 12))

    if (rig.swingAnim < 1) {
      rig.swingAnim = Math.min(1, rig.swingAnim + dt * 4.6)
      const s = rig.swingAnim
      if (s < 0.34) {
        // 快速砸下
        const t = s / 0.34
        const easeIn = t * t
        rig.hammerPivot.rotation.x = THREE.MathUtils.lerp(-0.48, 1.18, easeIn)
      } else {
        // 彈性抬回
        const t = (s - 0.34) / 0.66
        const easeOut = 1 - Math.pow(1 - t, 3)
        rig.hammerPivot.rotation.x = THREE.MathUtils.lerp(1.18, -0.35, easeOut)
      }
    } else {
      rig.hammerPivot.rotation.x = -0.35 + Math.sin(now * 2.8 + idx) * 0.05
    }
    // 木匠跟著槌子側移：右手握柄，身體站在釘子左邊一點
    const shoulder = rig.char.shoulderHeight, lift = shoulder && shoulder < 1.25 ? 1.5 - shoulder : 0
    rig.char.root.position.x = rig.crate.position.x = rig.hammerPivot.position.x + 0.26
    rig.char.root.position.y = lift
    rig.crate.visible = lift > 0
    rig.crate.scale.y = Math.max(0.01, lift)
    rig.crate.position.y = lift / 2
    rig.char.pin({ rightHand: stickPin(rig.hammerPivot, 0.14) })
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.workshop.camIntroPos, this.workshop.camIdealPos, ease)
    this.camLook.lerpVectors(this.workshop.camIntroLook, this.workshop.camIdealLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 7 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, now: number) {
    // 輕微呼吸運鏡，讓木工派對更有生命力
    const swayX = Math.sin(now * 0.45) * 0.35
    const desiredPos = this.tmpVec.set(
      this.workshop.camIdealPos.x + swayX,
      this.workshop.camIdealPos.y,
      this.workshop.camIdealPos.z,
    )
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(this.workshop.camIdealLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private enterPodium(now: number) {
    this.over = true
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 時間到！頒獎典禮！', locked: true })

    // 把角色從各自工作台移到場景根節點，確保 PodiumRig 世界座標精準站上獎台
    this.workshop.chars.forEach((ch) => {
      ch.pin(null)
      this.workshop.root.add(ch.root)
    })

    const ranks = this.getRanks()
    this.workshop.podium.placeCharacters(ranks, this.workshop.chars, this.particles)

    // 太陽陰影追焦到頒獎台（z = 80）
    this.engine.sun.position.set(16, 36, 98)
    this.engine.sun.target.position.set(0, 0, 80)
  }

  private getRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const b = this.logic.boards.get(p.id)!
      stats[p.id] = `${b.flush}根 ✨${b.perfect}`
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.getRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '敲釘子大賽頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 左上角小提示膠囊（嚴格置於 y >= 86，不與主持人工具列重疊）
    draw.roundRect(g, 36, 92, 470, 50, 25, 'rgba(15, 23, 42, 0.72)', '#facc15', 3)
    draw.text(g, '🔨 敲釘子｜快釘平時輕輕敲！', 271, 118, 23, '#fef08a')

    // 3. 各玩家工作台上方精簡 3D 投影狀態膠囊（剩餘 % 與完美/釘平/敲彎浮字）
    if (this.started) {
      this.engine.camera.updateMatrixWorld()
      this.ctx.players.forEach((p) => {
        const rig = this.workshop.stations.get(p.id)
        const b = this.logic.boards.get(p.id)
        const fx = this.fx.get(p.id)
        if (!rig || !b || !fx) return

        const anchor = rig.getHudAnchorWorldPos(this.tmpVec)
        anchor.project(this.engine.camera)
        if (anchor.z > 1) return
        const sx = (anchor.x * 0.5 + 0.5) * width
        const sy = Math.max(155, Math.min(height - 135, (-anchor.y * 0.5 + 0.5) * height))

        // 剩餘高度百分比小膠囊
        const pct = this.logic.percentLeft(p.id)
        const pillText = b.cooling ? '🔧 換新釘…' : `剩 ${pct}%`
        const borderCol = b.cooling ? '#ef4444' : pct <= 25 ? '#f97316' : pct <= 55 ? '#facc15' : '#4ade80'
        const pillW = b.cooling ? 132 : 104
        draw.roundRect(g, sx - pillW / 2, sy - 20, pillW, 36, 18, 'rgba(15, 23, 42, 0.82)', borderCol, 3)
        draw.text(g, pillText, sx, sy - 1, 20, '#ffffff')

        // 結果浮字（完美！/ 釘平！/ 彎掉了！）
        const age = this.now - fx.resultAt
        if (age >= 0 && age < 0.95 && fx.result) {
          const alpha = age > 0.65 ? Math.max(0, (0.95 - age) / 0.3) : 1
          const label = fx.result === 'bent' ? '💥 彎掉了！' : fx.perfect ? '✨ 完美！' : '✅ 釘平！'
          const color = fx.result === 'bent' ? '#fca5a5' : fx.perfect ? '#fde047' : '#86efac'
          const strokeCol = fx.result === 'bent' ? '#dc2626' : fx.perfect ? '#d97706' : '#16a34a'
          const fy = sy - 54 - age * 38
          g.save()
          g.globalAlpha = alpha
          draw.roundRect(g, sx - 86, fy - 22, 172, 42, 21, 'rgba(15, 23, 42, 0.86)', strokeCol, 3.5)
          draw.text(g, label, sx, fy, 24, color)
          g.restore()
        }
      })
    }

    // 4. 底部即時排名條（2～8 人緊湊防重疊）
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
    // 揮動是單次輸入，沒有連續狀態要歸零；斷線的人木板保留目前成績
  }

  getResult() {
    if (this.podiumStartAt === null || this.now - this.podiumStartAt < PODIUM_SEC) return null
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
  gameId: '005-hammer-nails',
  thumbnail: '🔨',
  instructions: [
    '把手機當槌子往下揮，敲釘子（也可以改用按住蓄力、放開出手）',
    '釘子快敲平時要輕一點！最後一下太用力會把釘子敲彎，這根不算',
    '力道剛好釘平是「完美」額外加分，30 秒內釘平最多的人獲勝',
  ],
  controller: { type: 'swing', swingDirection: 'down', safetyNotice: true },
  scoring: { unit: '根' },
  create: (ctx) => new HammerNails(ctx),
})
