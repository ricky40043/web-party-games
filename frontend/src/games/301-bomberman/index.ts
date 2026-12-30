import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type GameContext,
  type MiniGame,
  type PlayerInput,
  type RosterPlayer,
} from '@/sdk'
import {
  BOT_PROFILES,
  BombermanLogic,
  CELL_CRUSH,
  CELL_HARD,
  CELL_SOFT,
  DEFAULT_BOMB_FUSE,
  type BomberPlayer,
  type BombermanEvent,
  type PowerUpType,
} from './logic'

const CELL_UNIT = 1.4
/** 左右玩家側卡：棋盤最前排角落的名牌要留在兩側卡片之間 */
export const SIDE_CARD_X = 24
export const SIDE_CARD_W = 250

interface FloatingText {
  wx: number
  wy: number
  wz: number
  text: string
  color: string
  life: number
  maxLife: number
}

interface BombVisual {
  group: THREE.Group
  mats: THREE.MeshStandardMaterial[]
  spark: THREE.Mesh
}

interface CrushVisual {
  obj: THREE.Object3D
  dropElapsed: number
  landed: boolean
  wx: number
  wz: number
}

const ITEM_META: Record<PowerUpType, { icon: string; bg: string; hex: number; label: string }> = {
  bomb: { icon: '💣', bg: '#2563eb', hex: 0x3b82f6, label: '炸彈+1' },
  flame: { icon: '🔥', bg: '#ea580c', hex: 0xf97316, label: '火力+1' },
  speed: { icon: '⚡', bg: '#ca8a04', hex: 0xfacc15, label: '速度+1' },
  kick: { icon: '🥾', bg: '#9333ea', hex: 0xa855f7, label: '踢炸彈' },
  shield: { icon: '🛡️', bg: '#0891b2', hex: 0x22d3ee, label: '護盾' },
}

const BOT_CHARACTERS = ['bear', 'cat', 'fox'] as const

class BombermanGame implements MiniGame {
  private logic!: BombermanLogic
  private engine!: three.PartyThreeEngine
  private assets?: three.AssetManager
  private particles!: three.ParticleSystem
  private c!: Canvas2D

  // 角色與動態物件容器
  private chars = new Map<string, three.PartyCharacter>()
  /** 一格只有 1.4，相鄰的人名牌要自動錯開 */
  private labels = new three.LabelStack(0.82)
  private rings = new Map<string, THREE.Mesh>()
  private shields = new Map<string, THREE.Mesh>()
  private softMeshes = new Map<string, THREE.Group>()
  private crushMeshes = new Map<string, CrushVisual>()
  private warningMeshes = new Map<string, THREE.Mesh>()
  private bombVisuals = new Map<number, BombVisual>()
  private itemMeshes = new Map<number, THREE.Group>()

  private flameGroup = new THREE.Group()
  private dangerGroup = new THREE.Group()

  // 場景主要網格（供 loadAssets() 套用真實 PBR 貼圖）
  private groundMesh!: THREE.Mesh
  private plinthMesh!: THREE.Mesh
  private floorMeshA!: THREE.InstancedMesh
  private floorMeshB!: THREE.InstancedMesh
  private outerWallMesh!: THREE.InstancedMesh
  private outerWallCapMesh!: THREE.InstancedMesh
  private pillarBodyMesh!: THREE.InstancedMesh
  private pillarCapMesh!: THREE.InstancedMesh

  // GLB 模板
  private bombTemplate: THREE.Object3D | null = null
  private boulderTemplate: THREE.Object3D | null = null

  // 共用幾何體（於 destroy() 統一釋放）
  private ownedGeos: THREE.BufferGeometry[] = []
  private ownedMats: THREE.Material[] = []

  private softBoxGeo!: THREE.BoxGeometry
  private softTrimGeoH!: THREE.BoxGeometry
  private softTrimGeoV!: THREE.BoxGeometry
  private softBodyMat!: THREE.MeshStandardMaterial
  private softTrimMat!: THREE.MeshStandardMaterial

  private crushFallbackGeo!: THREE.DodecahedronGeometry
  private crushFallbackMat!: THREE.MeshStandardMaterial
  private crushBaseRingGeo!: THREE.RingGeometry
  private crushBaseRingMat!: THREE.MeshBasicMaterial

  private warnGeo!: THREE.PlaneGeometry
  private dangerGeo!: THREE.PlaneGeometry
  private dangerMatNormal!: THREE.MeshBasicMaterial
  private dangerMatUrgent!: THREE.MeshBasicMaterial

  private flameOuterGeo!: THREE.CylinderGeometry
  private flameInnerGeo!: THREE.CylinderGeometry
  private flameShockGeo!: THREE.RingGeometry
  private flameOuterMat!: THREE.MeshBasicMaterial
  private flameInnerMat!: THREE.MeshBasicMaterial
  private flameShockMat!: THREE.MeshBasicMaterial

  private itemGemGeo!: THREE.OctahedronGeometry
  private itemBaseGeo!: THREE.TorusGeometry
  private sparkGeo!: THREE.SphereGeometry
  private bombFallbackGeo!: THREE.SphereGeometry
  private ringGeo!: THREE.RingGeometry
  private shieldGeo!: THREE.SphereGeometry

