import * as THREE from 'three'
import type { RosterPlayer } from '@/sdk'
import { ARENA, BEAM_R } from './logic'

/** 夜空幕面的 3D 空間設定（與 2D ARENA 座標精準映射） */
export const SKY_Z = -8
export const SKY_W = 30.5
export const SKY_H = 13.6
export const SKY_Y_MIN = 5.4
export const SKY_Y_MAX = SKY_Y_MIN + SKY_H
export const BEAM_WORLD_R = (BEAM_R / (ARENA.right - ARENA.left)) * SKY_W

const ARENA_W = ARENA.right - ARENA.left
const ARENA_H = ARENA.bottom - ARENA.top

/** 將 logic.ts 的 2D ARENA 座標映射到 3D 夜空幕面座標 */
export function arenaToWorld(ax: number, ay: number, out = new THREE.Vector3()): THREE.Vector3 {
  const nx = (ax - ARENA.left) / ARENA_W
  const ny = (ay - ARENA.top) / ARENA_H
  const wx = (nx - 0.5) * SKY_W
  const wy = SKY_Y_MAX - ny * SKY_H
  return out.set(wx, wy, SKY_Z)
}

function toonMat(color: number, roughness = 0.65, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 建立 3D 立體五角星幾何體（雙面稜角分明、Low Poly 質感） */
export function createStar3DGeometry(outerR = 0.62, innerR = 0.28, depth = 0.22): THREE.BufferGeometry {
  const positions: number[] = []
  const pts: [number, number][] = []
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5
    const r = i % 2 === 0 ? outerR : innerR
    pts.push([Math.cos(a) * r, Math.sin(a) * r])
  }
  // 正面與背面各 10 個三角形
  for (let i = 0; i < 10; i++) {
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[(i + 1) % 10]
    // 正面 (+Z)
    positions.push(0, 0, depth, x1, y1, 0, x2, y2, 0)
    // 背面 (-Z)
    positions.push(0, 0, -depth, x2, y2, 0, x1, y1, 0)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.computeVertexNormals()
  return geo
}

/** 建立光斑用的徑向漸層 CanvasTexture */
function createBeamDiscTexture(hex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const g = canvas.getContext('2d')
  if (g) {
    const grad = g.createRadialGradient(128, 128, 4, 128, 128, 124)
    grad.addColorStop(0, 'rgba(255, 255, 235, 0.78)')
    grad.addColorStop(0.45, hexToRgba(hex, 0.44))
    grad.addColorStop(0.82, hexToRgba(hex, 0.18))
    grad.addColorStop(1, hexToRgba(hex, 0))
    g.fillStyle = grad
    g.fillRect(0, 0, 256, 256)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** 建立星星光暈用的柔和徑向漸層貼圖 */
function createGlowTexture(innerRgba: string, outerRgba: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const g = canvas.getContext('2d')
  if (g) {
    const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62)
    grad.addColorStop(0, innerRgba)
    grad.addColorStop(0.45, outerRgba)
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const v = parseInt(full.slice(0, 6), 16)
  if (!Number.isFinite(v)) return `rgba(255,255,255,${alpha})`
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${alpha})`
}

export interface BgStarRef {
  mesh: THREE.Mesh
  baseScale: number
  phase: number
  speed: number
}

export interface FireflyRef {
  mesh: THREE.Mesh
  origin: THREE.Vector3
  phase: number
  speed: number
}

export interface BeamRig {
  playerId: string
  /** 動物身旁的手電筒 3D 模型 */
  torchGroup: THREE.Group
  /** 從手電筒口射向夜空幕面的半透明立體光柱 */
  coneMesh: THREE.Mesh
  /** 光柱內部亮白核心 */
  innerConeMesh: THREE.Mesh
  /** 夜空幕面上的發光光圈群組 */
  spotGroup: THREE.Group
  /** 旋轉光環 */
  ringMesh: THREE.Mesh
  /** 手電筒發射起點（世界座標） */
  origin: THREE.Vector3
}

export interface StarVisual {
  id: number
  kind: 'star' | 'meteor'
  root: THREE.Group
  starMesh: THREE.Mesh
  starMat: THREE.MeshStandardMaterial
  glowSprite: THREE.Sprite
  /** 僅流星擁有：尾跡圓錐 + 黑暗中閃爍微光點 */
  tailGroup?: THREE.Group
  hintSprite?: THREE.Sprite
}

export interface NightSceneRefs {
  root: THREE.Group
  /** 動物站在前景山坡上的位置（依人數 1~8 弧形排開） */
  charSpots: THREE.Vector3[]
  beams: Map<string, BeamRig>
  starsGroup: THREE.Group
  bgStars: BgStarRef[]
  fireflies: FireflyRef[]
  moonGroup: THREE.Group
  starGeo: THREE.BufferGeometry
  meteorGeo: THREE.BufferGeometry
  starGlowTex: THREE.CanvasTexture
  meteorGlowTex: THREE.CanvasTexture
  updateAmbient(dt: number, t: number): void
  setBeamsVisible(visible: boolean): void
}

/** 建立夜色 Low Poly 針葉松樹 */
function createNightPine(x: number, y: number, z: number, scale: number, tint = 0x162447): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.scale.setScalar(scale)

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.4, 6), toonMat(0x271e38, 0.9))
  trunk.position.y = 0.7
  g.add(trunk)

  const mat1 = toonMat(tint, 0.8)
  const mat2 = toonMat(tint + 0x061018, 0.75)
  const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.35, 2.3, 6), mat1)
  c1.position.y = 2.0
  const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.02, 2.0, 6), mat2)
  c2.position.y = 3.2
  const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.6, 6), mat1)
  c3.position.y = 4.25
  g.add(c1, c2, c3)
  return g
}

/** 建立立體發光彎月 */
function createCrescentMoon(): THREE.Group {
  const g = new THREE.Group()
  const shape = new THREE.Shape()
  const r = 2.1
  shape.absarc(0, 0, r, -Math.PI * 0.65, Math.PI * 0.65, false)
  shape.absarc(0.85, 0.2, r * 0.82, Math.PI * 0.52, -Math.PI * 0.56, true)

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.45,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.12,
    bevelSegments: 2,
    curveSegments: 18,
  })
  geo.center()
  const mat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfde047,
    emissiveIntensity: 0.75,
    roughness: 0.35,
    flatShading: true,
  })
  const moonMesh = new THREE.Mesh(geo, mat)
  g.add(moonMesh)

  const haloTex = createGlowTexture('rgba(254, 240, 138, 0.55)', 'rgba(253, 224, 71, 0.16)')
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  )
  halo.scale.set(9.5, 9.5, 1)
  halo.position.z = -0.4
  g.add(halo)

  return g
}

/** 建立專屬 3D 手電筒模型（玩家色外殼 + 發光燈頭） */
function createTorchMesh(hex: string): THREE.Group {
  const g = new THREE.Group()
  const bodyColor = new THREE.Color(hex).getHex()
  // 手電筒筒身沿 +Z 方向（讓 lookAt 直接對準夜空光圈）
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.62, 8),
    toonMat(bodyColor, 0.38, 0.2),
  )
  handle.rotation.x = Math.PI / 2
  handle.position.z = -0.15
  g.add(handle)

  const head = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.12, 0.24, 8),
    toonMat(0x1e293b, 0.3, 0.4),
  )
  head.rotation.x = Math.PI / 2
  head.position.z = 0.22
  g.add(head)

  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.16, 10),
    new THREE.MeshBasicMaterial({ color: 0xfffbeb }),
  )
  lens.position.z = 0.35
  g.add(lens)

  return g
}

/** 建立完整的夢幻深藍夜空丘陵 3D 場景 */
export function buildNightScene(
  players: RosterPlayer[],
  random: () => number,
): NightSceneRefs {
  const root = new THREE.Group()

  // ── 1. 夜色柔和月光與前景草坡補光 ──
  const frontFill = new THREE.PointLight(0x818cf8, 2.2, 36)
  frontFill.position.set(0, 8.5, 14)
  root.add(frontFill)

  const warmCampLight = new THREE.PointLight(0xfde68a, 1.35, 24)
  warmCampLight.position.set(0, 4.2, 9.5)
  root.add(warmCampLight)

  // ── 2. 遠景彎月 ──
  const moonGroup = createCrescentMoon()
  moonGroup.position.set(16.5, 18.2, -19)
  moonGroup.rotation.z = 0.22
  root.add(moonGroup)

  // ── 3. 遠景閃爍背景小星 ──
  const bgStars: BgStarRef[] = []
  const bgStarGeo = new THREE.OctahedronGeometry(0.14, 0)
  const bgPalette = [0xffffff, 0xe0f2fe, 0xfef3c7, 0xc7d2fe, 0xfde68a]
  for (let i = 0; i < 130; i++) {
    const color = bgPalette[Math.floor(random() * bgPalette.length)]
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.45 + random() * 0.45,
    })
    const mesh = new THREE.Mesh(bgStarGeo, mat)
    const x = (random() - 0.5) * 62
    const y = 3.5 + random() * 24
    const z = -15 - random() * 14
    const baseScale = 0.45 + random() * 1.15
    mesh.position.set(x, y, z)
    mesh.scale.setScalar(baseScale)
    root.add(mesh)
    bgStars.push({
      mesh,
      baseScale,
      phase: random() * Math.PI * 2,
      speed: 1.6 + random() * 2.8,
    })
  }

  // ── 4. 多層夜色剪影丘陵（遠景 + 中景 + 前景草坡）──
  // 遠方深紫藍山丘
  const farHillConfigs = [
    { x: -18, y: -2.2, z: -20, sx: 14, sy: 6.5, sz: 7, c: 0x0d1033 },
    { x: -3, y: -2.5, z: -22, sx: 16, sy: 7.2, sz: 7, c: 0x0b0e2c },
    { x: 15, y: -2.0, z: -19, sx: 15, sy: 6.8, sz: 7, c: 0x0f1338 },
  ]
  for (const h of farHillConfigs) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), toonMat(h.c, 0.92))
    hill.position.set(h.x, h.y, h.z)
    hill.scale.set(h.sx, h.sy, h.sz)
    root.add(hill)
  }

  // 中景剪影山丘
  const midHillConfigs = [
    { x: -15, y: -1.8, z: -12, sx: 11, sy: 4.4, sz: 5.5, c: 0x131942 },
    { x: 0, y: -2.2, z: -13, sx: 13, sy: 4.0, sz: 5.5, c: 0x161d4a },
    { x: 14.5, y: -1.6, z: -11.5, sx: 11.5, sy: 4.7, sz: 5.5, c: 0x131942 },
  ]
  for (const h of midHillConfigs) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), toonMat(h.c, 0.88))
    hill.position.set(h.x, h.y, h.z)
    hill.scale.set(h.sx, h.sy, h.sz)
    root.add(hill)
  }

  // 大片夜色基底地面
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 90), toonMat(0x111738, 0.92))
  ground.rotation.x = -Math.PI / 2
  ground.position.set(0, -0.5, -5)
  ground.receiveShadow = true
  root.add(ground)

  // 前景觀星山坡（動物站在這個平坦微弧的山坡頂上，位於畫面下方前景）
  const frontHill = new THREE.Mesh(
    new THREE.CylinderGeometry(16.5, 22.0, 5.2, 28),
    toonMat(0x1e2c59, 0.82),
  )
  frontHill.position.set(0, 1.55, 5.2)
  frontHill.scale.set(1.18, 1, 0.48)
  frontHill.receiveShadow = true
  root.add(frontHill)

  // 山坡邊緣點綴石塊與小草叢
  const rockMat = toonMat(0x334155, 0.85)
  for (let i = 0; i < 10; i++) {
    const rx = (i - 4.5) * 3.0 + (random() - 0.5) * 1.2
    const rz = 2.6 + random() * 1.4
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32 + random() * 0.22, 0), rockMat)
    rock.position.set(rx, 3.95, rz)
    rock.scale.set(1.2, 0.65, 1.0)
    root.add(rock)
  }

  // ── 5. 夜色 Low Poly 松樹剪影（左右兩側與遠坡）──
  const pinePositions: [number, number, number, number, number][] = [
    [-14.2, 3.6, 4.2, 1.25, 0x162447],
    [-11.8, 3.3, 1.5, 1.05, 0x1b2d56],
    [-16.2, 1.8, -3.5, 1.55, 0x121d3a],
    [-13.5, 1.2, -9.5, 1.45, 0x101734],
    [-9.5, 1.4, -10.8, 1.15, 0x141d3d],
    [14.2, 3.6, 4.0, 1.3, 0x162447],
    [11.8, 3.3, 1.2, 1.02, 0x1b2d56],
    [16.4, 1.8, -3.2, 1.58, 0x121d3a],
    [13.5, 1.2, -9.2, 1.4, 0x101734],
    [9.6, 1.4, -10.5, 1.1, 0x141d3d],
  ]
  for (const [x, y, z, sc, tint] of pinePositions) {
    root.add(createNightPine(x, y, z, sc, tint))
  }

  // ── 6. 緩慢飛舞的夢幻螢火蟲 ──
  const fireflies: FireflyRef[] = []
  const ffGeo = new THREE.SphereGeometry(0.08, 6, 6)
  for (let i = 0; i < 18; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfef08a : 0x7dd3fc })
    const mesh = new THREE.Mesh(ffGeo, mat)
    const ox = (random() - 0.5) * 24
    const oy = 4.5 + random() * 4.2
    const oz = 1.2 + random() * 4.8
    mesh.position.set(ox, oy, oz)
    root.add(mesh)
    fireflies.push({
      mesh,
      origin: new THREE.Vector3(ox, oy, oz),
      phase: random() * Math.PI * 2,
      speed: 0.9 + random() * 1.1,
    })
  }

  // ── 7. 計算 1～8 隻動物在前景山坡上的站位 ──
  const n = Math.max(1, players.length)
  const span = Math.min(15.6, Math.max(3.2, (n - 1) * 2.2))
  const charSpots: THREE.Vector3[] = []
  const beams = new Map<string, BeamRig>()

  // 共享圓錐幾何體（頂端半徑 0.14 在 +Y=0.5，底端半徑 BEAM_WORLD_R 在 -Y=-0.5，單位長度 1）
  const outerConeGeo = new THREE.CylinderGeometry(0.14, BEAM_WORLD_R, 1, 24, 1, true)
  const innerConeGeo = new THREE.CylinderGeometry(0.08, BEAM_WORLD_R * 0.52, 1, 18, 1, true)
  const ringGeo = new THREE.TorusGeometry(BEAM_WORLD_R, 0.07, 8, 40)
  const discGeo = new THREE.PlaneGeometry(BEAM_WORLD_R * 2.15, BEAM_WORLD_R * 2.15)

  players.forEach((p, i) => {
    const t = n === 1 ? 0.5 : i / (n - 1)
    const cx = (t - 0.5) * span
    // 弧形微前傾站位，1～8 人皆完整入鏡
    const cz = 4.4 + Math.abs(t - 0.5) * 0.9
    const cy = 4.15
    const spot = new THREE.Vector3(cx, cy, cz)
    charSpots.push(spot)

    const playerColor = new THREE.Color(p.hex)
    const torchOrigin = new THREE.Vector3(cx + 0.45, cy + 1.05, cz - 0.25)

    // 手電筒模型
    const torchGroup = createTorchMesh(p.hex)
    torchGroup.position.copy(torchOrigin)
    root.add(torchGroup)

    // 半透明外層彩色光柱
    const coneMat = new THREE.MeshBasicMaterial({
      color: playerColor,
      transparent: true,
      opacity: 0.15,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const coneMesh = new THREE.Mesh(outerConeGeo, coneMat)
    root.add(coneMesh)

    // 半透明內層暖白光柱核心
    const innerConeMat = new THREE.MeshBasicMaterial({
      color: 0xfffbeb,
      transparent: true,
      opacity: 0.09,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const innerConeMesh = new THREE.Mesh(innerConeGeo, innerConeMat)
    root.add(innerConeMesh)

    // 夜空幕面上的發光光圈（漸層光斑 + 玩家色立體圓環）
    const spotGroup = new THREE.Group()
    const discTex = createBeamDiscTexture(p.hex)
    const discMat = new THREE.MeshBasicMaterial({
      map: discTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const discMesh = new THREE.Mesh(discGeo, discMat)
    discMesh.position.z = 0.02
    spotGroup.add(discMesh)

    const ringMat = new THREE.MeshStandardMaterial({
      color: playerColor,
      emissive: playerColor,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      transparent: true,
      opacity: 0.92,
    })
    const ringMesh = new THREE.Mesh(ringGeo, ringMat)
    ringMesh.position.z = 0.08
    spotGroup.add(ringMesh)

    root.add(spotGroup)

    beams.set(p.id, {
      playerId: p.id,
      torchGroup,
      coneMesh,
      innerConeMesh,
      spotGroup,
      ringMesh,
      origin: torchOrigin,
    })
  })

  // ── 8. 星星群組與共用資源 ──
  const starsGroup = new THREE.Group()
  root.add(starsGroup)

  const starGeo = createStar3DGeometry(0.68, 0.31, 0.24)
  const meteorGeo = createStar3DGeometry(0.92, 0.42, 0.32)
  const starGlowTex = createGlowTexture('rgba(255, 250, 190, 0.95)', 'rgba(253, 224, 71, 0.38)')
  const meteorGlowTex = createGlowTexture('rgba(255, 235, 130, 1.0)', 'rgba(251, 146, 60, 0.55)')

  return {
    root,
    charSpots,
    beams,
    starsGroup,
    bgStars,
    fireflies,
    moonGroup,
    starGeo,
    meteorGeo,
    starGlowTex,
    meteorGlowTex,
    updateAmbient(_dt, t) {
      // 彎月緩慢漂浮呼吸
      moonGroup.position.y = 18.2 + Math.sin(t * 0.65) * 0.28
      moonGroup.rotation.z = 0.22 + Math.sin(t * 0.45) * 0.04

      // 背景星點閃爍
      for (const s of bgStars) {
        const tw = 0.65 + 0.42 * Math.sin(t * s.speed + s.phase)
        s.mesh.scale.setScalar(s.baseScale * tw)
        ;(s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.28 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase))
      }

      // 螢火蟲輕飄
      for (const f of fireflies) {
        f.mesh.position.x = f.origin.x + Math.sin(t * f.speed + f.phase) * 0.75
        f.mesh.position.y = f.origin.y + Math.cos(t * f.speed * 1.3 + f.phase) * 0.45
        const sc = 0.6 + 0.5 * Math.sin(t * 3.2 + f.phase)
        f.mesh.scale.setScalar(Math.max(0.15, sc))
      }
    },
    setBeamsVisible(visible: boolean) {
      beams.forEach((b) => {
        b.torchGroup.visible = visible
        b.coneMesh.visible = visible
        b.innerConeMesh.visible = visible
        b.spotGroup.visible = visible
      })
    },
  }
}

const UP_VEC = new THREE.Vector3(0, 1, 0)
const tmpDir = new THREE.Vector3()
const tmpMid = new THREE.Vector3()
const tmpQuat = new THREE.Quaternion()

/** 更新單一玩家的手電筒、3D 光柱與夜空光圈指向目標座標 */
export function updateBeamRig(rig: BeamRig, targetWorld: THREE.Vector3, t: number) {
  // 1. 光圈放到夜空幕面
  rig.spotGroup.position.copy(targetWorld)
  rig.ringMesh.rotation.z = t * 0.9

  // 2. 手電筒本體對準目標；光從手上的手電筒射出
  rig.origin.copy(rig.torchGroup.position)
  rig.torchGroup.lookAt(targetWorld)

  // 3. 光柱連接 origin -> targetWorld（圓錐頂端在 +Y 端對準手電筒口，底端在 -Y 對準夜空幕面）
  tmpDir.subVectors(rig.origin, targetWorld)
  const dist = Math.max(0.5, tmpDir.length())
  tmpMid.addVectors(rig.origin, targetWorld).multiplyScalar(0.5)
  tmpDir.normalize()
  tmpQuat.setFromUnitVectors(UP_VEC, tmpDir)

  rig.coneMesh.position.copy(tmpMid)
  rig.coneMesh.quaternion.copy(tmpQuat)
  rig.coneMesh.scale.set(1, dist, 1)

  rig.innerConeMesh.position.copy(tmpMid)
  rig.innerConeMesh.quaternion.copy(tmpQuat)
  rig.innerConeMesh.scale.set(1, dist, 1)
}

/** 建立單顆 3D 旋轉立體金星或金色流星視覺物件 */
export function createStarVisual(
  id: number,
  kind: 'star' | 'meteor',
  sceneRefs: NightSceneRefs,
): StarVisual {
  const root = new THREE.Group()
  const isMeteor = kind === 'meteor'

  const starMat = new THREE.MeshStandardMaterial({
    color: isMeteor ? 0xffd23f : 0xfff6a8,
    emissive: isMeteor ? 0xf59e0b : 0xfde047,
    emissiveIntensity: isMeteor ? 1.15 : 0.9,
    roughness: 0.22,
    metalness: 0.35,
    flatShading: true,
  })
  const starMesh = new THREE.Mesh(isMeteor ? sceneRefs.meteorGeo : sceneRefs.starGeo, starMat)
  root.add(starMesh)

  const glowSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: isMeteor ? sceneRefs.meteorGlowTex : sceneRefs.starGlowTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  )
  glowSprite.scale.setScalar(isMeteor ? 3.8 : 2.6)
  glowSprite.position.z = -0.15
  root.add(glowSprite)

  const vis: StarVisual = { id, kind, root, starMesh, starMat, glowSprite }

  if (isMeteor) {
    // 3D 發光流星尾跡（沿 -X 延伸，更新時依速度方向旋轉 Z）
    const tailGroup = new THREE.Group()
    const tailMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 3.6, 8), tailMat)
    tailCone.rotation.z = -Math.PI / 2
    tailCone.position.x = -1.9
    tailGroup.add(tailCone)

    const tailCore = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 2.8, 6),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    tailCore.rotation.z = -Math.PI / 2
    tailCore.position.x = -1.4
    tailGroup.add(tailCore)
    root.add(tailGroup)
    vis.tailGroup = tailGroup

    // 黑暗中微微閃爍的金色提示點（提示大家去追流星）
    const hintSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: sceneRefs.meteorGlowTex,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    hintSprite.scale.setScalar(0.95)
    root.add(hintSprite)
    vis.hintSprite = hintSprite
  }

  sceneRefs.starsGroup.add(root)
  return vis
}

/** 釋放單顆星星物件的獨立材質 */
export function disposeStarVisual(vis: StarVisual, sceneRefs: NightSceneRefs) {
  sceneRefs.starsGroup.remove(vis.root)
  vis.starMat.dispose()
  ;(vis.glowSprite.material as THREE.Material).dispose()
  if (vis.hintSprite) (vis.hintSprite.material as THREE.Material).dispose()
  if (vis.tailGroup) {
    vis.tailGroup.traverse((c) => {
      const m = c as THREE.Mesh
      if (m.isMesh) {
        m.geometry.dispose()
        ;(m.material as THREE.Material).dispose()
      }
    })
  }
}
