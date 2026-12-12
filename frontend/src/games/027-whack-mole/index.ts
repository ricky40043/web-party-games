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
import { HOLES, makeMoles, POINTS, WhackMoleLogic } from './logic'
import { BOARD_TOP_Y, buildWhackMoleScene, type WhackSceneRefs } from './scene3d'

const POP_SEC = 0.12 // 地鼠冒出／縮回的動畫時間
const PODIUM_SEC = 5.5

interface FloatingFx {
  hole: number
  at: number
  text: string
  color: string
  playerHex: string
  offsetX: number
}

class WhackMole implements MiniGame {
  private logic!: WhackMoleLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: WhackSceneRefs
  private particles!: three.ParticleSystem
  private hud!: Canvas2D
  private now = 0
  private startMs = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private shakeTime = 0
  private fxList: FloatingFx[] = []
  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new WhackMoleLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      makeMoles(this.ctx.random, this.ctx.duration, (this.ctx.options?.stayMs ?? 900) / 1000),
    )

    // 1. 建立 Three.js 晴朗藍天派對引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x2563eb,
      skyBottom: 0xbae6fd,
      fogColor: 0xdbeafe,
      fogNear: 55,
      fogFar: 175,
      fov: 44,
    })

    // 2. 建立陽光草地九宮格打地鼠遊樂園 3D 場景
    this.scene3d = buildWhackMoleScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)

    // 3. 3D 粒子系統（煙塵、火花、彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 開場預覽鏡頭起點（高空斜俯瞰全景）
    this.camPos.set(-8.5, 16.5, 19.5)
    this.camLook.set(0, 0.8, -0.5)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前倒數期間執行預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.scene3d.updateAmbient(dt, this.preTime)
      this.scene3d.chars.forEach((ch) => ch.update(dt))
      this.updateIntroCamera(dt)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private buildPhoneMoleVisual(hitIds: number[] = []) {
    return {
      kind: 'mole' as const,
      title: '🐹 地鼠即時同步板（直接看手機按對應編號！）',
      originMs: this.startMs,
      rows: 3,
      cols: 3,
      hitIds,
      events: this.logic.moles.map((m) => ({
        id: m.id,
        hole: m.hole,
        appearMs: Math.round(m.start * 1000),
        hideMs: Math.round(m.end * 1000),
        icon: m.kind === 'bomb' ? '💣' : m.kind === 'gold' ? '🌟' : '🐹',
        color: m.kind === 'bomb' ? '#ef4444' : m.kind === 'gold' ? '#facc15' : '#4ade80',
        danger: m.kind === 'bomb',
      })),
    }
  }

  start() {
    this.startMs = this.ctx.now()
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(144)
    this.ctx.sendToPlayers({
      prompt: '看到 🐹🌟 就按對應編號，別打 💣！',
      locked: false,
      score: '0 分',
      phoneVisual: this.buildPhoneMoleVisual(),
    })
  }

  private inputGameTime(input: PlayerInput) {
    const lag = Math.max(0, this.ctx.now() - this.ctx.inputTime(input)) / 1000
    return Math.max(0, this.ctx.gameTime() - lag)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    if (this.podiumStartAt !== null) return
    const hole = Number(input.inputData?.id)
    const id = input.playerId
    const res = this.logic.whack(id, hole, this.inputGameTime(input), this.ctx.gameTime())
    if (res.kind === 'ignored') return

    const pl = this.ctx.player(id)
    const ch = this.scene3d.chars.get(id)
    const holeRig = this.scene3d.holes[hole]
    const hex = pl?.hex ?? '#facc15'
    const colorNum = new THREE.Color(hex).getHex()

    // 動物轉向該洞口並揮擊（敲中炸彈則觸發 hit 受擊動畫）
    if (ch && holeRig) {
      const dx = holeRig.position.x - ch.root.position.x
      const dz = holeRig.position.z - ch.root.position.z
      ch.setFacing(Math.atan2(dx, dz))
      ch.setAnimation(res.kind === 'bomb' ? 'hit' : 'attack', res.kind === 'bomb' ? 1.4 : 1.6)
      this.scene3d.charAnimTimer.set(id, res.kind === 'bomb' ? 0.45 : 0.32)
      // 該洞上方瞬間出現玩家專屬色 3D 卡通充氣大槌「咚！」敲下
      this.scene3d.spawnMallet(hole, hex, ch.root.position)
    }

    const hx = holeRig?.position.x ?? 0
    const hz = holeRig?.position.z ?? 0
    const hy = BOARD_TOP_Y + 0.85

    if (res.kind === 'miss') {
      this.ctx.audio.beep(190, 0.05, 'sine', 0.04)
      this.particles.spawnDust(hx, BOARD_TOP_Y + 0.2, hz, 3)
      this.pushFx(hole, '💨', '#ffffff', hex)
    } else {
      const pts = res.points
      const text = pts > 0 ? `+${pts}` : `${pts}`
      const textColor = res.kind === 'bomb' ? '#ff4d4d' : res.kind === 'gold' ? '#ffd23f' : '#4ade80'
      this.pushFx(hole, text, textColor, hex)

      if (res.kind === 'bomb') {
        this.ctx.audio.fail()
        this.shakeTime = 0.28
        this.scene3d.triggerHoleSquash(hole, true)
        this.particles.spawnSparks(hx, hy, hz, 0xef4444, 14)
        this.particles.spawnSparks(hx, hy + 0.2, hz, 0x1e293b, 10)
        this.particles.spawnDust(hx, hy, hz, 6)
      } else if (res.kind === 'gold') {
        this.ctx.audio.success()
        this.scene3d.triggerHoleSquash(hole, false)
        this.particles.spawnSparks(hx, hy, hz, 0xfacc15, 16)
        this.particles.spawnConfetti(hx, hy + 0.4, hz, 24)
      } else {
        this.ctx.audio.hit()
        this.scene3d.triggerHoleSquash(hole, false)
        this.particles.spawnSparks(hx, hy, hz, colorNum, 10)
        this.particles.spawnSparks(hx, hy + 0.2, hz, 0xfef08a, 5)
      }
      this.dirty.add(id)
    }
  }

  private pushFx(hole: number, text: string, color: string, playerHex: string) {
    const jitter = (this.ctx.random() - 0.5) * 64
    this.fxList.push({ hole, at: this.now, text, color, playerHex, offsetX: jitter })
    if (this.fxList.length > 36) this.fxList.splice(0, this.fxList.length - 36)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    // 節流同步手機分數
    this.dirty.forEach((id) => {
      if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
      this.dirty.delete(id)
      this.lastSent.set(id, now)
      const pl = this.logic.players.get(id)!
      this.ctx.sendToPlayers({ score: `${pl.score} 分`, phoneVisual: this.buildPhoneMoleVisual([...pl.whacked]) }, [id])
    })

    // 判斷是否進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(safeDt, now)
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.scene3d.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      this.updateMoles(now)
      this.updateCharacters(safeDt)
      this.scene3d.updateAmbient(safeDt, now)
      this.scene3d.updateMallets(safeDt)
      this.particles.update(safeDt)
      this.updatePlayCamera(safeDt)
      this.fxList = this.fxList.filter((f) => now - f.at < 0.65)
    } else {
      this.scene3d.updateAmbient(0, 0)
      this.scene3d.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private updateMoles(now: number) {
    const active = this.logic.activeAt(now)
    const totalPlayers = Math.max(1, this.ctx.players.length)

    for (let k = 0; k < HOLES; k++) {
      const rig = this.scene3d.holes[k]
      const m = active.find((mm) => mm.hole === k)

      if (!m) {
        rig.moleRoot.visible = false
        rig.lastMoleId = null
        continue
      }

      // 檢查是否全部玩家都已打過此地鼠（單人玩敲中即縮回，多人玩保留給還沒打的人）
      let whackedCount = 0
      this.logic.players.forEach((p) => {
        if (p.whacked.has(m.id)) whackedCount++
      })
      const allWhacked = whackedCount >= totalPlayers && m.kind !== 'bomb'

      if (rig.lastMoleId !== m.id) {
        rig.lastMoleId = m.id
        rig.normalMesh.visible = m.kind === 'normal'
        rig.goldMesh.visible = m.kind === 'gold'
        rig.bombMesh.visible = m.kind === 'bomb'
      }

      const age = now - m.start
      const left = m.end - now
      const rawRise = Math.max(0, Math.min(1, age / POP_SEC, left / POP_SEC))
      // 彈性冒出曲線
      const rise = 1 - Math.pow(1 - rawRise, 2.5)

      if (allWhacked && rig.squashTimer <= 0.02) {
        rig.moleRoot.visible = false
        continue
      }

      rig.moleRoot.visible = true
      const baseY = THREE.MathUtils.lerp(-1.25, 0.06, rise)
      rig.moleRoot.position.y = baseY

      // 敲中壓扁與震動效果
      if (rig.squashTimer > 0) {
        const s = Math.min(1, rig.squashTimer / 0.25)
        rig.moleRoot.scale.set(1 + s * 0.38, Math.max(0.42, 1 - s * 0.56), 1 + s * 0.38)
        rig.moleRoot.rotation.y = Math.sin(now * 48) * 0.25 * s
      } else {
        rig.moleRoot.scale.set(1, 1, 1)
        rig.moleRoot.rotation.y = m.kind === 'gold' ? Math.sin(now * 6) * 0.28 : Math.sin(now * 4 + k) * 0.12
      }
    }
  }

  private updateCharacters(dt: number) {
    this.scene3d.chars.forEach((ch, id) => {
      const rem = this.scene3d.charAnimTimer.get(id) ?? 0
      if (rem > 0) {
        const next = Math.max(0, rem - dt)
        this.scene3d.charAnimTimer.set(id, next)
        if (next === 0) {
          ch.setAnimation('idle', 1)
          const home = this.scene3d.charHomeFacing.get(id) ?? 0
          ch.setFacing(home)
        }
      }
      ch.update(dt)
    })
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    const startPos = new THREE.Vector3(-8.5, 16.5, 19.5)
    const readyPos = new THREE.Vector3(0, 12.6, 13.8)
    const startLook = new THREE.Vector3(0, 0.8, -0.5)
    const readyLook = new THREE.Vector3(0, 0.85, -0.35)
    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const desiredPos = new THREE.Vector3(0, 12.6, 13.8)
    const desiredLook = new THREE.Vector3(0, 0.85, -0.35)
    this.camPos.lerp(desiredPos, Math.min(1, dt * 6))
    this.camLook.lerp(desiredLook, Math.min(1, dt * 6))

    let sx = 0
    let sy = 0
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt)
      const amp = (this.shakeTime / 0.28) * 0.45
      sx = (this.ctx.random() - 0.5) * amp * 2
      sy = (this.ctx.random() - 0.5) * amp * 2
    }
    this.engine.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z)
    this.engine.camera.lookAt(this.camLook)
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    const ranks = this.getRanks()
    this.scene3d.podium.placeCharacters(ranks, this.scene3d.chars, this.particles)
  }

  private getRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.logic.players.forEach((p, id) => {
      stats[id] = `${p.score} 分`
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.getRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '打地鼠派對頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 2. 右上角精簡計分圖例膠囊（y = 92 >= 86，絕不與主持人工具列重疊）
    draw.roundRect(g, width - 388, 92, 352, 54, 27, 'rgba(15, 23, 42, 0.78)', 'rgba(255,255,255,0.28)', 3)
    draw.text(g, `🐹 +${POINTS.normal}   👑 +${POINTS.gold}   💣 ${POINTS.bomb}`, width - 212, 120, 24, '#fef08a')

    // 3. 3D 洞口投影浮空得分文字
    for (const f of this.fxList) {
      const age = this.now - f.at
      if (age < 0 || age >= 0.65) continue
      const rig = this.scene3d.holes[f.hole]
      if (!rig) continue
      this.projVec.set(rig.position.x, BOARD_TOP_Y + 1.45, rig.position.z)
      this.projVec.project(this.engine.camera)
      if (!Number.isFinite(this.projVec.x) || !Number.isFinite(this.projVec.y)) continue
      const sx = (this.projVec.x * 0.5 + 0.5) * width + f.offsetX
      const sy = (-this.projVec.y * 0.5 + 0.5) * height - age * 110
      const alpha = Math.max(0, 1 - age / 0.65)
      g.save()
      g.globalAlpha = alpha
      // 玩家色光暈小底圈
      g.fillStyle = f.playerHex
      g.beginPath()
      g.arc(sx - 38, sy, 11, 0, Math.PI * 2)
      g.fill()
      draw.text(g, f.text, sx + 8, sy, 44, f.color)
      g.restore()
    }

    // 4. 底部即時排名膠囊條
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
    // 按鍵遊戲沒有連續狀態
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
  gameId: '027-whack-mole',
  thumbnail: '🐹',
  instructions: [
    '看大螢幕中央的 3×3 3D 打地鼠機台，按手機上對應編號（1～9）的洞揮出大槌！',
    `打中地鼠 +${POINTS.normal}、戴皇冠的金色地鼠 +${POINTS.gold}`,
    `💣 炸彈不能打，打到 ${POINTS.bomb} 分；時間到總分最高的人登上 3D 頒獎台！`,
  ],
  controller: {
    type: 'multi-button',
    columns: 3,
    buttons: Array.from({ length: HOLES }, (_, i) => ({ id: String(i), label: String(i + 1), color: '#8a5a32' })),
  },
  scoring: { unit: '分' },
  create: (ctx) => new WhackMole(ctx),
})
