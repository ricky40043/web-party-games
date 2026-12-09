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
import { generateVein, MiningLogic, ORES, type Side } from './logic'
import { ANCHOR_ROW, BLOCK_H, buildMineScene, SURFACE_Y, type MineSceneRefs } from './scene3d'

const PODIUM_SEC = 3.0
const SIDE_LABEL: Record<Side, string> = { L: '⛏ 左', R: '右 ⛏' }

interface Popup {
  id: string
  value: number
  t: number
  worldPos: THREE.Vector3
}

class MiningRace implements MiniGame {
  private logic!: MiningLogic
  private engine!: three.PartyThreeEngine
  private mine!: MineSceneRefs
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

  private lastHit = new Map<string, number>()
  private visualDepth = new Map<string, number>()
  private camDepth = new Map<string, number>()
  private popups: Popup[] = []
  private camShake = 0

  // 手機提示：每人最多 300ms 一次；有變化但還沒送的放在 dirty，於 update 補送
  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    const vein = generateVein(this.ctx.random, this.ctx.options?.veinDepth)
    this.logic = new MiningLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      vein,
    )

    // 1. 建立共用 Three.js 3D 引擎（陽光藍天 + 柔和遠霧）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x2563eb,
      skyBottom: 0xbae6fd,
      fogColor: 0xcbeafe,
      fogNear: 65,
      fogFar: 185,
      fov: 42,
    })

    // 調整太陽光覆蓋橫切面礦坑
    this.engine.sun.position.set(16, 36, 28)
    this.engine.sun.target.position.set(0, 9, 0)

    // 2. 建立 3D 橫切面寶石礦坑場景
    this.mine = buildMineScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.mine.root)

    // 3. 建立 3D 粒子系統與遠方 3D 頒獎台
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 85))
    this.engine.scene.add(this.podium.group)

    // 4. 建立 1～8 位 3D 動物礦工角色
    this.ctx.players.forEach((p, i) => {
      const rig = this.mine.shafts.get(p.id)!
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(0.84)
      ch.root.position.set(rig.x, SURFACE_Y + 0.44, 0.05)
      ch.setFacing(0) // 面向 +Z 鏡頭
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.visualDepth.set(p.id, 0)
      this.camDepth.set(p.id, 0)
      // 初始呈現每條礦井的礦層
      this.mine.updateShaft(p.id, 0, 0, this.logic.vein, 0, 0)
    })

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始鏡頭（從上方微斜俯瞰，預覽運鏡會滑向正對礦坑全景）
    const { readyPos, readyLook } = this.computeRaceCameraTargets()
    this.camPos.set(readyPos.x - 5.5, readyPos.y + 6.5, readyPos.z + 5.5)
    this.camLook.set(readyLook.x, readyLook.y + 3.2, readyLook.z)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 倒數階段（start 前）啟動預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.mine.updateAmbient(dt, this.preTime)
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
    this.ctx.sendToPlayers({ prompt: '左右交替敲！先按哪邊都可以', score: '💰 0 元・深度 0', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.podiumStartAt !== null || input.inputType !== 'press') return
    const side = String(input.inputData?.id ?? '')
    const v = this.logic.hit(input.playerId, side, this.ctx.inputTime(input), this.now)
    if (v === null) return

    this.lastHit.set(input.playerId, this.now)
    this.mine.triggerHitShake(input.playerId)

    const ch = this.chars.get(input.playerId)
    const rig = this.mine.shafts.get(input.playerId)
    const hitX = rig?.x ?? ch?.root.position.x ?? 0
    const hitY = Math.max(2.5, (ch?.root.position.y ?? SURFACE_Y) - 0.15)

    // 敲擊碎石粒子（土屑）
    this.particles.spawnSparks(hitX, hitY, 0.55, 0xa8703f, 4)

    if (v > 0) {
      const ore = ORES[v]
      const oreHex = new THREE.Color(ore.color).getHex()
      this.popups.push({
        id: input.playerId,
        value: v,
        t: this.now,
        worldPos: new THREE.Vector3(hitX, hitY + 1.6, 1.1),
      })
      // 寶石星光爆發
      this.particles.spawnSparks(hitX, hitY + 0.1, 0.7, oreHex, v >= 100 ? 18 : v >= 50 ? 12 : 7)
      if (v >= 50 && rig) {
        rig.flashRing.position.set(hitX, hitY, 0.95)
        this.mine.triggerOreFlash(input.playerId, oreHex)
      }
      if (v >= 100) {
        this.camShake = Math.max(this.camShake, 0.28)
        this.ctx.audio.success()
      } else if (v >= 50) {
        this.ctx.audio.score()
      } else {
        this.ctx.audio.beep(480 + v * 8, 0.08, 'triangle', 0.22)
      }
    } else {
      this.ctx.audio.beep(155, 0.045, 'square', 0.12)
    }

    this.dirty.add(input.playerId)
    this.flush(input.playerId)
  }

  private flush(id: string) {
    const last = this.lastSent.get(id) ?? -1
    if (this.now - last < 0.3) return
    const m = this.logic.miners.get(id)
    if (!m) return
    this.lastSent.set(id, this.now)
    this.dirty.delete(id)
    const next = this.logic.nextSide(id)
    this.ctx.sendToPlayers(
      {
        prompt: next ? `下一下按「${SIDE_LABEL[next]}」` : '左右交替敲！',
        score: `💰 ${m.value} 元・深度 ${m.depth}`,
      },
      [id],
    )
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    for (const id of [...this.dirty]) this.flush(id)

    // 判斷是否進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.mine.updateAmbient(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      this.mine.updateAmbient(safeDt, now)

      // 更新每位礦工的深度捲動、角色位置、揮鎬動作與礦層方塊
      this.ctx.players.forEach((p) => {
        const m = this.logic.miners.get(p.id)!
        const ch = this.chars.get(p.id)!
        const rig = this.mine.shafts.get(p.id)!

        const curVis = this.visualDepth.get(p.id) ?? 0
        const nextVis = THREE.MathUtils.lerp(curVis, m.depth, Math.min(1, safeDt * 18))
        this.visualDepth.set(p.id, nextVis)

        const targetCam = Math.max(0, m.depth - ANCHOR_ROW)
        const curCam = this.camDepth.get(p.id) ?? 0
        const nextCam = THREE.MathUtils.lerp(curCam, targetCam, Math.min(1, safeDt * 10))
        this.camDepth.set(p.id, nextCam)

        // 更新礦井內方塊、木樑與深度刻度
        this.mine.updateShaft(p.id, m.depth, nextCam, this.logic.vein, safeDt, now)

        // 角色位置與敲擊頓挫
        const since = now - (this.lastHit.get(p.id) ?? -9)
        const knock = since < 0.12 ? Math.sin((since / 0.12) * Math.PI) * 0.22 : 0
        const charY =
          m.depth === 0
            ? SURFACE_Y + 0.44
            : SURFACE_Y - (nextVis - nextCam) * BLOCK_H + 0.04 - knock
        ch.root.position.set(rig.x, charY, 0.05)

        // 3D 十字鎬跟隨角色並依左右交替揮砍
        const pickSide = m.lastSide === 'R' ? 1 : -1
        const swingAngle = since < 0.14 ? Math.sin((since / 0.14) * Math.PI) * 1.45 : 0.18
        rig.pickaxe.visible = true
        rig.pickaxe.position.set(rig.x + pickSide * 0.62, charY + 0.72, 0.45)
        rig.pickaxe.rotation.set(0.35 + swingAngle * 0.4, 0, -pickSide * (0.45 + swingAngle))

        if (since < 0.26) {
          ch.setAnimation(m.lastSide === 'R' ? 'attack' : 'swing', 2.2)
        } else {
          ch.setAnimation('idle', 1)
        }
        ch.update(safeDt)
      })

      // 鏡頭平滑對齊與鑽石微震
      this.updateRaceCamera(safeDt, now)
      this.particles.update(safeDt)
      this.popups = this.popups.filter((p) => now - p.t < 0.9)
    } else {
      // 尚未 start（例如測試環境初始化渲染）
      this.mine.updateAmbient(0, 0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '⏰ 時間到！頒獎典禮！', locked: true })

    // 隱藏礦井內十字鎬並將角色還原標準尺寸送上頒獎台
    this.mine.shafts.forEach((rig) => {
      rig.pickaxe.visible = false
    })
    this.chars.forEach((ch) => {
      ch.root.scale.setScalar(1.0)
    })

    const ranks = this.currentRanks()
    this.podium.placeCharacters(ranks, this.chars, this.particles)
  }

  private currentRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.logic.miners.forEach((m, id) => {
      stats[id] = `💰${m.value}元`
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private computeRaceCameraTargets() {
    const w = this.mine.totalWidth
    // 依礦坑寬度動態調整距離，確保 1～8 人滿版呈現、無大片空白
    const distByWidth = (w * 0.52) / Math.tan(THREE.MathUtils.degToRad(21)) / (16 / 9)
    const camZ = Math.max(19.5, distByWidth + 3.2)
    return {
      readyPos: new THREE.Vector3(0, 9.6, camZ),
      readyLook: new THREE.Vector3(0, 8.9, 0),
    }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    const { readyPos, readyLook } = this.computeRaceCameraTargets()
    const startPos = new THREE.Vector3(readyPos.x - 5.5, readyPos.y + 6.5, readyPos.z + 5.5)
    const startLook = new THREE.Vector3(readyLook.x, readyLook.y + 3.2, readyLook.z)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateRaceCamera(dt: number, now: number) {
    const { readyPos, readyLook } = this.computeRaceCameraTargets()
    if (this.camShake > 0) {
      this.camShake = Math.max(0, this.camShake - dt * 1.4)
    }
    const shakeX = this.camShake > 0 ? Math.sin(now * 65) * this.camShake * 0.35 : 0
    const shakeY = this.camShake > 0 ? Math.cos(now * 78) * this.camShake * 0.28 : 0
    const swayX = Math.sin(now * 0.45) * 0.35

    const desiredPos = new THREE.Vector3(readyPos.x + swayX + shakeX, readyPos.y + shakeY, readyPos.z)
    this.camPos.lerp(desiredPos, Math.min(1, dt * 7))
    this.camLook.lerp(readyLook, Math.min(1, dt * 7))
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '挖礦大賽頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 右上礦石價值提示膠囊（嚴格位於 y >= 86，避免重疊主持人頂部工具列）
    draw.roundRect(g, width - 468, 88, 432, 46, 23, 'rgba(15, 23, 42, 0.78)', 'rgba(255,255,255,0.22)', 2.5)
    draw.text(g, '銅 10  ・  銀 25  ・  金 50  ・  💎 100', width - 252, 112, 22, '#fef08a')

    // 3. 挖到礦石的 3D → 2D 投影得分跳字
    for (const pop of this.popups) {
      const age = this.now - pop.t
      const ore = ORES[pop.value]
      this.projVec.copy(pop.worldPos)
      this.projVec.y += age * 1.8
      this.projVec.project(this.engine.camera)
      if (this.projVec.z > 1) continue
      const sx = (this.projVec.x * 0.5 + 0.5) * width
      const sy = (-this.projVec.y * 0.5 + 0.5) * height

      g.save()
      g.globalAlpha = Math.max(0, 1 - age / 0.9)
      const label = pop.value >= 100 ? `💎 +${pop.value}` : `+${pop.value}`
      const fontSize = pop.value >= 100 ? 48 : pop.value >= 50 ? 40 : 32
      draw.text(g, label, sx, sy, fontSize, ore.color)
      g.restore()
    }

    // 4. 底部即時排名膠囊條（2～8 人緊湊防重疊）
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
    // 敲擊是離散輸入，沒有連續狀態；斷線的人停在目前深度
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
  gameId: '003-mining-race',
  thumbnail: '⛏️',
  instructions: [
    '手機上「⛏ 左」「右 ⛏」兩顆按鈕要左右交替敲',
    '每敲一下往下挖一格，同一顆連按不算',
    '挖到銅 10、銀 25、金 50、鑽石 100 元，越深越值錢',
    '時間到礦石總價值最高的人獲勝',
  ],
  controller: {
    type: 'multi-button',
    buttons: [
      { id: 'L', label: '⛏ 左', color: '#ff8c1a' },
      { id: 'R', label: '右 ⛏', color: '#3a86ff' },
    ],
    columns: 2,
  },
  scoring: { unit: '元' },
  create: (ctx) => new MiningRace(ctx),
})
