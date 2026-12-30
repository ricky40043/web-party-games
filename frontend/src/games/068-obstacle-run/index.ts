import { stepToTime } from '@/sdk/physics'
import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type GameContext,
  type GameResult,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { ACTION_DURATION, BASE_SPEED, ObstacleRunLogic } from './logic'
import { buildRunScene, type RunSceneRefs } from './scene3d'

const PHONE_THROTTLE_SEC = 0.45
const PODIUM_SEC = 5.5
/** 選手在畫面上依領先/落後前後錯開的最大公尺數 */
const SPREAD_CLAMP = 8
const JUMP_HEIGHT = 1.75

export function createObstacleCameraConfig(trackW: number): Partial<three.GroupCameraConfig> {
  return {
    preset: 'parkour-runner',
    direction: [0.04, 0.48, 0.88],
    lookAtOffset: [4.2, 0.5, trackW * 0.05],
    fov: 44,
    minDistance: 18 + trackW * 0.72,
    maxDistance: 38 + trackW * 1.15,
    marginRatio: 0.16,
    hudSafetyFactor: 1.22,
    bounds: { minX: -2, maxX: 16, minZ: -trackW * 0.35, maxZ: trackW * 0.45 },
  }
}

interface Popup {
  playerId: string
  text: string
  color: string
  at: number
  life: number
}

class ObstacleRunGame implements MiniGame {
  private logic!: ObstacleRunLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: RunSceneRefs
  private particles!: three.ParticleSystem
  private artStyle: three.ArtStyle = 'classic'
  private assets!: three.AssetManager
  private groupCamera!: three.GroupCameraController
  private playCameraSnapped = false
  private chars = new Map<string, three.PartyCharacter>()
  private labels = new Map<string, THREE.Object3D>()
  private hud!: Canvas2D

  private started = false
  private paused = false
  private destroyed = false
  private time = 0
  private preTime = 0
  private preLastMs = 0
  private popups: Popup[] = []
  private lastSentAt = new Map<string, number>()
  private laneX = new Map<string, number>()
  private trailAt = new Map<string, number>()

