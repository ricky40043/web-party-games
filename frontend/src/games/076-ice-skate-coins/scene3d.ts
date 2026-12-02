import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { ARENA_CORNER_R, ARENA_CX, ARENA_CY, ARENA_H, ARENA_W, DIAMOND_VALUE, SNOWBALL_RADIUS } from './logic'

/** 邏輯座標（px）→ 世界座標（公尺）比例 */
export const WS = 1 / 60
export const RINK_W = ARENA_W * WS
export const RINK_D = ARENA_H * WS
export const RINK_R = ARENA_CORNER_R * WS
export const CHAR_SCALE = 1.18
export const RING_SEGS = 40
export const MAX_MARKS = 260

export function toWorldX(lx: number) {
  return (lx - ARENA_CX) * WS
}
export function toWorldZ(ly: number) {
  return (ly - ARENA_CY) * WS
}

function toonMat(color: number, roughness = 0.6, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape()
  const x = -w / 2
  const y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}

function roundedRectPath(w: number, h: number, r: number): THREE.Path {
  const s = new THREE.Path()
  const x = -w / 2
  const y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}

export interface PickupRig {
  kind: 'coin' | 'diamond'
  group: THREE.Group
  lift: THREE.Group
  spinner: THREE.Object3D
  glow: THREE.Mesh
  glowMat: THREE.MeshBasicMaterial
  ring: THREE.Mesh | null
  ringGeo: THREE.RingGeometry | null
}

export interface SnowballRig {
  group: THREE.Group
  ball: THREE.Mesh
  danger: THREE.Group
}

export interface SkaterFxRig {
  stars: THREE.Group
  shadow: THREE.Mesh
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

export interface IceSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  snowballs: SnowballRig[]
  skaterFx: Map<string, SkaterFxRig>
  rings: RingFx[]
  marks: THREE.InstancedMesh
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  acquirePickup(kind: 'coin' | 'diamond'): PickupRig
  releasePickup(rig: PickupRig): void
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

function createPine(x: number, z: number, s: number, trunkMat: THREE.Material, leafMat: THREE.Material, snowMat: THREE.Material) {
  const g = new THREE.Group()
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.0, 6), trunkMat)
  trunk.position.y = 0.5
  g.add(trunk)
  const tiers: [number, number, number][] = [
    [1.5, 1.6, 1.4],
    [1.15, 1.4, 2.3],
    [0.8, 1.2, 3.1],
  ]
  for (const [r, h, y] of tiers) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), leafMat)
    leaf.position.y = y
    g.add(leaf)
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, h * 0.4, 7), snowMat)
    cap.position.y = y + h * 0.32
    g.add(cap)
  }
  g.position.set(x, 0, z)
  g.scale.setScalar(s)
  g.traverse((o) => (o.castShadow = true))
  return g
}

/**
 * 076 溜冰撿幣：冬日冰湖（亮面冰層、反光條紋、冰場標線、白色護欄、邊緣雪堆、雪松、飄雪）
 */
