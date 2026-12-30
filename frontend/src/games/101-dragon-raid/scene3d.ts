import { DragonBreath } from '@/sdk/three/dragon-breath'
import * as THREE from 'three'
import { THROW_RELEASE } from '@/animations/loadout'
import { HeldWeapon, WeaponFx, isNinja } from '@/sdk/three/weapons'
import { three, type GameContext } from '@/sdk'
import { createSurfaceTexture } from '@/sdk/three/procedural-textures'
import { StaticPropLibrary } from '@/sdk/three/static-props'
import { RiggedDragon, DRAGON_ASSET_ID } from './rigged-dragon'
import { configureDragonCamera, isForegroundPillar } from './camera'
import { WEAK_POINTS, FIRE_ZONES, FIRE_WARN, RANGE, type DragonLogic } from './logic'

const OBSIDIAN = 0x1e2436
const SCALE_DARK = 0x2a1f3d
const SCALE_MID = 0x4c1d3d
const BELLY_GOLD = 0xd99b43
const HORN_GOLD = 0xf5d07a
const EMBER = 0xff5a1f

function mat(color: number, roughness = 0.48, metalness = 0.25, emissive = 0, emissiveIntensity = 0, flat = false) {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: flat })
  if (emissive) {
    m.emissive.set(emissive)
    m.emissiveIntensity = emissiveIntensity
  }
  return m
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m)
  o.position.set(x, y, z)
  o.castShadow = true
  o.receiveShadow = true
  return o
}

function ell(m: THREE.Material, x: number, y: number, z: number, a: number, b: number, d: number) {
  const o = mesh(new THREE.SphereGeometry(1, 20, 14), m, x, y, z)
  o.scale.set(a, b, d)
  return o
}

