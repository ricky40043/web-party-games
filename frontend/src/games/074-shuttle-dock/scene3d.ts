import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { PAD_R, SHIP_R, WORLD_H, WORLD_W } from './logic'

/** logic 座標 1 單位 = 3D 0.1 單位（場地 100×72 → 10×7.2） */
export const S = 0.1
/** 太空船、小行星中心、對接環所在的飛行平面高度 */
export const FLY_Y = 0.45
export const ARENA_W = WORLD_W * S
export const ARENA_D = WORLD_H * S
const PAD_LIGHTS = 10
const FLAME_POOL = 18

export interface FlameParticle {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  life: number
  maxLife: number
  vx: number
  vz: number
}

export interface ArenaRig {
  playerId: string
  /** 場地中心（世界座標） */
  center: THREE.Vector3
  /** 會整體震動的群組（地板、小行星、對接站、飛船都在裡面，震動不改變相對位置） */
  group: THREE.Group
  floorMat: THREE.MeshStandardMaterial
  borderMat: THREE.MeshStandardMaterial
  startRing: THREE.Mesh
  pad: THREE.Group
  padDiscMat: THREE.MeshStandardMaterial
  padRingMat: THREE.MeshBasicMaterial
  padLights: THREE.MeshStandardMaterial[]
  asteroids: THREE.Mesh[]
  windGroup: THREE.Group
  windStreaks: THREE.Mesh[]
  windArrow: THREE.Group
  ship: THREE.Group
  shipModel: THREE.Group
  hullMat: THREE.MeshStandardMaterial
  flame: THREE.Mesh
  flameMat: THREE.MeshBasicMaterial
  speedRing: THREE.Mesh
  speedRingMat: THREE.MeshBasicMaterial
  shipShadow: THREE.Mesh
  flames: FlameParticle[]
  shock: THREE.Mesh
  shockMat: THREE.MeshBasicMaterial
  shockAge: number
  shockColor: number
  stageShown: number
}

export interface ShuttleSceneRefs {
  root: THREE.Group
  arenas: Map<string, ArenaRig>
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  center: THREE.Vector3
  updateAmbient(dt: number, t: number): void
}

function toonMat(color: number, roughness = 0.55, metalness = 0.1) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

function layoutGrid(count: number): { cols: number; rows: number } {
  if (count <= 1) return { cols: 1, rows: 1 }
  if (count === 2) return { cols: 2, rows: 1 }
  if (count === 3) return { cols: 3, rows: 1 }
  if (count === 4) return { cols: 2, rows: 2 }
  if (count <= 6) return { cols: 3, rows: 2 }
  return { cols: 4, rows: 2 }
}

/** logic (x, y) → 場地群組內的本地座標 */
export function localX(x: number) {
  return (x - WORLD_W / 2) * S
}
export function localZ(y: number) {
  return (y - WORLD_H / 2) * S
}

