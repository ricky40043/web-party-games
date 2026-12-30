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
import { HeldWeapon } from '@/sdk/three/weapons'
import { FruitLogic, itemPos, type Pt } from './logic'
import {
  BOARD_H,
  BOARD_W,
  buildOrchardStage,
  createBladeSegment,
  createFruitVisual,
  fruitJuiceColor,
  type FruitStation,
  type FruitVisual,
  type OrchardRefs,
} from './scene3d'

const PODIUM_SEC = 5.5
const BLADE_LIFE = 0.25
const POPUP_LIFE = 0.85

interface BladeEntry {
  group: THREE.Group
  coreMat: THREE.MeshBasicMaterial
  glowMat: THREE.MeshBasicMaterial
  bornAt: number
}

interface Popup3D {
  text: string
  color: string
  worldPos: THREE.Vector3
  bornAt: number
  big: boolean
}

interface CharAction {
  anim: three.CharacterAnim
  until: number
}

function disposeObject3D(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    if (mesh.material) {
      if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose())
      else mesh.material.dispose()
    }
  })
}

class FruitSlice implements MiniGame {
  private logic!: FruitLogic
  private engine!: three.PartyThreeEngine
  private orchard!: OrchardRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private katanas = new Map<string, HeldWeapon>()
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private itemsGroup = new THREE.Group()
  private bladesGroup = new THREE.Group()
  private visuals = new Map<string, FruitVisual>()
  private blades: BladeEntry[] = []
  private popups: Popup3D[] = []
  private shakeAt = new Map<string, number>()
  private charAction = new Map<string, CharAction>()

  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()
  private now = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false
  private podiumStartAt: number | null = null
  private podiumRanks: three.RankItem[] = []

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new FruitLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    this.ctx.options?.bombPenalty,
    )

    // 1. 建立陽光熱帶果園 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0ea5e9,
      skyBottom: 0xfef3c7,
      fogColor: 0xe0f2fe,
      fogNear: 55,
      fogFar: 170,
      fov: 42,
    })

    // 2. 建立熱帶果園舞台與 1～8 人木質切果台
    this.orchard = buildOrchardStage(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.orchard.root)
    this.engine.scene.add(this.itemsGroup)
    this.engine.scene.add(this.bladesGroup)

    // 3. 3D 粒子系統（果汁星光、爆炸煙塵、彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 賽後 3D 頒獎台（置於遠處）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 75))
    this.engine.scene.add(this.podium.group)

    // 5. 建立每位玩家的 3D 動物切果主廚
    const n = this.ctx.players.length
    const charScale = n <= 4 ? 0.88 : 0.78
    this.ctx.players.forEach((p, i) => {
      const station = this.orchard.stations.get(p.id)!
      const ch = new three.PartyCharacter(p, i)
      ch.root.position.copy(station.charPos)
      ch.root.scale.setScalar(charScale)
      ch.setFacing(0.28) // 朝向鏡頭略微側向切果板
      ch.setAnimation('idle', 1)
      ch.setLabelVisible(false) // 切果板上已有專屬名牌，避免遮擋水果
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.katanas.set(p.id, new HeldWeapon(this.engine.scene, ch, 'katana'))
    })

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始運鏡起點（略高俯瞰熱帶果園）
    const c = this.orchard.cameraCenter
    const d = this.orchard.cameraDist
    this.camPos.set(c.x, c.y + 4.8, c.z + d * 1.24)
    this.camLook.set(c.x, c.y, c.z)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前預覽動畫（倒數期間展現 3D 場景與動物呼吸）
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
    this.ctx.audio.startBgm(138)
    this.ctx.sendToPlayers({ prompt: `快速劃線切水果！別切到 💣（−${this.logic.bombPenalty}）`, locked: false, score: '0 分' })
  }

  private boardPtToWorld(station: FruitStation, pt: Pt, zOffset: number): THREE.Vector3 {
    return new THREE.Vector3(
      station.boardCenter.x + (pt.x - 0.5) * BOARD_W,
      station.boardCenter.y + (0.5 - pt.y) * BOARD_H,
      station.boardCenter.z + zOffset,
    )
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null) return
    const d = input.inputData ?? {}
    const x = Number(d.x)
    const y = Number(d.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const p: Pt = { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) }
    const id = input.playerId
    const ms = this.ctx.inputTime(input)

    if (input.inputType === 'tap') {
      this.logic.penDown(id, p, ms, this.now)
      return
    }
    if (input.inputType !== 'drag') return

    const s = this.logic.slicers.get(id)
    const prev = s?.last ? { x: s.last.x, y: s.last.y } : null
    const res = this.logic.swipe(id, p, Number(d.down) === 1, ms, this.now)
    if (!res.blade || !prev) return

    const station = this.orchard.stations.get(id)
    const player = this.ctx.player(id)
    if (station && player) {
      // 生成 3D 發光刀光軌跡
      const aWorld = this.boardPtToWorld(station, prev, 0.85)
      const bWorld = this.boardPtToWorld(station, p, 0.85)
      const seg = createBladeSegment(aWorld, bWorld, player.hex)
      this.bladesGroup.add(seg.group)
      this.blades.push({ ...seg, bornAt: this.now })

      // 切中水果：噴發彩色果汁星光 + 動物揮砍 + 連段音效
      for (const c of res.cuts) {
        const pos = itemPos(c.item, this.now)
        const wPos = this.boardPtToWorld(station, pos, 0.72)
        const juiceHex = fruitJuiceColor(c.item.kind)
        this.particles.spawnSparks(wPos.x, wPos.y, wPos.z, juiceHex, c.combo > 1 ? 13 : 8)
        if (c.combo > 1) {
          this.particles.spawnSparks(wPos.x, wPos.y, wPos.z, 0xffd60a, 6)
        }
        this.popups.push({
          text: c.combo > 1 ? `+${c.points} ${c.combo}連！` : `+${c.points}`,
          color: c.combo > 1 ? '#ffd60a' : '#ffffff',
          worldPos: wPos,
          bornAt: this.now,
          big: c.combo > 1,
        })
        this.charAction.set(id, {
          anim: c.combo >= 2 ? 'swing' : 'attack',
          until: this.now + 0.45,
        })
        this.ctx.audio.beep(520 + c.combo * 120, 0.08, 'square', 0.12)
        if (c.combo >= 2) this.ctx.audio.score()
      }

      // 切中炸彈：劇烈閃紅震動 + 火花濃煙 + 動物受擊
      if (res.bomb) {
        const wPos = this.boardPtToWorld(station, p, 0.75)
        this.shakeAt.set(id, this.now)
        this.particles.spawnSparks(wPos.x, wPos.y, wPos.z, 0xff3b30, 18)
        this.particles.spawnDust(wPos.x, wPos.y, wPos.z, 7)
        this.popups.push({
          text: `💥 −${this.logic.bombPenalty}`,
          color: '#ff4d4d',
          worldPos: wPos,
          bornAt: this.now,
          big: true,
        })
        this.charAction.set(id, { anim: 'hit', until: this.now + 0.75 })
        this.ctx.audio.fail()
      }
    }

    if (res.cuts.length || res.bomb) this.dirty.add(id)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    // 判斷是否進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    // 手機個人分數節流更新
    if (this.podiumStartAt === null) {
      this.dirty.forEach((id) => {
        if (now - (this.lastSent.get(id) ?? -9) < 0.3) return
        this.dirty.delete(id)
        this.lastSent.set(id, now)
        this.ctx.sendToPlayers({ score: `${this.logic.slicers.get(id)!.score} 分` }, [id])
      })
    }

    this.updateAmbient(safeDt, now)

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      this.updatePlayCamera(safeDt)
      this.updateStationsAndChars(safeDt, now)
      this.updateFruits3D(now)
      this.updateBlades3D(now)
      this.popups = this.popups.filter((pu) => now - pu.bornAt < POPUP_LIFE)
      this.particles.update(safeDt)
    } else {
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 時間到！看大螢幕頒獎！', locked: true })

    // 清除場上殘留水果與刀光
    this.visuals.forEach((v) => {
      this.itemsGroup.remove(v.root)
      disposeObject3D(v.root)
    })
    this.visuals.clear()
    for (const b of this.blades) {
      this.bladesGroup.remove(b.group)
      disposeObject3D(b.group)
    }
    this.blades = []
    this.popups = []

    // 計算排名並安排所有 3D 動物登上頒獎台（恢復 1.0 比例）
    this.podiumRanks = three.rankByScores(
      this.ctx.players,
      this.logic.scores(),
      this.logic.details(),
    )
    this.chars.forEach((ch) => ch.root.scale.setScalar(1))
    this.katanas.forEach((b) => b.dispose())
    this.katanas.clear()
    this.podium.placeCharacters(this.podiumRanks, this.chars, this.particles)
  }

  private updateAmbient(dt: number, t: number) {
    for (const cl of this.orchard.clouds) {
      cl.mesh.position.x += cl.speed * dt
      if (cl.mesh.position.x > 46) cl.mesh.position.x = -46
    }
    for (const palm of this.orchard.palmTops) {
      palm.group.rotation.z = Math.sin(t * 1.4 + palm.phase) * 0.06
      palm.group.rotation.x = Math.cos(t * 1.1 + palm.phase) * 0.04
    }
    for (const bal of this.orchard.balloons) {
      bal.group.position.y = bal.baseY + Math.sin(t * 2.2 + bal.phase) * 0.12
    }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    const c = this.orchard.cameraCenter
    const d = this.orchard.cameraDist
    const startPos = new THREE.Vector3(c.x, c.y + 4.8, c.z + d * 1.24)
    const targetPos = new THREE.Vector3(c.x, c.y + 1.15, c.z + d)
    this.camPos.lerpVectors(startPos, targetPos, ease)
    this.camLook.set(c.x, c.y - 0.08, c.z)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const c = this.orchard.cameraCenter
    const d = this.orchard.cameraDist
    const desiredPos = new THREE.Vector3(
      c.x + Math.sin(this.now * 0.35) * 0.28,
      c.y + 1.15,
      c.z + d,
    )
    const desiredLook = new THREE.Vector3(c.x, c.y - 0.08, c.z)
    const k = Math.min(1, dt * 6)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStationsAndChars(dt: number, now: number) {
    this.ctx.players.forEach((p) => {
      const station = this.orchard.stations.get(p.id)
      const ch = this.chars.get(p.id)
      if (station) {
        const since = now - (this.shakeAt.get(p.id) ?? -9)
        if (since < 0.4) {
          const decay = 1 - since / 0.4
          station.boardGroup.position.x = Math.sin(since * 75) * 0.26 * decay
          station.boardGroup.rotation.z = Math.sin(since * 55) * 0.06 * decay
          station.flashMat.opacity = Math.max(0, 0.55 * (1 - since / 0.32))
        } else {
          station.boardGroup.position.x = 0
          station.boardGroup.rotation.z = 0
          station.flashMat.opacity = 0
        }
      }
      if (ch) {
        const act = this.charAction.get(p.id)
        if (act && now < act.until) {
          ch.setAnimation(act.anim, act.anim === 'hit' ? 1.2 : 1.5)
        } else {
          ch.setAnimation('idle', 1)
        }
        ch.update(dt)
        this.katanas.get(p.id)?.update(true)
      }
    })
  }

  private updateFruits3D(now: number) {
    const active = this.logic.active(now)
    const aliveKeys = new Set<string>()

    this.ctx.players.forEach((p) => {
      const s = this.logic.slicers.get(p.id)!
      const station = this.orchard.stations.get(p.id)
      if (!station) return

      for (const it of active) {
        const cutAt = s.cut.get(it.id)
        if (cutAt !== undefined && now - cutAt > 0.7) continue

        const key = `${p.id}:${it.id}`
        aliveKeys.add(key)

        let vis = this.visuals.get(key)
        if (!vis) {
          vis = createFruitVisual(it.kind, it.bomb)
          this.itemsGroup.add(vis.root)
          this.visuals.set(key, vis)
        }

        const pos = itemPos(it, now)
        const wPos = this.boardPtToWorld(station, pos, 0.65)
        vis.root.position.copy(wPos)
        const spin = (now - it.t0) * (it.id % 2 ? 2.4 : -2.0)

        if (cutAt === undefined) {
          vis.whole.visible = true
          vis.leftHalf.visible = false
          vis.rightHalf.visible = false
          vis.whole.rotation.set(spin * 0.65, spin, spin * 0.35)
          // 炸彈引信火球劇烈閃爍
          if (vis.bombCoreMat) {
            vis.bombCoreMat.emissiveIntensity = 1.0 + Math.abs(Math.sin(now * 24 + it.id)) * 2.0
          }
        } else {
          const age = now - cutAt
          const fade = Math.max(0.01, 1 - age / 0.7)
          vis.whole.visible = false

          if (vis.isBomb) {
            vis.leftHalf.visible = true
            vis.rightHalf.visible = false
            vis.leftHalf.position.set(0, 0, 0)
            vis.leftHalf.scale.setScalar(1 + age * 2.8)
            const blastMesh = vis.leftHalf.children[0] as THREE.Mesh | undefined
            if (blastMesh) {
              ;(blastMesh.material as THREE.MeshBasicMaterial).opacity = fade
            }
          } else {
            vis.leftHalf.visible = true
            vis.rightHalf.visible = true
            const spread = age * 1.45
            const drop = -age * age * 2.8
            vis.leftHalf.position.set(-spread, drop, 0.08)
            vis.leftHalf.rotation.set(spin + age * 4, 0, age * 5)
            vis.leftHalf.scale.setScalar(fade)

            vis.rightHalf.position.set(spread, drop, 0.08)
            vis.rightHalf.rotation.set(spin - age * 4, 0, -age * 5)
            vis.rightHalf.scale.setScalar(fade)
          }
        }
      }
    })

    // 清理不再活躍的 3D 水果物件
    for (const [key, vis] of this.visuals) {
      if (!aliveKeys.has(key)) {
        this.itemsGroup.remove(vis.root)
        disposeObject3D(vis.root)
        this.visuals.delete(key)
      }
    }
  }

  private updateBlades3D(now: number) {
    for (let i = this.blades.length - 1; i >= 0; i--) {
      const b = this.blades[i]
      const age = now - b.bornAt
      if (age >= BLADE_LIFE) {
        this.bladesGroup.remove(b.group)
        disposeObject3D(b.group)
        this.blades.splice(i, 1)
        continue
      }
      const life = 1 - age / BLADE_LIFE
      b.coreMat.opacity = 0.95 * life
      b.glowMat.opacity = 0.7 * life
      b.group.scale.y = Math.max(0.15, life)
    }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '熱帶水果切切大賽', this.ctx.players, this.podiumRanks, width, height)
      return
    }

    // 1. 頂部倒數條與標題提示（下移避開主持人左上角固定徽章）
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)
    draw.roundRect(g, 36, 86, 460, 50, 25, 'rgba(15, 23, 42, 0.74)', '#facc15', 3)
    draw.text(g, '🍉 快速劃線切水果 · 別碰 💣', 266, 112, 24, '#fffbeb')

    // 2. 3D 空間投影至 2D HUD 的浮動連段/炸彈彈字
    for (const pu of this.popups) {
      const age = this.now - pu.bornAt
      if (age < 0 || age >= POPUP_LIFE) continue
      this.projVec.copy(pu.worldPos)
      this.projVec.y += age * 1.15
      this.projVec.project(this.engine.camera)
      if (this.projVec.z > 1) continue
      const sx = (this.projVec.x * 0.5 + 0.5) * width
      const sy = (-this.projVec.y * 0.5 + 0.5) * height
      const alpha = Math.max(0, 1 - age / POPUP_LIFE)
      g.save()
      g.globalAlpha = alpha
      draw.text(g, pu.text, sx, sy, pu.big ? 40 : 32, pu.color, 'center', 900)
      g.restore()
    }

    // 3. 底部即時排名膠囊條（1～8 人自動排版不重疊）
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      stats[p.id] = `${scores[p.id] ?? 0} 分`
    })
    const ranks = three.rankByScores(this.ctx.players, scores, stats)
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

  onPlayerDisconnected(playerId: string) {
    this.logic.release(playerId)
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.katanas.forEach((b) => b.dispose())
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.visuals.forEach((v) => disposeObject3D(v.root))
    this.visuals.clear()
    for (const b of this.blades) disposeObject3D(b.group)
    this.blades = []
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '044-fruit-slice',
  thumbnail: '🍉',
  instructions: ({ bombPenalty }) => [
    '大螢幕上每人一座 3D 切果木台，熱帶水果會從下方拋上來',
    '在手機上快速劃線揮出 3D 發光刀光，劃過自己果台的水果就切開 +1',
    '連切有加分。' + (bombPenalty === undefined ? '小心炸彈！' : bombPenalty ? `切到炸彈扣 ${bombPenalty} 分。` : '切到炸彈不扣分。') + '時間到分數最高者勝',
  ],
  controller: { type: 'touchpad', mode: 'free' },
  scoring: { unit: '分' },
  create: (ctx) => new FruitSlice(ctx),
})