export function buildIceScene(players: RosterPlayer[]): IceSceneRefs {
  const root = new THREE.Group()

  // ── 1. 雪地與遠景雪丘 ──
  const snowMat = toonMat(0xf4f9ff, 0.9)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), snowMat)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.3
  ground.receiveShadow = true
  root.add(ground)
  const hillMat = toonMat(0xe6f0fb, 0.9)
  for (const [hx, hz, hr, hh] of [
    [-40, -40, 18, 7],
    [-10, -48, 22, 9],
    [26, -44, 20, 8],
    [48, -26, 16, 6.5],
    [-52, -10, 15, 6],
  ]) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(hr, 1), hillMat)
    hill.scale.set(1.2, hh / hr, 0.9)
    hill.position.set(hx, -2, hz)
    root.add(hill)
  }

  // ── 2. 冰面：深藍湖底 + 半透明亮面冰層 + 反光條紋 ──
  const rinkShape = roundedRectShape(RINK_W, RINK_D, RINK_R)
  const lakeBed = new THREE.Mesh(new THREE.ShapeGeometry(rinkShape, 12), toonMat(0x5fb4e6, 0.5))
  lakeBed.rotation.x = -Math.PI / 2
  lakeBed.position.y = -0.12
  root.add(lakeBed)
  const iceMat = new THREE.MeshStandardMaterial({
    color: 0xd8f3ff,
    roughness: 0.06,
    metalness: 0.35,
    transparent: true,
    opacity: 0.88,
    emissive: 0x9fdcff,
    emissiveIntensity: 0.12,
  })
  const ice = new THREE.Mesh(new THREE.ShapeGeometry(rinkShape, 12), iceMat)
  ice.rotation.x = -Math.PI / 2
  ice.position.y = 0
  ice.receiveShadow = true
  root.add(ice)

  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false })
  const shineGeo = new THREE.PlaneGeometry(2.2, RINK_D * 1.1)
  const shines: THREE.Mesh[] = []
  for (let i = -3; i <= 3; i++) {
    const m = new THREE.Mesh(shineGeo, shineMat)
    m.rotation.x = -Math.PI / 2
    m.rotation.z = -0.55
    m.position.set(i * 5.3, 0.012, 0)
    m.scale.x = i % 2 === 0 ? 1 : 0.5
    root.add(m)
    shines.push(m)
  }
  // 條紋超出冰面的部分用雪堆蓋住；再用冰面外圈遮罩避免露出
  const maskShape = new THREE.Shape()
  maskShape.moveTo(-40, -30)
  maskShape.lineTo(40, -30)
  maskShape.lineTo(40, 30)
  maskShape.lineTo(-40, 30)
  maskShape.lineTo(-40, -30)
  maskShape.holes.push(roundedRectPath(RINK_W, RINK_D, RINK_R))
  const mask = new THREE.Mesh(new THREE.ShapeGeometry(maskShape, 12), snowMat)
  mask.rotation.x = -Math.PI / 2
  mask.position.y = 0.02
  mask.receiveShadow = true
  root.add(mask)

  // 冰場標線
  const redLine = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.32, depthWrite: false })
  const blueLine = new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.32, depthWrite: false })
  const addLine = (x: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.13, RINK_D), mat)
    m.rotation.x = -Math.PI / 2
    m.position.set(x, 0.01, 0)
    root.add(m)
  }
  addLine(0, redLine)
  addLine(-RINK_W * 0.26, blueLine)
  addLine(RINK_W * 0.26, blueLine)
  const cc = new THREE.Mesh(new THREE.RingGeometry(145 * WS - 0.06, 145 * WS + 0.06, 48), blueLine)
  cc.rotation.x = -Math.PI / 2
  cc.position.y = 0.011
  root.add(cc)
  const ccDot = new THREE.Mesh(new THREE.CircleGeometry(14 * WS, 16), blueLine)
  ccDot.rotation.x = -Math.PI / 2
  ccDot.position.y = 0.011
  root.add(ccDot)
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    const r = new THREE.Mesh(new THREE.RingGeometry(78 * WS - 0.04, 78 * WS + 0.04, 32), redLine)
    r.rotation.x = -Math.PI / 2
    r.position.set(sx * (RINK_W / 2 - 320 * WS), 0.011, sz * (RINK_D / 2 - 230 * WS))
    root.add(r)
  }

  // ── 3. 白色護欄（擠出圓角框）＋藍色扶手 ──
  const wallShape = roundedRectShape(RINK_W + 0.5, RINK_D + 0.5, RINK_R + 0.25)
  wallShape.holes.push(roundedRectPath(RINK_W, RINK_D, RINK_R))
  const wallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: 0.55, bevelEnabled: false, curveSegments: 10 })
  const wall = new THREE.Mesh(wallGeo, toonMat(0xffffff, 0.4))
  wall.rotation.x = -Math.PI / 2
  wall.castShadow = true
  wall.receiveShadow = true
  root.add(wall)
  const railShape = roundedRectShape(RINK_W + 0.56, RINK_D + 0.56, RINK_R + 0.28)
  railShape.holes.push(roundedRectPath(RINK_W - 0.06, RINK_D - 0.06, RINK_R - 0.03))
  const rail = new THREE.Mesh(
    new THREE.ExtrudeGeometry(railShape, { depth: 0.1, bevelEnabled: false, curveSegments: 10 }),
    toonMat(0x3b82f6, 0.35, 0.1),
  )
  rail.rotation.x = -Math.PI / 2
  rail.position.y = 0.55
  root.add(rail)

  // ── 4. 邊緣雪堆（InstancedMesh）──
  const pts = roundedRectPath(RINK_W + 2.0, RINK_D + 2.0, RINK_R + 1.0).getSpacedPoints(70)
  const moundGeo = new THREE.DodecahedronGeometry(0.9, 1)
  const mounds = new THREE.InstancedMesh(moundGeo, toonMat(0xffffff, 0.85), pts.length * 2)
  const tmp = new THREE.Object3D()
  let mi = 0
  pts.forEach((p, i) => {
    for (let k = 0; k < 2; k++) {
      const out = k * 1.1 + ((i * 7) % 3) * 0.2
      const len = Math.hypot(p.x, p.y) || 1
      tmp.position.set(p.x + (p.x / len) * out, -0.15, -(p.y + (p.y / len) * out))
      const s = 0.7 + ((i * 13 + k * 5) % 7) * 0.09
      tmp.scale.set(s * 1.3, s * 0.6, s)
      tmp.rotation.set(0, i * 1.7, 0)
      tmp.updateMatrix()
      mounds.setMatrixAt(mi++, tmp.matrix)
    }
  })
  mounds.count = mi
  mounds.castShadow = true
  mounds.receiveShadow = true
  root.add(mounds)

  // ── 5. 雪松、氣球柱、雪人 ──
  const trunkMat = toonMat(0x5c3a21, 0.8)
  const leafMat = toonMat(0x1e5c4a, 0.8)
  const capMat = toonMat(0xf0f9ff, 0.8)
  for (const [x, z, s] of [
    [-20, -11, 1.1],
    [-23.5, -3, 0.95],
    [-21.5, 5, 1.05],
    [20.5, -11, 1.1],
    [23.5, -2, 0.95],
    [22, 6, 1.05],
    [-12, -13.5, 0.95],
    [-4, -14.5, 1.1],
    [5, -14, 1.0],
    [13, -13.5, 1.05],
    [-27, -14, 1.25],
    [27, -14, 1.2],
  ]) {
    root.add(createPine(x, z, s, trunkMat, leafMat, capMat))
  }
  root.add(three.createBalloonPost(-RINK_W / 2 - 2.2, RINK_D / 2 + 1.6, 2))
  root.add(three.createBalloonPost(RINK_W / 2 + 2.2, RINK_D / 2 + 1.6, 5))
  const snowman = new THREE.Group()
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 1), toonMat(0xffffff, 0.7))
  body.position.y = 0.7
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.52, 1), toonMat(0xffffff, 0.7))
  head.position.y = 1.75
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.4, 5), toonMat(0xff8c1a))
  nose.rotation.x = Math.PI / 2
  nose.position.set(0, 1.75, 0.55)
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.45, 8), toonMat(0xef4444))
  hat.position.y = 2.25
  snowman.add(body, head, nose, hat)
  snowman.position.set(-RINK_W / 2 - 3.2, 0, -RINK_D / 2 - 0.8)
  snowman.rotation.y = 0.6
  snowman.traverse((o) => (o.castShadow = true))
  root.add(snowman)

  // 飄雪（Points，每幀只改座標）
  const flakeN = 220
  const flakePos = new Float32Array(flakeN * 3)
  const flakeSpd = new Float32Array(flakeN)
  for (let i = 0; i < flakeN; i++) {
    flakePos[i * 3] = ((i * 97) % 600) / 10 - 30
    flakePos[i * 3 + 1] = ((i * 53) % 180) / 10
    flakePos[i * 3 + 2] = ((i * 71) % 400) / 10 - 22
    flakeSpd[i] = 0.8 + ((i * 31) % 10) / 10
  }
  const flakeGeo = new THREE.BufferGeometry()
  flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3))
  const flakes = new THREE.Points(
    flakeGeo,
    new THREE.PointsMaterial({ color: 0xffffff, size: 0.18, transparent: true, opacity: 0.85, depthWrite: false }),
  )
  root.add(flakes)

  // ── 6. 冰刀刮痕（InstancedMesh，隨時間變細消失）──
  const markGeo = new THREE.PlaneGeometry(1, 1)
  markGeo.rotateX(-Math.PI / 2)
  const marks = new THREE.InstancedMesh(
    markGeo,
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }),
    MAX_MARKS,
  )
  marks.count = 0
  marks.frustumCulled = false
  root.add(marks)

  // ── 7. 雪球障礙 ──
  const sbR = SNOWBALL_RADIUS * WS
  const sbGeo = new THREE.IcosahedronGeometry(sbR, 1)
  const sbMat = toonMat(0xf8fbff, 0.65)
  const dotGeo = new THREE.IcosahedronGeometry(sbR * 0.22, 0)
  const dotMat = toonMat(0xa5cdf7, 0.6)
  const dashGeo = new THREE.BoxGeometry(0.22, 0.03, 0.07)
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.6, depthWrite: false })
  const snowballs: SnowballRig[] = []
  for (let i = 0; i < 3; i++) {
    const group = new THREE.Group()
    const ball = new THREE.Mesh(sbGeo, sbMat)
    ball.castShadow = true
    for (let k = 0; k < 5; k++) {
      const d = new THREE.Mesh(dotGeo, dotMat)
      const a = k * 1.3
      d.position.set(Math.cos(a) * sbR * 0.85, Math.sin(a * 1.7) * sbR * 0.5, Math.sin(a) * sbR * 0.85)
      ball.add(d)
    }
    ball.position.y = sbR
    group.add(ball)
    const danger = new THREE.Group()
    const dr = sbR + 9 * WS
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2
      const m = new THREE.Mesh(dashGeo, dashMat)
      m.position.set(Math.cos(a) * dr, 0.03, Math.sin(a) * dr)
      m.rotation.y = -a + Math.PI / 2
      danger.add(m)
    }
    group.add(danger)
    group.visible = false
    root.add(group)
    snowballs.push({ group, ball, danger })
  }

  // ── 8. 金幣與冰鑽 ──
  const coinGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.1, 14)
  coinGeo.rotateX(Math.PI / 2)
  const coinMat = new THREE.MeshStandardMaterial({
    color: 0xffbe0b,
    emissive: 0xffa000,
    emissiveIntensity: 0.6,
    metalness: 0.65,
    roughness: 0.25,
    flatShading: true,
  })
  const emblemGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.12, 6)
  emblemGeo.rotateX(Math.PI / 2)
  const emblemMat = toonMat(0xe09a00, 0.35, 0.6)
  const glowGeo = new THREE.CircleGeometry(0.6, 20)
  const diamondGeo = new THREE.OctahedronGeometry(0.42, 0)
  const diamondMat = new THREE.MeshStandardMaterial({
    color: 0x9ae6ff,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.75,
    metalness: 0.2,
    roughness: 0.08,
    flatShading: true,
    transparent: true,
    opacity: 0.92,
  })
  const diamondBadge = makeBadge(`+${DIAMOND_VALUE}`, '#0284c7')
  const pool: Record<'coin' | 'diamond', PickupRig[]> = { coin: [], diamond: [] }

  const createPickup = (kind: 'coin' | 'diamond'): PickupRig => {
    const group = new THREE.Group()
    const lift = new THREE.Group()
    group.add(lift)
    const glowMat = new THREE.MeshBasicMaterial({
      color: kind === 'diamond' ? 0x38bdf8 : 0xffc82d,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    })
    const glow = new THREE.Mesh(glowGeo, glowMat)
    glow.rotation.x = -Math.PI / 2
    glow.position.y = 0.03
    group.add(glow)
    let spinner: THREE.Object3D
    let ring: THREE.Mesh | null = null
    let ringGeo: THREE.RingGeometry | null = null
    if (kind === 'coin') {
      const spin = new THREE.Group()
      const c = new THREE.Mesh(coinGeo, coinMat)
      c.castShadow = true
      spin.add(c, new THREE.Mesh(emblemGeo, emblemMat))
      spin.position.y = 0.62
      lift.add(spin)
      spinner = spin
      group.scale.setScalar(1.35)
    } else {
      const d = new THREE.Mesh(diamondGeo, diamondMat)
      d.scale.set(1, 1.35, 1)
      d.position.y = 0.85
      d.castShadow = true
      lift.add(d)
      spinner = d
      const badge = new THREE.Sprite(diamondBadge)
      badge.scale.set(0.95, 0.48, 1)
      badge.position.set(0.6, 1.75, 0)
      lift.add(badge)
      ringGeo = new THREE.RingGeometry(0.68, 0.8, RING_SEGS, 1, Math.PI / 2, Math.PI * 2)
      ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.95, depthWrite: false }),
      )
      ring.rotation.x = -Math.PI / 2
      ring.scale.x = -1
      ring.position.y = 0.045
      group.add(ring)
      group.scale.setScalar(1.3)
    }
    root.add(group)
    return { kind, group, lift, spinner, glow, glowMat, ring, ringGeo }
  }

  // ── 9. 角色暈眩星星、冰面倒影陰影 ──
  const skaterFx = new Map<string, SkaterFxRig>()
  const starGeo = new THREE.OctahedronGeometry(0.13, 0)
  const starMat = new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffb300, emissiveIntensity: 0.9, flatShading: true })
  const shadowGeo = new THREE.CircleGeometry(0.62, 18)
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x1e5f91, transparent: true, opacity: 0.18, depthWrite: false })
  players.forEach((p) => {
    const stars = new THREE.Group()
    for (let k = 0; k < 3; k++) {
      const s = new THREE.Mesh(starGeo, starMat)
      const a = (k / 3) * Math.PI * 2
      s.position.set(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5)
      stars.add(s)
    }
    stars.position.y = 2.35
    stars.visible = false
    const shadow = new THREE.Mesh(shadowGeo, shadowMat)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.015
    root.add(shadow)
    skaterFx.set(p.id, { stars, shadow })
  })

  // ── 10. 擴散光環池 ──
  const ringGeo = new THREE.RingGeometry(0.86, 1.0, 40)
  const rings: RingFx[] = []
  for (let i = 0; i < 18; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
    const mesh = new THREE.Mesh(ringGeo, mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = 0.06
    mesh.visible = false
    root.add(mesh)
    rings.push({ mesh, mat, at: 0, life: 0.55, r0: 0.4, r1: 2, active: false })
  }

  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  root.add(podium.group)

  const camLook = new THREE.Vector3(0, 0, 2.2)
  const camPos = new THREE.Vector3(0, 22.5, 22)
  const introCamPos = new THREE.Vector3(-18, 26, 30)
  const introCamLook = new THREE.Vector3(0, 0, -1.5)

  return {
    root,
    podium,
    snowballs,
    skaterFx,
    rings,
    marks,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    acquirePickup(kind) {
      const rig = pool[kind].pop() ?? createPickup(kind)
      rig.group.visible = true
      return rig
    },
    releasePickup(rig) {
      rig.group.visible = false
      pool[rig.kind].push(rig)
    },
    updateAmbient(dt, t) {
      // 冰面反光條紋緩慢流動
      for (let i = 0; i < shines.length; i++) {
        shines[i].position.x = (i - 3) * 5.3 + Math.sin(t * 0.4 + i) * 0.6
      }
      shineMat.opacity = 0.18 + 0.06 * Math.sin(t * 1.3)
      iceMat.emissiveIntensity = 0.1 + 0.04 * Math.sin(t * 0.9)
      // 飄雪
      if (dt > 0) {
        for (let i = 0; i < flakeN; i++) {
          flakePos[i * 3 + 1] -= flakeSpd[i] * dt
          flakePos[i * 3] += Math.sin(t + i) * 0.3 * dt
          if (flakePos[i * 3 + 1] < 0) flakePos[i * 3 + 1] = 18
        }
        flakeGeo.attributes.position.needsUpdate = true
      }
    },
  }
}
