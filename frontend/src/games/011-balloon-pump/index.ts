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
import { BalloonLogic, makeIncrements, POP_AT, TARGET_HIGH, TARGET_LOW } from './logic'
import { barPins } from '@/animations/holds'
import { HANDLE_Y, buildBalloonPlaza, radiusForSize, type BalloonPlazaRefs } from './scene3d'

const PODIUM_SEC = 5.5
const PLUNGER_REST_Y = 1.03

class BalloonPump implements MiniGame {
  private logic!: BalloonLogic
  private engine!: three.PartyThreeEngine
  private plaza!: BalloonPlazaRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private podiumRanks: three.RankItem[] = []

  // 互動與演出狀態
  private visualSize = new Map<string, number>()
  private puffAt = new Map<string, number>()
  private poppedAt = new Map<string, number>()
  private wasInTarget = new Set<string>()
  private lastSent = new Map<string, number>()
  private pending = new Set<string>()

  // 鏡頭與震動
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private shakeTime = 0

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BalloonLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      makeIncrements(this.ctx.random, undefined, (this.ctx.options?.pumpPercent ?? 100) / 100),
    )

    // 1. 建立 Three.js 晴朗陽光藍天 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0284c7,
      skyBottom: 0xdbeafe,
      fogColor: 0xe0f2fe,
      fogNear: 75,
      fogFar: 210,
      fov: 42,
    })

    // 2. 建立陽光嘉年華氣球廣場與 1～8 座 3D 打氣站
    this.plaza = buildBalloonPlaza(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.plaza.root)

    this.plaza.stations.forEach((st, id) => {
      this.chars.set(id, st.char)
      this.visualSize.set(id, 0)
    })

    // 3. 共用 3D 頒獎台（置於偏遠區域，賽後切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 4. 3D 粒子系統（氣流煙塵、爆破彩紙碎片、星光火花）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽鏡頭位置
    const { pos, look } = this.getIntroStartPose()
    this.camPos.copy(pos)
    this.camLook.copy(look)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前倒數預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.updateAmbient(dt, this.preTime)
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
    this.ctx.audio.startBgm(144)
    this.ctx.sendToPlayers({ prompt: '看大螢幕！打到目標區就停手', score: '已打 0 下', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    if (this.podiumStartAt !== null) return
    const id = input.playerId
    if (!this.logic.press(id, this.ctx.inputTime(input), this.now)) return

    this.puffAt.set(id, this.now)
    const b = this.logic.balloons.get(id)!
    const st = this.plaza.stations.get(id)

    if (b.popped) {
      this.poppedAt.set(id, this.now)
      this.wasInTarget.delete(id)
      this.shakeTime = 0.34
      this.ctx.audio.hit()
      this.ctx.audio.fail()
      if (st) {
        const c = st.balloonWorldCenter
        this.particles.spawnConfetti(c.x, c.y, c.z, 44)
        this.particles.spawnSparks(c.x, c.y, c.z, st.baseColor.getHex(), 18)
        this.particles.spawnDust(c.x, c.y - 0.3, c.z, 6)
        st.balloonPivot.visible = false
        st.stringMesh.visible = false
        st.targetHalo.visible = false
        st.poppedBurst.visible = true
        st.poppedBurst.scale.setScalar(0.1)
      }
      this.ctx.sendToPlayers({ prompt: '💥 氣球爆掉了！', score: `已打 ${b.pumps} 下`, locked: true }, [id])
      return
    }

    // 氣流粒子與音效
    this.ctx.audio.beep(300 + b.size * 6, 0.05, 'triangle', 0.14)
    if (st) {
      const nPos = st.nozzleWorldPos
      this.particles.spawnDust(nPos.x, nPos.y, nPos.z, 2)
      if (b.size >= TARGET_LOW) {
        this.particles.spawnSparks(st.balloonWorldCenter.x, st.balloonWorldCenter.y, st.balloonWorldCenter.z, 0xfacc15, 4)
      }
    }

    // 首次進入目標綠區播放慶祝提示音
    const inTarget = this.logic.inTarget(id)
    if (inTarget && !this.wasInTarget.has(id)) {
      this.wasInTarget.add(id)
      this.ctx.audio.score()
      if (st) {
        const c = st.balloonWorldCenter
        this.particles.spawnSparks(c.x, c.y + 0.4, c.z, 0x4ade80, 12)
      }
    } else if (!inTarget) {
      this.wasInTarget.delete(id)
    }

    this.pending.add(id)
    this.flush(id)
  }

  /** 手機只顯示打了幾下（大小要看大螢幕），同一人最多每 300ms 更新一次 */
  private flush(id: string) {
    if (!this.pending.has(id)) return
    const last = this.lastSent.get(id) ?? -1
    if (this.now - last < 0.3) return
    const b = this.logic.balloons.get(id)!
    if (b.popped) return this.pending.delete(id)
    this.pending.delete(id)
    this.lastSent.set(id, this.now)
    this.ctx.sendToPlayers({ score: `已打 ${b.pumps} 下` }, [id])
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    this.pending.forEach((id) => this.flush(id))

    // 判斷是否進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.updateAmbient(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      this.updateStations(safeDt, now)
      this.updateAmbient(safeDt, now)
      this.updatePlayCamera(safeDt)
      this.particles.update(safeDt)
    } else {
      this.updateAmbient(0, 0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private updateStations(dt: number, now: number) {
    const lerpK = Math.min(1, dt * 14)

    this.ctx.players.forEach((p) => {
      const b = this.logic.balloons.get(p.id)!
      const st = this.plaza.stations.get(p.id)
      if (!st) return

      const sincePuff = now - (this.puffAt.get(p.id) ?? -9)
      const inTarget = this.logic.inTarget(p.id)

      // 1. 打氣筒壓桿下壓與彈性回彈動畫
      let plungerOffset = 0
      if (sincePuff >= 0 && sincePuff < 0.18) {
        plungerOffset = -Math.sin((sincePuff / 0.18) * Math.PI) * 0.32
      }
      st.plunger.position.y = PLUNGER_REST_Y + plungerOffset
      const shoulder = st.char.shoulderHeight
      if (shoulder) st.pump.scale.y = THREE.MathUtils.lerp(st.pump.scale.y, THREE.MathUtils.clamp((shoulder * 0.8) / (PLUNGER_REST_Y + HANDLE_Y), 0.4, 1.1), lerpK)
      st.char.pin(b.popped || ['victory', 'jump'].includes(st.char.currentAction) ? null : barPins(st.plunger, 0.2, HANDLE_Y))

      // 2. 氣球平滑膨脹、危險抖動泛紅、目標星環與爆破處理
      const curSize = this.visualSize.get(p.id) ?? 0
      const nextSize = THREE.MathUtils.lerp(curSize, b.size, lerpK)
      this.visualSize.set(p.id, nextSize)

      if (b.popped) {
        const sincePop = Math.max(0, now - (this.poppedAt.get(p.id) ?? now))
        const burstScale = sincePop < 0.35 ? Math.sin((sincePop / 0.35) * Math.PI) * 1.65 : 0
        st.poppedBurst.visible = burstScale > 0.02
        st.poppedBurst.scale.setScalar(Math.max(0.01, burstScale))
        st.poppedBurst.rotation.z = sincePop * 4.5

        st.baseRingMat.color.setHex(0xef4444)
        st.baseRingMat.emissive.setHex(0x991b1b)
        st.baseRingMat.emissiveIntensity = 0.45
        st.gaugeFill.scale.y = 0.01

        // 動物被氣浪震退並播放 hit -> fall -> lose
        const recoil = Math.min(1, sincePop / 0.18)
        st.char.root.position.set(
          st.charHomePos.x - recoil * 0.42,
          st.charHomePos.y,
          st.charHomePos.z + recoil * 0.25,
        )
        if (sincePop < 0.4) {
          st.char.setAnimation('hit', 1.2)
        } else if (sincePop < 1.05) {
          st.char.setAnimation('fall', 1.1)
        } else {
          st.char.setAnimation('lose', 1.0)
        }
      } else {
        const r = radiusForSize(nextSize)
        const pulse = sincePuff >= 0 && sincePuff < 0.16 ? Math.sin((sincePuff / 0.16) * Math.PI) * 0.08 : 0
        const sx = r * (1 + pulse)
        const sy = r * (1 - pulse * 0.45)
        st.balloonPivot.scale.set(sx, sy, sx)

        // 越接近 100% 越劇烈抖動與泛紅光
        const danger = Math.max(0, (nextSize - 76) / (POP_AT - 76))
        const jitterAmp = danger > 0 ? Math.pow(danger, 1.6) * 0.12 : 0
        const jx = jitterAmp * Math.sin(now * 58 + st.root.position.x * 3)
        const jy = jitterAmp * Math.cos(now * 67 + st.root.position.z * 2)
        const floatY = Math.sin(now * 2.8 + st.root.position.x) * 0.04
        st.balloonPivot.position.set(
          st.balloonCenter.x + jx,
          st.balloonCenter.y + jy + floatY,
          st.balloonCenter.z,
        )

        if (danger > 0.15) {
          const redPulse = 0.5 + 0.5 * Math.sin(now * (10 + danger * 22))
          st.balloonMat.emissive.setHex(0xff1e1e)
          st.balloonMat.emissiveIntensity = Math.min(0.85, danger * danger * (0.45 + 0.55 * redPulse))
          st.dangerRingMat.opacity = 0.45 + danger * 0.5
          st.dangerRingMat.emissiveIntensity = 0.45 + danger * 0.85
        } else {
          st.balloonMat.emissive.setHex(0x000000)
          st.balloonMat.emissiveIntensity = 0
          st.dangerRingMat.opacity = 0.36
          st.dangerRingMat.emissiveIntensity = 0.35
        }

        // 目標綠區金色星環 + 底座變亮
        st.targetHalo.visible = inTarget
        if (inTarget) {
          st.targetHalo.rotation.z = now * 1.9
          st.targetHalo.rotation.y = Math.sin(now * 2.4) * 0.35
          st.baseRingMat.color.setHex(0x4ade80)
          st.baseRingMat.emissive.setHex(0xfacc15)
          st.baseRingMat.emissiveIntensity = 0.75 + 0.25 * Math.sin(now * 6)
        } else {
          st.baseRingMat.color.copy(st.baseColor)
          st.baseRingMat.emissive.copy(st.baseColor)
          st.baseRingMat.emissiveIntensity = 0.25
        }

        // 迷你 3D 氣壓計量柱
        const fillRatio = Math.max(0.01, Math.min(1, nextSize / POP_AT))
        st.gaugeFill.scale.y = fillRatio
        if (inTarget) {
          st.gaugeFillMat.color.setHex(0x4ade80)
          st.gaugeFillMat.emissive.setHex(0x22c55e)
        } else if (nextSize > TARGET_HIGH) {
          st.gaugeFillMat.color.setHex(0xef4444)
          st.gaugeFillMat.emissive.setHex(0xef4444)
        } else {
          st.gaugeFillMat.color.copy(st.baseColor)
          st.gaugeFillMat.emissive.copy(st.baseColor)
        }

        // 動物角色動作：連打時用力壓氣（swing / jump），停在綠區歡呼（victory），否則 idle
        if (sincePuff >= 0 && sincePuff < 0.26) {
          if (b.pumps % 4 === 0) {
            st.char.setAnimation('jump', 1.55)
          } else {
            st.char.setAnimation('swing', 2.4)
          }
        } else if (inTarget && sincePuff >= 0.45) {
          st.char.setAnimation('victory', 1.05)
        } else {
          st.char.setAnimation('idle', 1.0)
        }
      }

      st.char.update(dt)
    })
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    this.podiumRanks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())

    // 將角色掛回 scene 根節點，確保 PodiumRig 的世界座標定位完全正確
    this.chars.forEach((ch) => {
      ch.pin(null)
      this.engine.scene.add(ch.root)
    })
    this.podium.placeCharacters(this.podiumRanks, this.chars, this.particles)
  }

  private updateAmbient(dt: number, t: number) {
    for (const f of this.plaza.flags) {
      f.mesh.rotation.x = Math.sin(t * 4.2 + f.phase) * 0.24
    }
    for (const cl of this.plaza.clouds) {
      cl.mesh.position.x += cl.speed * dt
      if (cl.mesh.position.x > 52) cl.mesh.position.x = -52
    }
  }

  private getPlayPose(): { pos: THREE.Vector3; look: THREE.Vector3 } {
    if (this.plaza.twoRows) {
      const distZ = 15.8 + this.plaza.spanX * 0.42
      return {
        pos: new THREE.Vector3(0, 7.2 + this.plaza.spanX * 0.08, distZ),
        look: new THREE.Vector3(0, 2.75, 0.2),
      }
    }
    const n = this.ctx.players.length
    const distZ = n <= 2 ? 10.6 : 11.4 + this.plaza.spanX * 0.44
    return {
      pos: new THREE.Vector3(0, 4.2 + this.plaza.spanX * 0.08, distZ),
      look: new THREE.Vector3(0, 1.95, 0.1),
    }
  }

  private getIntroStartPose(): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const play = this.getPlayPose()
    return {
      pos: new THREE.Vector3(play.pos.x - 6.5, play.pos.y + 4.8, play.pos.z + 5.5),
      look: new THREE.Vector3(0, play.look.y + 0.6, -1.2),
    }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const start = this.getIntroStartPose()
    const ready = this.getPlayPose()
    this.camPos.lerpVectors(start.pos, ready.pos, ease)
    this.camLook.lerpVectors(start.look, ready.look, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const { pos, look } = this.getPlayPose()
    const k = Math.min(1, dt * 6)
    this.camPos.lerp(pos, k)
    this.camLook.lerp(look, k)

    let sx = 0
    let sy = 0
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt)
      const mag = (this.shakeTime / 0.34) * 0.38
      sx = (this.ctx.random() - 0.5) * mag * 2
      sy = (this.ctx.random() - 0.5) * mag * 2
    }
    this.engine.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z)
    this.engine.camera.lookAt(this.camLook)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '氣球打氣大賽頒獎典禮', this.ctx.players, this.podiumRanks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 目標提示膠囊（嚴格位於 y >= 86，不與主持人頂部工具列重疊）
    draw.roundRect(g, 600, 90, 720, 52, 26, 'rgba(15, 23, 42, 0.78)', '#4ade80', 3)
    draw.text(g, `🎯 目標 ${TARGET_LOW}～${TARGET_HIGH}% 綠金環　💥 超過 100% 會爆！`, 960, 117, 26, '#ffffff')

    // 3. 底部即時排名膠囊條（賽中不洩漏精確小數，顯示打氣次數與狀態）
    const liveDetails: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const b = this.logic.balloons.get(p.id)!
      if (b.popped) liveDetails[p.id] = '💥 爆掉'
      else if (this.logic.inTarget(p.id)) liveDetails[p.id] = `🎯 ${b.pumps}下`
      else liveDetails[p.id] = `${b.pumps} 下`
    })
    const liveRanks = three.rankByScores(this.ctx.players, this.logic.scores(), liveDetails)
    three.drawHudRankBar(g, this.ctx.players, liveRanks, width, height)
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
    // 單鍵遊戲沒有連續狀態，斷線的人氣球維持原樣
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
  gameId: '011-balloon-pump',
  thumbnail: '🎈',
  instructions: [
    '每按一下手機按鈕，3D 打氣筒就幫氣球打一次氣（每下 2～4%）',
    `看大螢幕，打到 ${TARGET_LOW}～${TARGET_HIGH}% 綠金目標環就停手；超過 100% 會爆掉變 0 分`,
    '時間到才結算，越接近 95% 金環分數越高！',
  ],
  controller: { type: 'single-button', label: '打氣！' },
  scoring: { unit: '分' },
  create: (ctx) => new BalloonPump(ctx),
})
