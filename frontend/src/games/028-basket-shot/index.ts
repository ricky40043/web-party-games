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
import { shotReach, BasketShotLogic, MAKE_HALF, RIM_EXTRA, SWISH_HALF, type Shot, type ShotKind } from './logic'
import {
  BALL_RADIUS,
  buildStreetCourt,
  powerToZ,
  RIM_Y,
  SHOOTER_Z,
  type CourtSceneRefs,
} from './scene3d'

const FLIGHT = 0.6 // 球飛到籃框高度的秒數
const AFTER = 0.55 // 進籃或落地的秒數
const PODIUM_SEC = 5.5

const LABEL: Record<ShotKind, string> = {
  swish: '空心！+3',
  make: '進了！+2',
  'rim-in': '擦框滾進 +2',
  'rim-out': '擦框彈出…',
  short: '太近了',
  long: '太遠了',
}

const PHONE: Record<ShotKind, string> = {
  swish: '🏀 空心！+3 分',
  make: '🏀 進了！+2 分',
  'rim-in': '🏀 擦框滾進！+2 分',
  'rim-out': '😣 擦框彈出，差一點點',
  short: '⬇️ 太近了，力道加大一點',
  long: '⬆️ 太遠了，力道小一點',
}

interface ActiveShot {
  shot: Shot
  impacted: boolean
  onFire: boolean
  flameAcc: number
  rimSide: number
}

interface FloatingBanner {
  worldPos: THREE.Vector3
  text: string
  color: string
  bornAt: number
}

/** 球心離掌心一個球半徑 */
const PALM = new THREE.Vector3(0.3, 0, 0)

class BasketShot implements MiniGame {
  private logic!: BasketShotLogic
  private engine!: three.PartyThreeEngine
  private court!: CourtSceneRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private chars = new Map<string, three.PartyCharacter>()
  private activeShots = new Map<string, ActiveShot>()
  private streaks = new Map<string, number>()
  private reactUntil = new Map<string, number>()
  private banners: FloatingBanner[] = []
  private hud!: Canvas2D

