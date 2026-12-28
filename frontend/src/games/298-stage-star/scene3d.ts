import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { CX, CY, ITEM_LIFE, ITEM_R, PLAYER_R, SPOT_R, STAGE_SCALE, type ItemKind, type StageStarLogic, type StarPlayer } from './logic'
import type { SingingVisual } from './index'

interface MouthTarget {
  influences: number[]
  index: number
}

const MOUTH_KEYS = ['fcl_mth_a', 'mouthopen', 'mouth_open', 'jawopen', 'aa', 'a', 'oh', 'vrc.v_aa']

function collectMouthTargets(root: THREE.Object3D): MouthTarget[] {
  const out: MouthTarget[] = []
  root.traverse((o) => {
    const m = o as THREE.Mesh & { morphTargetDictionary?: Record<string, number>; morphTargetInfluences?: number[] }
    if (!m.morphTargetDictionary || !m.morphTargetInfluences) return
    const entries = Object.entries(m.morphTargetDictionary)
    for (const key of MOUTH_KEYS) {
      const hit = entries.find(([name]) => name.toLowerCase() === key)
      if (hit) {
        out.push({ influences: m.morphTargetInfluences, index: hit[1] })
        return
      }
    }
    const partial = entries.find(([name]) => /mth_a|mouth.*open|jaw.*open|v_aa/i.test(name))
    if (partial) out.push({ influences: m.morphTargetInfluences, index: partial[1] })
  })
  return out
}

/** 1920×1080 邏輯座標 → 世界座標（1 px = 0.02 m） */
export const S = 0.02
export const wx = (x: number) => (x - CX) * S
export const wz = (y: number) => (y - CY) * S
const STAGE_TOP = 0
const PIT_Y = -2.6
const CHAR_SCALE = 1.3

interface FallAnim {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  spin: number
  age: number
  /** 被炸彈炸飛：在舞台上被炸上天再落回台面 */
  bombed: boolean
}

/** 頭上炸彈離地高度：在名牌上方，體型越大越高 */
export const bombHeight = (scale: number) => 3.4 * scale + 0.9

interface PlayerView {
  ch: three.PartyCharacter
  /** 名牌（PartyCharacter 內的 Sprite）：魔王變大時反向縮放，名牌維持原大小 */
  label: THREE.Sprite | null
  labelBase: THREE.Vector3
  ring: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
  aura: THREE.Mesh
  /** 頭上的定時炸彈 */
  bomb: THREE.Object3D | null
  /** 嘴型 blendshape（模型載入完成後只掃描一次） */
  mouths: MouthTarget[] | null
  scale: number
  fall: FallAnim | null
  wasOnStage: boolean
}

export const ITEM_LOOK: Record<ItemKind, { icon: string; label: string; color: string }> = {
  bomb: { icon: '💣', label: '定時炸彈', color: '#ff5d5d' },
  megaphone: { icon: '📢', label: '大聲公', color: '#4cc9f0' },
  grow: { icon: '🍄', label: '紅蘑菇', color: '#ff4d4d' },
  shrink: { icon: '🔵', label: '藍蘑菇', color: '#4d9dff' },
}

/** 道具的 3D 模型（來源與授權見 THIRD_PARTY_ASSETS.md）、名牌文字與高度（公尺） */
const ITEM_MODEL: Record<ItemKind, { id: string; tag: string; height: number }> = {
  bomb: { id: 'stagestar.time-bomb', tag: '定時炸彈', height: 0.9 },
  megaphone: { id: 'stagestar.megaphone', tag: '大聲公', height: 1.5 },
  grow: { id: 'stagestar.mushroom-red', tag: '變大', height: 1.75 },
  shrink: { id: 'stagestar.mushroom-blue', tag: '變小', height: 1.75 },
}

/** 道具名稱貼圖（道具本體一律是 3D 模型，不再用圓牌頂替） */
function itemTexture(kind: ItemKind) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  if (g) {
    g.font = 'bold 48px "PingFang TC","Noto Sans TC",sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineWidth = 10
    g.strokeStyle = 'rgba(0,0,0,0.85)'
    const text = ITEM_MODEL[kind].tag
    g.strokeText(text, 128, 226)
    g.fillStyle = ITEM_LOOK[kind].color
    g.fillText(text, 128, 226)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

interface ItemView {
  root: THREE.Group
  sprite: THREE.Sprite
  model: THREE.Object3D | null
  ring: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
  spriteMat: THREE.SpriteMaterial
  bornAt: number
}

interface Pulse {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  age: number
  life: number
  from: number
  to: number
}

/** 布幕：沿寬度方向做正弦皺褶的平面（程序化布料，不是拼湊的方塊） */
function curtainGeometry(width: number, height: number, folds: number, depth: number) {
  const g = new THREE.PlaneGeometry(width, height, folds * 8, 6)
  const pos = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    // 下擺稍微外擴，看起來比較垂墜
    const flare = 1 + (0.5 - y / height) * 0.25
    pos.setZ(i, Math.sin((x / width) * folds * Math.PI * 2) * depth * flare)
  }
  g.computeVertexNormals()
  return g
}

