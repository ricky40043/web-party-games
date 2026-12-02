import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { ARENA, ARENA_CX, ARENA_CY } from './logic'

/** 邏輯座標（px）→ 世界座標（公尺）比例 */
export const WS = 1 / 60
export const PLAZA_W = (ARENA.right - ARENA.left) * WS
export const PLAZA_D = (ARENA.bottom - ARENA.top) * WS
export const CHAR_SCALE = 1.18
export const RING_SEGS = 40

export function toWorldX(lx: number) {
  return (lx - ARENA_CX) * WS
}
export function toWorldZ(ly: number) {
  return (ly - ARENA_CY) * WS
}

function toonMat(color: number, roughness = 0.6, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 場上一枚金幣（普通或被撞掉的）或一袋寶石 */
export interface LootRig {
  kind: 'coin' | 'gem'
  group: THREE.Group
  lift: THREE.Group
  spinner: THREE.Object3D
  glow: THREE.Mesh
  glowMat: THREE.MeshBasicMaterial
  /** 掉落金幣：原主人鎖定倒數環；寶石袋：存在時間倒數環 */
  ring: THREE.Mesh
  ringGeo: THREE.RingGeometry
  ringMat: THREE.MeshBasicMaterial
  coinMesh: THREE.Mesh | null
}

/** 角色背上的金幣背包（依持有分數變大，滿出金幣） */
export interface BackpackRig {
  group: THREE.Group
  sack: THREE.Group
  coins: THREE.Mesh[]
}

export interface PlayerFxRig {
  cdGeo: THREE.RingGeometry
  cdRing: THREE.Mesh
  cdMat: THREE.MeshBasicMaterial
  dashDisc: THREE.Mesh
  dashMat: THREE.MeshBasicMaterial
  flashDisc: THREE.Mesh
  flashMat: THREE.MeshBasicMaterial
}

export interface RingFx {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  at: number
  life: number
  r0: number
  r1: number
  active: boolean
}

/** 撿到的金幣飛進背包 */
export interface FlyCoin {
  mesh: THREE.Mesh
  from: THREE.Vector3
  to: string
  at: number
  active: boolean
}

export interface CoinRushSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  rushBorder: THREE.Group
  rushMat: THREE.MeshStandardMaterial
  backpacks: Map<string, BackpackRig>
  playerFx: Map<string, PlayerFxRig>
  rings: RingFx[]
  flyers: FlyCoin[]
  coinMat: THREE.MeshStandardMaterial
  droppedMat: THREE.MeshStandardMaterial
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  acquireLoot(kind: 'coin' | 'gem'): LootRig
  releaseLoot(rig: LootRig): void
  updateAmbient(dt: number, t: number): void
}

function makeBadge(text: string, bg: string): THREE.SpriteMaterial {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 64
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = bg
    g.strokeStyle = '#ffffff'
    g.lineWidth = 5
    g.beginPath()
    g.roundRect(6, 6, 116, 52, 26)
    g.fill()
    g.stroke()
    g.fillStyle = '#ffffff'
    g.font = '900 34px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, 64, 34)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
}

/**
 * 072 金幣大搜刮：海島上的寶藏廣場（暖色石板、羅盤地紋、金色石牆、寶箱與棕櫚）
 */