/** 建立一艘低多邊形太空船（機頭朝 +X） */
function buildShip(hex: string, shared: { white: THREE.Material; dark: THREE.Material; glass: THREE.Material }) {
  const model = new THREE.Group()
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.25, flatShading: true, emissive: 0x000000 })
  const colorMat = toonMat(new THREE.Color(hex).getHex(), 0.4, 0.15)

  const r = SHIP_R * S
  const body = new THREE.Mesh(new THREE.ConeGeometry(r * 0.5, r * 2.3, 6), hullMat)
  body.rotation.z = -Math.PI / 2
  body.position.x = r * 0.15
  model.add(body)

  const tail = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.42, r * 0.5, 6), colorMat)
  tail.rotation.z = Math.PI / 2
  tail.position.x = -r * 1.15
  model.add(tail)

  // 三角機翼
  const wingShape = new THREE.Shape()
  wingShape.moveTo(r * 0.3, 0)
  wingShape.lineTo(-r * 0.95, r * 1.05)
  wingShape.lineTo(-r * 1.1, r * 0.95)
  wingShape.lineTo(-r * 0.8, 0)
  wingShape.closePath()
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: r * 0.08, bevelEnabled: false })
  for (const side of [1, -1]) {
    const wing = new THREE.Mesh(wingGeo, colorMat)
    wing.rotation.x = side * (Math.PI / 2)
    wing.position.y = -r * 0.05 + (side < 0 ? r * 0.08 : 0)
    model.add(wing)
  }
  // 尾翼
  const fin = new THREE.Mesh(new THREE.BoxGeometry(r * 0.55, r * 0.5, r * 0.06), colorMat)
  fin.position.set(-r * 0.95, r * 0.35, 0)
  model.add(fin)

  // 推進器噴嘴
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.3, r * 0.38, r * 0.25, 6), shared.dark)
  nozzle.rotation.z = Math.PI / 2
  nozzle.position.x = -r * 1.5
  model.add(nozzle)

  // 座艙罩
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(r * 0.36, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), shared.glass)
  canopy.position.set(r * 0.05, r * 0.3, 0)
  model.add(canopy)

  model.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true
  })

  // 主尾焰（隨推力伸縮）
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
  const flameGeo = new THREE.ConeGeometry(r * 0.3, 1, 6)
  flameGeo.translate(0, -0.5, 0)
  const flame = new THREE.Mesh(flameGeo, flameMat)
  flame.rotation.z = -Math.PI / 2
  flame.position.x = -r * 1.6
  flame.scale.set(1, 0.001, 1)
  model.add(flame)

  return { model, hullMat, flame, flameMat }
}

/**
 * 建立 074 太空接駁 Low Poly 3D 場景：深色星空、行星、每人一座懸浮停機甲板。
 */