  private now = 0
  private started = false
  private destroyed = false
  private floats: FloatingText[] = []
  private hurryBannerAt = -9
  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownedGeos.push(g)
    return g
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownedMats.push(m)
    return m
  }

  private cellToWorld(gx: number, gy: number): { x: number; z: number } {
    return {
      x: (gx - (this.logic.cols - 1) / 2) * CELL_UNIT,
      z: (gy - (this.logic.rows - 1) / 2) * CELL_UNIT,
    }
  }

  private posToWorld(gxFloat: number, gyFloat: number): { x: number; z: number } {
    return {
      x: (gxFloat - this.logic.cols / 2) * CELL_UNIT,
      z: (gyFloat - this.logic.rows / 2) * CELL_UNIT,
    }
  }

  initialize() {
    const fuseMs = this.ctx.options?.bombFuseMs
    const bombFuse = fuseMs ? fuseMs / 1000 : DEFAULT_BOMB_FUSE
    const softPct = this.ctx.options?.softDensityPct
    const softDensity = softPct ? softPct / 100 : 0.65
    const mapSize = typeof this.ctx.options?.mapSize === 'number' ? this.ctx.options.mapSize : 0

    this.logic = new BombermanLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      { bombFuse, softDensity, mapSize },
    )

    // 明亮晴空城堡競技場世界
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xe0f2fe,
      fogColor: 0xd9eefc,
      fogNear: 78,
      fogFar: 210,
      fov: 38,
    })

    // 具張力與立體感的 3D 俯斜視角：棋盤置中於左右玩家卡片間，上方露出石柱、橡樹林與晴空
    const spanX = this.logic.cols * CELL_UNIT
    const spanZ = this.logic.rows * CELL_UNIT
    const camScale = Math.max(spanX / 21, spanZ / 16.5) * 1.08
    this.engine.camera.position.set(0, 21.8 * camScale, 17.6 * camScale)
    this.engine.camera.lookAt(0, 0.2, -0.35)

    // 調整陽光陰影覆蓋整座城堡競技場與四周石柱
    const sc = this.engine.sun.shadow.camera
    const shadowHalf = Math.max(32, 26 * camScale)
    sc.left = -shadowHalf
    sc.right = shadowHalf
    sc.top = shadowHalf
    sc.bottom = -shadowHalf
    sc.updateProjectionMatrix()
    this.engine.sun.position.set(22 * camScale, 38 * camScale, 18 * camScale)
    this.engine.sun.target.position.set(0, 0, 0)

    this.assets = new three.AssetManager('detailed')
    this.engine.scene.add(this.assets.root)
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)
    this.engine.scene.add(this.dangerGroup)
    this.engine.scene.add(this.flameGroup)

    this.initSharedResources()
    this.buildArena3D()
    this.buildPlayers3D()

    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents = 'none'
    this.sync3D(0)
    this.engine.render()
    this.renderHud()
  }

  private initSharedResources() {
    // 軟磚木箱（主體＋十字木框飾條）
    this.softBoxGeo = this.trackGeo(new THREE.BoxGeometry(CELL_UNIT * 0.88, CELL_UNIT * 0.82, CELL_UNIT * 0.88))
    this.softTrimGeoH = this.trackGeo(new THREE.BoxGeometry(CELL_UNIT * 0.93, CELL_UNIT * 0.14, CELL_UNIT * 0.93))
    this.softTrimGeoV = this.trackGeo(new THREE.BoxGeometry(CELL_UNIT * 0.18, CELL_UNIT * 0.85, CELL_UNIT * 0.93))
    this.softBodyMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xc88a4b, roughness: 0.78, metalness: 0.04 }))
    this.softTrimMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x6b3f1d, roughness: 0.85, metalness: 0.08 }))

    // Hurry Up 落石 fallback 與落點紅框
    this.crushFallbackGeo = this.trackGeo(new THREE.DodecahedronGeometry(CELL_UNIT * 0.52, 1))
    this.crushFallbackMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x57534e, emissive: 0x7f1d1d, emissiveIntensity: 0.25, roughness: 0.72 }),
    )
    this.crushBaseRingGeo = this.trackGeo(new THREE.RingGeometry(CELL_UNIT * 0.36, CELL_UNIT * 0.48, 20))
    this.crushBaseRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.65 }),
    )

    // 警戒與炸彈十字預告
    this.warnGeo = this.trackGeo(new THREE.PlaneGeometry(CELL_UNIT * 0.92, CELL_UNIT * 0.92))
    this.dangerGeo = this.trackGeo(new THREE.PlaneGeometry(CELL_UNIT * 0.88, CELL_UNIT * 0.88))
    this.dangerMatNormal = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false }),
    )
    this.dangerMatUrgent = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.56, side: THREE.DoubleSide, depthWrite: false }),
    )

    // 多層立體十字火浪＋中心衝擊波光環
    this.flameOuterGeo = this.trackGeo(new THREE.CylinderGeometry(CELL_UNIT * 0.36, CELL_UNIT * 0.46, CELL_UNIT * 1.05, 12))
    this.flameInnerGeo = this.trackGeo(new THREE.CylinderGeometry(CELL_UNIT * 0.2, CELL_UNIT * 0.28, CELL_UNIT * 1.18, 10))
    this.flameShockGeo = this.trackGeo(new THREE.RingGeometry(CELL_UNIT * 0.32, CELL_UNIT * 0.62, 24))
    this.flameOuterMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.86, depthWrite: false }),
    )
    this.flameInnerMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.96, depthWrite: false }),
    )
    this.flameShockMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }),
    )

    // 道具與炸彈／角色飾件
    this.itemGemGeo = this.trackGeo(new THREE.OctahedronGeometry(CELL_UNIT * 0.3, 0))
    this.itemBaseGeo = this.trackGeo(new THREE.TorusGeometry(CELL_UNIT * 0.3, 0.055, 8, 20))
    this.sparkGeo = this.trackGeo(new THREE.SphereGeometry(0.14, 8, 8))
    this.bombFallbackGeo = this.trackGeo(new THREE.SphereGeometry(CELL_UNIT * 0.38, 16, 12))
    this.ringGeo = this.trackGeo(new THREE.RingGeometry(0.56, 0.76, 28))
    this.shieldGeo = this.trackGeo(new THREE.SphereGeometry(1.12, 18, 14))
  }

  async loadAssets() {
    if (!this.assets || !this.engine.renderer) return
    const boardW = this.logic.cols * CELL_UNIT
    const boardD = this.logic.rows * CELL_UNIT
    const halfW = boardW / 2
    const halfD = boardD / 2

    // 四周城堡石柱擺設（四角＋左右中段）
    const pillarPlacements: three.ModelPlacement[] = [
      { x: -(halfW + 1.45), y: -0.35, z: -(halfD + 1.45), height: 5.8, rotationY: 0 },
      { x: halfW + 1.45, y: -0.35, z: -(halfD + 1.45), height: 5.8, rotationY: Math.PI / 2 },
      { x: -(halfW + 1.45), y: -0.35, z: halfD + 1.45, height: 4.9, rotationY: -Math.PI / 2 },
      { x: halfW + 1.45, y: -0.35, z: halfD + 1.45, height: 4.9, rotationY: Math.PI },
      { x: -(halfW + 1.65), y: -0.35, z: 0, height: 5.2, rotationY: 0 },
      { x: halfW + 1.65, y: -0.35, z: 0, height: 5.2, rotationY: Math.PI },
    ]

    // 城牆燃燒火把
    const torchPlacements: three.ModelPlacement[] = [
      { x: -(halfW + 0.55), y: 1.45, z: -(halfD + 0.55), height: 2.1, rotationY: Math.PI * 0.25 },
      { x: halfW + 0.55, y: 1.45, z: -(halfD + 0.55), height: 2.1, rotationY: -Math.PI * 0.25 },
      { x: -halfW * 0.45, y: 1.45, z: -(halfD + 0.55), height: 2.0, rotationY: 0 },
      { x: halfW * 0.45, y: 1.45, z: -(halfD + 0.55), height: 2.0, rotationY: 0 },
      { x: -(halfW + 0.55), y: 1.45, z: halfD + 0.55, height: 1.9, rotationY: Math.PI * 0.75 },
      { x: halfW + 0.55, y: 1.45, z: halfD + 0.55, height: 1.9, rotationY: -Math.PI * 0.75 },
    ]

    // 飄揚紅旗（北側城牆外與四角石柱旁）
    const bannerPlacements: three.ModelPlacement[] = [
      { x: -(halfW + 2.4), y: -0.35, z: -(halfD + 0.4), height: 4.8, rotationY: 0.25 },
      { x: halfW + 2.4, y: -0.35, z: -(halfD + 0.4), height: 4.8, rotationY: -0.25 },
      { x: -halfW * 0.65, y: -0.35, z: -(halfD + 1.85), height: 5.1, rotationY: 0 },
      { x: 0, y: -0.35, z: -(halfD + 2.0), height: 5.5, rotationY: 0 },
      { x: halfW * 0.65, y: -0.35, z: -(halfD + 1.85), height: 5.1, rotationY: 0 },
    ]

    // 外圍橡樹林（北側遠景＋左右側草地，絕不擋棋盤視線）
    const treePlacements: three.ModelPlacement[] = [
      { x: -(halfW + 7.5), y: -0.35, z: -(halfD + 8.5), height: 9.8, rotationY: 0.4 },
      { x: -(halfW + 1.0), y: -0.35, z: -(halfD + 11.5), height: 10.6, rotationY: 1.9 },
      { x: -halfW * 0.32, y: -0.35, z: -(halfD + 13.0), height: 11.2, rotationY: 2.7 },
      { x: halfW * 0.32, y: -0.35, z: -(halfD + 12.6), height: 10.4, rotationY: 0.8 },
      { x: halfW + 1.2, y: -0.35, z: -(halfD + 11.2), height: 10.9, rotationY: 2.1 },
      { x: halfW + 7.8, y: -0.35, z: -(halfD + 8.2), height: 9.6, rotationY: 1.3 },
      { x: -(halfW + 9.2), y: -0.35, z: -halfD * 0.2, height: 8.6, rotationY: 2.4 },
      { x: halfW + 9.2, y: -0.35, z: -halfD * 0.2, height: 8.9, rotationY: 0.7 },
      { x: -(halfW + 10.5), y: -0.35, z: halfD * 0.55, height: 8.2, rotationY: 1.5 },
      { x: halfW + 10.5, y: -0.35, z: halfD * 0.55, height: 8.4, rotationY: 2.9 },
    ]

    // 外圍景觀岩石
    const rockPlacements: three.ModelPlacement[] = [
      { x: -(halfW + 4.8), y: -0.4, z: -(halfD + 4.5), height: 2.6, rotationY: 0.5 },
      { x: halfW + 5.0, y: -0.4, z: -(halfD + 4.2), height: 2.8, rotationY: 1.8 },
      { x: -halfW * 0.45, y: -0.4, z: -(halfD + 6.2), height: 2.2, rotationY: 2.3 },
      { x: halfW * 0.5, y: -0.4, z: -(halfD + 6.5), height: 2.5, rotationY: 0.9 },
      { x: -(halfW + 5.6), y: -0.4, z: halfD * 0.25, height: 2.1, rotationY: 1.1 },
      { x: halfW + 5.6, y: -0.4, z: halfD * 0.3, height: 2.3, rotationY: 2.6 },
      { x: -(halfW + 4.4), y: -0.4, z: halfD + 3.2, height: 1.9, rotationY: 0.3 },
      { x: halfW + 4.6, y: -0.4, z: halfD + 3.4, height: 2.0, rotationY: 2.0 },
    ]

    const replaceMat = (mesh: THREE.Mesh, nextMat: THREE.MeshStandardMaterial) => {
      if (this.destroyed) return
      mesh.material = nextMat
    }

    await Promise.allSettled([
      // 1. 360° 真實晴空 HDRI 背景與環境反射
      this.assets
        .applyHdri(this.engine.scene, 'hdri.day.01', { asBackground: true, backgroundBlurriness: 0.04 })
        .then((tex) => {
          if (!this.destroyed && tex) {
            for (const child of this.engine.scene.children) {
              if (child.userData?.isSkyDome) child.visible = false
            }
          }
        }),

      // 2. 廣闊真實 PBR 草原地面
      this.assets
        .loadPbrMaterial('material.grass.01', { repeat: [24, 24], roughness: 0.92, metalness: 0.02, color: 0xeaf7e1 })
        .then((m) => replaceMat(this.groundMesh, m)),

      // 3. 棋盤交錯深淺 PBR 石磚地板（亮暖象牙 vs 柔青石灰，走位格線超清晰！）
      this.assets
        .loadPbrMaterial('material.tiles.01', { repeat: [1, 1], roughness: 0.82, metalness: 0.04, color: 0xfdf8ee })
        .then((m) => replaceMat(this.floorMeshA, m)),
      this.assets
        .loadPbrMaterial('material.tiles.01', { repeat: [1, 1], roughness: 0.86, metalness: 0.04, color: 0xbdd0c0 })
        .then((m) => replaceMat(this.floorMeshB, m)),

      // 4. 外圍城牆與場內硬牆柱（真實 PBR 石磚＋金屬頂蓋）
      this.assets
        .loadPbrMaterial('material.bricks.01', { repeat: [1.5, 1.2], roughness: 0.84, metalness: 0.05, color: 0xebe4da })
        .then((m) => {
          replaceMat(this.outerWallMesh, m)
          replaceMat(this.pillarBodyMesh, m)
        }),
      this.assets
        .loadPbrMaterial('material.bricks.01', { repeat: [10, 1], roughness: 0.88, metalness: 0.05, color: 0xd1c7b8 })
        .then((m) => replaceMat(this.plinthMesh, m)),
      this.assets
        .loadPbrMaterial('material.tiles.01', { repeat: [1, 1], roughness: 0.42, metalness: 0.35, color: 0xaebccd })
        .then((m) => {
          replaceMat(this.outerWallCapMesh, m)
          replaceMat(this.pillarCapMesh, m)
        }),

      // 5. 可破壞軟磚木箱（真實 PBR 原木主體＋深色木板外框）
      this.assets
        .loadPbrMaterial('material.wood.01', { repeat: [1, 1], roughness: 0.76, metalness: 0.04, color: 0xf4cfa0 })
        .then((m) => {
          if (this.destroyed) return
          this.softBodyMat = m
          for (const grp of this.softMeshes.values()) {
            const box = grp.children[0]
            if (box instanceof THREE.Mesh) box.material = m
          }
        }),
      this.assets
        .loadPbrMaterial('material.planks.01', { repeat: [1, 1], roughness: 0.84, metalness: 0.06, color: 0x9c6638 })
        .then((m) => {
          if (this.destroyed) return
          this.softTrimMat = m
          for (const grp of this.softMeshes.values()) {
            for (let i = 1; i < grp.children.length; i++) {
              const part = grp.children[i]
              if (part instanceof THREE.Mesh) part.material = m
            }
          }
        }),

      // 6. 炸彈與落石 GLB 模板
      this.assets.loadGltf('prop.bomb.01').then((gltf) => {
        if (!this.destroyed) this.bombTemplate = gltf.scene
      }),
      this.assets.loadGltf('nature.rock.boulder.01').then((gltf) => {
        if (!this.destroyed) this.boulderTemplate = gltf.scene
      }),

      // 7. 四周真實 GLB 城堡與自然景觀
      this.assets.placeModel('scenery.dungeon.pillar.01', pillarPlacements),
      this.assets.placeModel('scenery.dungeon.torch.01', torchPlacements),
      this.assets.placeModel('scenery.dungeon.banner.01', bannerPlacements),
      this.assets.placeModel('nature.tree.oak.01', treePlacements),
      this.assets.placeModel('nature.rock.boulder.01', rockPlacements),
    ])

    // 暖機渲染：在 3、2、1 倒數前先編譯所有 Shader，確保開局 60 FPS 零停格
    if (!this.destroyed) this.engine.render()
  }

  private buildArena3D() {
    const cols = this.logic.cols
    const rows = this.logic.rows
    const boardW = cols * CELL_UNIT
    const boardD = rows * CELL_UNIT

    // 1. 廣闊外圍草原地面（載入後會套用 material.grass.01）
    const groundGeo = this.trackGeo(new THREE.PlaneGeometry(180, 180))
    const groundMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x5ca353, roughness: 0.94, metalness: 0.02 }))
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat)
    this.groundMesh.rotation.x = -Math.PI / 2
    this.groundMesh.position.y = -0.35
    this.groundMesh.receiveShadow = true
    this.engine.scene.add(this.groundMesh)

    // 2. 城堡競技場石造台座
    const plinthGeo = this.trackGeo(new THREE.BoxGeometry(boardW + 1.8, 0.72, boardD + 1.8))
    const plinthMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x8b7e74, roughness: 0.88, metalness: 0.08 }))
    this.plinthMesh = new THREE.Mesh(plinthGeo, plinthMat)
    this.plinthMesh.position.y = -0.36
    this.plinthMesh.receiveShadow = true
    this.engine.scene.add(this.plinthMesh)

    // 3. 計算格數以建立高效率 InstancedMesh（地板深淺格紋＋外圈石磚城牆＋場內石墩硬牆）
    const floorPosA: { x: number; z: number }[] = []
    const floorPosB: { x: number; z: number }[] = []
    const outerPos: { x: number; z: number }[] = []
    const pillarPos: { x: number; z: number }[] = []

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const w = this.cellToWorld(x, y)
        const isBorder = x === 0 || x === cols - 1 || y === 0 || y === rows - 1
        const cell = this.logic.grid[y]![x]!

        if ((x + y) % 2 === 0) floorPosA.push(w)
        else floorPosB.push(w)

        if (cell === CELL_HARD) {
          if (isBorder) outerPos.push(w)
          else pillarPos.push(w)
        } else if (cell === CELL_SOFT) {
          const crate = this.createSoftCrate(w.x, w.z)
          this.engine.scene.add(crate)
          this.softMeshes.set(`${x},${y}`, crate)
        }
      }
    }

    const dummy = new THREE.Object3D()

    // 交錯深淺格紋地板
    const tileGeo = this.trackGeo(new THREE.BoxGeometry(CELL_UNIT * 0.99, 0.08, CELL_UNIT * 0.99))
    const tileMatA = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xede6d6, roughness: 0.84 }))
    const tileMatB = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xb7cab8, roughness: 0.88 }))

    this.floorMeshA = new THREE.InstancedMesh(tileGeo, tileMatA, Math.max(1, floorPosA.length))
    this.floorMeshA.receiveShadow = true
    floorPosA.forEach((p, idx) => {
      dummy.position.set(p.x, -0.02, p.z)
      dummy.scale.set(1, 1, 1)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      this.floorMeshA.setMatrixAt(idx, dummy.matrix)
    })
    this.floorMeshA.instanceMatrix.needsUpdate = true
    this.engine.scene.add(this.floorMeshA)

    this.floorMeshB = new THREE.InstancedMesh(tileGeo, tileMatB, Math.max(1, floorPosB.length))
    this.floorMeshB.receiveShadow = true
    floorPosB.forEach((p, idx) => {
      dummy.position.set(p.x, -0.02, p.z)
      dummy.scale.set(1, 1, 1)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      this.floorMeshB.setMatrixAt(idx, dummy.matrix)
    })
    this.floorMeshB.instanceMatrix.needsUpdate = true
    this.engine.scene.add(this.floorMeshB)

    // 外圈立體石磚城牆＋頂部金屬飾邊
    const outerGeo = this.trackGeo(new THREE.BoxGeometry(CELL_UNIT * 0.99, CELL_UNIT * 1.12, CELL_UNIT * 0.99))
    const outerCapGeo = this.trackGeo(new THREE.BoxGeometry(CELL_UNIT * 1.04, CELL_UNIT * 0.16, CELL_UNIT * 1.04))
    const brickFallbackMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.82, metalness: 0.08 }))
    const metalFallbackMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.38, metalness: 0.65 }))

    this.outerWallMesh = new THREE.InstancedMesh(outerGeo, brickFallbackMat, Math.max(1, outerPos.length))
    this.outerWallMesh.castShadow = true
    this.outerWallMesh.receiveShadow = true
    this.outerWallCapMesh = new THREE.InstancedMesh(outerCapGeo, metalFallbackMat, Math.max(1, outerPos.length))
    this.outerWallCapMesh.castShadow = true
    this.outerWallCapMesh.receiveShadow = true

    outerPos.forEach((p, idx) => {
      dummy.position.set(p.x, CELL_UNIT * 0.56, p.z)
      dummy.updateMatrix()
      this.outerWallMesh.setMatrixAt(idx, dummy.matrix)

      dummy.position.set(p.x, CELL_UNIT * 1.16, p.z)
      dummy.updateMatrix()
      this.outerWallCapMesh.setMatrixAt(idx, dummy.matrix)
    })
    this.outerWallMesh.instanceMatrix.needsUpdate = true
    this.outerWallCapMesh.instanceMatrix.needsUpdate = true
    this.engine.scene.add(this.outerWallMesh, this.outerWallCapMesh)

    // 場內不可破壞石墩硬牆＋金屬頂蓋
    const pillarGeo = this.trackGeo(new THREE.BoxGeometry(CELL_UNIT * 0.94, CELL_UNIT * 0.94, CELL_UNIT * 0.94))
    const pillarCapGeo = this.trackGeo(new THREE.BoxGeometry(CELL_UNIT * 0.84, CELL_UNIT * 0.18, CELL_UNIT * 0.84))

    this.pillarBodyMesh = new THREE.InstancedMesh(pillarGeo, brickFallbackMat, Math.max(1, pillarPos.length))
    this.pillarBodyMesh.castShadow = true
    this.pillarBodyMesh.receiveShadow = true
    this.pillarCapMesh = new THREE.InstancedMesh(pillarCapGeo, metalFallbackMat, Math.max(1, pillarPos.length))
    this.pillarCapMesh.castShadow = true
    this.pillarCapMesh.receiveShadow = true

    pillarPos.forEach((p, idx) => {
      dummy.position.set(p.x, CELL_UNIT * 0.47, p.z)
      dummy.updateMatrix()
      this.pillarBodyMesh.setMatrixAt(idx, dummy.matrix)

      dummy.position.set(p.x, CELL_UNIT * 0.99, p.z)
      dummy.updateMatrix()
      this.pillarCapMesh.setMatrixAt(idx, dummy.matrix)
    })
    this.pillarBodyMesh.instanceMatrix.needsUpdate = true
    this.pillarCapMesh.instanceMatrix.needsUpdate = true
    this.engine.scene.add(this.pillarBodyMesh, this.pillarCapMesh)
  }

  private createSoftCrate(wx: number, wz: number): THREE.Group {
    const group = new THREE.Group()
    group.position.set(wx, 0, wz)

    const body = new THREE.Mesh(this.softBoxGeo, this.softBodyMat)
    body.position.y = CELL_UNIT * 0.41
    body.castShadow = true
    body.receiveShadow = true

    // 上下深色木框與直向補強木條，讓木箱立體輪廓超鮮明
    const topBand = new THREE.Mesh(this.softTrimGeoH, this.softTrimMat)
    topBand.position.y = CELL_UNIT * 0.77
    topBand.castShadow = true
    topBand.receiveShadow = true

    const botBand = new THREE.Mesh(this.softTrimGeoH, this.softTrimMat)
    botBand.position.y = CELL_UNIT * 0.08
    botBand.receiveShadow = true

    const crossBar = new THREE.Mesh(this.softTrimGeoV, this.softTrimMat)
    crossBar.position.y = CELL_UNIT * 0.42
    crossBar.castShadow = true

    group.add(body, topBand, botBand, crossBar)
    return group
  }

  /** 每位真人玩家都使用大廳本尊 3D PartyCharacter，放大至 1.28 清楚呈現造型與奔跑！ */
  private buildPlayers3D() {
    this.logic.players.forEach((bp, i) => {
      const human = this.ctx.player(bp.id)
      const botProf = BOT_PROFILES.find((b) => b.id === bp.id)
      const roster: RosterPlayer = human ?? {
        id: bp.id,
        name: botProf?.name ?? '電腦',
        avatar: '',
        color: 'blue',
        hex: botProf?.hex ?? '#38bdf8',
        character: BOT_CHARACTERS[i % BOT_CHARACTERS.length]!,
        emoji: botProf?.emoji ?? '🤖',
      }

      const ch = new three.PartyCharacter(roster, i)
      ch.root.scale.setScalar(1.28)
      this.engine.scene.add(ch.root)
      this.chars.set(bp.id, ch)

      // 腳下高辨識度玩家色光環
      const ringMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: roster.hex, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
      )
      const ring = new THREE.Mesh(this.ringGeo, ringMat)
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.04
      this.engine.scene.add(ring)
      this.rings.set(bp.id, ring)

      // 3D 護盾光球
      const shieldMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
      )
      const shield = new THREE.Mesh(this.shieldGeo, shieldMat)
      shield.visible = false
      this.engine.scene.add(shield)
      this.shields.set(bp.id, shield)
    })
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(130)
    for (const p of this.ctx.players) this.dirty.add(p.id)
    this.syncPhones(true)
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.logic.over) return
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
    } else if (input.inputType === 'press' && d.id === 'a') {
      const ev = this.logic.placeBomb(input.playerId)
      if (ev) this.handleEvents([ev])
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    if (this.started && !this.logic.over) {
      const events = this.logic.step(safeDt, now)
      if (events.length > 0) this.handleEvents(events)
      this.syncPhones(false)
    }
    this.updateFloats(safeDt)
    this.sync3D(safeDt)
    this.particles.update(safeDt)
    this.engine.render()
    this.renderHud()
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    this.ctx.audio.resumeBgm()
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.setStick(playerId, 0, 0)
  }

  getResult() {
    if (!this.logic.over) return null
    return {
      scores: this.logic.scores(),
      details: this.logic.details(),
    }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()

    for (const ch of this.chars.values()) ch.root.removeFromParent()
    this.chars.clear()

    for (const bv of this.bombVisuals.values()) {
      bv.group.removeFromParent()
      for (const m of bv.mats) m.dispose()
    }
    this.bombVisuals.clear()

    for (const m of this.warningMeshes.values()) {
      m.removeFromParent()
      ;(m.material as THREE.Material).dispose()
    }
    this.warningMeshes.clear()

    for (const g of this.itemMeshes.values()) {
      g.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
          obj.material.dispose()
        }
      })
      g.removeFromParent()
    }
    this.itemMeshes.clear()

    this.particles.dispose()
    this.assets?.dispose()

    for (const g of this.ownedGeos) g.dispose()
    this.ownedGeos = []
    for (const m of this.ownedMats) m.dispose()
    this.ownedMats = []

    this.engine?.dispose()
  }

  private profileOf(id: string): { name: string; hex: string; emoji: string; isBot: boolean } {
    const human: RosterPlayer | undefined = this.ctx.player(id)
    if (human) return { name: human.name, hex: human.hex, emoji: human.emoji, isBot: false }
    const bot = BOT_PROFILES.find((b) => b.id === id)
    if (bot) return { name: bot.name, hex: bot.hex, emoji: bot.emoji, isBot: true }
    return { name: '?', hex: '#94a3b8', emoji: '🙂', isBot: false }
  }

  private handleEvents(events: BombermanEvent[]) {
    for (const e of events) {
      if (e.type === 'bombPlace') {
        this.ctx.audio.beep(260, 0.08, 'triangle', 0.22)
      } else if (e.type === 'bombKick') {
        this.ctx.audio.whoosh()
      } else if (e.type === 'explode') {
        this.ctx.audio.hit()
        this.ctx.audio.beep(e.chain ? 130 : 92, 0.2, 'sawtooth', 0.28)
        const centerW = this.cellToWorld(e.gx, e.gy)
        this.particles.spawnSparks(centerW.x, 0.75, centerW.z, 0xfef08a, 12)
        this.particles.spawnDust(centerW.x, 0.25, centerW.z, 4)
        for (const c of e.cells) {
          const w = this.cellToWorld(c.gx, c.gy)
          this.particles.spawnSparks(w.x, 0.6, w.z, e.chain ? 0xfef08a : 0xf97316, 6)
        }
      } else if (e.type === 'pickup') {
        this.ctx.audio.score()
        const meta = ITEM_META[e.item]
        const w = this.cellToWorld(e.gx, e.gy)
        this.particles.spawnSparks(w.x, 0.9, w.z, meta.hex, 10)
        this.floats.push({ wx: w.x, wy: 2.1, wz: w.z, text: `${meta.icon} ${meta.label}`, color: '#fef08a', life: 0.95, maxLife: 0.95 })
        this.dirty.add(e.playerId)
      } else if (e.type === 'shieldBreak') {
        this.ctx.audio.beep(520, 0.14, 'sine', 0.25)
        const w = this.cellToWorld(e.gx, e.gy)
        this.particles.spawnSparks(w.x, 1.1, w.z, 0x38bdf8, 14)
        this.floats.push({ wx: w.x, wy: 2.3, wz: w.z, text: '🛡️ 護盾抵擋!', color: '#38bdf8', life: 1.0, maxLife: 1.0 })
        this.dirty.add(e.playerId)
      } else if (e.type === 'eliminate') {
        this.ctx.audio.fail()
        const w = this.cellToWorld(e.gx, e.gy)
        const prof = this.profileOf(e.playerId)
        this.particles.spawnSparks(w.x, 1.1, w.z, new THREE.Color(prof.hex).getHex(), 20)
        this.floats.push({ wx: w.x, wy: 2.4, wz: w.z, text: `${prof.name} 淘汰!`, color: '#fca5a5', life: 1.25, maxLife: 1.25 })
        this.dirty.add(e.playerId)
        if (e.killerId) this.dirty.add(e.killerId)
      } else if (e.type === 'hurryUp') {
        this.hurryBannerAt = this.now
        this.ctx.audio.beep(660, 0.12, 'sawtooth', 0.26)
        this.ctx.audio.beep(440, 0.22, 'sawtooth', 0.26)
      } else if (e.type === 'crushDrop') {
        this.ctx.audio.beep(110, 0.08, 'square', 0.14)
      }
    }
  }

  private syncPhones(force: boolean) {
    for (const p of this.ctx.players) {
      const bp = this.logic.player(p.id)
      if (!bp) continue
      const last = this.lastSent.get(p.id) ?? -9
      if (!force && !this.dirty.has(p.id) && this.now - last < 0.8) continue
      this.dirty.delete(p.id)
      this.lastSent.set(p.id, this.now)

      if (!bp.alive) {
        this.ctx.sendToPlayers({ prompt: `💀 已淘汰（擊殺 ${bp.kills}｜拆磚 ${bp.bricksBroken}）觀戰中`, locked: true }, [p.id])
      } else {
        const extras = [bp.canKick ? '🥾踢彈' : '', bp.shield ? '🛡️護盾' : ''].filter(Boolean).join(' ')
        this.ctx.sendToPlayers(
          {
            prompt: `💣${bp.maxBombs} 🔥${bp.flameRange} ⚡+${bp.speedLevel}${extras ? ' ' + extras : ''}｜擊殺 ${bp.kills}`,
            locked: false,
          },
          [p.id],
        )
      }
    }
  }

  private updateFloats(dt: number) {
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]!
      f.wy += dt * 1.4
      f.life -= dt
      if (f.life <= 0) this.floats.splice(i, 1)
    }
  }

  private createBombVisual(): BombVisual {
    const group = new THREE.Group()
    const mats: THREE.MeshStandardMaterial[] = []

    if (this.bombTemplate) {
      const fitted = three.fitStaticProp(this.bombTemplate.clone(true), CELL_UNIT * 0.94)
      fitted.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true
          obj.receiveShadow = true
          if (Array.isArray(obj.material)) {
            obj.material = obj.material.map((m) => {
              const cm = m.clone()
              if (cm instanceof THREE.MeshStandardMaterial) mats.push(cm)
              return cm
            })
          } else if (obj.material) {
            const cm = obj.material.clone()
            if (cm instanceof THREE.MeshStandardMaterial) mats.push(cm)
            obj.material = cm
          }
        }
      })
      group.add(fitted)
    } else {
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.45 })
      mats.push(bodyMat)
      const body = new THREE.Mesh(this.bombFallbackGeo, bodyMat)
      body.position.y = CELL_UNIT * 0.38
      body.castShadow = true
      group.add(body)
    }

    const sparkMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf97316,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    })
    mats.push(sparkMat)
    const spark = new THREE.Mesh(this.sparkGeo, sparkMat)
    spark.position.set(0.14, CELL_UNIT * 0.92, 0.04)
    group.add(spark)

    return { group, mats, spark }
  }

  private createCrushVisual(wx: number, wz: number): CrushVisual {
    const holder = new THREE.Group()
    holder.position.set(wx, 12.5, wz)

    if (this.boulderTemplate) {
      const rock = three.fitStaticProp(this.boulderTemplate.clone(true), CELL_UNIT * 1.18)
      rock.rotation.y = (wx * 1.7 + wz * 2.3) % (Math.PI * 2)
      rock.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true
          obj.receiveShadow = true
        }
      })
      holder.add(rock)
    } else {
      const fallback = new THREE.Mesh(this.crushFallbackGeo, this.crushFallbackMat)
      fallback.position.y = CELL_UNIT * 0.54
      fallback.castShadow = true
      fallback.receiveShadow = true
      holder.add(fallback)
    }

    const baseRing = new THREE.Mesh(this.crushBaseRingGeo, this.crushBaseRingMat)
    baseRing.rotation.x = -Math.PI / 2
    baseRing.position.y = 0.04
    holder.add(baseRing)

    this.engine.scene.add(holder)
    return { obj: holder, dropElapsed: 0, landed: false, wx, wz }
  }

  private sync3D(dt: number) {
    // 1. 軟磚破壞偵測：炸毀時噴發木屑＋火花 3D 粒子
    for (const [key, grp] of this.softMeshes) {
      const [xs, ys] = key.split(',')
      if (this.logic.grid[Number(ys)]?.[Number(xs)] !== CELL_SOFT) {
        const wx = grp.position.x
        const wz = grp.position.z
        this.particles.spawnSparks(wx, 0.65, wz, 0xb45309, 8)
        this.particles.spawnSparks(wx, 0.55, wz, 0xf59e0b, 5)
        this.particles.spawnDust(wx, 0.3, wz, 3)
        grp.removeFromParent()
        this.softMeshes.delete(key)
      }
    }

    // 2. Hurry Up 落石（從高空砸落＋砸地衝擊煙塵）
    for (let y = 0; y < this.logic.rows; y++) {
      for (let x = 0; x < this.logic.cols; x++) {
        if (this.logic.grid[y]![x] === CELL_CRUSH) {
          const key = `${x},${y}`
          if (!this.crushMeshes.has(key)) {
            const w = this.cellToWorld(x, y)
            this.crushMeshes.set(key, this.createCrushVisual(w.x, w.z))
          }
        }
      }
    }
    for (const cv of this.crushMeshes.values()) {
      if (cv.landed) continue
      cv.dropElapsed += dt
      const t = Math.min(1, cv.dropElapsed / 0.22)
      const eased = t * t
      cv.obj.position.y = (1 - eased) * 12.5
      if (t >= 1) {
        cv.landed = true
        cv.obj.position.y = 0
        this.particles.spawnDust(cv.wx, 0.2, cv.wz, 5)
        this.particles.spawnSparks(cv.wx, 0.35, cv.wz, 0xf97316, 6)
      }
    }

    // 3. 落石地面閃爍紅框警戒
    const warnKeys = new Set(this.logic.crushWarnings.map((w) => `${w.gx},${w.gy}`))
    for (const [k, m] of this.warningMeshes) {
      if (!warnKeys.has(k)) {
        m.removeFromParent()
        ;(m.material as THREE.Material).dispose()
        this.warningMeshes.delete(k)
      }
    }
    for (const w of this.logic.crushWarnings) {
      const key = `${w.gx},${w.gy}`
      let m = this.warningMeshes.get(key)
      if (!m) {
        m = new THREE.Mesh(
          this.warnGeo,
          new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false }),
        )
        m.rotation.x = -Math.PI / 2
        const pos = this.cellToWorld(w.gx, w.gy)
        m.position.set(pos.x, 0.055, pos.z)
        this.engine.scene.add(m)
        this.warningMeshes.set(key, m)
      }
      ;(m.material as THREE.MeshBasicMaterial).opacity = Math.floor(this.now * 16) % 2 === 0 ? 0.78 : 0.26
    }

    // 4. 3D 炸彈＋最後 0.8 秒紅光加速脈動＋地面發光紅色十字危險預告
    while (this.dangerGroup.children.length > 0) {
      this.dangerGroup.remove(this.dangerGroup.children[0]!)
    }

    const bombIds = new Set(this.logic.bombs.map((b) => b.id))
    for (const [id, bv] of this.bombVisuals) {
      if (!bombIds.has(id)) {
        bv.group.removeFromParent()
        for (const m of bv.mats) m.dispose()
        this.bombVisuals.delete(id)
      }
    }

    const dangerMap = new Map<string, { gx: number; gy: number; urgent: boolean }>()
    const markDanger = (gx: number, gy: number, urgent: boolean) => {
      const k = `${gx},${gy}`
      const prev = dangerMap.get(k)
      if (!prev || (urgent && !prev.urgent)) dangerMap.set(k, { gx, gy, urgent })
    }

    const dirs = [
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 0, dy: -1 },
    ]

    for (const b of this.logic.bombs) {
      let bv = this.bombVisuals.get(b.id)
      if (!bv) {
        bv = this.createBombVisual()
        this.engine.scene.add(bv.group)
        this.bombVisuals.set(b.id, bv)
      }

      const w = this.posToWorld(b.x, b.y)
      bv.group.position.set(w.x, 0.02, w.z)

      const urgent = b.fuse <= 0.8
      const urgency = 1 - Math.max(0, b.fuse / b.maxFuse)
      const pulseFreq = urgent ? 18 : 6 + urgency * 8
      const pulseAmp = urgent ? 0.18 : 0.07 + urgency * 0.06
      const pulse = 1 + Math.sin(this.now * pulseFreq * Math.PI) * pulseAmp
      bv.group.scale.set(pulse, 1 + (pulse - 1) * 1.15, pulse)

      // 倒數最後 0.8 秒紅光加速脈動
      const redFlash = urgent ? 0.45 + 0.55 * Math.sin(this.now * 26) : 0
      for (let i = 0; i < bv.mats.length - 1; i++) {
        const m = bv.mats[i]!
        if (urgent) {
          m.emissive.setHex(0xff2200)
          m.emissiveIntensity = 0.25 + redFlash * 1.15
        } else {
          m.emissive.setHex(0x000000)
          m.emissiveIntensity = 0
        }
      }
      const sparkScale = 0.8 + 0.45 * Math.sin(this.now * 28 + b.id)
      bv.spark.scale.setScalar(sparkScale)

      // 計算十字危險預告格
      markDanger(b.gx, b.gy, urgent)
      for (const d of dirs) {
        for (let step = 1; step <= b.range; step++) {
          const tx = b.gx + d.dx * step
          const ty = b.gy + d.dy * step
          if (!this.logic.inBounds(tx, ty)) break
          const cell = this.logic.grid[ty]![tx]!
          if (cell === CELL_HARD || cell === CELL_CRUSH) break
          markDanger(tx, ty, urgent)
          if (cell === CELL_SOFT) break
        }
      }
    }

    const urgentAlpha = 0.34 + 0.32 * (0.5 + 0.5 * Math.sin(this.now * 22))
    this.dangerMatUrgent.opacity = urgentAlpha
    for (const d of dangerMap.values()) {
      const w = this.cellToWorld(d.gx, d.gy)
      const tile = new THREE.Mesh(this.dangerGeo, d.urgent ? this.dangerMatUrgent : this.dangerMatNormal)
      tile.rotation.x = -Math.PI / 2
      tile.position.set(w.x, 0.045, w.z)
      this.dangerGroup.add(tile)
    }

    // 5. 立體多層十字火浪＋中心衝擊波光環
    while (this.flameGroup.children.length > 0) {
      this.flameGroup.remove(this.flameGroup.children[0]!)
    }
    for (const f of this.logic.flames) {
      const w = this.cellToWorld(f.gx, f.gy)
      const ratio = Math.max(0.08, f.remaining / f.maxDuration)
      const wobble = 0.92 + 0.14 * Math.sin(this.now * 42 + f.gx * 3 + f.gy * 5)

      const outer = new THREE.Mesh(this.flameOuterGeo, this.flameOuterMat)
      outer.position.set(w.x, CELL_UNIT * 0.52 * ratio, w.z)
      outer.scale.set((0.75 + ratio * 0.5) * wobble, 0.5 + ratio * 0.85, (0.75 + ratio * 0.5) * wobble)

      const inner = new THREE.Mesh(this.flameInnerGeo, this.flameInnerMat)
      inner.position.set(w.x, CELL_UNIT * 0.56 * ratio, w.z)
      inner.scale.set(0.55 + ratio * 0.35, 0.65 + ratio * 0.75, 0.55 + ratio * 0.35)

      this.flameGroup.add(outer, inner)

      if (f.kind === 'center') {
        const ring = new THREE.Mesh(this.flameShockGeo, this.flameShockMat)
        ring.rotation.x = -Math.PI / 2
        ring.position.set(w.x, 0.08, w.z)
        const expand = 0.7 + (1 - ratio) * 1.9
        ring.scale.setScalar(expand)
        this.flameGroup.add(ring)
      }
    }

    // 6. 3D 發光旋轉彩色結晶道具底座
    const itemIds = new Set(this.logic.powerUps.map((u) => u.id))
    for (const [id, g] of this.itemMeshes) {
      if (!itemIds.has(id)) {
        g.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) obj.material.dispose()
        })
        g.removeFromParent()
        this.itemMeshes.delete(id)
      }
    }
    for (const u of this.logic.powerUps) {
      let g = this.itemMeshes.get(u.id)
      if (!g) {
        g = new THREE.Group()
        const meta = ITEM_META[u.type]
        const gem = new THREE.Mesh(
          this.itemGemGeo,
          new THREE.MeshStandardMaterial({
            color: meta.hex,
            emissive: meta.hex,
            emissiveIntensity: 0.65,
            roughness: 0.18,
            metalness: 0.25,
          }),
        )
        gem.position.y = CELL_UNIT * 0.44
        gem.castShadow = true

        const base = new THREE.Mesh(
          this.itemBaseGeo,
          new THREE.MeshBasicMaterial({ color: meta.hex, transparent: true, opacity: 0.85 }),
        )
        base.rotation.x = Math.PI / 2
        base.position.y = 0.08

        g.add(gem, base)
        this.engine.scene.add(g)
        this.itemMeshes.set(u.id, g)
      }
      const w = this.cellToWorld(u.gx, u.gy)
      g.position.set(w.x, Math.sin(this.now * 5 + u.id) * 0.14, w.z)
      g.children[0]!.rotation.y = this.now * 2.8 + u.id
    }

    // 7. 玩家本尊 PartyCharacter 3D 角色同步
    for (const bp of this.logic.players) {
      const ch = this.chars.get(bp.id)
      const ring = this.rings.get(bp.id)
      const shield = this.shields.get(bp.id)
      if (!ch || !ring || !shield) continue

      const isInvuln = this.now < bp.invulnUntil
      const blinkHide = isInvuln && Math.floor(this.now * 18) % 2 === 0
      ch.root.visible = bp.alive
      ch.setBodyHidden(blinkHide)
      ring.visible = bp.alive
      shield.visible = bp.alive && bp.shield

      if (!bp.alive) continue
      const w = this.posToWorld(bp.x, bp.y)
      ch.root.position.set(w.x, 0.02, w.z)
      ring.position.set(w.x, 0.04, w.z)
      shield.position.set(w.x, 1.05, w.z)
      if (bp.shield) {
        shield.scale.setScalar(1 + 0.06 * Math.sin(this.now * 7))
      }

      const moving = Math.hypot(bp.stickX, bp.stickY) > 0.18 || (bp.isBot && Math.hypot(bp.botDirX, bp.botDirY) > 0.1)
      ch.setFacing(Math.atan2(bp.faceX, bp.faceY))
      ch.setAnimation(moving ? 'run' : 'idle', 1.2)
      ch.update(dt)
    }
    this.engine.camera.updateMatrixWorld()
    this.labels.update(this.engine.camera, this.chars, dt || 1)
  }

  private project2D(wx: number, wy: number, wz: number): { x: number; y: number } | null {
    const v = new THREE.Vector3(wx, wy, wz)
    v.project(this.engine.camera)
    if (v.z < -1 || v.z > 1) return null
    return {
      x: (v.x * 0.5 + 0.5) * draw.W,
      y: (-v.y * 0.5 + 0.5) * draw.H,
    }
  }

  private renderHud() {
    const { g } = this.c
    g.clearRect(0, 0, draw.W, draw.H)

    if (this.logic.hurryUpActive) {
      const hurryPulse = 0.5 + 0.5 * Math.sin(this.now * 8)
      g.strokeStyle = `rgba(239, 68, 68, ${0.4 + hurryPulse * 0.5})`
      g.lineWidth = 14
      g.strokeRect(7, 7, draw.W - 14, draw.H - 14)
    }

    // 3D 道具上方清楚的 2D 圓形徽章圖示
    for (const u of this.logic.powerUps) {
      const w = this.cellToWorld(u.gx, u.gy)
      const pt = this.project2D(w.x, 1.42, w.z)
      if (!pt) continue
      const meta = ITEM_META[u.type]
      g.save()
      g.beginPath()
      g.arc(pt.x, pt.y, 20, 0, Math.PI * 2)
      g.fillStyle = meta.bg
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = '#ffffff'
      g.stroke()
      g.restore()
      draw.text(g, meta.icon, pt.x, pt.y + 1, 22)
    }

    // 浮動文字（頭頂名牌已由 PartyCharacter 3D sprite 負責，不重複疊畫 2D 名牌）
    for (const f of this.floats) {
      const pt = this.project2D(f.wx, f.wy, f.wz)
      if (!pt) continue
      g.save()
      g.globalAlpha = Math.min(1, (f.life / f.maxLife) * 1.6)
      draw.text(g, f.text, pt.x, pt.y, 25, f.color, 'center', 900)
      g.restore()
    }

    // 頂部時間條、標題與道具圖例
    const left = Math.max(0, this.logic.duration - this.now)
    draw.timerBar(g, left, this.logic.duration)

    const aliveCount = this.logic.players.filter((p) => p.alive).length
    draw.roundRect(g, 24, 24, 340, 72, 18, 'rgba(15,23,42,0.82)', '#94a3b8', 2)
    draw.text(g, `💣 3D 炸彈超人｜存活 ${aliveCount}/${this.logic.players.length}`, 194, 48, 22, '#ffffff', 'center', 900)
    draw.text(g, `城堡競技場・${this.logic.mapLabel}`, 194, 76, 15, '#93c5fd', 'center', 700)

    const right = draw.safeRight(24, 96)
    draw.roundRect(g, right - 320, 24, 320, 72, 18, 'rgba(15,23,42,0.82)', '#94a3b8', 2)
    draw.text(g, '💣彈 🔥火 ⚡速 🥾踢 🛡️盾', right - 160, 60, 21, '#f8fafc', 'center', 800)

    // 左右各 4 張玩家狀態卡片
    const leftPlayers = this.logic.players.slice(0, 4)
    const rightPlayers = this.logic.players.slice(4, 8)
    this.renderPlayerCards(g, leftPlayers, SIDE_CARD_X)
    this.renderPlayerCards(g, rightPlayers, draw.safeRight(122, 1024) - SIDE_CARD_W)

    if (this.now - this.hurryBannerAt >= 0 && this.now - this.hurryBannerAt < 2.6) {
      draw.roundRect(g, draw.W / 2 - 280, 128, 560, 76, 22, 'rgba(185,28,28,0.92)', '#fef08a', 4)
      draw.text(g, '⚠️ HURRY UP！落石縮圈開始！', draw.W / 2, 166, 32, '#fef08a', 'center', 900)
    }

    if (this.logic.over) {
      const survivors = this.logic.players.filter((p) => p.alive)
      const headline =
        survivors.length === 1
          ? `🏆 ${this.profileOf(survivors[0]!.id).name} 獲勝！`
          : survivors.length > 1
            ? '⏱️ 時間到！依生存與擊殺計分'
            : '💥 全員同歸於盡！'
      draw.roundRect(g, draw.W / 2 - 340, draw.H / 2 - 70, 680, 140, 28, 'rgba(15,23,42,0.94)', '#fde047', 4)
      if (survivors.length === 1) {
        const line = (name: string) => `🏆 ${name} 獲勝！`
        const measure = draw.canvasMeasure(g, 900)
        const fitted = draw.fitLabel((name, size) => measure(line(name), size), this.profileOf(survivors[0]!.id).name, 640, 42, 20)
        draw.text(g, line(fitted.text), draw.W / 2, draw.H / 2, fitted.size, '#fde047', 'center', 900)
      } else {
        draw.text(g, headline, draw.W / 2, draw.H / 2, 42, '#fde047', 'center', 900)
      }
    }
  }

  private renderPlayerCards(g: CanvasRenderingContext2D, list: BomberPlayer[], x: number) {
    const cardW = SIDE_CARD_W
    const cardH = 212
    const gap = 18
    const startY = 122

    list.forEach((bp, i) => {
      const y = startY + i * (cardH + gap)
      const prof = this.profileOf(bp.id)
      const bg = bp.alive ? 'rgba(15,23,42,0.82)' : 'rgba(15,23,42,0.45)'
      const border = bp.alive ? prof.hex : '#475569'
      draw.roundRect(g, x, y, cardW, cardH, 18, bg, border, bp.alive ? 3 : 2)

      g.save()
      if (!bp.alive) g.globalAlpha = 0.5

      g.beginPath()
      g.arc(x + 42, y + 44, 24, 0, Math.PI * 2)
      g.fillStyle = prof.hex
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = '#ffffff'
      g.stroke()
      draw.text(g, prof.emoji, x + 42, y + 46, 26)

      draw.text(g, prof.name, x + 80, y + 36, 22, '#ffffff', 'left', 800, cardW - 94)
      draw.text(g, bp.alive ? '● 存活中' : '✖ 已淘汰', x + 80, y + 64, 16, bp.alive ? '#4ade80' : '#f87171', 'left', 700)

      draw.roundRect(g, x + 16, y + 92, cardW - 32, 46, 12, 'rgba(30,41,59,0.9)')
      draw.text(g, `💣 ${bp.maxBombs}   🔥 ${bp.flameRange}   ⚡ +${bp.speedLevel}`, x + cardW / 2, y + 115, 22, '#f8fafc', 'center', 800)

      const badges = [bp.canKick ? '🥾 踢炸彈' : '', bp.shield ? '🛡️ 護盾' : ''].filter(Boolean).join('  ')
      draw.text(g, badges || '無特殊道具', x + 20, y + 164, 17, badges ? '#38bdf8' : '#64748b', 'left', 700)
      draw.text(g, `💀 ${bp.kills} 殺｜🧱 ${bp.bricksBroken}`, x + cardW - 18, y + 190, 17, '#fde047', 'right', 800)
      g.restore()
    })
  }
}

export default defineGame({
  gameId: '301-bomberman',
  thumbnail: '💣',
  instructions: [
    '左手搖桿控制你的 3D 角色在城堡競技場中移動，右手大按鈕放炸彈！',
    '十字火焰可炸毀木箱並連鎖引爆其他炸彈，搶撿炸彈+1、火力+1、速度+1、踢炸彈與護盾道具。',
    '最後 25 秒啟動 Hurry Up 螺旋落石縮圈，活到最後或拿下最高生存擊殺分即可獲勝！',
  ],
  controller: {
    type: 'joystick',
    actionButton: '💣\n放炸彈',
  },
  scoring: {
    lowerIsBetter: false,
    unit: '生存分',
  },
  create: (ctx) => new BombermanGame(ctx),
})
