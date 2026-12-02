import * as THREE from 'three'
import { three } from '@/sdk'
import { ARENA_R, CAR_R, CX, CY, WARN_BAND } from './logic'

/** 2D 邏輯像素 → 3D 世界單位 */
export const S = 1 / 40
/** 舞台地板高度（遊樂園草地在 y = 0） */
export const STAGE_Y = 1.2
export const ARENA_W = ARENA_R * S
const WARN_W = WARN_BAND * S
/** 車身尺寸與邏輯碰撞半徑一致 */
export const CAR_W = CAR_R * S

export function toWorldX(x: number) {
  return (x - CX) * S
}
export function toWorldZ(y: number) {
  return (y - CY) * S
}

function toonMat(color: number, roughness = 0.55, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

interface FxParticle {
  mesh: THREE.Mesh
  vx: number
  vy: number
  vz: number
  spin: number
  life: number
  maxLife: number
  gravity: number
  baseScale: number
}

/** 共用幾何＋共用材質的粒子池（排氣火焰、煙塵），不在每幀 new 物件 */
class FxPool {
  private free: THREE.Mesh[] = []
  private live: FxParticle[] = []

  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, size: number) {
    for (let i = 0; i < size; i++) {
      const m = new THREE.Mesh(geo, mat)
      m.visible = false
      parent.add(m)
      this.free.push(m)
    }
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, gravity: number, scale: number) {
    const mesh = this.free.pop()
    if (!mesh) return
    mesh.visible = true
    mesh.position.set(x, y, z)
    mesh.scale.setScalar(scale)
    this.live.push({ mesh, vx, vy, vz, spin: 6, life: 0, maxLife: life, gravity, baseScale: scale })
  }

  update(dt: number) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i]
      p.life += dt
      if (p.life >= p.maxLife) {
        p.mesh.visible = false
        this.free.push(p.mesh)
        this.live.splice(i, 1)
        continue
      }
      p.vy += p.gravity * dt
      p.vx *= Math.exp(-3 * dt)
      p.vz *= Math.exp(-3 * dt)
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y += p.vy * dt
      p.mesh.position.z += p.vz * dt
      p.mesh.rotation.x += p.spin * dt
      p.mesh.rotation.y += p.spin * 0.6 * dt
      const k = p.life / p.maxLife
      p.mesh.scale.setScalar(Math.max(0.05, p.baseScale * (1 - k * 0.85)))
    }
  }
}

interface Ripple {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  life: number
  maxLife: number
  r0: number
  r1: number
  active: boolean
}

/** 地板上擴散的衝擊波圓環 */
class RipplePool {
  private items: Ripple[] = []

  constructor(parent: THREE.Object3D, size: number) {
    const geo = new THREE.RingGeometry(0.8, 1, 32)
    geo.rotateX(-Math.PI / 2)
    for (let i = 0; i < size; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.visible = false
      parent.add(mesh)
      this.items.push({ mesh, mat, life: 0, maxLife: 1, r0: 0.2, r1: 2, active: false })
    }
  }

  spawn(x: number, y: number, z: number, color: number, r0: number, r1: number, life: number) {
    const it = this.items.find((r) => !r.active) ?? this.items[0]
    it.active = true
    it.life = 0
    it.maxLife = life
    it.r0 = r0
    it.r1 = r1
    it.mat.color.setHex(color)
    it.mesh.position.set(x, y, z)
    it.mesh.visible = true
  }

  update(dt: number) {
    for (const it of this.items) {
      if (!it.active) continue
      it.life += dt
      const k = it.life / it.maxLife
      if (k >= 1) {
        it.active = false
        it.mesh.visible = false
        continue
      }
      it.mesh.scale.setScalar(it.r0 + (it.r1 - it.r0) * (1 - (1 - k) * (1 - k)))
      it.mat.opacity = 0.85 * (1 - k)
    }
  }
}