  private podiumStartAt: number | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private mainCamPos = new THREE.Vector3()
  private mainCamLook = new THREE.Vector3()
  private introCamPos = new THREE.Vector3()
  private introCamLook = new THREE.Vector3()
  private tmpV = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ObstacleRunLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.perfectDodgePoints,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x3b82f6,
      skyBottom: 0xdbeafe,
      fogColor: 0xdbeafe,
      fogNear: 60,
      fogFar: 170,
      fov: 44,
    })

    this.scene3d = buildRunScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)

    this.artStyle = three.hostArtStyle.resolveEffective(this.ctx.gameId || '068-obstacle-run')
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.scene.add(this.assets.root)
    this.engine.canvas.dataset.artStyle = this.artStyle
    const trackW = this.scene3d.trackWidth
    this.groupCamera = new three.GroupCameraController(createObstacleCameraConfig(trackW))

    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      void Promise.all([
        this.assets.loadPbrMaterial('material.grass.01', { repeat: [26, 18], roughness: 0.92 }).then((grassMat) => {
          if (this.destroyed) return
          this.scene3d.root.traverse((obj) => {
            if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.PlaneGeometry && obj.position.y < -0.02) {
              obj.material = grassMat
            }
          })
        }),
        this.assets.loadPbrMaterial('material.asphalt.01', { repeat: [16, 4], roughness: 0.85 }).then((baseMat) => {
          if (this.destroyed) return
          this.scene3d.root.traverse((obj) => {
            if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.BoxGeometry && Math.abs(obj.position.y + 0.04) < 0.01) {
              obj.material = baseMat
            }
          })
        }),
        this.assets.placeModel('nature.tree.oak.01', [
          { x: -6, y: 0, z: -(trackW / 2 + 7), height: 9, rotationY: 0.2 },
          { x: 10, y: 0, z: -(trackW / 2 + 8), height: 10, rotationY: 1.4 },
          { x: 26, y: 0, z: -(trackW / 2 + 7.5), height: 9.5, rotationY: 2.6 },
        ]),
        this.assets.placeModel('nature.rock.volcanic_face.01', [
          { x: 18, y: -1.8, z: -(trackW / 2 + 22), height: 15.8, rotationY: 0.1 },
          { x: 42, y: -1.8, z: -(trackW / 2 + 20), height: 14.8, rotationY: -0.3 },
        ]),
        this.assets.applyHdri(this.engine.scene, 'hdri.day.01', { asBackground: false }),
      ]).then(() => {
        if (!this.destroyed) this.engine.canvas.dataset.detailedScene = 'loaded'
      }).catch(() => {
        if (!this.destroyed) this.engine.canvas.dataset.detailedScene = 'partial'
      })
    } else {
      this.engine.canvas.dataset.detailedScene = 'classic'
    }

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const rig = this.scene3d.lanes.get(p.id)!
      rig.pose.add(ch.root)
      // 名牌移到不隨滑行姿勢旋轉的外層，保持直立
      const label = ch.root.children.find((c) => (c as THREE.Sprite).isSprite)
      if (label) {
        rig.holder.add(label)
        label.position.set(0, 2.75, 0)
        this.labels.set(p.id, label)
      }
      ch.setAnimation('idle', 1)
      this.chars.set(p.id, ch)
      this.laneX.set(p.id, 0)
    })

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 側面俯瞰：選手在左、障礙從右邊迎面而來（2／4／8 人投影檢查過）
    const w = this.scene3d.trackWidth
    this.mainCamPos.set(10, 12 + w * 0.4, 27 + w * 0.75)
    this.mainCamLook.set(10.5, 2, -w * 0.05)
    this.introCamPos.set(-12, 3.5, w * 0.5 + 5)
    this.introCamLook.set(8, 1.2, 0)
    this.engine.sun.position.set(30, 38, 22)
    this.engine.sun.target.position.set(12, 0, 0)

    this.syncWorld(0)
    this.camPos.copy(this.introCamPos)
    this.camLook.copy(this.introCamLook)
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
      this.scene3d.updateDecor(0, this.preTime)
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
    this.paused = false
    this.ctx.audio.go()
    this.ctx.audio.startBgm(150)
    this.lastSentAt.clear()
    for (const p of this.ctx.players) this.lastSentAt.set(p.id, 0)
    this.ctx.sendToPlayers({
      prompt: '⬆️ 跳過低障礙 · ⬇️ 滑過高障礙！',
      locked: false,
      score: '0 分',
    })
  }

  pause() {
    this.paused = true
    this.ctx.audio.pauseBgm()
  }

  resume() {
    this.paused = false
    if (this.started && this.podiumStartAt === null) this.ctx.audio.resumeBgm()
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.paused || this.logic.ended) return
    if (input.inputType !== 'press') return
    const id = String(input.inputData?.id ?? '')
    if (id !== 'jump' && id !== 'slide') return

    const lag = Math.min(0.5, Math.max(0, (this.ctx.now() - this.ctx.inputTime(input)) / 1000))
    if (this.logic.triggerAction(input.playerId, id, lag)) {
      const rig = this.scene3d.lanes.get(input.playerId)
      const x = this.laneX.get(input.playerId) ?? 0
      if (id === 'jump') {
        this.ctx.audio.whoosh()
        if (rig) this.particles.spawnDust(x, 0.05, rig.z, 3)
      } else {
        this.ctx.audio.beep(320, 0.08, 'triangle', 0.14)
        if (rig) this.particles.spawnSparks(x + 0.4, 0.2, rig.z, 0x4cc9f0, 5)
      }
    }
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.setDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.setReconnected(playerId)
  }

  update(dt: number, now: number) {
    const safeDt = Math.min(0.05, Math.max(0, dt))
    const previousFrame = this.time
    this.time = now

    if (this.started && !this.paused && !this.logic.ended && this.podiumStartAt === null) {
      const events = stepToTime(this.logic, now, 0.1, previousFrame)
      for (const ev of events) {
        const rig = this.scene3d.lanes.get(ev.playerId)
        const x = this.laneX.get(ev.playerId) ?? 0
        if (ev.type === 'dodge') {
          if (ev.perfect) {
            this.ctx.audio.beep(980, 0.07, 'sine', 0.14)
            this.popups.push({ playerId: ev.playerId, text: `✨ 完美 +${ev.points}`, color: '#ffe066', at: this.time, life: 0.8 })
            if (rig) this.particles.spawnSparks(x + 0.5, 1.4, rig.z, 0xffe066, 8)
          } else {
            this.ctx.audio.beep(660, 0.05, 'sine', 0.1)
            this.popups.push({ playerId: ev.playerId, text: `+${ev.points}`, color: '#52f29c', at: this.time, life: 0.65 })
          }
        } else if (ev.type === 'hit') {
          this.ctx.audio.hit()
          this.popups.push({ playerId: ev.playerId, text: '💥 絆倒！', color: '#ff5c5c', at: this.time, life: 0.9 })
          if (rig) this.particles.spawnSparks(x + 0.6, 0.9, rig.z, 0xff6b6b, 10)
        }
      }

      // 節流更新各玩家手機狀態（≥ 450ms）
      for (const p of this.logic.players) {
        if (p.disconnected) continue
        const last = this.lastSentAt.get(p.id) ?? -1
        if (this.logic.now - last >= PHONE_THROTTLE_SEC) {
          this.lastSentAt.set(p.id, this.logic.now)
          const score = this.logic.getScore(p)
          const comboText = p.combo >= 2 ? ` · 🔥x${p.combo}` : ''
          const prompt =
            p.stumbleLeft > 0
              ? '💫 絆倒減速中！穩住節奏'
              : p.combo >= 5
                ? `🔥 ${p.combo} 連擊極速衝刺！`
                : '⬆️ 跳過低障礙 · ⬇️ 滑過高障礙！'
          this.ctx.sendToPlayers({ prompt, score: `${score} 分${comboText}` }, [p.id])
        }
      }

      if (this.logic.ended) this.enterPodium()
    }

    if (this.podiumStartAt !== null) {
      const elapsed = this.time - this.podiumStartAt
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      if (elapsed >= PODIUM_SEC) this.ctx.end()
    } else if (this.started) {
      this.syncWorld(safeDt)
      this.updatePlayCamera(safeDt)
    } else {
      this.chars.forEach((ch) => ch.update(0))
    }

    this.particles.update(safeDt)
    this.popups = this.popups.filter((f) => this.time - f.at < f.life)
    this.engine.render()
    this.renderHud()
  }

  /** 每條跑道：選手世界 X = 依領先/落後錯開的位置；障礙世界 X = 障礙公尺 - (選手公尺 - 選手世界 X) */
  private syncWorld(dt: number) {
    const L = this.logic
    const mean = L.players.reduce((s, p) => s + p.distance, 0) / Math.max(1, L.players.length)
    const leader = L.getLeader()
    let offsetSum = 0
    for (const p of L.players) {
      const rig = this.scene3d.lanes.get(p.id)
      const ch = this.chars.get(p.id)
      if (!rig || !ch) continue
      const target = THREE.MathUtils.clamp(p.distance - mean, -SPREAD_CLAMP, SPREAD_CLAMP)
      const x = THREE.MathUtils.lerp(this.laneX.get(p.id) ?? 0, target, Math.min(1, dt * 3))
      this.laneX.set(p.id, x)
      const offset = p.distance - x
      offsetSum += offset
      this.scene3d.syncLane(rig, offset, p.distance, L.obstacles, this.time)

      const jumping = p.action === 'jump' && p.actionLeft > 0
      const sliding = p.action === 'slide' && p.actionLeft > 0
      const stumbling = p.stumbleLeft > 0
      let y = 0
      let lean = 0
      if (jumping) {
        const prog = 1 - p.actionLeft / ACTION_DURATION
        y = Math.sin(prog * Math.PI) * JUMP_HEIGHT
        ch.setAnimation('jump', 1)
      } else if (sliding) {
        ch.setAnimation('slide', 1.5)
      } else if (stumbling) {
        ch.setAnimation('hit', 1)
      } else {
        ch.setAnimation('run', Math.min(2.2, p.speed / BASE_SPEED))
      }
      rig.holder.position.set(x, y, rig.z)
      rig.pose.rotation.z = THREE.MathUtils.lerp(rig.pose.rotation.z, lean, Math.min(1, dt * 18))
      rig.shadow.position.x = x
      rig.shadow.scale.setScalar(Math.max(0.45, 1 - y / 3))

      rig.dizzy.visible = stumbling
      if (stumbling) rig.dizzy.position.set(Math.cos(this.time * 12) * 0.6, 2.3, Math.sin(this.time * 12) * 0.6)
      rig.stumbleGlow.visible = stumbling
      rig.crown.visible = leader?.id === p.id && L.getScore(p) > 0
      const label = this.labels.get(p.id)
      if (label) {
        ;((label as THREE.Sprite).material as THREE.SpriteMaterial).opacity = p.disconnected ? 0.45 : 1
      }

      // 高連擊衝刺：腳下噴出煙塵尾跡
      if (p.combo >= 3 && !stumbling && !sliding && y < 0.2) {
        const last = this.trailAt.get(p.id) ?? -1
        if (this.time - last > 0.12) {
          this.trailAt.set(p.id, this.time)
          this.particles.spawnDust(x - 0.4, 0.05, rig.z, p.combo >= 6 ? 2 : 1)
        }
      }
      ch.update(dt)
    }
    this.scene3d.updateDecor(offsetSum / Math.max(1, L.players.length), this.time)
  }

  private enterPodium() {
    this.podiumStartAt = this.time
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏁 衝線！請看大螢幕成績', locked: true })
    this.chars.forEach((ch, id) => {
      this.engine.scene.add(ch.root)
      ch.root.rotation.set(0, 0, 0)
      const label = this.labels.get(id)
      if (label) {
        ch.root.add(label)
        label.position.set(0, 2.75, 0)
        ;((label as THREE.Sprite).material as THREE.SpriteMaterial).opacity = 1
      }
    })
    this.scene3d.lanes.forEach((rig) => {
      rig.holder.visible = false
      rig.shadow.visible = false
    })
    this.scene3d.podium.placeCharacters(this.currentRanks(), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.introCamPos, this.mainCamPos, ease)
    this.camLook.lerpVectors(this.introCamLook, this.mainCamLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const targets: three.CameraTarget[] = this.logic.players.map((p) => {
      const rig = this.scene3d.lanes.get(p.id)
      const x = this.laneX.get(p.id) ?? 0
      return {
        id: p.id,
        x,
        y: rig ? rig.holder.position.y : 0,
        z: rig ? rig.z : 0,
        height: 2.4,
        radius: 1.6,
        active: !p.disconnected,
      }
    })
    // 保留前方障礙物預判可視錨點
    targets.push({ id: 'ahead-anchor', x: 11, y: 1.0, z: 0, height: 2.2, radius: 3.0, weight: 0.6, active: true })
    const diag = this.groupCamera.update(this.engine.camera, targets, dt, { snap: !this.playCameraSnapped })
    this.playCameraSnapped = true
    this.engine.canvas.dataset.cameraDistance = String(diag.distance)
    this.engine.canvas.dataset.cameraState = diag.state
  }

  private currentRanks(): three.RankItem[] {
    const scores: Record<string, number> = {}
    const stats: Record<string, string> = {}
    for (const p of this.logic.players) {
      scores[p.id] = this.logic.getScore(p)
      stats[p.id] = `${scores[p.id]} 分`
    }
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private project(world: THREE.Vector3) {
    const v = this.tmpV.copy(world).project(this.engine.camera)
    return { x: (v.x + 1) * 0.5 * 1920, y: (1 - v.y) * 0.5 * 1080, visible: v.z < 1 }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '障礙跑酷頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    const L = this.logic
    draw.timerBar(g, Math.max(0, this.ctx.duration - L.now), this.ctx.duration)

    // 左上：標題、操作提示、領先者（避開右上主持人工具列）
    draw.roundRect(g, 24, 16, 600, 108, 24, 'rgba(15, 23, 42, 0.78)', 'rgba(112, 224, 255, 0.6)', 3)
    draw.text(g, '🚧 障礙跑酷', 44, 46, 34, '#ffffff', 'left', 900)
    draw.text(g, '⬆️ 跳過低障礙 · ⬇️ 滑過高障礙', 44, 92, 22, '#70e0ff', 'left', 700)
    const leader = L.getLeader()
    if (leader) {
      const rp = this.ctx.player(leader.id)
      if (rp) {
        draw.roundRect(g, 24, 132, 600, 50, 25, 'rgba(15, 23, 42, 0.78)', '#ffc12e', 3)
        // 只縮／截名字，分數與距離一定完整
        const line = (name: string) => `👑 領先：${name}　${L.getScore(leader)} 分 · ${Math.round(leader.distance)}m`
        const measure = draw.canvasMeasure(g, 800)
        const fitted = draw.fitLabel((name, size) => measure(line(name), size), rp.name, 564, 24, 15)
        draw.text(g, line(fitted.text), 324, 158, fitted.size, '#ffe066')
      }
    }

    // 飄字回饋（跟著選手頭上）
    for (const f of this.popups) {
      const rig = this.scene3d.lanes.get(f.playerId)
      if (!rig) continue
      const k = (this.time - f.at) / f.life
      const s = this.project(this.tmpV.set(rig.holder.position.x + 0.6, rig.holder.position.y + 3.2, rig.z))
      if (!s.visible) continue
      g.save()
      g.globalAlpha = Math.max(0, 1 - k)
      g.font = '900 30px "PingFang TC","Noto Sans TC",system-ui,sans-serif'
      g.textAlign = 'left'
      g.textBaseline = 'middle'
      g.lineWidth = 5
      g.strokeStyle = 'rgba(15, 23, 42, 0.92)'
      g.strokeText(f.text, s.x, s.y - k * 50)
      g.fillStyle = f.color
      g.fillText(f.text, s.x, s.y - k * 50)
      g.restore()
    }

    if (!this.started) {
      draw.roundRect(g, 530, 300, 860, 120, 32, 'rgba(15, 23, 42, 0.86)', '#70e0ff', 4)
      draw.text(g, '🏃 角色會自動奔跑！看準障礙按按鈕', 960, 340, 34, '#ffffff')
      draw.text(g, '⬆️ 跳過跨欄／尖刺 · ⬇️ 滑過橫桿／飛鳥', 960, 386, 26, '#70e0ff')
    }

    this.drawBottomCards(g, ranks, width, height)
  }

  /** 底部排名：名次、名字、分數、狀態（斷線／絆倒／連擊／距離） */
  private drawBottomCards(g: CanvasRenderingContext2D, ranks: three.RankItem[], width: number, height: number) {
    const n = ranks.length
    if (!n) return
    const padX = 48
    const gap = 14
    const cardW = Math.min(280, (width - padX * 2 - gap * (n - 1)) / n)
    const totalW = cardW * n + gap * (n - 1)
    const startX = (width - totalW) / 2
    const y = height - 104
    const compact = cardW < 230
    ranks.forEach((entry, idx) => {
      const p = this.ctx.player(entry.id)
      const r = this.logic.getPlayer(entry.id)
      if (!p || !r) return
      const x = startX + idx * (cardW + gap)
      const bg = r.stumbleLeft > 0 ? 'rgba(90, 22, 36, 0.88)' : 'rgba(15, 23, 42, 0.82)'
      draw.roundRect(g, x, y, cardW, 84, 18, bg, p.hex, 3.5)
      const medal = entry.rank === 1 ? '#facc15' : entry.rank === 2 ? '#e2e8f0' : entry.rank === 3 ? '#f59e0b' : '#94a3b8'
      draw.roundRect(g, x + 10, y + 10, 40, 34, 10, medal)
      draw.text(g, `#${entry.rank}`, x + 30, y + 28, 20, '#0f172a')
      const statSize = compact ? 18 : 21
      g.font = `800 ${statSize}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      const statW = g.measureText?.(entry.stat)?.width || draw.measureApprox(entry.stat, statSize)
      draw.fitText(g, p.name, x + 58, y + 28, Math.max(48, cardW - 58 - statW - 18), compact ? 18 : 22, 13, '#ffffff', 'left', 800)
      draw.text(g, entry.stat, x + cardW - 12, y + 28, statSize, '#fde047', 'right')
      let sub: string
      let col: string
      if (r.disconnected) {
        sub = '🔌 斷線'
        col = '#ff8787'
      } else if (r.stumbleLeft > 0) {
        sub = '💫 絆倒中'
        col = '#ff6b6b'
      } else if (r.combo >= 2) {
        sub = `🔥 x${r.combo} · ${Math.round(r.distance)} m`
        col = '#ff9f1c'
      } else {
        sub = `${Math.round(r.distance)} m`
        col = '#70e0ff'
      }
      draw.text(g, sub, x + cardW / 2, y + 64, compact ? 17 : 20, col)
    })
  }

  getResult(): GameResult | null {
    if (this.podiumStartAt === null) return null
    if (this.time - this.podiumStartAt < PODIUM_SEC) return null
    return this.logic.getResult()
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.assets?.dispose()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '068-obstacle-run',
  thumbnail: '🚧',
  instructions: [
    '角色在平行跑道自動高速奔跑，所有玩家面對相同的障礙序列！',
    '遇到低障礙（柵欄／尖刺）按「⬆️ 跳躍」；遇到高障礙（橫樑／飛鳥）按「⬇️ 滑行」',
    '連續閃避可累積連擊加速與完美閃避加分；撞到障礙會絆倒減速 1 秒且連擊歸零，50 秒總分最高獲勝！',
  ],
  controller: {
    type: 'multi-button',
    columns: 2,
    buttons: [
      { id: 'jump', label: '⬆️ 跳躍', color: '#2ec27e', hint: '越過低障礙' },
      { id: 'slide', label: '⬇️ 滑行', color: '#3a86ff', hint: '鑽過高障礙' },
    ],
  },
  scoring: { unit: '分' },
  create: (ctx) => new ObstacleRunGame(ctx),
})
