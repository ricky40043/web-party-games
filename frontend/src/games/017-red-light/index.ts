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
import { FINISH, makeSchedule, RedLightLogic, type Light } from './logic'
import { buildParkScene, ROBOT_X, TRACK_LEN, type ParkSceneRefs } from './scene3d'

const PODIUM_SEC = 5.5
const FINISH_RUNOUT_X = TRACK_LEN + 1.8
const PENALTY_FLY_SEC = 0.42
const PENALTY_FALL_SEC = 0.78
const ALERT_ICON_SEC = 1.15

const LIGHT_COLOR: Record<Light, string> = { green: '#22e66b', yellow: '#ffd21f', red: '#ff3b3b' }
const LIGHT_TEXT: Record<Light, string> = { green: '綠燈 走！', yellow: '黃燈 小心！', red: '紅燈 停！' }

class RedLight implements MiniGame {
  private logic!: RedLightLogic
  private engine!: three.PartyThreeEngine
  private park!: ParkSceneRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private offsetMs = 0 // 伺服器時鐘 ms − 遊戲時間 ms，用來把輸入時間換算成遊戲時間
  private light: Light = 'green'
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  // 角色動態與演出狀態
  private visualX = new Map<string, number>()
  private bump = new Map<string, number>()
  private dustCooldown = new Map<string, number>()
  private penaltyAt = new Map<string, number>()
  private penaltyFromX = new Map<string, number>()

  // 手機節流佇列
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()

  // 鏡頭與事件演出
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private shakeUntil = -1
  private firstBannerAt: number | null = null
  private firstBannerName = ''
  private podiumStartAt: number | null = null
  private podiumRanks: three.RankItem[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new RedLightLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      makeSchedule(this.ctx.random, this.ctx.duration + 5),
      this.ctx.options?.finishSteps ?? FINISH,
    )

