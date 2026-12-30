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
import { HUD_FONT, layoutPodiumRow } from '@/sdk/three/stage'
import { FINISH, MashSprintLogic } from './logic'
import { layoutSprintPodium, sprintPodiumPose } from './podium'
import { buildStadium, TRACK_LEN, type StadiumRefs } from './stadium'

const PODIUM_SEC = 5.5
const FINISH_RUNOUT_X = TRACK_LEN + 2.4

class MashSprint implements MiniGame {
  private logic!: MashSprintLogic
  private engine!: three.PartyThreeEngine
  private stadium!: StadiumRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private visualX = new Map<string, number>()
  private dustCooldown = new Map<string, number>()
  private hud!: Canvas2D
  private now = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false
  private lastSent = new Map<string, number>()

  // 演出狀態
  private ribbonAnim = 0
  private firstBannerAt: number | null = null
  private firstBannerName = ''
  private podiumStartAt: number | null = null
  private podium: ReturnType<typeof layoutSprintPodium> | null = null
  private podiumFraming: { aspect: number; framing: ReturnType<ReturnType<typeof layoutSprintPodium>['frame']> } | null = null
  private confettiTimer = 0
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private speedLineAlpha = 0

  constructor(private ctx: GameContext) {}

  initialize() {
    const ids = this.ctx.players.map((p) => p.id)
    this.logic = new MashSprintLogic(ids, this.ctx.duration, this.ctx.options?.finishSteps ?? FINISH)

    // 1. 建立共用 Three.js 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x2563eb,
      skyBottom: 0xbae6fd,
      fogColor: 0xcbeafe,
      fogNear: 75,
      fogFar: 200,
      fov: 44,
    })

    // 2. 建立動態適配 1～8 人的完整 3D 運動場
    this.stadium = buildStadium(this.ctx.players.length, this.ctx.random)
    this.engine.scene.add(this.stadium.root)

    // 3. 3D 粒子系統（煙塵、彩紙、衝線星光）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 建立每位玩家的 Low Poly 3D 動物角色
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const z = this.stadium.laneZ[i] ?? 0
      ch.root.position.set(0, 0, z)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.visualX.set(p.id, 0)
      this.dustCooldown.set(p.id, 0)
    })

    // 5. 透明 2D HUD 疊加層（只畫倒數條、速度線、迷你排名進度與頒獎資訊）
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始鏡頭設在俯瞰運動場全景位置（開場運鏡起點）
    const w = this.stadium.trackWidth
    this.camPos.set(-12, 13 + w * 0.35, 16 + w * 0.65)
    this.camLook.set(TRACK_LEN * 0.35, 1.5, 0)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
    this.setPhaseTag('intro')

    // 倒數階段（start 前）啟動預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.updateAmbient(dt, this.preTime, false)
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
    this.setPhaseTag('racing')
    this.ctx.audio.go()
    this.ctx.audio.startBgm(152)
    this.ctx.sendToPlayers({ prompt: '狂按衝刺！🏃', score: `0 / ${this.logic.finish} 步`, locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    if (this.podiumStartAt !== null) return
    const atMs = this.ctx.inputTime(input)
    if (!this.logic.press(input.playerId, atMs, this.now)) return

    const r = this.logic.runners.get(input.playerId)!
    const rate = this.logic.tapRate(input.playerId, atMs)
    const ch = this.chars.get(input.playerId)

    // 清脆腳步/按鍵音效（高頻連打時音高微揚）
    this.ctx.audio.beep(320 + Math.min(10, rate) * 28, 0.045, 'triangle', 0.045)

    // 快速連打時腳下噴出 3D 煙塵粒子
    if (ch && rate >= 3) {
      const lastDust = this.dustCooldown.get(input.playerId) ?? -1
      if (this.now - lastDust >= 0.09) {
        this.dustCooldown.set(input.playerId, this.now)
        this.particles.spawnDust(ch.root.position.x - 0.35, 0.08, ch.root.position.z, rate >= 7 ? 3 : 2)
      }
    }

    // 第一名衝線特效！
    if (this.logic.firstFinisherId === input.playerId && !this.stadium.ribbonBroken) {
      this.stadium.ribbonBroken = true
      this.firstBannerAt = this.now
      this.firstBannerName = this.ctx.player(input.playerId)?.name ?? '冠軍'
      this.ctx.audio.finish()
      const z = ch?.root.position.z ?? 0
      this.particles.spawnConfetti(TRACK_LEN, 2.4, z, 72)
      this.particles.spawnSparks(TRACK_LEN, 1.8, z, 0xffd23f, 18)
    }

    if (r.finishedAt !== null) {
      this.ctx.audio.score()
      this.ctx.sendToPlayers({ prompt: `🏁 抵達終點！${r.finishedAt.toFixed(2)} 秒`, locked: true }, [input.playerId])
      return
    }

    const last = this.lastSent.get(input.playerId) ?? -1
    if (this.now - last > 0.3) {
      this.lastSent.set(input.playerId, this.now)
      this.ctx.sendToPlayers({ score: `${r.steps} / ${this.logic.finish} 步` }, [input.playerId])
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    const nowMs = this.ctx.now()

    // 判斷是否進入 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      // 頒獎台演出階段
      const elapsed = now - this.podiumStartAt
      this.confettiTimer += safeDt
      if (this.confettiTimer >= 0.55) {
        this.confettiTimer = 0
        const p = this.stadium.podiumGroup.position
        this.particles.spawnConfetti(p.x, 4.8, p.z, 24)
      }
      this.updateAmbient(safeDt, now, true)
      this.updatePodiumCamera(safeDt, elapsed)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      // 正式比賽進行中
      let maxRate = 0
      this.ctx.players.forEach((p) => {
        const r = this.logic.runners.get(p.id)!
        const ch = this.chars.get(p.id)!
        const targetX = r.finishedAt !== null ? FINISH_RUNOUT_X : (r.steps / this.logic.finish) * TRACK_LEN
        const curX = this.visualX.get(p.id) ?? 0
        const nextX = THREE.MathUtils.lerp(curX, targetX, Math.min(1, safeDt * 12))
        this.visualX.set(p.id, nextX)
        ch.root.position.x = nextX

        const rate = this.logic.tapRate(p.id, nowMs)
        if (rate > maxRate) maxRate = rate
        const moving = Math.abs(targetX - curX) > 0.06 || rate > 0

        if (r.finishedAt !== null && Math.abs(targetX - curX) < 0.25) {
          ch.setAnimation('victory', 1.1)
        } else if (moving) {
          const animSpeed = 0.95 + Math.min(2.4, rate * 0.24)
          ch.setAnimation('run', animSpeed)
        } else {
          ch.setAnimation('idle', 1)
        }
        ch.update(safeDt)
      })

      // 衝線彩帶斷裂飄揚動畫
      if (this.stadium.ribbonBroken && this.ribbonAnim < 1) {
        this.ribbonAnim = Math.min(1, this.ribbonAnim + safeDt * 2.4)
        const a = this.ribbonAnim
        this.stadium.ribbonLeft.position.x = a * 2.8
        this.stadium.ribbonLeft.position.y = Math.max(0.15, 1.25 - a * 0.95)
        this.stadium.ribbonLeft.rotation.y = a * 1.15
        this.stadium.ribbonRight.position.x = a * 2.8
        this.stadium.ribbonRight.position.y = Math.max(0.15, 1.25 - a * 0.95)
        this.stadium.ribbonRight.rotation.y = -a * 1.15
      }

      // 高速連打速度線透明度
      const targetSpeedLine = maxRate >= 6 ? Math.min(0.65, (maxRate - 5) * 0.1) : 0
      this.speedLineAlpha = THREE.MathUtils.lerp(this.speedLineAlpha, targetSpeedLine, Math.min(1, safeDt * 8))

      this.updateAmbient(safeDt, now, this.stadium.ribbonBroken)
      this.updateRaceCamera(safeDt)
      this.particles.update(safeDt)
    } else {
      // 尚未 start（例如 runtime.init() 初始繪製）
      this.updateAmbient(0, 0, false)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.setPhaseTag('podium')
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    this.stadium.podiumGroup.visible = true
    const ranks = this.logic.rankings()
    const base = this.stadium.podiumGroup.position

    // 前三名放上頒獎台，其餘站在兩翼播放失敗動畫；全部面向 -X（頒獎台鏡頭方向）
    const podium = layoutSprintPodium(
      ranks.map((e) => ({ rank: e.rank, character: this.ctx.player(e.id)?.character })),
      this.stadium.podiumSpots,
      base,
    )
    this.podium = podium
    ranks.forEach((entry, idx) => {
      const ch = this.chars.get(entry.id)
      if (!ch) return
      const place = podium.places[idx]
      ch.setFacing(place.facing)
      ch.root.position.copy(place.position)
      ch.setLabelVisible(place.onPodium)
      if (place.onPodium) ch.setAnimation('victory', 1.05 + (2 - idx) * 0.1)
      else ch.setAnimation('lose', 1)
    })

    // 開場大彩紙
    this.particles.spawnConfetti(base.x, 4.5, base.z, 85)
  }

  private updateAmbient(dt: number, t: number, excited: boolean) {
    const bounceAmp = excited ? 0.34 : 0.12
    const bounceFreq = excited ? 9.5 : 4.2
    for (const sp of this.stadium.spectators) {
      sp.mesh.position.y = sp.baseY + Math.abs(Math.sin(t * bounceFreq + sp.phase)) * bounceAmp
    }
    for (const f of this.stadium.flags) {
      f.mesh.rotation.z = Math.sin(t * 4.5 + f.phase) * 0.22
    }
    for (const cl of this.stadium.clouds) {
      cl.mesh.position.x += cl.speed * dt
      if (cl.mesh.position.x > TRACK_LEN + 45) cl.mesh.position.x = -45
    }
  }

  private updateIntroCamera(dt: number) {
    // 3 秒倒數期間從俯瞰全場平順滑向起跑線斜前方，展現選手準備起跑
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const w = this.stadium.trackWidth
    const startPos = new THREE.Vector3(-12, 13 + w * 0.35, 16 + w * 0.65)
    const readyPos = new THREE.Vector3(-6.5, 5.2 + w * 0.28, 8.2 + w * 0.56)
    const startLook = new THREE.Vector3(TRACK_LEN * 0.35, 1.5, 0)
    const readyLook = new THREE.Vector3(6.5, 1.3, 0)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateRaceCamera(dt: number) {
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
    const midX = (minX + maxX) * 0.5
    const spread = maxX - minX
    const w = this.stadium.trackWidth

    // 依人數跑道寬度與前後拉距動態縮放，確保 2/4/6/8 人都滿版看清全體玩家
    const zoom = Math.max(w * 0.62, spread * 0.48)
    const desiredPos = new THREE.Vector3(
      midX - 5.5 - zoom * 0.32,
      5.6 + w * 0.22 + zoom * 0.36,
      9.2 + w * 0.45 + zoom * 0.68,
    )
    const desiredLook = new THREE.Vector3(Math.min(TRACK_LEN + 2, midX + 3.2), 1.25, 0)

    const k = Math.min(1, dt * 5.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 太陽陰影追焦比賽重心
    this.engine.sun.position.set(midX + 18, 36, 22)
    this.engine.sun.target.position.set(midX, 0, 0)
  }

  private updatePodiumCamera(dt: number, elapsed: number) {
    if (!this.podium) return
    const { aspect, fov } = this.engine.camera
    if (this.podiumFraming?.aspect !== aspect) this.podiumFraming = { aspect, framing: this.podium.frame(aspect, fov) }
    const { position: desiredPos, look: desiredLook } =
      sprintPodiumPose(this.podiumFraming.framing, this.stadium.podiumGroup.position, elapsed)
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    // 1. 高速連打速度線特效（畫面四周邊緣，不遮中央 3D 賽道）
    if (this.speedLineAlpha > 0.02 && this.podiumStartAt === null) {
      g.save()
      g.strokeStyle = `rgba(255,255,255,${this.speedLineAlpha.toFixed(2)})`
      g.lineWidth = 4
      const cx = width / 2
      const cy = height / 2
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2 + this.now * 3
        const r1 = 720 + ((i * 53) % 120)
        const r2 = 1120
        g.beginPath()
        g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.62)
        g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2 * 0.62)
        g.stroke()
      }
      g.restore()
    }

    // 2. 頂部倒數條（比賽進行中與開場）
    if (this.podiumStartAt === null) {
      const remaining = Math.max(0, this.ctx.duration - this.now)
      draw.timerBar(g, remaining, this.ctx.duration)
    }

    // 3. 第一名衝線橫幅
    if (this.firstBannerAt !== null && this.podiumStartAt === null) {
      const age = this.now - this.firstBannerAt
      if (age < 2.2) {
        const alpha = age > 1.7 ? Math.max(0, (2.2 - age) / 0.5) : 1
        g.save()
        g.globalAlpha = alpha
        draw.roundRect(g, 610, 96, 700, 74, 37, 'rgba(15,23,42,0.82)', '#ffd23f', 5)
        draw.text(g, `🏁 ${this.firstBannerName} 搶先衝線！`, 960, 134, 40, '#ffd23f')
        g.restore()
      }
    }

    // 4. 底部即時排名與進度條（名字放不下時縮字或分兩行；精簡浮空膠囊，絕不遮擋 3D 動物）
    const ranks = this.logic.rankings()
    if (this.podiumStartAt === null) {
      const n = ranks.length
      const padX = 48
      const gap = 14
      const cardW = Math.min(280, (width - padX * 2 - gap * (n - 1)) / Math.max(1, n))
      const totalW = cardW * n + gap * (n - 1)
      const startX = (width - totalW) / 2
      const y = height - 104

      ranks.forEach((entry, idx) => {
        const p = this.ctx.player(entry.id)
        if (!p) return
        const x = startX + idx * (cardW + gap)
        draw.roundRect(g, x, y, cardW, 82, 20, 'rgba(15, 23, 42, 0.78)', p.hex, 4)

        // 名次徽章
        const medalColor = entry.rank === 1 ? '#facc15' : entry.rank === 2 ? '#e2e8f0' : entry.rank === 3 ? '#f59e0b' : '#94a3b8'
        draw.roundRect(g, x + 10, y + 12, 42, 34, 10, medalColor)
        draw.text(g, `#${entry.rank}`, x + 31, y + 30, 22, '#0f172a')

        // 玩家名與進度/秒數（8 人緊湊排版不重疊）
        const compact = cardW < 230
        const nameSize = compact ? 19 : 23
        const statSize = compact ? 18 : 21
        const rightText = entry.finishedAt !== null ? `🏁${entry.finishedAt.toFixed(1)}s` : `${Math.round(entry.progress * 100)}%`
        draw.text(g, rightText, x + cardW - 10, y + 29, statSize, '#fde047', 'right')
        const nameW = cardW - 58 - 10 - draw.canvasMeasure(g, 800)(rightText, statSize) - 8
        const name = draw.fitTwoLineLabel(draw.canvasMeasure(g, 800), p.name, nameW, nameSize, 13)
        name.lines.forEach((line, i) => {
          draw.text(g, line, x + 58, y + 29 + (i - (name.lines.length - 1) / 2) * (name.size + 2), name.size, '#ffffff', 'left')
        })

        // 迷你進度條
        const barX = x + 12
        const barY = y + 56
        const barW = cardW - 24
        draw.roundRect(g, barX, barY, barW, 14, 7, 'rgba(255,255,255,0.16)')
        if (entry.progress > 0) {
          draw.roundRect(g, barX, barY, Math.max(14, barW * entry.progress), 14, 7, p.hex)
        }
      })
    } else {
      // 5. 頒獎台階段 HUD（上方橫幅 + 右下精簡完整排名表，保留中央 3D 頒獎台完整視角）
      draw.roundRect(g, 610, 24, 700, 80, 40, 'rgba(15, 23, 42, 0.84)', '#facc15', 5)
      draw.text(g, '🏆 田徑大賽頒獎典禮 🏆', 960, 65, 44, '#facc15')

      const panelW = 420
      const rowH = 54
      const panelH = 56 + ranks.length * rowH + 14
      const px = width - panelW - 36
      const py = height - panelH - 32
      draw.roundRect(g, px, py, panelW, panelH, 24, 'rgba(15, 23, 42, 0.82)', 'rgba(255,255,255,0.28)', 3)
      draw.text(g, '完整排名', px + panelW / 2, py + 30, 26, '#fde047')
      const measure = (text: string, size: number) => {
        g.font = `800 ${size}px ${HUD_FONT}`
        return g.measureText(text).width
      }
      ranks.forEach((entry, i) => {
        const p = this.ctx.player(entry.id)
        if (!p) return
        const ry = py + 58 + i * rowH
        draw.roundRect(g, px + 14, ry, panelW - 28, rowH - 8, 14, 'rgba(255,255,255,0.08)', p.hex, 2)
        const medal = entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `#${entry.rank}`
        draw.text(g, medal, px + 44, ry + 23, 24, '#ffffff')
        const stat = entry.finishedAt !== null ? `${entry.finishedAt.toFixed(2)}s` : `${entry.steps} 步`
        const row = layoutPodiumRow(measure, p.name, stat, panelW - 28)
        draw.text(g, row.name, px + 80, ry + (row.twoLines ? 13 : 23), row.nameSize, '#ffffff', 'left')
        draw.text(g, row.stat ?? stat, row.twoLines ? px + 80 : px + panelW - 26, ry + (row.twoLines ? 33 : 23), row.statSize, '#fde047', row.twoLines ? 'left' : 'right')
      })
    }
  }

  private setPhaseTag(phase: 'intro' | 'racing' | 'podium') {
    ;(window as any).__partyGamePhase = phase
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
    // 單鍵連打沒有連續輸入狀態，斷線選手停在原地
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
  gameId: '001-mash-sprint',
  thumbnail: '🏃',
  instructions: ({ finishSteps }) => [
    '看到 GO 就狂按手機上的大按鈕，驅動你的 3D 動物選手全力奔跑！',
    '按得越快跑步動畫越快，還會噴出衝刺煙塵與速度線',
    finishSteps ? `先跑完 ${finishSteps} 步的人獲勝！` : '先跑到終點的人獲勝！',
  ],
  controller: { type: 'single-button', label: '衝刺！' },
  scoring: { unit: '步' },
  create: (ctx) => new MashSprint(ctx),
})