  private now = 0
  private shownIdeal = 0.625
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private crowdExcitedUntil = 0

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BasketShotLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.shotCooldownMs,
    )
    this.shownIdeal = this.logic.idealAt(0)

    // 1. 建立 Three.js 陽光街頭派對場景引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1d9bf0,
      skyBottom: 0xdbf4ff,
      fogColor: 0xe0f2fe,
      fogNear: 58,
      fogFar: 185,
      fov: 44,
    })

    // 2. 建立 3D 陽光街頭籃球派對球場
    this.court = buildStreetCourt(this.ctx.players, this.ctx.random)
    this.court.updateHoopPositions(this.shownIdeal)
    this.engine.scene.add(this.court.root)

    // 3. 建立 3D 粒子系統與賽後 3D 頒獎台
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 75))
    this.engine.scene.add(this.podium.group)

    // 4. 建立 1～8 位 3D 動物選手站立於各自籃架前方
    this.ctx.players.forEach((p, i) => {
      const lane = this.court.lanes.get(p.id)!
      const ch = new three.PartyCharacter(p, i)
      ch.root.position.set(lane.x, 0, SHOOTER_Z)
      ch.setFacing(0) // 賽前預覽面向鏡頭熱身
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.streaks.set(p.id, 0)
      this.reactUntil.set(p.id, 0)
    })

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽鏡頭位置（俯瞰街頭球場全景）
    const { startPos, startLook } = this.computeCameraTargets()
    this.camPos.copy(startPos)
    this.camLook.copy(startLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.court.updateAmbient(dt, this.preTime, false)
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
    this.ctx.audio.startBgm(138)
    // 開賽後全部動物轉身面向籃框準備投籃
    this.chars.forEach((ch) => {
      ch.setFacing(Math.PI)
      ch.setAnimation('idle', 1)
    })
    this.ctx.sendToPlayers({ prompt: '往上揮投籃！看大螢幕的理想力道條', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'swing') return
    if (this.podiumStartAt !== null) return
    const power = Number(input.inputData?.power ?? 0)
    const shot = this.logic.shoot(input.playerId, power, this.ctx.inputTime(input), this.now)
    if (!shot) return

    const prevStreak = this.streaks.get(input.playerId) ?? 0
    const nextStreak = shot.points > 0 ? prevStreak + 1 : 0
    this.streaks.set(input.playerId, nextStreak)
    const onFire = prevStreak >= 2 || (prevStreak >= 1 && shot.points > 0)

    this.chars.get(input.playerId)?.hold(null)
    this.activeShots.set(input.playerId, {
      shot,
      impacted: false,
      onFire,
      flameAcc: 0,
      rimSide: this.ctx.random() < 0.5 ? -1 : 1,
    })

    // 動物起跳投籃動畫 + 出手音效
    const ch = this.chars.get(input.playerId)
    if (ch) {
      ch.setFacing(Math.PI)
      ch.setAnimation(shot.power > 0.65 ? 'jump' : 'swing', 1.35)
    }
    this.ctx.audio.whoosh()

    // 依本局的投籃間隔限制出手頻率
    const s = this.logic.shooters.get(input.playerId)!
    const fireTag = nextStreak >= 2 ? ` 🔥${nextStreak}連進！` : ''
    this.ctx.sendToPlayers({ prompt: `${PHONE[shot.kind]}${fireTag}（共 ${s.score} 分）` }, [input.playerId])
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    // 籃框平順滑動至當下理想力道位置
    const targetIdeal = this.logic.idealAt(now)
    this.shownIdeal += (targetIdeal - this.shownIdeal) * Math.min(1, safeDt * 4)
    this.court.updateHoopPositions(this.shownIdeal)

    // 判斷是否進入 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.court.updateAmbient(safeDt, now, true)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      this.updateActiveShots(safeDt, now)
      this.court.updateAmbient(safeDt, now, now < this.crowdExcitedUntil)
      this.updatePlayCamera(safeDt, now)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
    } else {
      this.court.updateAmbient(0, 0, false)
      this.chars.forEach((ch) => ch.update(0))
    }

    // 清除過期的浮動文字
    this.banners = this.banners.filter((b) => now - b.bornAt < 1.15)

    this.engine.render()
    this.renderHud()
  }

  private updateActiveShots(dt: number, now: number) {
    const hoopZ = powerToZ(this.shownIdeal)

    this.ctx.players.forEach((p) => {
      const lane = this.court.lanes.get(p.id)!
      const ch = this.chars.get(p.id)!
      const active = this.activeShots.get(p.id)
      const streak = this.streaks.get(p.id) ?? 0

      // 連進發燙球體發光
      if (streak >= 2 || active?.onFire) {
        lane.ballMat.emissive.setHex(0xff6b00)
        lane.ballMat.emissiveIntensity = 0.55 + Math.sin(now * 16) * 0.2
      } else {
        lane.ballMat.emissive.setHex(0x000000)
        lane.ballMat.emissiveIntensity = 0
      }

      if (active) {
        const since = now - active.shot.at
        if (since < FLIGHT + AFTER) {
          // 投籃起跳瞬間讓動物短暫離地
          if (since < 0.32) {
            const jumpU = since / 0.32
            ch.root.position.y = Math.sin(Math.PI * jumpU) * 0.58 * shotReach(active.shot)
          } else {
            ch.root.position.y = 0
          }

          // 球飛抵籃框瞬間觸發一次進球/打鐵演出
          if (since >= FLIGHT && !active.impacted) {
            active.impacted = true
            this.handleShotImpact(p.id, lane.x, hoopZ, active)
          }

          // 計算 3D 籃球拋物線位置
          const pos = this.computeBallPos3D(active, since, lane.x, hoopZ)
          lane.ball.position.copy(pos)
          // 籃球真實後旋（backspin）
          lane.ball.rotation.x -= dt * (since <= FLIGHT ? 11 : 6)
          lane.ball.rotation.z += dt * 1.5

          // 連進發燙火焰粒子軌跡
          if (active.onFire && since <= FLIGHT + 0.12) {
            active.flameAcc += dt
            if (active.flameAcc >= 0.04) {
              active.flameAcc = 0
              this.particles.spawnSparks(pos.x, pos.y, pos.z, 0xff9f1c, 2)
            }
          }
          return
        } else {
          // 投籃演出結束，球回到手上
          this.activeShots.delete(p.id)
        }
      }

      // 沒有飛行中的球：球握在動物身旁，反應動畫結束後轉回籃框待命
      ch.root.position.y = 0
      const reactEnd = this.reactUntil.get(p.id) ?? 0
      if (now >= reactEnd) {
        ch.setFacing(Math.PI)
        ch.setAnimation('idle', 1)
      }
      const bob = Math.sin(now * 3.5 + lane.x) * 0.06
      lane.ball.position.set(lane.x + 0.36, 1.12 + bob, SHOOTER_Z - 0.35)
      ch.hold(lane.ball, { grip: PALM, fist: 0.35 }) // 球托在掌心
    })
  }

  private handleShotImpact(playerId: string, laneX: number, hoopZ: number, active: ActiveShot) {
    const { shot } = active
    const ch = this.chars.get(playerId)
    const streak = this.streaks.get(playerId) ?? 0

    if (shot.kind === 'swish') {
      this.court.triggerImpact(playerId, 'swish')
      this.particles.spawnConfetti(laneX, RIM_Y + 0.4, hoopZ, 26)
      this.particles.spawnSparks(laneX, RIM_Y, hoopZ, 0xfacc15, 16)
      this.ctx.audio.score()
      this.ctx.audio.beep(1180, 0.08, 'sine', 0.06)
      this.crowdExcitedUntil = Math.max(this.crowdExcitedUntil, this.now + 1.4)
      if (ch) {
        ch.setFacing(0) // 轉身面向鏡頭慶祝！
        ch.setAnimation('victory', 1.25)
        this.reactUntil.set(playerId, this.now + 0.9)
      }
    } else if (shot.points > 0) {
      this.court.triggerImpact(playerId, shot.kind === 'rim-in' ? 'rim-in' : 'make')
      this.particles.spawnConfetti(laneX, RIM_Y + 0.3, hoopZ, 16)
      this.particles.spawnSparks(laneX, RIM_Y, hoopZ, 0x4ade80, 10)
      this.ctx.audio.score()
      this.crowdExcitedUntil = Math.max(this.crowdExcitedUntil, this.now + 1.0)
      if (ch) {
        ch.setFacing(0)
        ch.setAnimation('victory', 1.1)
        this.reactUntil.set(playerId, this.now + 0.85)
      }
    } else if (shot.kind === 'rim-out') {
      this.court.triggerImpact(playerId, 'rim-out')
      this.particles.spawnSparks(laneX, RIM_Y + 0.1, hoopZ, 0xf97316, 10)
      this.ctx.audio.hit()
      if (ch) {
        ch.setFacing(Math.PI)
        ch.setAnimation('hit', 1.1)
        this.reactUntil.set(playerId, this.now + 0.65)
      }
    } else {
      this.ctx.audio.fail()
      if (ch) {
        ch.setFacing(Math.PI)
        ch.setAnimation('lose', 1.05)
        this.reactUntil.set(playerId, this.now + 0.65)
      }
    }

    const col = shot.points === 3 ? '#fde047' : shot.points > 0 ? '#4ade80' : '#f87171'
    const fireSuffix = streak >= 2 && shot.points > 0 ? ` 🔥x${streak}` : ''
    this.banners.push({
      worldPos: new THREE.Vector3(laneX, RIM_Y + 1.55, hoopZ),
      text: `${LABEL[shot.kind]}${fireSuffix}`,
      color: col,
      bornAt: this.now,
    })
  }

  /** 計算 3D 籃球在飛行與入籃/彈框後的立體座標 */
  private computeBallPos3D(active: ActiveShot, t: number, laneX: number, hoopZ: number): THREE.Vector3 {
    const { shot, rimSide } = active
    const sx = laneX + 0.28
    const sy = 1.95
    const sz = SHOOTER_Z - 0.32
    const reach = shotReach(shot)
    const contactY = THREE.MathUtils.lerp(BALL_RADIUS, RIM_Y + 0.12, reach * reach)
    const targetZ = shot.points > 0 || shot.kind === 'rim-out' ? hoopZ : Math.min(sz, powerToZ(shot.power))
    const arc = (2.6 + shot.power * 1.45) * reach

    if (t <= FLIGHT) {
      const u = t / FLIGHT
      const x = THREE.MathUtils.lerp(sx, laneX + (shot.kind === 'rim-in' ? rimSide * 0.18 : 0), u)
      const z = THREE.MathUtils.lerp(sz, targetZ, u)
      const y = THREE.MathUtils.lerp(sy, contactY, u) + 4 * u * (1 - u) * arc
      return new THREE.Vector3(x, y, z)
    }

    const v = Math.min(1, (t - FLIGHT) / AFTER)
    if (shot.points > 0) {
      // 進球：穿過籃網墜地並輕微彈跳
      const fallY = v < 0.72
        ? THREE.MathUtils.lerp(RIM_Y, BALL_RADIUS, Math.pow(v / 0.72, 1.5))
        : BALL_RADIUS + Math.sin(((v - 0.72) / 0.28) * Math.PI) * 0.62
      return new THREE.Vector3(laneX, fallY, hoopZ)
    }

    if (shot.kind === 'rim-out') {
      // 擦框彈出：撞框後往側前方高彈飛落
      const dirZ = shot.power < shot.ideal ? 1 : -1
      const bounceX = laneX + rimSide * v * 1.35
      const bounceZ = hoopZ + dirZ * v * 1.45
      const bounceY = Math.max(BALL_RADIUS, RIM_Y + Math.sin(Math.PI * v) * 1.15 - v * v * (RIM_Y - BALL_RADIUS))
      return new THREE.Vector3(bounceX, bounceY, bounceZ)
    }

    // 太近或太遠：直接落下並往前滾動一點
    const dz = (targetZ - sz) * 0.22
    const y = Math.max(BALL_RADIUS, THREE.MathUtils.lerp(contactY, BALL_RADIUS, v * v))
    return new THREE.Vector3(laneX, y, targetZ + dz * v)
  }

  private computeCameraTargets() {
    const w = this.court.totalWidth
    // 依人數動態縮放，確保 1～8 座籃架與選手滿版無遮擋
    const playZ = Math.max(11.6, 8.6 + w * 0.62)
    const playY = Math.max(6.4, 4.9 + w * 0.19)
    const startPos = new THREE.Vector3(w * 0.28, playY + 5.5, playZ + 6.5)
    const readyPos = new THREE.Vector3(0, playY, playZ)
    const startLook = new THREE.Vector3(0, 1.8, -1.2)
    const readyLook = new THREE.Vector3(0, 2.0, -0.4)
    return { startPos, readyPos, startLook, readyLook }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const { startPos, readyPos, startLook, readyLook } = this.computeCameraTargets()
    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, now: number) {
    const { readyPos, readyLook } = this.computeCameraTargets()
    const swayX = Math.sin(now * 0.45) * 0.35
    const desiredPos = new THREE.Vector3(readyPos.x + swayX, readyPos.y, readyPos.z)
    const desiredLook = new THREE.Vector3(readyLook.x, readyLook.y, powerToZ(this.shownIdeal) * 0.28)
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    const ranks = this.getRanks()
    this.podium.placeCharacters(ranks, this.chars, this.particles)
  }

  private getRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.logic.shooters.forEach((s, id) => {
      stats[id] = `${s.score} 分`
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.getRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '投籃高手頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數計時條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 頂部中央理想力道儀表板（y = 88 >= 86，置中完全避開左右主持人工具列）
    const panelW = 780
    const panelH = 86
    const px = (width - panelW) / 2
    const py = 88
    draw.roundRect(g, px, py, panelW, panelH, 24, 'rgba(15, 23, 42, 0.78)', 'rgba(255,255,255,0.28)', 3)

    const until = Math.max(0, this.logic.nextShiftAt(this.now) - this.now)
    const moving = Math.abs(this.shownIdeal - this.logic.idealAt(this.now)) > 0.003
    const statusText = moving ? '🏀 籃框移動中！' : `🏀 籃框 ${Math.ceil(until)} 秒後移動`
    draw.text(g, statusText, px + 24, py + 25, 22, moving ? '#fde047' : '#ffffff', 'left')
    draw.text(g, '黃色空心 +3　綠色進球 +2　橘色擦框', px + panelW - 24, py + 25, 19, '#cbd5e1', 'right')

    // 理想力道色帶
    const bx0 = px + 26
    const bw = panelW - 52
    const barY = py + 48
    const barH = 22
    const bxOf = (v: number) => bx0 + bw * Math.max(0, Math.min(1, v))
    draw.roundRect(g, bx0, barY, bw, barH, 11, 'rgba(255,255,255,0.16)')

    const drawBand = (half: number, color: string) => {
      const x1 = bxOf(this.shownIdeal - half)
      const x2 = bxOf(this.shownIdeal + half)
      g.fillStyle = color
      g.fillRect(x1, barY, Math.max(2, x2 - x1), barH)
    }
    drawBand(MAKE_HALF + RIM_EXTRA, 'rgba(251, 146, 60, 0.85)')
    drawBand(MAKE_HALF, 'rgba(74, 222, 128, 0.95)')
    drawBand(SWISH_HALF, '#fde047')

    // 繪製每位玩家最近一次出手的彩色力道指標（清楚對照力道是否太輕/太重）
    this.ctx.players.forEach((p) => {
      const s = this.logic.shooters.get(p.id)
      if (!s?.last || this.now - s.last.at > 2.2) return
      const mx = bxOf(s.last.power)
      g.fillStyle = p.hex
      g.strokeStyle = '#0f172a'
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(mx, barY - 1)
      g.lineTo(mx - 8, barY - 13)
      g.lineTo(mx + 8, barY - 13)
      g.closePath()
      g.fill()
      g.stroke()
    })

    // 3. 3D 籃框上方投影浮動結果文字
    for (const b of this.banners) {
      const age = this.now - b.bornAt
      const alpha = age > 0.75 ? Math.max(0, (1.15 - age) / 0.4) : 1
      this.projVec.copy(b.worldPos)
      this.projVec.y += age * 0.9
      this.projVec.project(this.engine.camera)
      if (this.projVec.z > 1) continue
      const sx = (this.projVec.x * 0.5 + 0.5) * width
      const sy = (-this.projVec.y * 0.5 + 0.5) * height
      g.save()
      g.globalAlpha = alpha
      draw.text(g, b.text, sx, sy, 34, b.color)
      g.restore()
    }

    // 4. 底部即時排名膠囊條（不擋中央 3D 球場）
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
    // 投籃是離散輸入，沒有需要歸零的連續狀態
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
  gameId: '028-basket-shot',
  thumbnail: '🏀',
  instructions: ({ shotCooldownMs }) => [
    '往上揮手機投籃，也能按住蓄力、放開出手。',
    '看力道條。黃色得 3 分，綠色得 2 分，橘色有一半機會進球。',
    shotCooldownMs ? `投完等 ${shotCooldownMs / 1000} 秒再投。籃框每 5 秒移動，總分最高的人贏！` : '等下一球準備好再投。籃框每 5 秒移動，總分最高的人贏！',
  ],
  controller: { type: 'swing', swingDirection: 'up', safetyNotice: true },
  scoring: { unit: '分' },
  create: (ctx) => new BasketShot(ctx),
})