export interface CarRig {
  /** 整台車（世界座標，rotation.y = 車頭朝向） */
  root: THREE.Group
  /** 車身彈動樞紐 */
  bodyPivot: THREE.Group
  /** 角色坐的位置 */
  seat: THREE.Group
  antennaBall: THREE.Mesh
  antennaMat: THREE.MeshStandardMaterial
  headMat: THREE.MeshStandardMaterial
  dashGlow: THREE.Mesh
  shield: THREE.Mesh
  /** 彈簧狀態：垂直壓縮與前後俯仰 */
  bounce: number
  bounceV: number
  pitch: number
  pitchV: number
}

/** 建立一台低多邊形碰碰車（車頭朝 +Z） */
function createCar(hex: string, shared: SharedCarMats): CarRig {
  const color = new THREE.Color(hex)
  const root = new THREE.Group()
  const bodyPivot = new THREE.Group()
  root.add(bodyPivot)
  const R = CAR_W

  // 厚實橡膠防撞圈
  const bumper = new THREE.Mesh(shared.bumperGeo, shared.rubberMat)
  bumper.rotation.x = Math.PI / 2
  bumper.position.y = 0.32
  bumper.scale.set(R, R * 1.08, 1)
  bumper.castShadow = true
  bodyPivot.add(bumper)

  // 底盤
  const chassis = new THREE.Mesh(shared.chassisGeo, shared.chassisMat)
  chassis.position.y = 0.3
  chassis.scale.set(R * 0.95, 1, R * 1.02)
  chassis.receiveShadow = true
  bodyPivot.add(chassis)

  // 玩家色車殼（前段車頭＋側板）
  const shellMat = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.18, flatShading: true })
  const hood = new THREE.Mesh(shared.hoodGeo, shellMat)
  hood.position.set(0, 0.62, R * 0.45)
  hood.castShadow = true
  bodyPivot.add(hood)
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(shared.panelGeo, shellMat)
    panel.position.set(side * R * 0.72, 0.62, -R * 0.1)
    panel.castShadow = true
    bodyPivot.add(panel)
  }
  const back = new THREE.Mesh(shared.backGeo, shellMat)
  back.position.set(0, 0.85, -R * 0.62)
  back.castShadow = true
  bodyPivot.add(back)

  // 白色賽車條紋
  const stripe = new THREE.Mesh(shared.stripeGeo, shared.whiteMat)
  stripe.position.set(0, 0.92, R * 0.45)
  bodyPivot.add(stripe)

  // 車頭燈
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff9c4, emissive: 0xfff3a0, emissiveIntensity: 0.6, roughness: 0.2 })
  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(shared.lampGeo, headMat)
    lamp.position.set(side * R * 0.36, 0.66, R * 0.93)
    bodyPivot.add(lamp)
  }

  // 方向盤
  const wheel = new THREE.Mesh(shared.wheelGeo, shared.darkMat)
  wheel.position.set(0, 1.05, R * 0.2)
  wheel.rotation.x = -0.9
  bodyPivot.add(wheel)

  // 座位（角色坐這裡）
  const seat = new THREE.Group()
  seat.position.set(0, 0.2, -R * 0.12)
  bodyPivot.add(seat)

  // 車尾導電天線（碰碰車招牌特徵）
  const pole = new THREE.Mesh(shared.poleGeo, shared.metalMat)
  pole.position.set(0, 2.0, -R * 0.82)
  bodyPivot.add(pole)
  const antennaMat = new THREE.MeshStandardMaterial({ color: 0xff5ca8, emissive: 0xff5ca8, emissiveIntensity: 0.6, roughness: 0.3 })
  const antennaBall = new THREE.Mesh(shared.ballGeo, antennaMat)
  antennaBall.position.set(0, 3.25, -R * 0.82)
  bodyPivot.add(antennaBall)

  // 衝刺光圈＋無敵護盾
  const dashGlow = new THREE.Mesh(shared.glowGeo, shared.glowMat)
  dashGlow.position.y = 0.06
  dashGlow.visible = false
  root.add(dashGlow)
  const shield = new THREE.Mesh(shared.shieldGeo, shared.shieldMat)
  shield.position.y = 1.0
  shield.visible = false
  root.add(shield)

  return { root, bodyPivot, seat, antennaBall, antennaMat, headMat, dashGlow, shield, bounce: 0, bounceV: 0, pitch: 0, pitchV: 0 }
}