    // 1. 建立共用 Three.js 3D 引擎（陽光公園藍天白雲氛圍）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x2563eb,
      skyBottom: 0xbae6fd,
      fogColor: 0xdbeafe,
      fogNear: 75,
      fogFar: 210,
      fov: 44,
    })

    // 2. 建立 1～8 人動態公園賽道與巨型紅綠燈號誌機器人
    this.park = buildParkScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.park.root)

    // 3. 建立賽後 3D 頒獎台（置於偏遠區域）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 95))
    this.engine.scene.add(this.podium.group)

    // 4. 建立 3D 粒子系統（煙塵、彩紙、抓包火花）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 5. 建立 1～8 隻 Low Poly 3D 動物選手（預設面向 +X 終點方向）
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const z = this.park.laneZ[i] ?? 0
      ch.root.position.set(0, 0, z)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.visualX.set(p.id, 0)
      this.dustCooldown.set(p.id, -1)
    })

    // 6. 建立透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始鏡頭：從終點巨型號誌機器人斜前方俯瞰起跑線（賽前預覽起點）
    const w = this.park.trackWidth
    this.camPos.set(20, 9.5 + w * 0.25, 14.5 + w * 0.55)
    this.camLook.set(ROBOT_X - 4, 4.8, 0)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 倒數階段（start 前）啟動預覽運鏡、機器人綠燈待機與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.park.updateLight('green', dt, this.preTime)
      this.park.updateAmbient(dt, this.preTime, false)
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
    this.offsetMs = this.ctx.now() - this.ctx.gameTime() * 1000
    this.ctx.audio.go()
    this.ctx.audio.startBgm(138)
    this.ctx.sendToPlayers({ prompt: '看大螢幕的燈號！綠燈才按', score: `0 / ${this.logic.finish} 步`, locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    if (this.podiumStartAt !== null) return
    const id = input.playerId
    const pressAt = (this.ctx.inputTime(input) - this.offsetMs) / 1000
    const out = this.logic.press(id, pressAt, this.now)
    if (out === 'ignored' || out === 'grace') return
    const w = this.logic.walkers.get(id)!
    const ch = this.chars.get(id)

    if (out === 'penalty') {
      const curX = this.visualX.get(id) ?? 0
      this.penaltyAt.set(id, this.now)
      this.penaltyFromX.set(id, curX)
      this.shakeUntil = Math.max(this.shakeUntil, this.now + 0.32)
      this.ctx.audio.fail()
      if (ch) {
        this.particles.spawnSparks(curX, 1.5, ch.root.position.z, 0xff2233, 18)
        this.particles.spawnDust(curX, 0.2, ch.root.position.z, 5)
      }
      this.queue(id, { prompt: '🔴 紅燈還按！退回起點', score: `0 / ${this.logic.finish} 步` })
    } else if (out === 'finish') {
      if (this.firstBannerAt === null) {
        this.firstBannerAt = this.now
        this.firstBannerName = this.ctx.player(id)?.name ?? '冠軍'
        this.ctx.audio.finish()
      } else {
        this.ctx.audio.success()
      }
      this.ctx.audio.score()
      if (ch) {
        this.particles.spawnConfetti(TRACK_LEN, 2.4, ch.root.position.z, 64)
        this.particles.spawnSparks(TRACK_LEN, 1.8, ch.root.position.z, 0xffd23f, 16)
      }
      this.pending.delete(id)
      this.ctx.sendToPlayers(
        { prompt: `🏁 抵達終點！${w.finishedAt!.toFixed(2)} 秒`, score: `${this.logic.finish} / ${this.logic.finish} 步`, locked: true },
        [id],
      )
    } else {
      this.bump.set(id, this.now)
      this.ctx.audio.beep(340 + (w.steps % 8) * 26, 0.045, 'triangle', 0.05)
      if (ch) {
        const lastDust = this.dustCooldown.get(id) ?? -1
        if (this.now - lastDust >= 0.09) {
          this.dustCooldown.set(id, this.now)
          this.particles.spawnDust(ch.root.position.x - 0.35, 0.08, ch.root.position.z, 2)
        }
      }
      this.queue(id, { prompt: '看大螢幕的燈號！綠燈才按', score: `${w.steps} / ${this.logic.finish} 步` })
    }
  }

  /** 手機更新節流：同一人最多每 300ms 一次，期間的變化合併 */
  private queue(id: string, state: ControllerState) {
    this.pending.set(id, { ...this.pending.get(id), ...state })
    this.flush(id)
  }

  private flush(id: string) {
    const st = this.pending.get(id)
    if (!st) return
    if (this.now - (this.lastSent.get(id) ?? -1) < 0.3) return
    this.pending.delete(id)
    this.lastSent.set(id, this.now)
    this.ctx.sendToPlayers(st, [id])
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    if (now > 0) this.offsetMs = this.ctx.now() - now * 1000

    // 判斷是否首次結束 → 進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.park.updateAmbient(safeDt, now, true)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      const light = this.logic.lightAt(now)
      if (light !== this.light) {
        this.light = light
        if (light === 'green') this.ctx.audio.beep(880, 0.15, 'square', 0.2)
        else if (light === 'yellow') this.ctx.audio.beep(600, 0.1, 'square', 0.15)
        else this.ctx.audio.beep(220, 0.3, 'sawtooth', 0.22)
      }
      this.pending.forEach((_s, id) => this.flush(id))

      // 更新巨型紅綠燈機器人與公園環境
      this.park.updateLight(this.light, safeDt, now)
      this.park.updateAmbient(safeDt, now, this.firstBannerAt !== null)

      // 更新所有 3D 動物選手位置、動畫與抓包驚嘆號
      this.ctx.players.forEach((p, idx) => {
        const w = this.logic.walkers.get(p.id)!
        const ch = this.chars.get(p.id)!
        const laneZ = this.park.laneZ[idx] ?? 0
        const penAge = now - (this.penaltyAt.get(p.id) ?? -99)
        const alertIcon = this.park.alertIcons.get(p.id)

        if (w.finishedAt !== null) {
          // 衝線抵達終點 → 滑行至終點後並歡呼跳躍
          const curX = this.visualX.get(p.id) ?? 0
          const nextX = THREE.MathUtils.lerp(curX, FINISH_RUNOUT_X, Math.min(1, safeDt * 10))
          this.visualX.set(p.id, nextX)
          ch.root.position.set(nextX, 0, laneZ)
          if (Math.abs(FINISH_RUNOUT_X - nextX) < 0.28) {
            ch.setAnimation('victory', 1.15)
          } else {
            ch.setAnimation('run', 1.5)
          }
          ch.update(safeDt)
        } else if (penAge >= 0 && penAge < PENALTY_FALL_SEC) {
          // 紅燈偷動被抓包！拋物線彈飛退回起點
          const fromX = this.penaltyFromX.get(p.id) ?? 0
          const flyT = Math.min(1, penAge / PENALTY_FLY_SEC)
          const easeOut = 1 - Math.pow(1 - flyT, 2)
          const curX = THREE.MathUtils.lerp(fromX, 0, easeOut)
          const arcH = Math.sin(flyT * Math.PI) * Math.min(2.6, 0.9 + fromX * 0.08)
          this.visualX.set(p.id, curX)
          ch.root.position.set(curX, arcH, laneZ)
          if (penAge < PENALTY_FLY_SEC * 0.72) {
            ch.setAnimation('hit', 1.4)
          } else {
            ch.setAnimation('fall', 1.2)
          }
          ch.update(safeDt)
        } else {
          // 正常奔跑或紅燈木頭人定格
          const targetX = (w.steps / this.logic.finish) * TRACK_LEN
          const curX = this.visualX.get(p.id) ?? 0
          const nextX = THREE.MathUtils.lerp(curX, targetX, Math.min(1, safeDt * 14))
          this.visualX.set(p.id, nextX)
          ch.root.position.set(nextX, 0, laneZ)

          const sinceBump = now - (this.bump.get(p.id) ?? -9)
          const moving = Math.abs(targetX - curX) > 0.05 || sinceBump < 0.2

          if (this.light === 'red' && !moving) {
            // 紅燈定格：木頭人凍結姿勢
            ch.update(0)
          } else if (moving) {
            ch.setAnimation('run', 1.5)
            ch.update(safeDt)
          } else {
            ch.setAnimation('idle', 1)
            ch.update(safeDt)
          }
        }

        // 3D 紅色抓包驚嘆號（浮在選手頭頂彈跳）
        if (alertIcon) {
          if (penAge >= 0 && penAge < ALERT_ICON_SEC) {
            alertIcon.visible = true
            const bounce = Math.abs(Math.sin(penAge * 14)) * 0.35
            const pop = penAge < 0.14 ? 0.4 + (penAge / 0.14) * 0.85 : 1.15
            alertIcon.position.set(ch.root.position.x, ch.root.position.y + 2.7 + bounce, laneZ)
            alertIcon.scale.setScalar(pop)
            alertIcon.rotation.y = now * 3.5
          } else {
            alertIcon.visible = false
          }
        }
      })

      this.updateRaceCamera(safeDt, now)
      this.particles.update(safeDt)
    } else {
      // 尚未 start（例如 runtime.init() 初始繪製）
      this.park.updateLight('green', 0, 0)
      this.park.updateAmbient(0, 0, false)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    // 隱藏所有抓包驚嘆號
    this.park.alertIcons.forEach((icon) => {
      icon.visible = false
    })

    this.podiumRanks = this.currentRanks()
    this.podium.placeCharacters(this.podiumRanks, this.chars, this.particles)

    // 把太陽光移至頒獎台上方照亮得獎選手
    const p = this.podium.group.position
    this.engine.sun.position.set(p.x + 14, 34, p.z + 18)
    this.engine.sun.target.position.copy(p)
  }

  private currentRanks(): three.RankItem[] {
    return three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
  }

  /** 底部膠囊很窄，完整說明（含被罰次數）會壓到名字；這裡只顯示步數或抵達秒數 */
  private hudRanks(): three.RankItem[] {
    const short: Record<string, string> = {}
    this.logic.walkers.forEach((w, id) => (short[id] = w.finishedAt !== null ? `🏁 ${w.finishedAt.toFixed(1)}s` : `${w.steps} 步`))
    return three.rankByScores(this.ctx.players, this.logic.scores(), short)
  }

  private updateIntroCamera(dt: number) {
    // 賽前預覽運鏡：從巨型紅綠燈機器人平順拉遠至全場俯瞰起跑視角
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const w = this.park.trackWidth
    const startPos = new THREE.Vector3(20, 9.5 + w * 0.25, 14.5 + w * 0.55)
    const readyPos = new THREE.Vector3(-4 - w * 0.4, 11.2 + w * 0.34, 17.5 + w * 0.72)
    const startLook = new THREE.Vector3(ROBOT_X - 4, 4.8, 0)
    const readyLook = new THREE.Vector3(20.5, 2.8, 0)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateRaceCamera(dt: number, now: number) {
    let minX = Infinity
    let maxX = -Infinity
    this.visualX.forEach((x) => {
      if (x < minX) minX = x
      if (x > maxX) maxX = x
    })
    if (!Number.isFinite(minX)) {
      minX = 0
      maxX = 0
    }

    const w = this.park.trackWidth
    // 兼顧最落後選手與終點後方的巨型紅綠燈機器人，確保紅綠燈與全員始終在畫面內
    const focusX = THREE.MathUtils.clamp((minX + Math.max(maxX, 24)) * 0.5, 14, 24)
    const spanX = Math.max(24, ROBOT_X - minX)
    const zoom = Math.max(w * 0.65, (spanX - 24) * 0.42)

    const desiredPos = new THREE.Vector3(
      focusX - 18.5 - zoom * 0.45,
      10.8 + w * 0.28 + zoom * 0.22,
      16.5 + w * 0.55 + zoom * 0.52,
    )
    const desiredLook = new THREE.Vector3(focusX + 7.2, 2.8, 0)

    const k = Math.min(1, dt * 5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)

    // 抓包時輕微鏡頭震動
    let shakeX = 0
    let shakeY = 0
    if (now < this.shakeUntil) {
      const rem = (this.shakeUntil - now) / 0.32
      shakeX = Math.sin(now * 68) * 0.35 * rem
      shakeY = Math.cos(now * 54) * 0.25 * rem
    }

    this.engine.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z)
    this.engine.camera.lookAt(this.camLook)

    // 太陽光陰影追焦賽道重心
    this.engine.sun.position.set(focusX + 16, 38, 22)
    this.engine.sun.target.position.set(focusX, 0, 0)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '紅綠燈大賽頒獎典禮', this.ctx.players, this.podiumRanks, width, height)
      return
    }

    // 1. 紅燈全畫面四周淡紅警戒框（不遮中央 3D 畫面，瞬間提醒停手！）
    if (this.started && this.light === 'red') {
      const pulse = 0.22 + 0.14 * Math.sin(this.now * 16)
      g.save()
      g.strokeStyle = `rgba(255, 45, 55, ${pulse.toFixed(2)})`
      g.lineWidth = 28
      g.strokeRect(14, 14, width - 28, height - 28)
      g.restore()
    }

    // 2. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 3. 左上紅綠燈即時號誌膠囊（y = 88 避開主持人頂部工具列）
    const cardX = 36
    const cardY = 88
    const cardW = 350
    const cardH = 112
    const activeColor = LIGHT_COLOR[this.light]
    draw.roundRect(g, cardX, cardY, cardW, cardH, 26, 'rgba(15, 23, 42, 0.84)', activeColor, 4.5)

    // 三顆迷你燈珠（紅 / 黃 / 綠）
    const lights: Light[] = ['red', 'yellow', 'green']
    lights.forEach((l, i) => {
      const cx = cardX + 42 + i * 36
      const cy = cardY + 38
      const on = l === this.light
      g.save()
      g.beginPath()
      g.arc(cx, cy, 13, 0, Math.PI * 2)
      g.fillStyle = on ? LIGHT_COLOR[l] : 'rgba(255,255,255,0.16)'
      if (on) {
        g.shadowColor = LIGHT_COLOR[l]
        g.shadowBlur = 16
      }
      g.fill()
      g.restore()
    })

    draw.text(g, LIGHT_TEXT[this.light], cardX + 162, cardY + 42, 34, activeColor, 'left')
    draw.text(g, `目標 ${this.logic.finish} 步 ・ 紅燈別按！`, cardX + 26, cardY + 86, 22, '#e2e8f0', 'left')

    // 4. 第一名衝線橫幅
    if (this.firstBannerAt !== null) {
      const age = this.now - this.firstBannerAt
      if (age < 2.2) {
        const alpha = age > 1.7 ? Math.max(0, (2.2 - age) / 0.5) : 1
        g.save()
        g.globalAlpha = alpha
        draw.roundRect(g, 610, 92, 700, 74, 37, 'rgba(15,23,42,0.84)', '#ffd23f', 5)
        draw.text(g, `🏁 ${this.firstBannerName} 搶先衝線！`, 960, 130, 40, '#ffd23f')
        g.restore()
      }
    }

    // 5. 底部即時排名膠囊條（2～8 人緊湊防重疊）
    three.drawHudRankBar(g, this.ctx.players, this.hudRanks(), width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    this.offsetMs = this.ctx.now() - this.ctx.gameTime() * 1000
    if (this.started && this.podiumStartAt === null) {
      this.ctx.audio.resumeBgm()
    }
  }

  onPlayerDisconnected() {
    // 單鍵遊戲沒有連續狀態，斷線的人停在原地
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
  gameId: '017-red-light',
  thumbnail: '🚦',
  instructions: [
    '看大螢幕的紅綠燈機器人：綠燈（和黃燈）時每按一下前進一步',
    '紅燈時機器人轉身掃射雷射，還在按就會被彈飛退回起點！',
    `先走完 60（預設） 步衝線登上 3D 頒獎台的人獲勝，時間到則比誰走最遠`,
  ],
  controller: { type: 'single-button', label: '走！' },
  scoring: { unit: '步' },
  create: (ctx) => new RedLight(ctx),
})