function radialTexture(inner: string, outer: string) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  if (g) {
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64)
    grd.addColorStop(0, inner)
    grd.addColorStop(1, outer)
    g.fillStyle = grd
    g.fillRect(0, 0, 128, 128)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** 歌劇院舞台：圓形木舞台、樂池、紅絲絨布幕、大理石柱、觀眾席與跟人走的聚光燈 */
export class StageStarScene {
  readonly engine: three.PartyThreeEngine
  readonly particles: three.ParticleSystem
  readonly podium: three.PodiumRig
  readonly chars = new Map<string, three.PartyCharacter>()
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private camera: three.GroupCameraController
  private views = new Map<string, PlayerView>()
  private stageMesh: THREE.Mesh
  private spot: THREE.SpotLight
  private spotCone: THREE.Mesh
  private spotConeMat: THREE.MeshBasicMaterial
  private spotDisc: THREE.Mesh
  private spotDiscMat: THREE.MeshBasicMaterial
  private spotColorCur = new THREE.Color(0xfff1c8)
  private spotColorTarget = new THREE.Color(0xfff1c8)
  private freeRing: THREE.Mesh
  private footlights: THREE.MeshStandardMaterial[] = []
  private spotPos = new THREE.Vector3()
  private disposed = false
  private items = new Map<number, ItemView>()
  private itemTextures = new Map<ItemKind, THREE.CanvasTexture>()
  private itemModels = new Map<ItemKind, THREE.Object3D>()
  private pulses: Pulse[] = []
  private shakeUntil = 0
  private tmp = new THREE.Vector3()
  readonly stageR: number