interface SharedCarMats {
  bumperGeo: THREE.BufferGeometry
  chassisGeo: THREE.BufferGeometry
  hoodGeo: THREE.BufferGeometry
  panelGeo: THREE.BufferGeometry
  backGeo: THREE.BufferGeometry
  stripeGeo: THREE.BufferGeometry
  lampGeo: THREE.BufferGeometry
  wheelGeo: THREE.BufferGeometry
  poleGeo: THREE.BufferGeometry
  ballGeo: THREE.BufferGeometry
  glowGeo: THREE.BufferGeometry
  shieldGeo: THREE.BufferGeometry
  rubberMat: THREE.Material
  chassisMat: THREE.Material
  whiteMat: THREE.Material
  darkMat: THREE.Material
  metalMat: THREE.Material
  glowMat: THREE.Material
  shieldMat: THREE.Material
}

export interface BumperSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  cars: Map<string, CarRig>
  respawnRing: THREE.Mesh
  respawnMat: THREE.MeshBasicMaterial
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introPos: THREE.Vector3
  introLook: THREE.Vector3
  exhaust(x: number, y: number, z: number, vx: number, vz: number): void
  dust(x: number, y: number, z: number, count: number): void
  ripple(x: number, z: number, color: number, r0: number, r1: number, life: number, y?: number): void
  updateAmbient(dt: number, t: number): void
}

/**
 * 建立 071 碰碰車：陽光遊樂園＋架高圓形碰碰車舞台（低矮防撞圍欄、跑馬燈）。
 */
