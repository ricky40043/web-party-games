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
import { moverLeft, TowerStackLogic } from './logic'
import { TowerCityScene } from './scene3d'

/** 第一塊方塊開始移動的時間（秒），給大家看清楚 */
const FIRST_MOVE = 0.6
/** 賽後 3D 頒獎台展示秒數 */
const PODIUM_SEC = 5.5
/** 完美對齊音階遞升頻率（C 大調五聲/大調） */
const PERFECT_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98]

interface FloatingPopup {
  text: string
  color: string
  worldPos: THREE.Vector3
  t0: number
  sticky: boolean
}

class TowerStack implements MiniGame {
  private logic!: TowerStackLogic
  private engine!: three.PartyThreeEngine
  private city!: TowerCityScene
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  /** 伺服器時鐘（ms）對應到遊戲時間 0 的位置，每格重新校正（暫停後也會跟著移動） */
  private zeroMs = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private podiumRanks: three.RankItem[] = []

  private lastSent = new Map<string, number>()
  private perfectStreak = new Map<string, number>()
  private cheerUntil = new Map<string, { until: number; anim: 'jump' | 'swing' }>()
  private popups = new Map<string, FloatingPopup>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private smoothLookY = 2.6
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TowerStackLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      FIRST_MOVE,
      this.ctx.options?.speedStep,
    )

    // 1. 建立 Three.js Low Poly 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1d8cf8,
      skyBottom: 0xdbeafe,
      fogColor: 0xdbeafe,
      fogNear: 75,
      fogFar: 215,
      fov: 44,
    })

    // 2. 建立 3D 陽光派對積木城市廣場
    this.city = new TowerCityScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.city.root)

    // 初始化所有玩家的地基方塊（blocks[0]）
    this.ctx.players.forEach((p) => {
      const tower = this.logic.towers.get(p.id)!
      this.city.syncTowerBlocks(p.id, tower.blocks)
    })

    // 3. 建立 3D 粒子系統
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 建立 1～8 隻 Low Poly 3D 動物選手，站在各自底座旁仰望加油
    this.ctx.players.forEach((p, i) => {
      const slot = this.city.slots.get(p.id)!
      const ch = new three.PartyCharacter(p, i)
      ch.root.position.copy(slot.charSpot)
      // 面向鏡頭微側向塔樓，展現表情與動作
      ch.setFacing(0.32)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    // 5. 建立賽後共用 3D 頒獎台（置於遠處獨立舞台區）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 95))
    this.engine.scene.add(this.podium.group)

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽運鏡起點（高空斜角俯瞰積木廣場）
    const dist = this.idealCamDist()
    this.camPos.set(-dist * 0.42, 11.5 + dist * 0.25, dist * 1.18)
    this.camLook.set(0, 2.8, 0)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 倒數階段啟動賽前預覽運鏡與動物呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.city.update(dt, this.preTime)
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
    this.zeroMs = this.ctx.now() - this.ctx.gameTime() * 1000
    this.ctx.audio.go()
    this.ctx.audio.startBgm(142)
    this.ctx.sendToPlayers({ prompt: '方塊對準下面那層時按下！', locked: false, score: '0 層' })
  }

  private gameTimeOf(input: PlayerInput) {
    return (this.ctx.inputTime(input) - this.zeroMs) / 1000
  }

  private idealCamDist() {
    return Math.max(12.8, this.city.totalSpan * 0.74 + 4.4)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    if (this.podiumStartAt !== null) return
    const id = input.playerId
    const res = this.logic.press(id, this.gameTimeOf(input), this.now)
    if (!res) return

    const tower = this.logic.towers.get(id)!
    const slot = this.city.slots.get(id)!
    const row = tower.blocks.length - (res.kind === 'collapse' ? 0 : 1)
    const ch = this.chars.get(id)

    if (res.kind === 'collapse') {
      this.perfectStreak.set(id, 0)
      this.city.markCollapsed(id)
      const topBelow = tower.blocks[tower.blocks.length - 1]
      const sideDir = res.cut.left + res.cut.width / 2 < topBelow.left + topBelow.width / 2 ? -1 : 1
      this.city.spawnFallingCut(id, res.cut, row, sideDir, true)

      const cx = this.city.blockCenterX(slot.slotX, res.cut)
      const cy = this.city.rowCenterY(row)
      this.particles.spawnSparks(cx, cy, 0, 0xff4d4d, 16)
      this.particles.spawnDust(cx, cy, 0, 6)

      ch?.setAnimation('lose', 1)
      this.cheerUntil.delete(id)
      this.popups.set(id, {
        text: '💥 倒塌！',
        color: '#ff5252',
        worldPos: new THREE.Vector3(slot.slotX, cy + 1.1, 0),
        t0: this.now,
        sticky: true,
      })

      this.ctx.audio.fail()
      this.ctx.sendToPlayers({ prompt: `💥 倒塌了！共 ${this.logic.layers(id)} 層`, locked: true }, [id])
      this.lastSent.set(id, this.now)
      return
    }

    // 同步新增的固定積木塊
    this.city.syncTowerBlocks(id, tower.blocks)
    const cx = this.city.blockCenterX(slot.slotX, res.block)
    const cy = this.city.rowCenterY(row)

    if (res.kind === 'perfect') {
      const streak = (this.perfectStreak.get(id) ?? 0) + 1
      this.perfectStreak.set(id, streak)
      this.city.spawnPerfectRing(id, res.block, row)
      this.particles.spawnSparks(cx, cy + 0.35, 0, 0xffd23f, 16)

      // 動物開心跳躍歡呼
      ch?.setAnimation('jump', 1.25)
      this.cheerUntil.set(id, { until: this.now + 0.85, anim: 'jump' })

      // 完美音階遞升音效
      const freq = PERFECT_SCALE[Math.min(PERFECT_SCALE.length - 1, streak - 1)]
      this.ctx.audio.beep(freq, 0.14, 'triangle', 0.12)
      this.ctx.audio.beep(freq * 1.5, 0.12, 'sine', 0.06)

      this.popups.set(id, {
        text: streak >= 2 ? `✨ 完美 x${streak}！` : '✨ 完美！',
        color: '#facc15',
        worldPos: new THREE.Vector3(cx, cy + 1.0, 0),
        t0: this.now,
        sticky: false,
      })
    } else {
      this.perfectStreak.set(id, 0)
      const sideDir = res.cut.left < res.block.left ? -1 : 1
      this.city.spawnFallingCut(id, res.cut, row, sideDir, false)
      const cutX = this.city.blockCenterX(slot.slotX, res.cut)
      this.particles.spawnSparks(cutX, cy, 0, slot.baseColor.getHex(), 8)

      ch?.setAnimation('swing', 1.4)
      this.cheerUntil.set(id, { until: this.now + 0.38, anim: 'swing' })

      // 放置 + 切落清脆音效
      this.ctx.audio.beep(260 + Math.min(20, row) * 14, 0.075, 'triangle', 0.09)
      this.ctx.audio.hit()
    }

    const last = this.lastSent.get(id) ?? -1
    if (this.now - last >= 0.3) {
      this.lastSent.set(id, this.now)
      this.ctx.sendToPlayers({ score: `${this.logic.layers(id)} 層` }, [id])
    }
  }

  update(dt: number, now: number) {
    this.now = now
    this.zeroMs = this.ctx.now() - now * 1000
    const safeDt = Math.min(0.05, Math.max(0, dt))

    // 判斷是否進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.city.update(safeDt, now)
      this.city.updateSkyAltitude(0, safeDt, this.engine.scene, true)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      let maxActiveLayers = 0
      let maxAllLayers = 0
      let hasActive = false

      this.ctx.players.forEach((p) => {
        const tower = this.logic.towers.get(p.id)!
        const layers = this.logic.layers(p.id)
        if (layers > maxAllLayers) maxAllLayers = layers
        if (!tower.collapsed) {
          hasActive = true
          if (layers > maxActiveLayers) maxActiveLayers = layers
        }

        // 同步塔塊與滑動方塊
        this.city.syncTowerBlocks(p.id, tower.blocks)
        const m = tower.mover
        const n = tower.blocks.length
        if (m && now >= m.startT && !tower.collapsed && !this.logic.isOver(now)) {
          const left = moverLeft(m, now)
          this.city.updateMover(p.id, n, { left, width: m.width }, tower.blocks[n - 1])
        } else {
          this.city.updateMover(p.id, n, null, null)
        }

        // 更新動物角色動畫狀態
        const ch = this.chars.get(p.id)
        if (ch) {
          if (tower.collapsed) {
            ch.setAnimation('lose', 1)
          } else {
            const cheer = this.cheerUntil.get(p.id)
            if (cheer && now < cheer.until) {
              ch.setAnimation(cheer.anim, cheer.anim === 'jump' ? 1.25 : 1.4)
            } else {
              this.cheerUntil.delete(p.id)
              ch.setAnimation('idle', 1)
            }
          }
          ch.update(safeDt)
        }
      })

      const trackLayers = hasActive ? maxActiveLayers : maxAllLayers
      this.city.update(safeDt, now)
      this.city.updateSkyAltitude(trackLayers, safeDt, this.engine.scene, false)
      this.particles.update(safeDt)
      this.updateGameCamera(safeDt, trackLayers)
    } else {
      this.city.update(0, 0)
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

    // 隱藏全部滑動塊與對齊線
    this.ctx.players.forEach((p) => this.city.updateMover(p.id, 0, null, null))

    this.podiumRanks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.podium.placeCharacters(this.podiumRanks, this.chars, this.particles)

    // 調整太陽光覆蓋頒獎台位置
    this.engine.sun.position.set(18, 36, 118)
    this.engine.sun.target.position.set(0, 0, 95)
    this.engine.camera.position.set(0, 5.2, 107)
    this.engine.camera.lookAt(0, 2.3, 95)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const dist = this.idealCamDist()
    const startPos = new THREE.Vector3(-dist * 0.42, 11.5 + dist * 0.25, dist * 1.18)
    const readyPos = new THREE.Vector3(0, 2.6 + Math.max(2.4, dist * 0.14), dist)
    const startLook = new THREE.Vector3(0, 2.8, 0)
    const readyLook = new THREE.Vector3(0, 2.6, 0)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateGameCamera(dt: number, maxLayers: number) {
    const topY = this.city.rowCenterY(maxLayers + 1)
    const targetLookY = Math.max(2.6, topY - 2.1)
    const k = Math.min(1, dt * 4.5)
    this.smoothLookY = THREE.MathUtils.lerp(this.smoothLookY, targetLookY, k)

    // 隨塔高微微拉遠一點距離，讓底層與滑動塔頂都能有極佳空間感
    const dist = this.idealCamDist() + Math.min(4.2, maxLayers * 0.14)
    const desiredPos = new THREE.Vector3(0, this.smoothLookY + Math.max(2.4, dist * 0.14), dist)
    const desiredLook = new THREE.Vector3(0, this.smoothLookY, 0)

    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 太陽陰影同步跟隨塔高上移
    this.engine.sun.position.set(22, this.smoothLookY + 34, 24)
    this.engine.sun.target.position.set(0, this.smoothLookY, 0)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '疊疊高塔頒獎典禮', this.ctx.players, this.podiumRanks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 左上補充膠囊（位於 y >= 86，避免與主持人頂部工具列重疊）
    let highest = 0
    this.ctx.players.forEach((p) => {
      const l = this.logic.layers(p.id)
      if (l > highest) highest = l
    })
    draw.roundRect(g, 36, 92, 240, 52, 26, 'rgba(15, 23, 42, 0.78)', '#38bdf8', 3.5)
    draw.text(g, `🏗️ 最高 ${highest} 層`, 156, 119, 25, '#fde047')

    // 3. 3D 塔頂浮動提示文字（✨ 完美！ / 💥 倒塌！）
    this.engine.camera.updateMatrixWorld()
    this.popups.forEach((pop, id) => {
      const age = this.now - pop.t0
      if (!pop.sticky && age >= 0.9) return
      const alpha = pop.sticky ? 0.95 : Math.max(0, 1 - age / 0.9)
      const tower = this.logic.towers.get(id)
      if (pop.sticky && !tower?.collapsed) return

      this.projVec.copy(pop.worldPos)
      if (!pop.sticky) this.projVec.y += age * 1.4
      this.projVec.project(this.engine.camera)
      if (this.projVec.z > 1) return

      const sx = (this.projVec.x * 0.5 + 0.5) * width
      const sy = (-this.projVec.y * 0.5 + 0.5) * height
      if (sx < 60 || sx > width - 60 || sy < 90 || sy > height - 120) return

      g.save()
      g.globalAlpha = alpha
      draw.text(g, pop.text, sx, sy, 34, pop.color, 'center', 900)
      g.restore()
    })

    // 4. 底部即時排名膠囊條（自動支援 1～8 人不重疊）
    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.compactStats())
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  private compactStats(): Record<string, string> {
    const out: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const t = this.logic.towers.get(p.id)
      const layers = this.logic.layers(p.id)
      out[p.id] = t?.collapsed ? `${layers}層💥` : `${layers}層`
    })
    return out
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
    // 單鍵遊戲沒有連續狀態；斷線的人方塊繼續移動，不按就停在原層數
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
    this.city?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '016-tower-stack',
  thumbnail: '🏗️',
  instructions: [
    '方塊在 3D 高塔頂端左右來回移動，按下手機按鈕放下',
    '與下層重疊的部分留下、超出的切落；對準就是「完美」發出金色光環不切',
    '越疊越快，方塊沒放到塔上就倒塌！比誰疊得最高（同層數比剩餘寬度）',
  ],
  controller: { type: 'single-button', label: '放下！' },
  scoring: { unit: '層' },
  create: (ctx) => new TowerStack(ctx),
})