function joint(a: THREE.Vector3, b: THREE.Vector3, r1: number, r2: number, m: THREE.Material) {
  const o = mesh(new THREE.CylinderGeometry(r2, r1, a.distanceTo(b), 12), m)
  o.position.copy(a).add(b).multiplyScalar(0.5)
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
  return o
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

function ring(r: number, c: number, x: number, z: number) {
  const m = new THREE.MeshStandardMaterial({
    color: c,
    roughness: 0.35,
    metalness: 0.3,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(c),
    emissiveIntensity: 0.55,
  })
  const o = new THREE.Mesh(new THREE.RingGeometry(r - 0.12, r, 64), m)
  o.position.set(x, 0.055, z)
  o.rotation.x = -Math.PI / 2
  return o
}

export class DragonScene {
  readonly engine: three.PartyThreeEngine
  readonly artStyle: three.ArtStyle
  private readonly props = new StaticPropLibrary()
  private readonly assets: three.AssetManager
  private readonly groupCamera: three.GroupCameraController
  private disposed = false
  private dragon = new THREE.Group()
  private boss?: RiggedDragon
  private breath?: DragonBreath
  private head = new THREE.Group()
  private jaw = new THREE.Group()
  private wings: THREE.Group[] = []
  private tail = new THREE.Group()
  private coreOrb: THREE.Mesh
  private heroes = new Map<string, three.PartyCharacter>()
  // Ranged shots: ninja characters throw kunai, everyone else fires a rifle burst (visual only).
  private weapons = new Map<string, HeldWeapon>()
  private shotAt = new Map<string, number>()
  private weaponFx!: WeaponFx
  private slashAt = new Map<string, number>()
  private throws: { at: number; ch: three.PartyCharacter; to: THREE.Vector3 }[] = []
  private lastNow = 0
  private markers = WEAK_POINTS.map((q) => ({ q, m: ring(RANGE, 0x88aeb4, q.x, q.z) }))
  private danger: THREE.Mesh[] = []
  private flames: THREE.Mesh[] = []
  private arrows: { group: THREE.Group; from: THREE.Vector3; to: THREE.Vector3; age: number; duration: number }[] = []
  private cameraSnapped = false

  constructor(ctx: GameContext) {
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '101-dragon-raid')
    this.assets = new three.AssetManager(this.artStyle)
    this.groupCamera = new three.GroupCameraController({
      preset: 'boss-raid',
      minDistance: 15.5,
      maxDistance: 29.0,
      bounds: { minX: -5, maxX: 5, minZ: -4, maxZ: 6 },
    })
    this.engine = new three.PartyThreeEngine(ctx.stage, { skyTop: 0x23192e, skyBottom: 0x874635, fogColor: 0x4a3039, fogNear: 41, fogFar: 105 })
    this.engine.canvas.dataset.testid = 'dragon-raid-3d'
    this.engine.canvas.dataset.artStyle = this.artStyle
    const s = this.engine.scene
    s.add(this.assets.root)
    configureDragonCamera(this.engine.camera)

    // 灰燼神殿競技場（石磚紋理 + 熔岩護城光環 + 12 根符文火柱）
    const stoneTex = createSurfaceTexture('stone', 6)
    const lavaTex = createSurfaceTexture('lava', 5)
    const arenaMat = new THREE.MeshStandardMaterial({ color: 0x3b4252, map: stoneTex ?? undefined, roughness: 0.78, metalness: 0.15 })
    const lavaMat = new THREE.MeshStandardMaterial({
      color: 0x7c2d12,
      map: lavaTex ?? undefined,
      emissive: 0xea580c,
      emissiveIntensity: 0.24,
      roughness: 0.65,
    })

    const lavaMesh = mesh(new THREE.CylinderGeometry(36, 38, 0.8, 40), lavaMat, 0, -0.72, 0)
    const baseRimMesh = mesh(new THREE.CylinderGeometry(15.6, 16.4, 0.9, 24), mat(0x232938, 0.75, 0.2), 0, -0.5, 0)
    const arenaMesh = mesh(new THREE.BoxGeometry(21.4, 0.34, 21.4), arenaMat, 0, -0.17, 0)
    s.add(lavaMesh, baseRimMesh, arenaMesh)
    s.add(ring(10.5, 0xf59e0b, 0, 0), ring(2.4, 0xff5a1f, 0, 0))

    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      void Promise.all([
        this.assets.loadPbrMaterial('material.volcanic_tiles.01', { repeat: [4, 4], roughness: 0.85, metalness: 0.08, color: new THREE.Color(1.75, 1.5, 1.3) }).then((m) => {
          if (!this.disposed) arenaMesh.material = m
        }),
        this.assets.loadPbrMaterial('material.lava.01', { repeat: [5, 5], emissiveIntensity: 0.55, roughness: 0.6, color: 0xa8503a }).then((m) => {
          if (!this.disposed) lavaMesh.material = m
        }),
        this.assets.loadPbrMaterial('material.ruins_wall.01', { repeat: [9, 2], roughness: 0.9, color: 0xb09a94 }).then((m) => {
          if (!this.disposed) baseRimMesh.material = m
        }),
        this.assets.placeModel('nature.rock.volcanic_face.01', [
          { x: -24, y: -2.2, z: -20, height: 15.7, rotationY: 0.65 },
          { x: 0, y: -2.2, z: -27, height: 18.7, rotationY: 0.05 },
          { x: 24, y: -2.2, z: -20, height: 15.7, rotationY: -0.65 },
          { x: -27, y: -2.2, z: -2, height: 13.7, rotationY: 1.45 },
          { x: 27, y: -2.2, z: -2, height: 13.7, rotationY: -1.45 },
        ]),
        this.assets.applyHdri(s, 'hdri.dusk.01', { asBackground: false }),
      ]).then(() => {
        if (!this.disposed) this.engine.canvas.dataset.detailedScene = 'loaded'
      }).catch(() => {
        if (!this.disposed) this.engine.canvas.dataset.detailedScene = 'partial'
      })
    } else {
      this.engine.canvas.dataset.detailedScene = 'classic'
    }

    const pillarMat = mat(0x2e3444, 0.68, 0.22)
    const capMat = mat(HORN_GOLD, 0.32, 0.65)
    const crystalMat = mat(0xff8f36, 0.2, 0.3, 0xff4d1a, 1.1)
    const pillarFallback = new THREE.Group()
    s.add(pillarFallback, this.props.root)
    const placements: { x: number; z: number; height: number; rotation: number }[] = []
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      const x = 13.2 * Math.cos(a)
      const z = 13.2 * Math.sin(a)
      // Remove the near-side arch of decorative pillars from the closer camera's sightline.
      if (isForegroundPillar(z)) continue
      const h = 3.4 + (i % 3) * 0.6
      pillarFallback.add(
        mesh(new THREE.CylinderGeometry(0.48, 0.78, h, 8), pillarMat, x, h / 2, z),
        mesh(new THREE.CylinderGeometry(0.86, 0.64, 0.28, 8), capMat, x, h + 0.14, z),
      )
      s.add(mesh(new THREE.OctahedronGeometry(0.46, 0), crystalMat, x, h + 0.8, z))
      placements.push({ x, z, height: h + 0.28, rotation: -a })
    }

    this.engine.canvas.dataset.dungeonProps = 'loading'
    void this.props.place('dungeon.pillar_decorated', placements).then(() => {
      if (this.disposed) return
      pillarFallback.visible = false
      this.engine.canvas.dataset.dungeonProps = 'glb'
    }).catch(() => {
      if (!this.disposed) this.engine.canvas.dataset.dungeonProps = 'fallback'
    })
    this.engine.canvas.dataset.dungeonRubble = 'loading'
    void this.props.place('dungeon.rubble_large', [{ x: -12.5, z: -6.5, height: 0.8 }, { x: 12.5, z: -6.5, height: 0.8, rotation: Math.PI }]).then(() => {
      if (!this.disposed) this.engine.canvas.dataset.dungeonRubble = 'glb'
    }).catch(() => {
      if (!this.disposed) this.engine.canvas.dataset.dungeonRubble = 'unavailable'
    })

    // Authored temple modules outside the playable square; leave the front open for player visibility.
    this.engine.canvas.dataset.templeArt = 'loading'
    const walls = [-10, -5, 5, 10].map((x, i) => ({ x, z: -15.2, height: i % 2 ? 4.8 : 4.3, y: -0.2 }))
    const side = [-1, 1].flatMap(d => [-10, -5].map(z => ({ x: d * 15, z, height: 3.6, y: -0.2, rotation: -d * Math.PI / 2 })))
    const terrace = [-1, 1].flatMap(d => [-12, -8, -4, 0, 4, 8, 12].map(x => ({ x, z: d * 12.4, height: 0.636174, y: -0.67, rotation: ((x + 12) / 4 % 4) * Math.PI / 2 })))
    void Promise.all([
      this.props.place('dungeon.wall_arched', [{ x: 0, z: -15.2, height: 5, y: -0.2 }]),
      this.props.place('dungeon.wall_cracked', walls),
      this.props.place('dungeon.wall_broken', side),
      this.props.place('dungeon.floor_tile_large_rocks', terrace),
      this.props.place('dungeon.stairs', [{ x: 0, z: -18.1, height: 3.5, y: -0.2 }]),
      this.props.place('dungeon.torch_lit', [-7.5, -2.5, 2.5, 7.5].map(x => ({ x, z: -14.5, height: 1.6, y: 2.2 }))),
      this.props.place('dungeon.rubble_half', [-1, 1].flatMap(d => [-9, -5, 5].map(z => ({ x: d * 12.9, z, height: 0.75, rotation: d * z })))),
    ]).then(() => { if (!this.disposed) this.engine.canvas.dataset.templeArt = 'glb' })
      .catch(() => { if (!this.disposed) this.engine.canvas.dataset.templeArt = 'partial' })

    const warmRim = new THREE.DirectionalLight(0xff9e5e, 1.8)
    warmRim.position.set(-12, 11, -12)
    const fireGlow = new THREE.PointLight(0xff5a1f, 2.8, 22)
    fireGlow.position.set(0, 3.2, 2.2)
    s.add(warmRim, fireGlow)

    // ── 重製：威風暗黑烈焰巨龍魔王 ──
    const bodyMat = mat(OBSIDIAN, 0.36, 0.38)
    const armorMat = mat(SCALE_MID, 0.34, 0.42)
    const darkScaleMat = mat(SCALE_DARK, 0.42, 0.3)
    const bellyMat = mat(BELLY_GOLD, 0.42, 0.48)
    const hornMat = mat(HORN_GOLD, 0.25, 0.65)
    const clawMat = mat(0xfef3c7, 0.22, 0.5)
    const eyeMat = mat(0xffd23f, 0.15, 0.1, 0xff3b00, 1.4)
    const emberCoreMat = mat(0xff9f1c, 0.2, 0.2, EMBER, 1.2)
    const wingMembraneMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0x450a0a,
      emissiveIntensity: 0.45,
      roughness: 0.52,
      metalness: 0.18,
      side: THREE.DoubleSide,
    })

    // 流線厚實胸腔、腰腹與發光熔岩龍心
    this.dragon.add(
      ell(bodyMat, 0, 1.85, 0.15, 1.55, 1.38, 2.35),
      ell(armorMat, 0, 2.05, 0.75, 1.48, 1.15, 1.45),
      ell(darkScaleMat, 0, 1.6, -1.25, 1.18, 1.05, 1.35),
    )
    // 胸腹金色鱗片層疊甲
    for (let i = 0; i < 5; i++) {
      this.dragon.add(ell(bellyMat, 0, 1.1 + i * 0.12, 1.65 - i * 0.68, 1.05 - i * 0.08, 0.32, 0.56))
    }
    this.coreOrb = mesh(new THREE.OctahedronGeometry(0.55, 1), emberCoreMat, 0, 1.8, 1.75)
    this.dragon.add(this.coreOrb)

    // 強壯四肢 + 肩甲 + 銳利金爪
    for (const d of [-1, 1]) {
      // 肩甲鱗刺
      const pauldron = ell(armorMat, d * 1.35, 2.25, 0.9, 0.72, 0.58, 0.85)
      pauldron.rotation.z = -d * 0.35
      this.dragon.add(pauldron)
      this.dragon.add(joint(v(d * 1.45, 2.45, 0.85), v(d * 2.05, 3.05, 0.55), 0.18, 0.02, hornMat))

      for (const z of [-1.55, 1.1]) {
        const knee = v(d * 1.95, 0.92, z + 0.38)
        const foot = v(d * 2.0, 0.26, z + 0.98)
        this.dragon.add(
          joint(v(d * 0.95, 1.65, z), knee, 0.52, 0.36, bodyMat),
          joint(knee, foot, 0.35, 0.25, darkScaleMat),
          ell(bodyMat, foot.x, 0.24, foot.z + 0.1, 0.56, 0.28, 0.72),
        )
        for (let k = -1; k <= 1; k++) {
          this.dragon.add(joint(v(foot.x + k * 0.26, 0.2, foot.z + 0.58), v(foot.x + k * 0.32, 0.06, foot.z + 1.05), 0.11, 0.015, clawMat))
        }
      }

      // 宏偉雙節骨翼 + 熔岩紅蝠翅膜 + 翼頂爪刺
      const w = new THREE.Group()
      w.position.set(d * 1.05, 2.45, -0.35)
      const pts = [
        v(0, 0, 0),
        v(d * 2.2, 2.25, -0.4),
        v(d * 5.2, 2.15, 0.55),
        v(d * 4.5, 0.45, 1.65),
        v(d * 3.1, 0.65, 2.15),
        v(d * 1.65, -0.1, 1.45),
      ]
      const wingGeo = new THREE.BufferGeometry()
      wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5].flatMap((idx) => pts[idx].toArray()), 3))
      wingGeo.computeVertexNormals()
      w.add(mesh(wingGeo, wingMembraneMat))
      w.add(joint(pts[0], pts[1], 0.2, 0.14, armorMat), joint(pts[1], pts[2], 0.14, 0.07, armorMat))
      for (const tip of pts.slice(3)) w.add(joint(pts[1], tip, 0.09, 0.035, bodyMat))
      // 翼肘金刺
      w.add(joint(pts[1], v(d * 2.45, 2.95, -0.1), 0.14, 0.02, hornMat))
      this.wings.push(w)
      this.dragon.add(w)
    }

    // 修長威嚴龍頸（兩節微彎）
    this.dragon.add(
      joint(v(0, 1.95, 1.15), v(0, 2.85, 2.15), 0.85, 0.66, bodyMat),
      joint(v(0, 2.85, 2.15), v(0, 3.45, 3.05), 0.66, 0.52, armorMat),
    )

    // 威嚴稜角龍頭 + 雙曲金角 + 赤紅發光龍眼 + 尖牙巨口
    this.head.position.set(0, 3.45, 3.05)
    const cranium = mesh(new THREE.BoxGeometry(1.42, 1.05, 1.55), bodyMat, 0, 0.06, 0.38)
    const snout = mesh(new THREE.BoxGeometry(1.06, 0.62, 1.38), armorMat, 0, -0.06, 1.45)
    const noseRidge = mesh(new THREE.ConeGeometry(0.28, 0.65, 6), hornMat, 0, 0.38, 1.92)
    noseRidge.rotation.x = 0.5
    this.head.add(cranium, snout, noseRidge)

    // 下顎與口內烈焰光
    this.jaw.position.set(0, -0.34, 0.58)
    this.jaw.add(
      mesh(new THREE.BoxGeometry(0.92, 0.3, 1.32), darkScaleMat, 0, -0.08, 0.72),
      ell(emberCoreMat, 0, 0.06, 0.72, 0.38, 0.12, 0.55),
    )
    this.head.add(this.jaw)

    for (const d of [-1, 1]) {
      // 雙段彎曲螺旋金角 + 側頰角
      const midHorn = v(d * 0.92, 0.85, -0.38)
      this.head.add(
        joint(v(d * 0.52, 0.42, 0.08), midHorn, 0.24, 0.15, hornMat),
        joint(midHorn, v(d * 1.38, 1.55, -1.12), 0.15, 0.025, hornMat),
        joint(v(d * 0.65, -0.05, 0.1), v(d * 1.15, -0.15, -0.45), 0.14, 0.02, hornMat),
      )
      // 兇悍眉骨 + 發光赤紅龍眼
      const brow = mesh(new THREE.BoxGeometry(0.45, 0.16, 0.55), armorMat, d * 0.55, 0.32, 0.82)
      brow.rotation.z = -d * 0.28
      this.head.add(brow, ell(eyeMat, d * 0.58, 0.14, 0.86, 0.18, 0.13, 0.25))
      // 上顎尖銳獠牙
      for (let i = 0; i < 4; i++) {
        this.head.add(joint(v(d * 0.44, -0.34, 1.0 + i * 0.32), v(d * 0.44, -0.62, 1.02 + i * 0.32), 0.075, 0.01, clawMat))
      }
    }
    this.dragon.add(this.head)

    // 霸氣多節龍尾 + 尾端烈焰戰斧刃
    this.tail.position.set(0, 1.25, -2.05)
    const tPts = [v(0, 0, 0), v(0.25, -0.25, -1.15), v(-0.22, -0.45, -2.35), v(0.08, -0.55, -3.55), v(0, -0.35, -4.5)]
    for (let i = 0; i < tPts.length - 1; i++) {
      this.tail.add(joint(tPts[i], tPts[i + 1], 0.68 - i * 0.13, 0.52 - i * 0.12, i % 2 ? armorMat : bodyMat))
    }
    const tailBlade = mesh(new THREE.OctahedronGeometry(0.65, 0), emberCoreMat, 0, -0.32, -4.75)
    tailBlade.scale.set(0.25, 0.8, 1.45)
    this.tail.add(tailBlade)
    this.dragon.add(this.tail)

    // 整排金色背棘
    for (let i = 0; i < 9; i++) {
      const z = 2.1 - i * 0.58
      const y = i < 2 ? 3.25 - i * 0.15 : 2.95 - (i - 2) * 0.14
      this.dragon.add(joint(v(0, y, z), v(0, y + 0.68, z - 0.36), 0.2, 0.02, hornMat))
    }

    s.add(this.dragon)
    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.dragonModel = 'loading'
      void RiggedDragon.load(this.assets, 'temple').then(boss => {
        if (this.disposed) { boss.dispose(); return }
        this.boss = boss
        this.breath = new DragonBreath()
        // The weak-point rings sit 3.6–5.3 units out; this size puts the head, wings and tail inside them.
        boss.root.scale.multiplyScalar(1.45)
        const rim = new THREE.PointLight(0xffd9a8, 130, 13)
        rim.position.set(3, 7, 4.5)
        s.add(boss.root, this.breath, rim)
        this.dragon.visible = false
        this.engine.canvas.dataset.dragonModel = 'glb'
        this.engine.canvas.dataset.bossRig = 'wyrm'
        this.engine.canvas.dataset.dragonAsset = DRAGON_ASSET_ID
        this.engine.canvas.dataset.dragonClips = String(boss.clipCount)
      }).catch(() => { if (!this.disposed) this.engine.canvas.dataset.dragonModel = 'fallback' })
    } else {
      this.engine.canvas.dataset.dragonModel = 'classic'
    }
    for (const { m } of this.markers) s.add(m)
    for (const q of FIRE_ZONES) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(q.w, q.d),
        new THREE.MeshBasicMaterial({ color: 0xff401a, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }),
      )
      m.rotation.x = -Math.PI / 2
      m.position.set(q.x, 0.09, q.z)
      m.visible = false
      s.add(m)
      this.danger.push(m)
    }
    for (let i = 0; i < 40; i++) {
      const m = mesh(new THREE.IcosahedronGeometry(0.28, 0), mat(i % 3 ? 0xff6622 : 0xffd23f, 0.2, 0.1, 0xff4500, 1.2))
      m.visible = false
      s.add(m)
      this.flames.push(m)
    }
    ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(0.76)
      s.add(ch.root)
      this.heroes.set(p.id, ch)
      this.weaponFx ??= new WeaponFx(s)
      this.weapons.set(p.id, new HeldWeapon(s, ch, undefined, isNinja(p.character) ? ['katana'] : []))
      if (isNinja(p.character)) this.weaponFx.trail(this.weapons.get(p.id)!)
    })
  }

  /** Close-range or missed swing: a ninja slashes, everyone else sprays the rifle at the dragon. Visual only. */
  strike(heroId: string, target?: { x: number; y: number; z: number }) {
    const ch = this.heroes.get(heroId), w = this.weapons.get(heroId)
    if (this.disposed || !ch || !w) return
    if (w.kind !== 'rifle') {
      this.shotAt.delete(heroId); this.slashAt.set(heroId, this.lastNow)
      this.engine.canvas.dataset.weaponSlashes = String(Number(this.engine.canvas.dataset.weaponSlashes ?? 0) + 1)
      if (ch.currentAction === 'sword') ch.restartAction()
      return
    }
    this.shotAt.set(heroId, this.lastNow)
    const h = this.facing.get(heroId) ?? { x: 0, z: -1 }, at = ch.root.position
    const to = target ? new THREE.Vector3(target.x, this.gunHeight(ch, target.x, target.y, target.z), target.z) : new THREE.Vector3(at.x + h.x * 8, 1.15, at.z + h.z * 8)
    this.aimAt.set(heroId, to)
    this.weaponFx.burst(o => w.tip(o), to, 6, 0.05)
  }
  /** Aims lower at close range: nobody bends a rifle straight up at a dragon two steps away. */
  private gunHeight(ch: three.PartyCharacter, x: number, y: number, z: number) { return Math.min(y, 1.15 + 0.32 * Math.hypot(x - ch.root.position.x, z - ch.root.position.z)) }
  /** What each rifle is firing at, so the barrel and the shots line up. */
  private aimAt = new Map<string, THREE.Vector3>()
  private facing = new Map<string, { x: number; z: number }>()

  /** 圈內遠距或攻擊翅膀時，從英雄位置射出金色發光箭矢飛向巨龍弱點 */
  spawnArrow(fromX: number, fromZ: number, toX: number, toY: number, toZ: number, glow: boolean, heroId?: string) {
    if (this.disposed) return
    const ch = heroId ? this.heroes.get(heroId) : undefined
    const w = heroId ? this.weapons.get(heroId) : undefined
    if (ch && w) {
      this.shotAt.set(heroId!, this.lastNow)
      const shots = Number(this.engine.canvas.dataset.weaponShots ?? 0) + 1
      this.engine.canvas.dataset.weaponShots = String(shots)
      this.engine.canvas.dataset.weaponLast = isNinja(ch.player.character) ? 'kunai' : 'rifle'
      const to = new THREE.Vector3(toX, w.kind === 'rifle' ? this.gunHeight(ch, toX, toY, toZ) : toY, toZ)
      this.slashAt.delete(heroId!)
      if (w.kind !== 'rifle') { this.throws.push({ at: this.lastNow + THROW_RELEASE, ch, to }); if (ch.currentAction === 'throw') ch.restartAction() }
      else { this.weaponFx.burst(o => w.tip(o), to, 6, 0.05, glow ? 0.25 : 0.15); this.aimAt.set(heroId!, to) }
      return
    }
    const group = new THREE.Group()
    const shaftMat = mat(glow ? 0xffe066 : 0x7ef9ff, 0.2, 0.4, glow ? 0xffa600 : 0x38bdf8, 1.4)
    const tipMat = mat(0xffffff, 0.15, 0.6, glow ? 0xffd23f : 0x7ef9ff, 1.8)
    const shaft = mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.35, 6), shaftMat, 0, 0, 0)
    shaft.rotation.x = Math.PI / 2
    const tip = mesh(new THREE.ConeGeometry(0.14, 0.36, 6), tipMat, 0, 0, 0.78)
    tip.rotation.x = Math.PI / 2
    const fletch = mesh(new THREE.BoxGeometry(0.32, 0.04, 0.28), tipMat, 0, 0, -0.58)
    group.add(shaft, tip, fletch)
    const from = new THREE.Vector3(fromX, 1.25, fromZ)
    const to = new THREE.Vector3(toX, toY, toZ)
    group.position.copy(from)
    group.lookAt(to)
    this.engine.scene.add(group)
    this.arrows.push({ group, from, to, age: 0, duration: 0.28 })
  }

  update(dt: number, now: number, logic: DragonLogic, over: boolean, hitFlash: number) {
    this.lastNow = now
    const f = over ? null : logic.warningAt(now)
    const b = over ? null : logic.breathingAt(now)
    const lit = logic.glowAt(now)
    const fall = logic.defeatedAt === null ? 0 : Math.min(1, (now - logic.defeatedAt) / 1.2)
    this.dragon.position.set(now - hitFlash < 0.16 ? Math.sin(now * 85) * 0.15 : 0, Math.sin(now * 2.2) * 0.1 - fall * 0.95, 0)
    this.dragon.rotation.z = fall * 1.15
    this.head.rotation.x = f ? -0.22 : b ? -0.1 : Math.sin(now * 2.2) * 0.06
    this.head.rotation.y = Math.sin(now * 1.4) * 0.08
    this.jaw.rotation.x = b ? 0.52 : f ? 0.26 : 0.06 + Math.sin(now * 2.5) * 0.04
    this.wings.forEach((w, i) => {
      w.rotation.z = (i === 0 ? -1 : 1) * (f ? 0.34 : Math.sin(now * 2.8) * 0.16)
    })
    this.tail.rotation.y = Math.sin(now * 2.0) * 0.16
    this.coreOrb.rotation.y = now * 2.4
    this.coreOrb.scale.setScalar(0.92 + Math.sin(now * 6) * 0.12)

    if (this.boss) {
      const mode = fall > 0 || logic.defeatedAt !== null ? 'death' : b ? 'breath' : f ? 'warning' : now - hitFlash < 0.35 ? 'hit' : 'idle'
      const windup = f ? Math.min(1, (now - f.warnAt) / FIRE_WARN) : 1
      const direction = (f ?? b)?.dir ?? 1
      this.boss.update(dt, mode, windup, (direction - 1) * windup * 1.15)
      if (this.breath) {
        this.breath.visible = !!b
        if (b) this.breath.emit(this.boss.mouth, now, FIRE_ZONES[b.dir].x, FIRE_ZONES[b.dir].z)
      }
      this.engine.canvas.dataset.dragonAnimation = mode
    }

    for (const { q, m } of this.markers) {
      const active = q.part === lit && !over
      m.material.color.set(active ? 0xffd64b : 0x779398)
      m.material.emissive.set(active ? 0xffd64b : 0x42666b)
      m.material.emissiveIntensity = active ? 0.95 + 0.35 * Math.sin(now * 7) : 0.25
    }
    this.danger.forEach((m, i) => {
      m.visible = (f ?? b)?.dir === i
      ;(m.material as THREE.MeshBasicMaterial).opacity = b ? 0.72 : 0.34 + 0.18 * Math.sin(now * 12)
    })
    this.flames.forEach((m, i) => {
      m.visible = !!b
      if (b) {
        const q = FIRE_ZONES[b.dir]
        const k = (i / 40 + now * 2.1) % 1
        m.position.set(q.x + Math.sin(i * 2.4) * q.w * 0.43, 0.3 + k * 1.5, q.z + Math.cos(i * 3.9) * q.d * 0.44)
        m.scale.setScalar(0.55 + k * 1.35)
      }
    })
    const camTargets: three.CameraTarget[] = [
      { id: 'boss', x: 0, y: 0.5, z: 0, height: 5.5, radius: 3.6, weight: 2.2, active: true },
    ]
    for (const [id, ch] of this.heroes) {
      const h = logic.heroes.get(id)!
      ch.root.position.set(h.x, 0, h.z)
      ch.setFacing(Math.atan2(h.fx, h.fz))
      // Shield raised (defend button) shows a guard; the logic's shield window is unchanged.
      this.facing.set(id, { x: h.fx, z: h.fz })
      const weapon = this.weapons.get(id)!
      const rifle = weapon.kind === 'rifle', moving = Math.hypot(h.dx, h.dz) > 0.12
      const shooting = !fall && now - (this.shotAt.get(id) ?? -9) < (rifle ? 0.6 : 0.5)
      const slashing = !fall && now - (this.slashAt.get(id) ?? -9) < (moving ? 0.5 : 0.75)
      const down = logic.isStunned(id, now)
      const aim = rifle && shooting ? this.aimAt.get(id) ?? null : null
      if (aim) { // standing: face the target; running: only by what the trunk cannot turn, so the legs keep their direction
        const run = Math.atan2(h.fx, h.fz), side = Math.atan2(aim.x - h.x, aim.z - h.z) - run
        const off = Math.atan2(Math.sin(side), Math.cos(side)), trunk = moving ? 1.1 : 0
        ch.setFacing(run + Math.sign(off) * Math.max(0, Math.abs(off) - trunk))
      }
      if (!rifle) weapon.draw(slashing ? 'katana' : 'kunai')
      ch.setAnimation(fall ? 'victory' : down ? 'hit' : now - h.shieldAt < 0.6 ? 'block' : shooting ? (!rifle ? 'throw' : moving ? 'runshoot' : 'shoot') : slashing ? 'sword' : moving ? 'run' : 'idle')
      weapon.aim(aim)
      ch.update(dt)
      // The kunai is gone from the hand between leaving it and the end of the throw.
      weapon.update(!fall && (rifle || !shooting || now - this.shotAt.get(id)! < THROW_RELEASE))
      camTargets.push({ id, x: h.x, y: 0, z: h.z, height: 1.9, radius: 1.0, active: true })
    }
    this.weaponFx?.update(dt) // after the weapons moved: muzzle flashes and blade trails sit on them
    this.throws = this.throws.filter(q => {
      if (now < q.at) return true
      const g = q.ch.grips, from = new THREE.Vector3()
      this.weaponFx.kunai(g ? g.right.position(from) : q.ch.handWorld(from), q.to, 0.3)
      return false
    })
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i]
      a.age += dt
      const t = Math.min(1, a.age / a.duration)
      a.group.position.lerpVectors(a.from, a.to, t)
      a.group.position.y += Math.sin(t * Math.PI) * 1.15
      const nextT = Math.min(1, t + 0.08)
      const look = new THREE.Vector3().lerpVectors(a.from, a.to, nextT)
      look.y += Math.sin(nextT * Math.PI) * 1.15
      a.group.lookAt(look)
      if (t >= 1) {
        a.group.removeFromParent()
        this.arrows.splice(i, 1)
      }
    }
    const camDiag = this.groupCamera.update(this.engine.camera, camTargets, dt, { snap: !this.cameraSnapped })
    this.cameraSnapped = true
    this.engine.canvas.dataset.cameraDistance = String(camDiag.distance)
    this.engine.canvas.dataset.cameraState = camDiag.state
    this.engine.render()
  }

  dispose() {
    this.disposed = true
    for (const w of this.weapons.values()) w.dispose()
    this.weaponFx?.dispose()
    this.props.dispose()
    this.assets.dispose()
    this.boss?.dispose()
    this.engine.dispose()
  }
}