export function buildShuttleScene(players: RosterPlayer[], random: () => number): ShuttleSceneRefs {
  const root = new THREE.Group()

  // ── 1. 星點與行星 ──
  const starCount = 900
  const starPos = new Float32Array(starCount * 3)
  for (let i = 0; i < starCount; i++) {
    const u = random() * 2 - 1
    const th = random() * Math.PI * 2
    const rr = 150 + random() * 50
    const sq = Math.sqrt(1 - u * u)
    starPos[i * 3] = Math.cos(th) * sq * rr
    starPos[i * 3 + 1] = u * rr
    starPos[i * 3 + 2] = Math.sin(th) * sq * rr
  }
  const starGeo = new THREE.BufferGeometry()
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: true, fog: false, transparent: true, opacity: 0.95 })
  const stars = new THREE.Points(starGeo, starMat)
  root.add(stars)

  const planetDefs: { pos: [number, number, number]; r: number; color: number; ring?: number }[] = [
    { pos: [-105, -85, -60], r: 22, color: 0x7c3aed, ring: 0xf0abfc },
    { pos: [95, -45, -85], r: 9, color: 0xf97316 },
    { pos: [85, -110, 50], r: 8, color: 0x22d3ee },
    { pos: [-80, -50, 55], r: 4, color: 0xfacc15 },
  ]
  const planets: THREE.Mesh[] = []
  for (const pd of planetDefs) {
    const pm = new THREE.Mesh(
      new THREE.IcosahedronGeometry(pd.r, 1),
      new THREE.MeshStandardMaterial({ color: pd.color, roughness: 0.8, flatShading: true, emissive: pd.color, emissiveIntensity: 0.18, fog: false }),
    )
    pm.position.set(...pd.pos)
    root.add(pm)
    planets.push(pm)
    if (pd.ring) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(pd.r * 1.35, pd.r * 1.9, 32),
        new THREE.MeshBasicMaterial({ color: pd.ring, side: THREE.DoubleSide, transparent: true, opacity: 0.4, fog: false }),
      )
      ring.position.copy(pm.position)
      ring.rotation.set(-1.15, 0.3, 0.2)
      root.add(ring)
    }
  }

  // ── 2. 每人一座停機甲板 ──
  const n = Math.max(1, players.length)
  const { cols, rows } = layoutGrid(n)
  const spacingX = ARENA_W + 1.6
  const spacingZ = ARENA_D + 2.4
  const arenas = new Map<string, ArenaRig>()

  const deckGeo = new THREE.BoxGeometry(ARENA_W + 0.4, 0.3, ARENA_D + 0.4)
  const floorGeo = new THREE.PlaneGeometry(ARENA_W, ARENA_D)
  const gridMat = new THREE.LineBasicMaterial({ color: 0x6e96ff, transparent: true, opacity: 0.18 })
  const gridPts: THREE.Vector3[] = []
  for (let gx = 12; gx < WORLD_W; gx += 12) {
    gridPts.push(new THREE.Vector3(localX(gx), 0.01, localZ(0)), new THREE.Vector3(localX(gx), 0.01, localZ(WORLD_H)))
  }
  for (let gy = 12; gy < WORLD_H; gy += 12) {
    gridPts.push(new THREE.Vector3(localX(0), 0.01, localZ(gy)), new THREE.Vector3(localX(WORLD_W), 0.01, localZ(gy)))
  }
  const gridGeo = new THREE.BufferGeometry().setFromPoints(gridPts)
  const railGeoX = new THREE.BoxGeometry(ARENA_W + 0.3, 0.12, 0.12)
  const railGeoZ = new THREE.BoxGeometry(0.12, 0.12, ARENA_D + 0.3)
  const asteroidGeo = new THREE.DodecahedronGeometry(1, 0)
  const asteroidMat = toonMat(0x7b8496, 0.9, 0.05)
  const padDiscGeo = new THREE.CylinderGeometry(PAD_R * S, PAD_R * S * 1.05, 0.12, 20)
  const padRingGeo = new THREE.TorusGeometry(PAD_R * S, 0.045, 4, 32)
  const padCrossGeo = new THREE.BoxGeometry(PAD_R * S * 0.9, 0.02, 0.06)
  const lightGeo = new THREE.SphereGeometry(0.09, 6, 4)
  const pylonGeo = new THREE.CylinderGeometry(0.05, 0.07, FLY_Y + 0.05, 5)
  const startGeo = new THREE.RingGeometry(0.55, 0.62, 24)
  const speedRingGeo = new THREE.RingGeometry(SHIP_R * S * 1.3, SHIP_R * S * 1.42, 28)
  const shadowGeo = new THREE.CircleGeometry(SHIP_R * S * 0.8, 12)
  const flameGeo = new THREE.OctahedronGeometry(0.07, 0)
  const streakGeo = new THREE.BoxGeometry(0.7, 0.02, 0.04)
  const shockGeo = new THREE.TorusGeometry(1, 0.05, 4, 32)
  const shared = {
    white: toonMat(0xf8fafc, 0.4),
    dark: toonMat(0x334155, 0.5, 0.4),
    glass: new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.55 }),
  }
  const deckMat = toonMat(0x1e2547, 0.6, 0.3)
  const pylonMat = toonMat(0x94a3b8, 0.4, 0.5)
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false })
  const streakMat = new THREE.MeshBasicMaterial({ color: 0xffcd56, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending })
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffc12e })

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity

  players.forEach((p, i) => {
    const row = Math.floor(i / cols)
    const rowStart = row * cols
    const countInRow = Math.min(cols, n - rowStart)
    const col = i - rowStart
    const cx = (col - (countInRow - 1) / 2) * spacingX
    const cz = (row - (rows - 1) / 2) * spacingZ
    const center = new THREE.Vector3(cx, 0, cz)
    minX = Math.min(minX, cx - ARENA_W / 2)
    maxX = Math.max(maxX, cx + ARENA_W / 2)
    minZ = Math.min(minZ, cz - ARENA_D / 2)
    maxZ = Math.max(maxZ, cz + ARENA_D / 2)

    const holder = new THREE.Group()
    holder.position.copy(center)
    root.add(holder)
    const group = new THREE.Group()
    holder.add(group)

    const deck = new THREE.Mesh(deckGeo, deckMat)
    deck.position.y = -0.16
    deck.receiveShadow = true
    group.add(deck)
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x24386b, roughness: 0.8, metalness: 0.1, emissive: 0x000000 })
    const floor = new THREE.Mesh(floorGeo, floorMat)
    floor.userData.skipDetailedPbr = true // clean hangar deck; the theme's rusty plate hid the ship and the wind
    floor.rotation.x = -Math.PI / 2
    floor.position.y = 0.0
    floor.receiveShadow = true
    group.add(floor)
    group.add(new THREE.LineSegments(gridGeo, gridMat))

    const borderMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(p.hex), emissive: new THREE.Color(p.hex), emissiveIntensity: 0.55, roughness: 0.4 })
    for (const sz of [-1, 1]) {
      const rail = new THREE.Mesh(railGeoX, borderMat)
      rail.position.set(0, 0.06, sz * (ARENA_D / 2 + 0.09))
      group.add(rail)
    }
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(railGeoZ, borderMat)
      rail.position.set(sx * (ARENA_W / 2 + 0.09), 0.06, 0)
      group.add(rail)
    }

    // 起點發射環
    const startRing = new THREE.Mesh(startGeo, new THREE.MeshBasicMaterial({ color: 0x4cc9f0, transparent: true, opacity: 0.6, side: THREE.DoubleSide }))
    startRing.rotation.x = -Math.PI / 2
    startRing.position.y = 0.02
    group.add(startRing)

    // 對接站：地面平台 + 支柱 + 飛行平面上的對位光環 + 指示燈
    const pad = new THREE.Group()
    group.add(pad)
    const padDiscMat = new THREE.MeshStandardMaterial({ color: 0x14532d, emissive: 0x3ddc84, emissiveIntensity: 0.25, roughness: 0.5, flatShading: true })
    const disc = new THREE.Mesh(padDiscGeo, padDiscMat)
    disc.position.y = 0.06
    disc.receiveShadow = true
    pad.add(disc)
    const crossMat = new THREE.MeshBasicMaterial({ color: 0xa7f3d0 })
    const c1 = new THREE.Mesh(padCrossGeo, crossMat)
    c1.position.y = 0.13
    const c2 = c1.clone()
    c2.rotation.y = Math.PI / 2
    pad.add(c1, c2)
    const padRingMat = new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.85 })
    const padRing = new THREE.Mesh(padRingGeo, padRingMat)
    padRing.rotation.x = Math.PI / 2
    padRing.position.y = FLY_Y
    pad.add(padRing)
    const padLights: THREE.MeshStandardMaterial[] = []
    for (let k = 0; k < PAD_LIGHTS; k++) {
      const a = (k / PAD_LIGHTS) * Math.PI * 2 - Math.PI / 2
      const lm = new THREE.MeshStandardMaterial({ color: 0x1f2937, emissive: 0x000000, roughness: 0.3 })
      const light = new THREE.Mesh(lightGeo, lm)
      light.position.set(Math.cos(a) * (PAD_R * S + 0.05), FLY_Y + 0.08, Math.sin(a) * (PAD_R * S + 0.05))
      pad.add(light)
      if (k % 2 === 0) {
        const pylon = new THREE.Mesh(pylonGeo, pylonMat)
        pylon.position.set(Math.cos(a) * (PAD_R * S + 0.05), (FLY_Y + 0.05) / 2, Math.sin(a) * (PAD_R * S + 0.05))
        pad.add(pylon)
      }
      padLights.push(lm)
    }
    // 小行星（最多 2 顆，依關卡重新擺放）
    const asteroids: THREE.Mesh[] = []
    for (let k = 0; k < 2; k++) {
      const a = new THREE.Mesh(asteroidGeo, asteroidMat)
      a.castShadow = true
      a.visible = false
      group.add(a)
      asteroids.push(a)
    }

    // 太陽風流線與方向箭頭
    const windGroup = new THREE.Group()
    windGroup.visible = false
    group.add(windGroup)
    const windStreaks: THREE.Mesh[] = []
    for (let k = 0; k < 12; k++) {
      const st = new THREE.Mesh(streakGeo, streakMat)
      st.position.y = FLY_Y + 0.35
      windGroup.add(st)
      windStreaks.push(st)
    }
    const windArrow = new THREE.Group()
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.1), arrowMat)
    shaft.position.x = -0.1
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 3), arrowMat)
    head.rotation.z = -Math.PI / 2
    head.position.x = 0.3
    windArrow.add(shaft, head)
    windArrow.position.set(-ARENA_W / 2 + 0.7, 0.3, ARENA_D / 2 - 0.6)
    windGroup.add(windArrow)

    // 太空船
    const ship = new THREE.Group()
    group.add(ship)
    const built = buildShip(p.hex, shared)
    const shipModel = new THREE.Group()
    shipModel.add(built.model)
    ship.add(shipModel)
    const speedRingMat = new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    const speedRing = new THREE.Mesh(speedRingGeo, speedRingMat)
    speedRing.rotation.x = -Math.PI / 2
    speedRing.visible = false
    ship.add(speedRing)
    const shipShadow = new THREE.Mesh(shadowGeo, shadowMat)
    shipShadow.rotation.x = -Math.PI / 2
    group.add(shipShadow)

    // 尾焰粒子池（預先建立，重複使用）
    const flames: FlameParticle[] = []
    for (let k = 0; k < FLAME_POOL; k++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffbe3b, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
      const mesh = new THREE.Mesh(flameGeo, mat)
      mesh.visible = false
      group.add(mesh)
      flames.push({ mesh, mat, life: 0, maxLife: 0.3, vx: 0, vz: 0 })
    }

    const shockMat = new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
    const shock = new THREE.Mesh(shockGeo, shockMat)
    shock.rotation.x = -Math.PI / 2
    shock.visible = false
    group.add(shock)

    arenas.set(p.id, {
      playerId: p.id,
      center,
      group,
      floorMat,
      borderMat,
      startRing,
      pad,
      padDiscMat,
      padRingMat,
      padLights,
      asteroids,
      windGroup,
      windStreaks,
      windArrow,
      ship,
      shipModel,
      hullMat: built.hullMat,
      flame: built.flame,
      flameMat: built.flameMat,
      speedRing,
      speedRingMat,
      shipShadow,
      flames,
      shock,
      shockMat,
      shockAge: 99,
      shockColor: 0x3ddc84,
      stageShown: -1,
    })
  })

  // ── 3. 頒獎台（太空站平台） ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 95))
  root.add(podium.group)

  // ── 4. 相機：數值搜尋讓所有甲板落在畫面安全區（頂部倒數條與底部排名條之間） ──
  const center = new THREE.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2)
  const camLook = new THREE.Vector3(center.x, 0, center.z + 0.4)
  const pitch = THREE.MathUtils.degToRad(62)
  const tmpCam = new THREE.PerspectiveCamera(40, 16 / 9, 0.2, 400)
  const corners = [
    new THREE.Vector3(minX - 0.3, 0, minZ - 1.4),
    new THREE.Vector3(maxX + 0.3, 0, minZ - 1.4),
    new THREE.Vector3(minX - 0.3, 0.3, maxZ + 0.3),
    new THREE.Vector3(maxX + 0.3, 0.3, maxZ + 0.3),
  ]
  const v = new THREE.Vector3()
  let lo = 4
  let hi = 120
  for (let it = 0; it < 30; it++) {
    const mid = (lo + hi) / 2
    tmpCam.position.set(camLook.x, camLook.y + Math.sin(pitch) * mid, camLook.z + Math.cos(pitch) * mid)
    tmpCam.lookAt(camLook)
    tmpCam.updateMatrixWorld()
    let ok = true
    for (const c of corners) {
      v.copy(c).project(tmpCam)
      if (Math.abs(v.x) > 0.95 || v.y > 0.74 || v.y < -0.72) ok = false
    }
    if (ok) hi = mid
    else lo = mid
  }
  const dist = hi
  const camPos = new THREE.Vector3(camLook.x, camLook.y + Math.sin(pitch) * dist, camLook.z + Math.cos(pitch) * dist)
  const introCamPos = new THREE.Vector3(camLook.x - dist * 0.35, dist * 0.25, camLook.z + dist * 0.9)
  const introCamLook = camLook.clone()

  return {
    root,
    arenas,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    center,
    updateAmbient(dt, t) {
      stars.rotation.y += dt * 0.004
      starMat.opacity = 0.85 + 0.1 * Math.sin(t * 1.7)
      planets.forEach((pm, i) => (pm.rotation.y += dt * (0.05 + i * 0.03)))
    },
  }
}