export function buildCoinRushScene(players: RosterPlayer[], gemValue: number): CoinRushSceneRefs {
  const root = new THREE.Group()

  // ── 1. 海面與沙灘島 ──
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), toonMat(0x45b8d8, 0.35, 0.1))
  sea.rotation.x = -Math.PI / 2
  sea.position.y = -0.9
  root.add(sea)
  const island = new THREE.Mesh(new THREE.CylinderGeometry(30, 34, 1.2, 14), toonMat(0xf2d59b, 0.95))
  island.scale.set(1.25, 1, 0.85)
  island.position.y = -0.95
  island.receiveShadow = true
  root.add(island)
  const grass = new THREE.Mesh(new THREE.CylinderGeometry(26, 28, 0.3, 14), toonMat(0x8bd36c, 0.92))
  grass.scale.set(1.2, 1, 0.8)
  grass.position.y = -0.38
  grass.receiveShadow = true
  root.add(grass)

  // ── 2. 金色石牆底座 + 石板地磚 ──
  const wall = new THREE.Mesh(new THREE.BoxGeometry(PLAZA_W + 1.1, 0.5, PLAZA_D + 1.1), toonMat(0xe6b85c, 0.55, 0.15))
  wall.position.y = -0.3
  wall.receiveShadow = true
  root.add(wall)

  const tile = 1.5
  const cols = Math.round(PLAZA_W / tile)
  const rows = Math.round(PLAZA_D / tile)
  const tw = PLAZA_W / cols
  const td = PLAZA_D / rows
  const tileGeo = new THREE.BoxGeometry(tw * 0.97, 0.1, td * 0.97)
  const light = new THREE.InstancedMesh(tileGeo, toonMat(0xf7e6b7, 0.85), Math.ceil((cols * rows) / 2))
  const dark = new THREE.InstancedMesh(tileGeo, toonMat(0xeed89c, 0.85), Math.ceil((cols * rows) / 2))
  let li = 0
  let di = 0
  const tmp = new THREE.Object3D()
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      tmp.position.set(-PLAZA_W / 2 + tw * (c + 0.5), -0.03 + ((r * 7 + c * 3) % 5) * 0.006, -PLAZA_D / 2 + td * (r + 0.5))
      tmp.updateMatrix()
      if ((r + c) % 2 === 0) light.setMatrixAt(li++, tmp.matrix)
      else dark.setMatrixAt(di++, tmp.matrix)
    }
  }
  light.count = li
  dark.count = di
  light.receiveShadow = true
  dark.receiveShadow = true
  root.add(light, dark)

  // 中央羅盤：雙圈＋八芒星
  const inlayMat = new THREE.MeshBasicMaterial({ color: 0xc9902f, transparent: true, opacity: 0.45, depthWrite: false })
  for (const rr of [160, 118]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(rr * WS - 0.05, rr * WS + 0.05, 48), inlayMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.02
    root.add(ring)
  }
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4
    const len = (k % 2 === 0 ? 112 : 76) * WS
    const shape = new THREE.Shape()
    shape.moveTo(0, 0)
    shape.lineTo(Math.cos(a - 0.16) * 0.47, Math.sin(a - 0.16) * 0.47)
    shape.lineTo(Math.cos(a) * len, Math.sin(a) * len)
    shape.lineTo(Math.cos(a + 0.16) * 0.47, Math.sin(a + 0.16) * 0.47)
    shape.closePath()
    const star = new THREE.Mesh(new THREE.ShapeGeometry(shape), inlayMat)
    star.rotation.x = -Math.PI / 2
    star.position.y = 0.021
    root.add(star)
  }

  // 尋寶狂潮：邊緣金光
  const rushMat = new THREE.MeshStandardMaterial({
    color: 0xffae00,
    emissive: 0xff9f1c,
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0.85,
  })
  const rushBorder = new THREE.Group()
  const bw = 0.3
  for (const [x, z, w, d] of [
    [0, -PLAZA_D / 2 + bw / 2, PLAZA_W, bw],
    [0, PLAZA_D / 2 - bw / 2, PLAZA_W, bw],
    [-PLAZA_W / 2 + bw / 2, 0, bw, PLAZA_D],
    [PLAZA_W / 2 - bw / 2, 0, bw, PLAZA_D],
  ]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), rushMat)
    m.position.set(x, 0.04, z)
    rushBorder.add(m)
  }
  rushBorder.visible = false
  root.add(rushBorder)

  // 四角石柱＋金球
  const pillarGeo = new THREE.CylinderGeometry(0.4, 0.5, 1.6, 6)
  const pillarMat = toonMat(0xd4a24c, 0.6, 0.1)
  const orbGeo = new THREE.IcosahedronGeometry(0.38, 0)
  const orbMat = new THREE.MeshStandardMaterial({ color: 0xffd43b, emissive: 0xffa000, emissiveIntensity: 0.4, metalness: 0.6, roughness: 0.3, flatShading: true })
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = new THREE.Mesh(pillarGeo, pillarMat)
      p.position.set(sx * (PLAZA_W / 2 + 0.55), 0.6, sz * (PLAZA_D / 2 + 0.55))
      p.castShadow = true
      root.add(p)
      const o = new THREE.Mesh(orbGeo, orbMat)
      o.position.set(p.position.x, 1.75, p.position.z)
      root.add(o)
    }
  }

  // ── 3. 場外裝飾：寶箱、木箱、樹、氣球柱 ──
  const chestBody = new THREE.BoxGeometry(1.4, 0.8, 0.9)
  const chestLid = new THREE.CylinderGeometry(0.45, 0.45, 1.4, 8, 1, false, 0, Math.PI)
  const woodMat = toonMat(0x8b5a2b, 0.7)
  const goldTrim = toonMat(0xfacc15, 0.35, 0.5)
  const pileGeo = new THREE.SphereGeometry(0.5, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2)
  const pileMat = new THREE.MeshStandardMaterial({ color: 0xffd43b, emissive: 0xffa000, emissiveIntensity: 0.3, metalness: 0.6, roughness: 0.3, flatShading: true })
  const chestSpots: [number, number, number][] = [
    [-PLAZA_W / 2 - 2.6, -3, 0.4],
    [PLAZA_W / 2 + 2.6, -4, -0.5],
    [-7, -PLAZA_D / 2 - 2.4, 0.1],
    [8, -PLAZA_D / 2 - 2.6, -0.2],
  ]
  for (const [x, z, ry] of chestSpots) {
    const g = new THREE.Group()
    const body = new THREE.Mesh(chestBody, woodMat)
    body.position.y = 0.4
    const lid = new THREE.Mesh(chestLid, woodMat)
    lid.rotation.z = Math.PI / 2
    lid.position.set(0, 0.8, -0.05)
    lid.rotation.x = -0.6
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 0.95), goldTrim)
    band.position.y = 0.55
    const pile = new THREE.Mesh(pileGeo, pileMat)
    pile.position.y = 0.78
    pile.scale.set(1.25, 0.7, 0.75)
    g.add(body, lid, band, pile)
    g.position.set(x, -0.25, z)
    g.rotation.y = ry
    g.traverse((o) => (o.castShadow = true))
    root.add(g)
  }
  const treeSpots: [number, number, number][] = [
    [-21, -10, 1.15],
    [-24, 2, 1.0],
    [21, -10, 1.15],
    [24, 3, 1.05],
    [-14, -13.5, 1.0],
    [0, -14.5, 1.1],
    [15, -13.5, 1.05],
    [-26, -12, 1.25],
    [27, -12, 1.2],
  ]
  for (const [x, z, s] of treeSpots) root.add(three.createTree(x, z, s))
  root.add(three.createBalloonPost(-PLAZA_W / 2 - 1.6, PLAZA_D / 2 + 1.4, 1))
  root.add(three.createBalloonPost(PLAZA_W / 2 + 1.6, PLAZA_D / 2 + 1.4, 4))

  // ── 4. 共用金幣／寶石袋零件 ──
  const coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 14)
  coinGeo.rotateX(Math.PI / 2)
  const coinMat = new THREE.MeshStandardMaterial({
    color: 0xffc12e,
    emissive: 0xffa000,
    emissiveIntensity: 0.65,
    metalness: 0.65,
    roughness: 0.28,
    flatShading: true,
  })
  const droppedMat = new THREE.MeshStandardMaterial({
    color: 0xffe066,
    emissive: 0xffc300,
    emissiveIntensity: 0.6,
    metalness: 0.6,
    roughness: 0.25,
    flatShading: true,
  })
  const emblemGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.12, 6)
  emblemGeo.rotateX(Math.PI / 2)
  const emblemMat = toonMat(0xe09a00, 0.35, 0.6)
  const glowGeo = new THREE.CircleGeometry(0.62, 20)
  const sackGeo = new THREE.DodecahedronGeometry(0.5, 0)
  const sackMat = toonMat(0x3a0ca3, 0.6)
  const tieGeo = new THREE.TorusGeometry(0.18, 0.06, 5, 8)
  const tieMat = toonMat(0x90e0ef, 0.4)
  const gemGeo = new THREE.OctahedronGeometry(0.3, 0)
  const gemMat = new THREE.MeshStandardMaterial({ color: 0x64dfdf, emissive: 0x00b4d8, emissiveIntensity: 0.7, metalness: 0.3, roughness: 0.15, flatShading: true })
  const gemBadge = makeBadge(`+${gemValue}`, '#ff595e')

  const pool: Record<'coin' | 'gem', LootRig[]> = { coin: [], gem: [] }

  const createLoot = (kind: 'coin' | 'gem'): LootRig => {
    const group = new THREE.Group()
    const lift = new THREE.Group()
    group.add(lift)
    let spinner: THREE.Object3D
    let coinMesh: THREE.Mesh | null = null
    const glowMat = new THREE.MeshBasicMaterial({
      color: kind === 'gem' ? 0x4cc9f0 : 0xffd040,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    })
    const glow = new THREE.Mesh(glowGeo, glowMat)
    glow.rotation.x = -Math.PI / 2
    glow.position.y = 0.03
    group.add(glow)
    if (kind === 'coin') {
      const spin = new THREE.Group()
      coinMesh = new THREE.Mesh(coinGeo, coinMat)
      coinMesh.castShadow = true
      const emblem = new THREE.Mesh(emblemGeo, emblemMat)
      spin.add(coinMesh, emblem)
      spin.position.y = 0.6
      lift.add(spin)
      spinner = spin
    } else {
      const bag = new THREE.Group()
      const sack = new THREE.Mesh(sackGeo, sackMat)
      sack.scale.set(1, 0.9, 1)
      sack.castShadow = true
      const tie = new THREE.Mesh(tieGeo, tieMat)
      tie.rotation.x = Math.PI / 2
      tie.position.y = 0.42
      const gem = new THREE.Mesh(gemGeo, gemMat)
      gem.position.y = 0.78
      gem.scale.set(1, 1.3, 1)
      bag.add(sack, tie, gem)
      bag.position.y = 0.55
      lift.add(bag)
      spinner = bag
      const badge = new THREE.Sprite(gemBadge)
      badge.scale.set(0.95, 0.48, 1)
      badge.position.set(0.6, 1.75, 0)
      lift.add(badge)
      group.scale.setScalar(1.3)
    }
    const ringGeo = new THREE.RingGeometry(0.66, 0.78, RING_SEGS, 1, Math.PI / 2, Math.PI * 2)
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x00b4d8, transparent: true, opacity: 0.95, depthWrite: false })
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.scale.x = -1
    ring.position.y = 0.045
    group.add(ring)
    if (kind === 'coin') group.scale.setScalar(1.4)
    root.add(group)
    return { kind, group, lift, spinner, glow, glowMat, ring, ringGeo, ringMat, coinMesh }
  }

  // ── 5. 玩家背包、冷卻環、被撞紅光 ──
  const backpacks = new Map<string, BackpackRig>()
  const playerFx = new Map<string, PlayerFxRig>()
  const packGeo = new THREE.DodecahedronGeometry(0.34, 0)
  const packMat = toonMat(0xb07d3a, 0.75)
  const strapGeo = new THREE.TorusGeometry(0.13, 0.04, 4, 8)
  const strapMat = toonMat(0x6b4423, 0.7)
  const smallCoinGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.05, 10)
  const dashGeo = new THREE.CircleGeometry(0.95, 24)
  const flashGeo = new THREE.CircleGeometry(1.05, 24)
  players.forEach((p) => {
    const group = new THREE.Group()
    const sack = new THREE.Group()
    const bag = new THREE.Mesh(packGeo, packMat)
    bag.scale.set(1, 1.05, 0.8)
    const strap = new THREE.Mesh(strapGeo, strapMat)
    strap.position.y = 0.3
    strap.rotation.x = Math.PI / 2
    sack.add(bag, strap)
    const coins: THREE.Mesh[] = []
    for (let k = 0; k < 4; k++) {
      const c = new THREE.Mesh(smallCoinGeo, coinMat)
      c.position.set((k - 1.5) * 0.12, 0.33 + (k % 2) * 0.06, (k % 2 ? 0.05 : -0.05))
      c.rotation.set(0.9 + k * 0.3, k, 0.4)
      c.visible = false
      sack.add(c)
      coins.push(c)
    }
    group.add(sack)
    group.position.set(0, 0.95, -0.46)
    backpacks.set(p.id, { group, sack, coins })

    const cdGeo = new THREE.RingGeometry(0.74, 0.86, RING_SEGS, 1, Math.PI / 2, Math.PI * 2)
    const cdMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false })
    const cdRing = new THREE.Mesh(cdGeo, cdMat)
    cdRing.rotation.x = -Math.PI / 2
    cdRing.scale.x = -1
    cdRing.position.y = 0.04
    root.add(cdRing)
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xffe650, transparent: true, opacity: 0.45, depthWrite: false })
    const dashDisc = new THREE.Mesh(dashGeo, dashMat)
    dashDisc.rotation.x = -Math.PI / 2
    dashDisc.visible = false
    root.add(dashDisc)
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xff4d4d, transparent: true, opacity: 0, depthWrite: false })
    const flashDisc = new THREE.Mesh(flashGeo, flashMat)
    flashDisc.rotation.x = -Math.PI / 2
    flashDisc.visible = false
    root.add(flashDisc)
    playerFx.set(p.id, { cdGeo, cdRing, cdMat, dashDisc, dashMat, flashDisc, flashMat })
  })

  // ── 6. 擴散光環池、飛入背包的金幣池 ──
  const ringGeo = new THREE.RingGeometry(0.86, 1.0, 40)
  const rings: RingFx[] = []
  for (let i = 0; i < 20; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
    const mesh = new THREE.Mesh(ringGeo, mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = 0.06
    mesh.visible = false
    root.add(mesh)
    rings.push({ mesh, mat, at: 0, life: 0.55, r0: 0.4, r1: 2, active: false })
  }
  const flyers: FlyCoin[] = []
  for (let i = 0; i < 12; i++) {
    const mesh = new THREE.Mesh(coinGeo, coinMat)
    mesh.visible = false
    root.add(mesh)
    flyers.push({ mesh, from: new THREE.Vector3(), to: '', at: 0, active: false })
  }

  // ── 7. 頒獎台與相機 ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  root.add(podium.group)

  const camLook = new THREE.Vector3(0, 0, 2.2)
  const camPos = new THREE.Vector3(0, 22.5, 22)
  const introCamPos = new THREE.Vector3(16, 30, 30)
  const introCamLook = new THREE.Vector3(0, 0, -1.5)

  return {
    root,
    podium,
    rushBorder,
    rushMat,
    backpacks,
    playerFx,
    rings,
    flyers,
    coinMat,
    droppedMat,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    acquireLoot(kind) {
      const rig = pool[kind].pop() ?? createLoot(kind)
      rig.group.visible = true
      return rig
    },
    releaseLoot(rig) {
      rig.group.visible = false
      pool[rig.kind].push(rig)
    },
    updateAmbient(_dt, t) {
      if (rushBorder.visible) rushMat.emissiveIntensity = 0.7 + 0.5 * Math.sin(t * 8)
      orbMat.emissiveIntensity = 0.35 + 0.2 * Math.sin(t * 2.5)
    },
  }
}