  constructor(private ctx: GameContext, logic: StageStarLogic) {
    this.stageR = logic.radius * S
    const R = this.stageR
    /** 鏡頭距離、霧與光束高度都跟著舞台大小走 */
    const zoom = STAGE_SCALE * logic.stageSize
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x1a0b24,
      skyBottom: 0x2b0f1e,
      fogColor: 0x1a0a16,
      fogNear: 40 * Math.max(1, zoom),
      fogFar: 110 * Math.max(1, zoom),
      fov: 40,
    })
    this.engine.canvas.dataset.testid = 'stage-star-3d'
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '298-stage-star')
    this.engine.canvas.dataset.artStyle = this.artStyle
    this.assets = new three.AssetManager(this.artStyle)
    const scene = this.engine.scene
    scene.add(this.assets.root)

    // 劇院偏暗：把引擎的日光調弱，讓聚光燈成為主角
    scene.traverse((o) => {
      if (o instanceof THREE.HemisphereLight) {
        o.intensity = 0.42
        o.color.setHex(0xffe4d0)
        o.groundColor.setHex(0x3b1424)
      }
    })
    this.engine.sun.intensity = 0.55
    this.engine.sun.color.setHex(0xffd9b0)
    this.engine.sun.position.set(8, 30, 18)
    this.engine.sun.target.position.set(0, 0, 0)

    this.camera = new three.GroupCameraController({
      preset: 'top-down-arena',
      direction: [0, 0.78, 0.63],
      lookAtOffset: [0, 0.6, 0.4],
      fov: 40,
      minDistance: 17 * Math.min(1, zoom),
      maxDistance: 30 * zoom,
      bounds: { minX: -R, maxX: R, minZ: -R, maxZ: R },
    })

    // 樂池（掉下舞台會落在這裡）
    const pitMat = new THREE.MeshStandardMaterial({ color: 0x2a0d18, roughness: 0.95 })
    const pit = new THREE.Mesh(new THREE.CircleGeometry(R + 9, 64), pitMat)
    pit.rotation.x = -Math.PI / 2
    pit.position.y = PIT_Y
    pit.receiveShadow = true
    scene.add(pit)

    // 圓形木舞台（側面深色、上緣金邊）
    const floorMat = new THREE.MeshStandardMaterial({ color: 0xb7773f, roughness: 0.62 })
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x3d1520, roughness: 0.7 })
    this.stageMesh = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 1.02, -PIT_Y, 72, 1), [sideMat, floorMat, sideMat])
    this.stageMesh.position.y = PIT_Y / 2
    this.stageMesh.receiveShadow = true
    scene.add(this.stageMesh)
    const trim = new THREE.Mesh(
      new THREE.TorusGeometry(R, 0.09, 8, 96),
      new THREE.MeshStandardMaterial({ color: 0xf7c948, metalness: 0.75, roughness: 0.3, emissive: 0x6b4500, emissiveIntensity: 0.4 }),
    )
    trim.rotation.x = Math.PI / 2
    trim.position.y = 0.02
    scene.add(trim)
    // 舞台上的同心圓刻線（方便判斷離邊緣多遠）
    for (const k of [0.35, 0.7]) {
      const line = new THREE.Mesh(
        new THREE.RingGeometry(R * k - 0.03, R * k + 0.03, 96),
        new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.22 }),
      )
      line.rotation.x = -Math.PI / 2
      line.position.y = 0.012
      scene.add(line)
    }
    // 邊緣警示帶
    const edge = new THREE.Mesh(
      new THREE.RingGeometry(R * 0.9, R, 96),
      new THREE.MeshBasicMaterial({ color: 0xff5d5d, transparent: true, opacity: 0.16 }),
    )
    edge.rotation.x = -Math.PI / 2
    edge.position.y = 0.014
    scene.add(edge)

    // 腳燈：舞台前緣一排暖光
    const footN = 15
    for (let i = 0; i < footN; i++) {
      const a = Math.PI * 0.2 + (i / (footN - 1)) * Math.PI * 0.6
      const m = new THREE.MeshStandardMaterial({ color: 0xfff1c1, emissive: 0xffc35a, emissiveIntensity: 1.2 })
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), m)
      bulb.position.set(Math.cos(a) * (R - 0.25), 0.02, Math.sin(a) * (R - 0.25))
      scene.add(bulb)
      this.footlights.push(m)
    }

    // 後方紅絲絨布幕＋上方帷幔
    const velvet = new THREE.MeshStandardMaterial({ color: 0x8e1028, roughness: 0.78, side: THREE.DoubleSide })
    const back = new THREE.Mesh(curtainGeometry(R * 2 + 14, 15, 14, 0.35), velvet)
    back.position.set(0, PIT_Y + 7.5, -R - 3.5)
    back.receiveShadow = true
    scene.add(back)
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(curtainGeometry(6, 15, 4, 0.45), velvet)
      wing.position.set(side * (R + 5.5), PIT_Y + 7.5, -R * 0.35)
      wing.rotation.y = side * -1.1
      scene.add(wing)
    }
    const valance = new THREE.Mesh(
      curtainGeometry(R * 2 + 16, 2.2, 20, 0.25),
      new THREE.MeshStandardMaterial({ color: 0xa3162f, roughness: 0.7, emissive: 0x2a0008, side: THREE.DoubleSide }),
    )
    valance.position.set(0, PIT_Y + 14, -R - 3.2)
    scene.add(valance)
    const pelmet = new THREE.Mesh(
      new THREE.TorusGeometry(R + 7.5, 0.18, 8, 64, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0xf2c14e, metalness: 0.8, roughness: 0.28 }),
    )
    pelmet.position.set(0, PIT_Y + 12.6, -R - 3.3)
    scene.add(pelmet)

    // 聚光燈：上方打下來的光束＋地面光圈（柔化亮度避免亮色角色與白衣過曝死白）
    this.spot = new THREE.SpotLight(0xfff1cc, 90, 40, 0.21, 0.58, 1.4)
    this.spot.position.set(0, 16, 4)
    this.spot.castShadow = true
    scene.add(this.spot)
    scene.add(this.spot.target)
    this.spotConeMat = new THREE.MeshBasicMaterial({
      color: 0xffe9b5,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    const spotR = logic.spotR * S
    const coneH = 16 * Math.max(1, logic.stageSize)
    const cone = new THREE.CylinderGeometry(0.25, spotR, coneH, 40, 1, true)
    cone.translate(0, coneH / 2, 0)
    this.spotCone = new THREE.Mesh(cone, this.spotConeMat)
    scene.add(this.spotCone)
    this.spotDiscMat = new THREE.MeshBasicMaterial({
      map: radialTexture('rgba(255,240,196,0.56)', 'rgba(255,204,108,0)'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.spotDisc = new THREE.Mesh(new THREE.CircleGeometry(spotR * 1.2, 48), this.spotDiscMat)
    this.spotDisc.rotation.x = -Math.PI / 2
    this.spotDisc.position.y = 0.02
    scene.add(this.spotDisc)
    this.freeRing = new THREE.Mesh(
      new THREE.RingGeometry(spotR * 0.9, spotR, 48),
      new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.85, depthWrite: false }),
    )
    this.freeRing.rotation.x = -Math.PI / 2
    this.freeRing.position.y = 0.03
    scene.add(this.freeRing)

    // 角色＋腳下顏色圈（玩家看角色面向抓「按下去會往哪走」）
    ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(CHAR_SCALE)
      ch.setLabelVisible(true)
      ch.setAnimation('idle', 1)
      scene.add(ch.root)
      this.chars.set(p.id, ch)
      const color = new THREE.Color(p.hex)
      const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false })
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48), ringMat)
      ring.rotation.x = -Math.PI / 2
      scene.add(ring)
      const aura = new THREE.Mesh(
        new THREE.TorusGeometry(PLAYER_R * S * 1.08, 0.09, 8, 48),
        new THREE.MeshBasicMaterial({ color: 0xff2d55, transparent: true, opacity: 0.85, depthWrite: false }),
      )
      aura.rotation.x = Math.PI / 2
      aura.visible = false
      scene.add(aura)
      const label = (ch.root.children.find((c) => c instanceof THREE.Sprite) as THREE.Sprite | undefined) ?? null
      this.views.set(p.id, {
        ch,
        label,
        labelBase: label ? label.scale.clone() : new THREE.Vector3(1, 1, 1),
        ring,
        ringMat,
        aura,
        bomb: null,
        mouths: null,
        scale: 1,
        fall: null,
        wasOnStage: true,
      })
    })

    this.particles = new three.ParticleSystem(ctx.random)
    scene.add(this.particles.group)
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 90))
    scene.add(this.podium.group)

    this.loadItemModels()
    if (this.artStyle === 'detailed') this.loadDetailed(floorMat, sideMat, velvet)
    else this.engine.canvas.dataset.detailedScene = 'classic'
  }

  /** 預先載入四種道具模型；載入失敗會重試，載好後場上的道具會自動補上模型 */
  private loadItemModels(kinds = Object.keys(ITEM_MODEL) as ItemKind[], tries = 5) {
    for (const kind of kinds) {
      const { id, height } = ITEM_MODEL[kind]
      this.assets
        .placeModel(id, [{ x: 0, z: 0, height }])
        .then((batch) => {
          if (this.disposed) return
          batch.removeFromParent()
          // 劇院燈光暗，讓道具帶一點自發光才看得清楚
          batch.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return
            for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
              if (!(m instanceof THREE.MeshStandardMaterial)) continue
              m.metalness = 0
              m.emissive.copy(m.color)
              m.emissiveMap = m.map
              m.emissiveIntensity = 0.35
              m.needsUpdate = true
            }
          })
          this.itemModels.set(kind, batch)
          this.engine.canvas.dataset.itemModels = String(this.itemModels.size)
        })
        .catch(() => {
          if (!this.disposed && tries > 1) this.ctx.setTimeout(() => this.loadItemModels([kind], tries - 1), 1500)
        })
    }
  }

  private loadDetailed(floorMat: THREE.MeshStandardMaterial, sideMat: THREE.MeshStandardMaterial, velvet: THREE.MeshStandardMaterial) {
    const R = this.stageR
    this.engine.canvas.dataset.detailedScene = 'loading'
    const crowdIds = ['crowd.knight.01', 'crowd.mage.01', 'crowd.barbarian.01', 'crowd.rogue.01']
    const crowd = crowdIds.map((id, k) => {
      const seats: { x: number; y: number; z: number; height: number; rotationY: number }[] = []
      // 舞台兩側的包廂觀眾，面向舞台中央
      for (let row = 0; row < 2; row++) {
        for (let s = 0; s < 3; s++) {
          const side = (k + s) % 2 === 0 ? -1 : 1
          const x = side * (R + 3.2 + row * 1.6)
          const z = -R * 0.2 + (s + k * 0.25) * 2.4
          seats.push({ x, y: PIT_Y + 0.4 + row * 0.9, z, height: 1.9, rotationY: Math.atan2(-x, -z) })
        }
      }
      return this.assets.placeModel(id, seats)
    })
    const done = (p: Promise<unknown>) => p.catch(() => undefined)
    void Promise.all([
      this.assets.loadPbrMaterial('material.planks.01', { repeat: [6, 6], roughness: 0.6, color: 0xe9b98a }).then((m) => {
        if (!this.disposed) (this.stageMesh.material as THREE.Material[])[1] = m
      }),
      this.assets.loadPbrMaterial('material.marble.01', { repeat: [8, 1], roughness: 0.35, color: 0x6b2236 }).then((m) => {
        if (!this.disposed) {
          const mats = this.stageMesh.material as THREE.Material[]
          mats[0] = m
          mats[2] = m
        }
      }),
      this.assets.placeModel('scenery.dungeon.pillar.01', [
        { x: -R - 2.2, y: PIT_Y, z: -R - 1.8, height: 13 },
        { x: R + 2.2, y: PIT_Y, z: -R - 1.8, height: 13 },
        { x: -R - 6.2, y: PIT_Y, z: -R * 0.2, height: 12 },
        { x: R + 6.2, y: PIT_Y, z: -R * 0.2, height: 12 },
      ]),
      this.assets.placeModel('scenery.dungeon.banner.01', [
        { x: -R - 2.2, y: PIT_Y + 6, z: -R - 1.2, height: 5 },
        { x: R + 2.2, y: PIT_Y + 6, z: -R - 1.2, height: 5 },
      ]),
      ...crowd,
      this.assets.applyHdri(this.engine.scene, 'hdri.studio.01', { asBackground: false }),
    ].map(done))
      .then(() => {
        if (this.disposed) return
        floorMat.dispose()
        sideMat.dispose()
        velvet.needsUpdate = true
        this.engine.canvas.dataset.detailedScene = this.assets.hasLoadedDetailedAssets() ? 'loaded' : 'partial'
      })
  }

  /** 邏輯座標投影到 HUD 畫布 */
  project(lx: number, ly: number, yWorld = 0): { x: number; y: number; ok: boolean } {
    this.tmp.set(wx(lx), yWorld, wz(ly)).project(this.engine.camera)
    return { x: (this.tmp.x * 0.5 + 0.5) * 1920, y: (-this.tmp.y * 0.5 + 0.5) * 1080, ok: this.tmp.z < 1 }
  }

  shake(now: number, sec: number) {
    this.shakeUntil = Math.max(this.shakeUntil, now + sec)
  }

  /** 掉下舞台：沿撞擊方向飛出、旋轉、落入樂池 */
  startFall(p: StarPlayer, bombed = false) {
    const v = this.views.get(p.id)
    if (!v) return
    const d = Math.hypot(p.fallX - CX, p.fallY - CY) || 1
    const sp = bombed ? 0 : Math.max(260, Math.hypot(p.fallVx, p.fallVy))
    v.fall = {
      x: wx(p.fallX),
      y: STAGE_TOP,
      z: wz(p.fallY),
      vx: ((p.fallX - CX) / d) * sp * S,
      vy: bombed ? 13 : 5.5,
      vz: ((p.fallY - CY) / d) * sp * S,
      spin: 0,
      age: 0,
      bombed,
    }
    this.particles.spawnDust(v.fall.x, 0, v.fall.z, 6)
  }

  update(dt: number, now: number, logic: StageStarLogic, live: boolean, singing: SingingVisual | null = null) {
    const targets: three.CameraTarget[] = [{ id: 'stage', x: 0, y: 0.5, z: 0, radius: this.stageR * 0.78 }]
    const holder = logic.holder ? logic.getPlayer(logic.holder) : undefined
    const activeSing = singing && holder?.onStage ? singing : null
    if (activeSing) this.spotColorTarget.set(activeSing.spotColor)
    else this.spotColorTarget.setHex(0xfff1c8)
    this.spotColorCur.lerp(this.spotColorTarget, Math.min(1, Math.max(dt, 0.016) * 5))

    for (const p of logic.players) {
      const v = this.views.get(p.id)
      if (!v) continue
      const targetScale = logic.scale(p.id)
      v.scale += (targetScale - v.scale) * Math.min(1, dt * 6)
      if (p.onStage) {
        if (!v.wasOnStage) {
          v.fall = null
          this.particles.spawnSparks(wx(p.body.x), 0.6, wz(p.body.y), new THREE.Color(this.ctx.player(p.id)?.hex ?? '#ffffff').getHex(), 14)
        }
        v.ch.setLabelVisible(true)
        // 被大聲公震到：先劇烈抖動，再打轉飛出去
        const quake = p.quakeLeft > 0
        const x = wx(p.body.x) + (quake ? Math.sin(now * 95 + p.index) * 0.22 : 0)
        const z = wz(p.body.y) + (quake ? Math.cos(now * 83 + p.index) * 0.12 : 0)
        const flying = p.fling !== null && !quake
        const f = flying ? now * 16 : Math.atan2(Math.cos(p.facing), Math.sin(p.facing))
        v.ch.root.visible = true
        v.ch.root.rotation.set(0, 0, 0)
        const isSingingMe = Boolean(activeSing && activeSing.playerId === p.id)
        const level = isSingingMe && activeSing ? activeSing.level : 0
        // 站立持燈唱歌時，加上極輕微的律動起伏（不影響判定座標）
        const swayY = isSingingMe && !p.holding && !quake && !flying ? Math.abs(Math.sin(now * 6.5)) * (0.04 + level * 0.1) : 0
        v.ch.root.position.set(x, STAGE_TOP + (flying ? 0.7 : swayY), z)
        v.ch.root.scale.setScalar(CHAR_SCALE * v.scale)
        v.label?.scale.copy(v.labelBase).divideScalar(v.scale)
        v.ch.setFacing(f)
        const guard = p.guardLeft > 0
        // 拿著聚光燈就依歌曲情緒做手勢與速度；走動時照常跑
        if (quake || flying) v.ch.setAnimation('fall', 1.4)
        else if (p.holding && live) v.ch.setAnimation('run', 1.1)
        else if (isSingingMe && activeSing) v.ch.setAnimation(activeSing.gesture, 0.85 + level * 0.55)
        else if (logic.holder === p.id) v.ch.setAnimation('conduct', 1)
        else v.ch.setAnimation('idle', 1)
        // 驅動角色嘴型（有支援 morphTarget 時）
        if (!v.mouths || v.mouths.length === 0) {
          const scanned = collectMouthTargets(v.ch.root)
          if (scanned.length > 0) v.mouths = scanned
        }
        if (v.mouths) {
          const open = isSingingMe ? Math.min(1, 0.15 + level * 0.85) : 0
          for (const mt of v.mouths) mt.influences[mt.index] = open
        }
        v.ch.root.visible = !guard || Math.floor(now * 12) % 2 === 0
        v.ring.visible = true
        v.ring.position.set(wx(p.body.x), 0.025, wz(p.body.y))
        // 直接取邏輯半徑，避免變身動畫插值使顯示圈與判定不一致。
        v.ring.scale.setScalar(p.body.r * S)
        v.ringMat.opacity = p.holding ? 1 : 0.75
        v.aura.visible = logic.isBig(p.id)
        if (v.aura.visible) {
          ;(v.aura.material as THREE.MeshBasicMaterial).color.setHex(logic.isBoss(p.id) ? 0xff2d55 : 0xffc300)
          v.aura.position.set(x, 0.08 + Math.sin(now * 6) * 0.05, z)
          v.aura.scale.setScalar(v.scale * (1 + 0.08 * Math.sin(now * 8)))
        }
        targets.push({ id: p.id, x, y: 1, z, radius: 1.2 * v.scale })
      } else {
        v.ch.setLabelVisible(false)
        v.ring.visible = v.aura.visible = false
        const k = v.fall
        if (k) {
          k.age += dt
          k.vy -= 22 * dt
          k.x += k.vx * dt
          k.y += k.vy * dt
          k.z += k.vz * dt
          k.spin += 10 * dt
          const ground = k.bombed ? STAGE_TOP : PIT_Y
          if (k.y <= ground) {
            k.y = ground
            k.vx = k.vz = 0
          }
          v.ch.root.position.set(k.x, k.y, k.z)
          v.ch.root.rotation.set(0, k.spin, 0)
          v.ch.setAnimation(k.y <= ground ? 'knockdown' : 'fall', 1.2)
          v.ch.root.visible = k.age < (k.bombed ? 1.8 : 1.4)
        } else {
          v.ch.root.visible = false
        }
      }
      if (p.bombLeft > 0 && !v.bomb) {
        v.bomb = this.itemModels.get('bomb')?.clone(true) ?? null
        if (v.bomb) this.engine.scene.add(v.bomb)
      }
      if (v.bomb) {
        v.bomb.visible = p.bombLeft > 0 && p.onStage
        // 越接近爆炸跳得越快
        const beat = p.bombLeft < 3 ? 18 : 7
        v.bomb.scale.setScalar(1 + 0.14 * Math.sin(now * beat))
        v.bomb.rotation.set(-0.6, Math.sin(now * 2) * 0.35, 0)
        v.bomb.position.set(wx(p.body.x), bombHeight(v.scale), wz(p.body.y))
      }
      v.wasOnStage = p.onStage
      v.ch.update(dt)
    }

    // 聚光燈：有人持有就跟著他；沒人持有就停在地上閃爍等人搶
    const sx = holder?.onStage ? wx(holder.body.x) : wx(logic.spotX)
    const sz = holder?.onStage ? wz(holder.body.y) : wz(logic.spotY)
    // 地面光圈直接跟隨邏輯座標，碰到圈邊就能搶燈。
    this.spotPos.set(sx, 0, sz)
    const sScale = holder ? (logic.isBig(holder.id) ? 1.4 : 1) : 1
    this.spot.position.set(this.spotPos.x * 0.6, 16, this.spotPos.z * 0.6 + 4)
    this.spot.target.position.copy(this.spotPos)
    this.spot.angle = 0.19 * (logic.spotR / SPOT_R) * sScale
    this.spotCone.position.copy(this.spotPos)
    this.spotCone.scale.set(sScale, 1, sScale)
    this.spotDisc.position.set(this.spotPos.x, 0.02, this.spotPos.z)
    this.spotDisc.scale.setScalar(sScale)
    const free = !holder
    const pulse = activeSing ? activeSing.level : 0
    this.freeRing.visible = free && live
    this.freeRing.position.set(this.spotPos.x, 0.03, this.spotPos.z)
    this.freeRing.rotation.z = now * 2
    this.freeRing.scale.setScalar(1)
    ;(this.freeRing.material as THREE.MeshBasicMaterial).opacity = 0.77 + 0.12 * Math.sin(now * 7)
    this.spotConeMat.color.copy(this.spotColorCur)
    this.spotDiscMat.color.copy(this.spotColorCur)
    this.spot.color.copy(this.spotColorCur)
    this.spotConeMat.opacity = free ? 0.055 + 0.03 * Math.sin(now * 7) : 0.08 + pulse * 0.045
    this.spotDiscMat.opacity = free ? 0.48 : Math.min(0.66, 0.46 + pulse * 0.14)
    if (free) targets.push({ id: 'spot', x: this.spotPos.x, y: 0.5, z: this.spotPos.z, radius: 1.5 })
    this.footlights.forEach((m, i) => {
      m.emissive.copy(activeSing ? this.spotColorCur : new THREE.Color(0xffc35a))
      m.emissiveIntensity = (activeSing ? 0.95 + pulse * 0.85 : 1) + 0.35 * Math.sin(now * (activeSing ? 6 : 3) + i)
    })

    this.syncItems(dt, now, logic)
    for (const pu of this.pulses) {
      pu.age += dt
      const k = Math.min(1, pu.age / pu.life)
      pu.mesh.scale.setScalar(pu.from + (pu.to - pu.from) * (1 - (1 - k) * (1 - k)))
      pu.mat.opacity = 0.75 * (1 - k)
    }
    this.pulses = this.pulses.filter((pu) => {
      if (pu.age < pu.life) return true
      this.engine.scene.remove(pu.mesh)
      pu.mesh.geometry.dispose()
      pu.mat.dispose()
      return false
    })

    this.particles.update(dt)
    this.camera.update(this.engine.camera, targets, Math.max(dt, 0.016), { snap: dt === 0 })
    if (now < this.shakeUntil) {
      const s = (this.shakeUntil - now) * 0.9
      this.engine.camera.position.x += (this.ctx.random() - 0.5) * s
      this.engine.camera.position.y += (this.ctx.random() - 0.5) * s
    }
  }

  /** 舞台上的道具：依 logic.items 建立／移除，浮動旋轉，快消失時閃爍 */
  private syncItems(dt: number, now: number, logic: StageStarLogic) {
    const alive = new Set(logic.items.map((i) => i.id))
    for (const [id, v] of this.items) {
      if (alive.has(id)) continue
      this.engine.scene.remove(v.root)
      v.ring.geometry.dispose()
      v.ringMat.dispose()
      v.spriteMat.dispose()
      this.items.delete(id)
    }
    for (const it of logic.items) {
      let v = this.items.get(it.id)
      if (!v) {
        const look = ITEM_LOOK[it.kind]
        let tex = this.itemTextures.get(it.kind)
        if (!tex) {
          tex = itemTexture(it.kind)
          this.itemTextures.set(it.kind, tex)
        }
        const root = new THREE.Group()
        const spriteMat = new THREE.SpriteMaterial({ map: tex, depthWrite: false })
        const sprite = new THREE.Sprite(spriteMat)
        const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(look.color), transparent: true, opacity: 0.8, depthWrite: false })
        const ring = new THREE.Mesh(new THREE.RingGeometry(ITEM_R * S * 0.82, ITEM_R * S, 48), ringMat)
        ring.rotation.x = -Math.PI / 2
        ring.position.y = 0.03
        root.add(sprite, ring)
        root.position.set(wx(it.x), 0, wz(it.y))
        this.engine.scene.add(root)
        this.particles.spawnSparks(wx(it.x), 0.6, wz(it.y), new THREE.Color(look.color).getHex(), 10)
        v = { root, sprite, model: null, ring, ringMat, spriteMat, bornAt: now }
        this.items.set(it.id, v)
      }
      // 模型比道具晚載好時，載好的那一刻補上去
      if (!v.model) {
        v.model = this.itemModels.get(it.kind)?.clone(true) ?? null
        if (v.model) v.root.add(v.model)
      }
      const age = now - v.bornAt
      const pop = Math.min(1, age * 4)
      // 名稱放在道具靠鏡頭那側的地面上
      v.sprite.position.set(0, 0.75, 1.35)
      v.sprite.scale.setScalar(2.6 * pop)
      v.ring.scale.setScalar(1)
      v.ringMat.opacity = 0.74 + 0.12 * Math.sin(now * 5 + it.id)
      const left = ITEM_LIFE - (logic.now - it.bornAt)
      const blink = left < 2.5 && Math.floor(now * 8) % 2 === 0
      v.spriteMat.opacity = blink ? 0.35 : 1
      if (v.model) {
        // 模型往鏡頭傾一點、左右搖，俯視也看得出是什麼
        v.model.position.y = 0.3 + Math.sin(now * 3 + it.id) * 0.12
        v.model.rotation.set(-0.45, Math.sin(now * 1.6 + it.id) * 0.6, 0)
        v.model.scale.setScalar(Math.max(0.001, pop))
        v.model.visible = !blink
      }
    }
    void dt
  }

  private addPulse(geo: THREE.BufferGeometry, color: number, x: number, z: number, rotY: number, life: number, from: number, to: number) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.rotation.set(-Math.PI / 2, 0, rotY)
    mesh.position.set(x, 0.06, z)
    mesh.scale.setScalar(from)
    this.engine.scene.add(mesh)
    this.pulses.push({ mesh, mat, age: 0, life, from, to })
  }

  /** 炸彈爆炸：只炸拿著的人，光環範圍就是他身邊 */
  explosion(lx: number, ly: number, now: number) {
    const x = wx(lx)
    const z = wz(ly)
    this.addPulse(new THREE.RingGeometry(1.6, 2, 64), 0xff7a3d, x, z, 0, 0.5, 0.15, 1)
    this.addPulse(new THREE.CircleGeometry(1.5, 48), 0xffd166, x, z, 0, 0.35, 0.2, 1)
    this.particles.spawnSparks(x, 0.8, z, 0xff7a3d, 26)
    this.particles.spawnSparks(x, 1.2, z, 0xffd166, 18)
    this.particles.spawnDust(x, 0, z, 12)
    this.shake(now, 0.35)
  }

  /** 大聲公：一圈圈音波掃過全場 */
  megaphone(lx: number, ly: number, now: number) {
    const x = wx(lx)
    const z = wz(ly)
    const R = this.stageR * 2
    for (const [color, life] of [[0x4cc9f0, 0.6], [0x90e0ef, 0.8], [0x4cc9f0, 1]] as const)
      this.addPulse(new THREE.RingGeometry(R * 0.93, R, 96), color, x, z, 0, life, 0.04, 1)
    this.particles.spawnSparks(x, 1.2, z, 0x4cc9f0, 16)
    this.shake(now, 0.8)
  }

  /** 撿到變大／變小的特效 */
  sizeBurst(lx: number, ly: number, color: number) {
    this.particles.spawnSparks(wx(lx), 1.2, wz(ly), color, 18)
    this.addPulse(new THREE.RingGeometry(0.9, 1.1, 40), color, wx(lx), wz(ly), 0, 0.5, 0.4, 2.2)
  }

  /** 頒獎台：隱藏舞台上的輔助標記，交給 PodiumRig 擺位與運鏡 */
  enterPodium(ranks: three.RankItem[]) {
    this.views.forEach((v) => {
      v.ring.visible = v.aura.visible = false
      v.fall = null
      v.scale = 1
      v.ch.root.visible = true
      v.ch.root.rotation.set(0, 0, 0)
      v.ch.root.scale.setScalar(1)
      v.label?.scale.copy(v.labelBase)
    })
    this.freeRing.visible = false
    for (const v of this.items.values()) v.root.visible = false
    this.views.forEach((v) => v.bomb && (v.bomb.visible = false))
    this.podium.placeCharacters(ranks, this.chars, this.particles)
    const o = this.podium.group.position
    this.engine.sun.intensity = 1.3
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  updatePodium(dt: number, elapsed: number) {
    this.podium.updateCamera(this.engine.camera, dt, elapsed, this.particles)
    this.chars.forEach((ch) => ch.update(dt))
    this.particles.update(dt)
  }

  render() {
    this.engine.render()
  }

  dispose() {
    this.disposed = true
    this.itemTextures.forEach((t) => t.dispose())
    this.particles.dispose()
    this.assets.dispose()
    this.engine.dispose()
  }
}