export function buildBumperScene(players: { id: string; hex: string }[], random: () => number): BumperSceneRefs {
  const root = new THREE.Group()

  // ── 1. 遊樂園草地與步道 ──
  const grass = new THREE.Mesh(new THREE.CircleGeometry(240, 40), toonMat(0x6fcf6a, 0.92))
  grass.rotation.x = -Math.PI / 2
  grass.receiveShadow = true
  root.add(grass)

  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_W + 6, ARENA_W + 6.5, 0.08, 40), toonMat(0xf5deb3, 0.85))
  plaza.position.y = 0.04
  plaza.receiveShadow = true
  root.add(plaza)

  // ── 2. 架高圓形舞台 ──
  const stageBase = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_W + 0.5, ARENA_W + 0.9, STAGE_Y, 40), toonMat(0x5a4e96, 0.5, 0.2))
  stageBase.position.y = STAGE_Y / 2
  stageBase.receiveShadow = true
  stageBase.castShadow = true
  root.add(stageBase)

  const floorY = STAGE_Y + 0.005
  const floor = new THREE.Mesh(new THREE.CircleGeometry(ARENA_W, 48), toonMat(0x3a4384, 0.45, 0.25))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = floorY
  floor.receiveShadow = true
  root.add(floor)

  // 交替扇區地板格紋
  const sectorMat = new THREE.MeshStandardMaterial({ color: 0x4f5aa6, roughness: 0.45, metalness: 0.25, flatShading: true })
  for (let i = 0; i < 12; i += 2) {
    const sec = new THREE.Mesh(new THREE.CircleGeometry(ARENA_W - WARN_W, 6, (i / 12) * Math.PI * 2, Math.PI / 6), sectorMat)
    sec.rotation.x = -Math.PI / 2
    sec.position.y = floorY + 0.004
    sec.receiveShadow = true
    root.add(sec)
  }

  // 同心軌道線
  const trackMat = new THREE.MeshBasicMaterial({ color: 0xa0d2ff, transparent: true, opacity: 0.3, depthWrite: false })
  for (const rr of [115, 230, 340]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(rr * S - 0.04, rr * S + 0.04, 48), trackMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = floorY + 0.008
    root.add(ring)
  }

  // 中央重生區徽章＋星星
  const badge = new THREE.Mesh(new THREE.CircleGeometry(78 * S, 32), new THREE.MeshStandardMaterial({ color: 0x2c6e9c, emissive: 0x4cc9f0, emissiveIntensity: 0.25, roughness: 0.4 }))
  badge.rotation.x = -Math.PI / 2
  badge.position.y = floorY + 0.01
  root.add(badge)
  const starShape = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const r = i % 2 === 0 ? 36 * S : 16 * S
    if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  const star = new THREE.Mesh(new THREE.ShapeGeometry(starShape), new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffd23f, emissiveIntensity: 0.35 }))
  star.rotation.x = -Math.PI / 2
  star.position.y = floorY + 0.015
  root.add(star)

  // 邊緣黃黑警戒帶
  const warnYellow = new THREE.MeshStandardMaterial({ color: 0xffc629, roughness: 0.5, flatShading: true })
  const warnDark = new THREE.MeshStandardMaterial({ color: 0x1d1930, roughness: 0.6, flatShading: true })
  for (let i = 0; i < 36; i++) {
    const seg = new THREE.Mesh(
      new THREE.RingGeometry(ARENA_W - WARN_W, ARENA_W, 2, 1, (i / 36) * Math.PI * 2, (Math.PI * 2) / 36),
      i % 2 === 0 ? warnYellow : warnDark,
    )
    seg.rotation.x = -Math.PI / 2
    seg.position.y = floorY + 0.012
    seg.receiveShadow = true
    root.add(seg)
  }

  // 低矮防撞圍欄（膝蓋高，車子撞太猛會飛過去）
  const railMat = toonMat(0xff5ca8, 0.4, 0.1)
  const rail = new THREE.Mesh(new THREE.TorusGeometry(ARENA_W + 0.35, 0.22, 6, 64), railMat)
  rail.rotation.x = Math.PI / 2
  rail.position.y = STAGE_Y + 0.42
  rail.castShadow = true
  root.add(rail)
  const postMat = toonMat(0xffffff, 0.4)
  const postGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.45, 6)
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2
    const post = new THREE.Mesh(postGeo, postMat)
    post.position.set(Math.cos(a) * (ARENA_W + 0.35), STAGE_Y + 0.22, Math.sin(a) * (ARENA_W + 0.35))
    root.add(post)
  }

  // 跑馬燈泡（亮／暗兩組材質輪流切換）
  const BULB_COLORS = [0xff5ca8, 0xffd23f, 0x4cc9f0, 0x3ddc84]
  const litMats = BULB_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9, roughness: 0.3 }))
  const dimMat = new THREE.MeshStandardMaterial({ color: 0x3b3466, roughness: 0.5 })
  const bulbGeo = new THREE.SphereGeometry(0.15, 8, 6)
  const bulbs: THREE.Mesh[] = []
  for (let i = 0; i < 28; i++) {
    const a = ((i + 0.5) / 28) * Math.PI * 2
    const b = new THREE.Mesh(bulbGeo, litMats[i % 4])
    b.position.set(Math.cos(a) * (ARENA_W + 0.35), STAGE_Y + 0.7, Math.sin(a) * (ARENA_W + 0.35))
    root.add(b)
    bulbs.push(b)
  }

  // 階梯
  for (let k = 0; k < 3; k++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(3, 0.4, 0.7), toonMat(0x7b6fc0, 0.6))
    step.scale.y = k + 1
    step.position.set(0, ((k + 1) * 0.4) / 2, ARENA_W + 2.3 - k * 0.7)
    step.receiveShadow = true
    root.add(step)
  }

  // ── 3. 遊樂園佈景：摩天輪、帳篷、氣球柱、樹 ──
  const wheelGroup = new THREE.Group()
  wheelGroup.position.set(-22, 13, -34)
  root.add(wheelGroup)
  const wheelSpin = new THREE.Group()
  wheelGroup.add(wheelSpin)
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(10, 0.35, 6, 32), toonMat(0xffffff, 0.4))
  wheelSpin.add(wheelRim)
  const spokeGeo = new THREE.BoxGeometry(0.18, 20, 0.18)
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.Mesh(spokeGeo, toonMat(0xe2e8f0, 0.5))
    sp.rotation.z = (i * Math.PI) / 6
    wheelSpin.add(sp)
  }
  const gondolas: THREE.Mesh[] = []
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    const gd = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.4), toonMat(BULB_COLORS[i % 4], 0.45))
    gd.position.set(Math.cos(a) * 10, Math.sin(a) * 10, 0)
    wheelSpin.add(gd)
    gondolas.push(gd)
  }
  const legMat = toonMat(0x94a3b8, 0.5, 0.2)
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 15, 6), legMat)
    leg.position.set(side * 3.5, -6.2, 0)
    leg.rotation.z = side * 0.23
    wheelGroup.add(leg)
  }

  const tentSpots: [number, number, number][] = [
    [20, -30, 0xff4d6d],
    [32, -18, 0x3a86ff],
    [-34, -10, 0xffd23f],
    [28, 8, 0x2ec27e],
  ]
  for (const [tx, tz, tc] of tentSpots) {
    const tent = new THREE.Group()
    const baseT = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 3, 8), toonMat(0xffffff, 0.6))
    baseT.position.y = 1.5
    const roofT = new THREE.Mesh(new THREE.ConeGeometry(3.6, 3, 8), toonMat(tc, 0.5))
    roofT.position.y = 4.5
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 4), toonMat(0xffd23f, 0.4))
    flag.position.y = 6.4
    tent.add(baseT, roofT, flag)
    tent.position.set(tx, 0, tz)
    tent.traverse((o) => (o.castShadow = true))
    root.add(tent)
  }

  root.add(three.createBalloonPost(-ARENA_W - 4, -4, 0))
  root.add(three.createBalloonPost(ARENA_W + 4, -4, 2))
  root.add(three.createBalloonPost(-ARENA_W - 3, 6, 4))
  root.add(three.createBalloonPost(ARENA_W + 3, 6, 1))
  const treeSpots: [number, number, number][] = [
    [-ARENA_W - 9, -14, 1.3],
    [ARENA_W + 9, -16, 1.2],
    [-6, -ARENA_W - 12, 1.4],
    [10, -ARENA_W - 14, 1.25],
    [-ARENA_W - 10, 10, 1.1],
    [ARENA_W + 11, 14, 1.15],
  ]
  for (const [x, z, s] of treeSpots) root.add(three.createTree(x, z, s))

  const cloudMat = toonMat(0xffffff, 0.9)
  const clouds: { g: THREE.Group; speed: number }[] = []
  for (let i = 0; i < 7; i++) {
    const cg = new THREE.Group()
    for (let k = 0; k < 3; k++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(k === 1 ? 1.9 : 1.3, 1), cloudMat)
      puff.position.set((k - 1) * 1.5, k === 1 ? 0.4 : 0, 0)
      puff.scale.set(1.2, 0.7, 0.9)
      cg.add(puff)
    }
    cg.position.set(-50 + i * 15 + random() * 4, 20 + (i % 3) * 3, -45 - (i % 3) * 8)
    root.add(cg)
    clouds.push({ g: cg, speed: 0.6 + (i % 4) * 0.25 })
  }

  // ── 4. 每位玩家一台碰碰車 ──
  const glowGeo = new THREE.RingGeometry(CAR_W * 1.1, CAR_W * 1.45, 28)
  glowGeo.rotateX(-Math.PI / 2)
  const shared: SharedCarMats = {
    bumperGeo: new THREE.TorusGeometry(1, 0.24, 6, 18),
    chassisGeo: new THREE.CylinderGeometry(1, 1, 0.3, 14),
    hoodGeo: new THREE.BoxGeometry(CAR_W * 1.3, 0.55, CAR_W * 0.85),
    panelGeo: new THREE.BoxGeometry(0.28, 0.6, CAR_W * 1.1),
    backGeo: new THREE.BoxGeometry(CAR_W * 1.35, 1.1, 0.4),
    stripeGeo: new THREE.BoxGeometry(0.22, 0.03, CAR_W * 0.86),
    lampGeo: new THREE.SphereGeometry(0.12, 8, 6),
    wheelGeo: new THREE.TorusGeometry(0.22, 0.05, 5, 10),
    poleGeo: new THREE.CylinderGeometry(0.05, 0.05, 2.5, 5),
    ballGeo: new THREE.SphereGeometry(0.16, 8, 6),
    glowGeo,
    shieldGeo: new THREE.IcosahedronGeometry(CAR_W * 1.45, 1),
    rubberMat: toonMat(0x232334, 0.75),
    chassisMat: toonMat(0x475569, 0.5, 0.3),
    whiteMat: toonMat(0xffffff, 0.4),
    darkMat: toonMat(0x1e293b, 0.5),
    metalMat: toonMat(0xd8e2ff, 0.3, 0.5),
    glowMat: new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.85, depthWrite: false }),
    shieldMat: new THREE.MeshStandardMaterial({ color: 0xaef0ff, emissive: 0x4cc9f0, emissiveIntensity: 0.4, transparent: true, opacity: 0.28, flatShading: true, depthWrite: false }),
  }
  const cars = new Map<string, CarRig>()
  for (const p of players) {
    const rig = createCar(p.hex, shared)
    root.add(rig.root)
    cars.set(p.id, rig)
  }

  // 中央重生光圈
  const respawnMat = new THREE.MeshBasicMaterial({ color: 0x4cc9f0, transparent: true, opacity: 0, depthWrite: false })
  const respawnRing = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.55, 32), respawnMat)
  respawnRing.rotation.x = -Math.PI / 2
  respawnRing.position.y = floorY + 0.03
  root.add(respawnRing)

  // ── 5. 特效池 ──
  const fxGroup = new THREE.Group()
  root.add(fxGroup)
  const flamePool = new FxPool(
    fxGroup,
    new THREE.OctahedronGeometry(0.2, 0),
    new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff7b29, emissiveIntensity: 0.9, roughness: 0.3, flatShading: true }),
    120,
  )
  const dustPool = new FxPool(
    fxGroup,
    new THREE.DodecahedronGeometry(0.28, 0),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.95, transparent: true, opacity: 0.85 }),
    60,
  )
  const ripples = new RipplePool(fxGroup, 14)

  // ── 6. 頒獎台 ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 95))
  root.add(podium.group)

  // ── 7. 相機（俯角 50° 把整個圓形舞台框進畫面，底部留給排名條） ──
  const pitch = THREE.MathUtils.degToRad(50)
  const dist = 32
  const camLook = new THREE.Vector3(0, STAGE_Y, 1.8)
  const camPos = new THREE.Vector3(0, camLook.y + Math.sin(pitch) * dist, camLook.z + Math.cos(pitch) * dist)
  const introPos = new THREE.Vector3(-16, 24, 36)
  const introLook = new THREE.Vector3(-4, 4, -10)

  let chaseStep = -1

  return {
    root,
    podium,
    cars,
    respawnRing,
    respawnMat,
    camPos,
    camLook,
    introPos,
    introLook,
    exhaust(x, y, z, vx, vz) {
      flamePool.spawn(x + (random() - 0.5) * 0.3, y, z + (random() - 0.5) * 0.3, vx, 0.6 + random() * 0.8, vz, 0.28, 0, 0.8 + random() * 0.8)
    },
    dust(x, y, z, count) {
      for (let i = 0; i < count; i++) {
        const a = random() * Math.PI * 2
        const sp = 1.5 + random() * 3
        dustPool.spawn(x, y + 0.3, z, Math.cos(a) * sp, 1.5 + random() * 2.5, Math.sin(a) * sp, 0.55 + random() * 0.3, -5, 0.8 + random() * 0.9)
      }
    },
    ripple(x, z, color, r0, r1, life, y = floorY + 0.04) {
      ripples.spawn(x, y, z, color, r0, r1, life)
    },
    updateAmbient(dt: number, t: number) {
      const step = Math.floor(t * 7)
      if (step !== chaseStep) {
        chaseStep = step
        bulbs.forEach((b, i) => (b.material = (i + step) % 2 === 0 ? litMats[i % 4] : dimMat))
      }
      wheelSpin.rotation.z += dt * 0.12
      for (const gd of gondolas) gd.rotation.z = -wheelSpin.rotation.z
      for (const c of clouds) {
        c.g.position.x += c.speed * dt
        if (c.g.position.x > 70) c.g.position.x = -70
      }
      flamePool.update(dt)
      dustPool.update(dt)
      ripples.update(dt)
    },
  }
}
