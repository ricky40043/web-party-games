import * as THREE from 'three'
import { three } from '@/sdk'
import { CX, CY, START_R, WARN_BAND } from './logic'

/** 2D 邏輯像素 → 3D 世界單位 */
export const S = 1 / 40
/** 冰台頂面高度（水面在 y = 0） */
export const ICE_TOP = 0.55
export const ICE_R0 = START_R * S
const WARN_W = WARN_BAND * S

export function toWorldX(x: number) {
  return (x - CX) * S
}
export function toWorldZ(y: number) {
  return (y - CY) * S
}

function toonMat(color: number, roughness = 0.6, metalness = 0.04) {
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
  /** 沉入水面以下才結束（碎冰） */
  sink: boolean
}

/**
 * 共用幾何＋共用材質的小型粒子池（水花、碎冰、雪霧），不在每幀 new 物件。
 */
class FxPool {
  private free: THREE.Mesh[] = []
  private live: FxParticle[] = []

  constructor(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    size: number,
    castShadow = false,
  ) {
    for (let i = 0; i < size; i++) {
      const m = new THREE.Mesh(geo, mat)
      m.visible = false
      m.castShadow = castShadow
      parent.add(m)
      this.free.push(m)
    }
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, gravity: number, scale: number, sink = false) {
    const mesh = this.free.pop()
    if (!mesh) return
    mesh.visible = true
    mesh.position.set(x, y, z)
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3)
    mesh.scale.setScalar(scale)
    this.live.push({ mesh, vx, vy, vz, spin: (Math.random() - 0.5) * 8, life: 0, maxLife: life, gravity, baseScale: scale, sink })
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
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y += p.vy * dt
      p.mesh.position.z += p.vz * dt
      p.mesh.rotation.x += p.spin * dt
      p.mesh.rotation.z += p.spin * 0.7 * dt
      if (p.sink) {
        // 碎冰：漂離後慢慢沉入海裡
        p.vx *= Math.exp(-1.2 * dt)
        p.vz *= Math.exp(-1.2 * dt)
      }
      const k = p.life / p.maxLife
      const s = p.baseScale * (k > 0.6 ? Math.max(0.05, (1 - k) / 0.4) : 1)
      p.mesh.scale.setScalar(s)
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

/** 水面／冰面上擴散的圓環（落水漣漪、衝撞衝擊波） */
class RipplePool {
  private items: Ripple[] = []

  constructor(parent: THREE.Object3D, size: number) {
    const geo = new THREE.RingGeometry(0.82, 1, 32)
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
      const ease = 1 - (1 - k) * (1 - k)
      it.mesh.scale.setScalar(it.r0 + (it.r1 - it.r0) * ease)
      it.mat.opacity = 0.85 * (1 - k)
    }
  }
}

export interface PlayerRig {
  /** 腳下玩家色圓環＋方向箭頭 */
  base: THREE.Group
  ringMat: THREE.MeshStandardMaterial
  arrow: THREE.Mesh
  arrowMat: THREE.MeshStandardMaterial
  dashGlow: THREE.Mesh
}

export interface IceSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  rigs: Map<string, PlayerRig>
  /** 依目前冰台半徑（世界單位）回傳相機目標 */
  cameraFor(radius: number): { pos: THREE.Vector3; look: THREE.Vector3 }
  introPos: THREE.Vector3
  introLook: THREE.Vector3
  setIceRadius(r: number, shrinking: boolean, t: number): void
  splash(x: number, z: number): void
  iceBurst(x: number, z: number, count: number): void
  snowPuff(x: number, z: number, vx: number, vz: number): void
  ripple(x: number, z: number, color: number, r0: number, r1: number, life: number, y?: number): void
  breakEdge(r: number, count: number): void
  updateAmbient(dt: number, t: number): void
}

/**
 * 建立 059 冰原推推樂：陽光冰海、漂浮圓形冰台、遠方冰山與浮冰。
 */
export function buildIceScene(players: { id: string; hex: string }[], random: () => number): IceSceneRefs {
  const root = new THREE.Group()

  // ── 1. 冰海（中央低多邊形波浪＋外圍靜態海面） ──
  const seaMat = new THREE.MeshStandardMaterial({ color: 0x1e8fd6, roughness: 0.32, metalness: 0.12, flatShading: true })
  const seaGeo = new THREE.PlaneGeometry(110, 110, 36, 36)
  seaGeo.rotateX(-Math.PI / 2)
  const seaPos = seaGeo.attributes.position as THREE.BufferAttribute
  const seaBase = new Float32Array(seaPos.count * 2)
  for (let i = 0; i < seaPos.count; i++) {
    seaBase[i * 2] = seaPos.getX(i)
    seaBase[i * 2 + 1] = seaPos.getZ(i)
  }
  const sea = new THREE.Mesh(seaGeo, seaMat)
  sea.receiveShadow = true
  root.add(sea)

  const outerSea = new THREE.Mesh(new THREE.CircleGeometry(260, 40), toonMat(0x1a84c7, 0.4, 0.1))
  outerSea.rotation.x = -Math.PI / 2
  outerSea.position.y = -0.25
  root.add(outerSea)

  // ── 2. 主冰台（半徑 1 的圓柱，依目前半徑縮放） ──
  const iceGroup = new THREE.Group()
  root.add(iceGroup)
  const iceSideMat = toonMat(0x7cc8ec, 0.35, 0.08)
  const iceTopMat = toonMat(0xeefaff, 0.5, 0.02)
  const iceHeight = 1.6
  const iceDisc = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.92, iceHeight, 30, 1), [iceSideMat, iceTopMat, iceSideMat])
  iceDisc.position.y = ICE_TOP - iceHeight / 2
  iceDisc.receiveShadow = true
  iceGroup.add(iceDisc)

  // 冰面亮帶與中央雪花標記（與冰台一起縮放）
  const decoGroup = new THREE.Group()
  decoGroup.position.y = ICE_TOP + 0.005
  iceGroup.add(decoGroup)
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false })
  const shine = new THREE.Mesh(new THREE.CircleGeometry(1, 24), shineMat)
  shine.rotation.x = -Math.PI / 2
  shine.scale.set(0.5, 0.16, 1)
  shine.rotation.z = 0.5
  shine.position.set(-0.25, 0.002, -0.3)
  decoGroup.add(shine)

  const flakeMat = toonMat(0x9ad6f2, 0.5)
  for (let k = 0; k < 3; k++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.04, 0.22), flakeMat)
    bar.rotation.y = (k * Math.PI) / 3
    bar.position.y = ICE_TOP + 0.02
    iceGroup.add(bar)
  }

  // 邊緣警戒虛線（固定像素寬度 → 每幀重新擺放）
  const warnMat = new THREE.MeshStandardMaterial({ color: 0x46a0d2, emissive: 0x000000, roughness: 0.4, transparent: true, opacity: 0.75 })
  const warnDashGeo = new THREE.BoxGeometry(0.55, 0.04, 0.14)
  const warnDashes: THREE.Mesh[] = []
  for (let i = 0; i < 40; i++) {
    const d = new THREE.Mesh(warnDashGeo, warnMat)
    iceGroup.add(d)
    warnDashes.push(d)
  }

  // 邊緣冰裂紋（貼著冰台外緣往內延伸）
  const crackMat = new THREE.MeshStandardMaterial({ color: 0x4d9cc9, emissive: 0x000000, roughness: 0.5 })
  const crackGeo = new THREE.BoxGeometry(1, 0.03, 0.08)
  const cracks: { mesh: THREE.Mesh; angle: number; len: number; bend: number }[] = []
  for (let i = 0; i < 20; i++) {
    const m = new THREE.Mesh(crackGeo, crackMat)
    iceGroup.add(m)
    cracks.push({ mesh: m, angle: (i / 20) * Math.PI * 2 + (random() - 0.5) * 0.14, len: 0.65 + random() * 0.85, bend: (random() - 0.5) * 0.45 })
  }

  // 外緣參差冰晶（讓邊界像碎裂冰塊）
  const rimGeo = new THREE.DodecahedronGeometry(0.42, 0)
  const rimMat = toonMat(0xd6f3ff, 0.4, 0.05)
  const rimBits: { mesh: THREE.Mesh; angle: number; s: number }[] = []
  for (let i = 0; i < 36; i++) {
    const m = new THREE.Mesh(rimGeo, rimMat)
    const s = 0.55 + random() * 0.6
    m.scale.set(s * 1.2, s * 0.6, s)
    m.rotation.set(random() * 3, random() * 3, random() * 3)
    m.receiveShadow = true
    iceGroup.add(m)
    rimBits.push({ mesh: m, angle: (i / 36) * Math.PI * 2 + (random() - 0.5) * 0.08, s })
  }

  // ── 3. 背景浮冰、冰山、雪山、白雲 ──
  const floeMat = toonMat(0xdff5ff, 0.55)
  const floeSideMat = toonMat(0x8fd3f0, 0.45)
  const floes: { mesh: THREE.Mesh; phase: number; baseY: number }[] = []
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + random() * 0.3
    const d = ICE_R0 + 5 + random() * 18
    const r = 0.7 + random() * 1.3
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, 0.5, 6), [floeSideMat, floeMat, floeSideMat])
    m.position.set(Math.cos(a) * d * 1.25, 0.08, Math.sin(a) * d * 0.9 - 2)
    m.rotation.y = random() * Math.PI
    m.receiveShadow = true
    root.add(m)
    floes.push({ mesh: m, phase: random() * Math.PI * 2, baseY: 0.08 })
  }

  const bergMat = toonMat(0xf4fbff, 0.6)
  const bergBlue = toonMat(0xa5ddf5, 0.5)
  const bergSpots: [number, number, number][] = [
    [-42, -48, 7],
    [-18, -60, 10],
    [12, -58, 8.5],
    [38, -50, 9],
    [-55, -18, 6],
    [56, -14, 6.5],
  ]
  for (const [bx, bz, bh] of bergSpots) {
    const g = new THREE.Group()
    const peak = new THREE.Mesh(new THREE.ConeGeometry(bh * 0.75, bh, 6), bergMat)
    peak.position.y = bh / 2 - 0.5
    peak.rotation.y = random()
    const side = new THREE.Mesh(new THREE.ConeGeometry(bh * 0.5, bh * 0.65, 5), bergBlue)
    side.position.set(bh * 0.55, bh * 0.3 - 0.5, bh * 0.2)
    g.add(peak, side)
    g.position.set(bx, 0, bz)
    root.add(g)
  }

  const mountainMat = toonMat(0xe2f1fb, 0.8)
  for (let i = 0; i < 7; i++) {
    const h = 22 + random() * 16
    const m = new THREE.Mesh(new THREE.ConeGeometry(h * 0.9, h, 5), mountainMat)
    m.position.set(-120 + i * 40, h / 2 - 2, -125 - random() * 15)
    root.add(m)
  }

  const cloudMat = toonMat(0xffffff, 0.9)
  const clouds: { g: THREE.Group; speed: number }[] = []
  for (let i = 0; i < 8; i++) {
    const cg = new THREE.Group()
    for (let k = 0; k < 3; k++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(k === 1 ? 1.9 : 1.3, 1), cloudMat)
      puff.position.set((k - 1) * 1.5, k === 1 ? 0.4 : 0, 0)
      puff.scale.set(1.2, 0.7, 0.9)
      cg.add(puff)
    }
    cg.position.set(-55 + i * 14, 17 + (i % 3) * 3, -38 - (i % 3) * 9)
    root.add(cg)
    clouds.push({ g: cg, speed: 0.6 + (i % 4) * 0.25 })
  }

  // ── 4. 每位玩家腳下的玩家色圓環＋方向箭頭＋衝撞光圈 ──
  const rigs = new Map<string, PlayerRig>()
  const ringGeo = new THREE.RingGeometry(0.72, 0.98, 24)
  ringGeo.rotateX(-Math.PI / 2)
  const arrowGeo = new THREE.ConeGeometry(0.26, 0.6, 3)
  arrowGeo.rotateX(Math.PI / 2) // 尖端朝 +Z
  const glowGeo = new THREE.RingGeometry(1.0, 1.32, 28)
  glowGeo.rotateX(-Math.PI / 2)
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.85, depthWrite: false })
  for (const p of players) {
    const color = new THREE.Color(p.hex)
    const base = new THREE.Group()
    const ringMat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.4 })
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.position.y = 0.02
    base.add(ring)
    const arrowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.4, flatShading: true })
    const arrow = new THREE.Mesh(arrowGeo, arrowMat)
    arrow.scale.y = 0.35
    arrow.position.set(0, 0.06, 1.25)
    base.add(arrow)
    const dashGlow = new THREE.Mesh(glowGeo, glowMat)
    dashGlow.position.y = 0.03
    dashGlow.visible = false
    base.add(dashGlow)
    root.add(base)
    rigs.set(p.id, { base, ringMat, arrow, arrowMat, dashGlow })
  }

  // ── 5. 特效池 ──
  const fxGroup = new THREE.Group()
  root.add(fxGroup)
  const dropletPool = new FxPool(
    fxGroup,
    new THREE.IcosahedronGeometry(0.14, 0),
    new THREE.MeshStandardMaterial({ color: 0xbfeaff, emissive: 0x5cc8ff, emissiveIntensity: 0.25, roughness: 0.2, flatShading: true }),
    160,
  )
  const chunkPool = new FxPool(fxGroup, new THREE.DodecahedronGeometry(0.32, 0), toonMat(0xd2f1ff, 0.35, 0.05), 60, true)
  const puffPool = new FxPool(
    fxGroup,
    new THREE.DodecahedronGeometry(0.2, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, transparent: true, opacity: 0.85 }),
    90,
  )
  const ripples = new RipplePool(fxGroup, 16)

  // ── 6. 頒獎台（遠處冰島上） ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0.1, 95))
  root.add(podium.group)

  // ── 7. 相機 ──
  const cameraFor = (radius: number) => {
    const k = Math.max(0.55, Math.min(1, (radius + 1.2) / (ICE_R0 + 1.2)))
    const dist = 31 * k
    const pitch = THREE.MathUtils.degToRad(50)
    const look = new THREE.Vector3(0, 0.5, 1.8 * k)
    const pos = new THREE.Vector3(0, look.y + Math.sin(pitch) * dist, look.z + Math.cos(pitch) * dist)
    return { pos, look }
  }
  const introPos = new THREE.Vector3(14, 26, 34)
  const introLook = new THREE.Vector3(0, 0.5, -1)

  let iceR = ICE_R0

  return {
    root,
    podium,
    rigs,
    cameraFor,
    introPos,
    introLook,
    setIceRadius(r: number, shrinking: boolean, t: number) {
      iceR = r
      iceDisc.scale.set(r, 1, r)
      decoGroup.scale.set(r, 1, r)
      const warnR = Math.max(0, r - WARN_W)
      const pulse = shrinking ? 0.55 + 0.35 * Math.sin(t * 7) : 0
      warnMat.color.setHex(shrinking ? 0xff5c6e : 0x46a0d2)
      warnMat.emissive.setHex(shrinking ? 0xff2d4a : 0x000000)
      warnMat.emissiveIntensity = pulse
      const dashCount = warnDashes.length
      const circumference = Math.PI * 2 * warnR
      const showDash = warnR > 0.3
      for (let i = 0; i < dashCount; i++) {
        const d = warnDashes[i]
        const a = (i / dashCount) * Math.PI * 2
        d.visible = showDash
        d.position.set(Math.cos(a) * warnR, ICE_TOP + 0.02, Math.sin(a) * warnR)
        d.rotation.y = -a + Math.PI / 2
        d.scale.x = Math.min(1, (circumference / dashCount) * 0.5 / 0.55)
      }
      crackMat.color.setHex(shrinking ? 0xff6e82 : 0x4d9cc9)
      crackMat.emissive.setHex(shrinking ? 0xff3355 : 0x000000)
      crackMat.emissiveIntensity = shrinking ? 0.35 + 0.25 * Math.sin(t * 6) : 0
      for (const c of cracks) {
        const len = Math.min(c.len, r * 0.22)
        const a = c.angle + c.bend * 0.3
        const mid = r - len / 2
        c.mesh.position.set(Math.cos(a) * mid, ICE_TOP + 0.015, Math.sin(a) * mid)
        c.mesh.rotation.y = -a + c.bend
        c.mesh.scale.x = len
      }
      for (const b of rimBits) {
        b.mesh.position.set(Math.cos(b.angle) * (r - 0.05), ICE_TOP - 0.12, Math.sin(b.angle) * (r - 0.05))
        const s = Math.min(1, r / 4) * b.s
        b.mesh.scale.set(s * 1.2, s * 0.6, s)
      }
    },
    splash(x: number, z: number) {
      for (let i = 0; i < 34; i++) {
        const a = random() * Math.PI * 2
        const sp = 1.2 + random() * 3.2
        dropletPool.spawn(x, 0.15, z, Math.cos(a) * sp, 5 + random() * 6, Math.sin(a) * sp, 0.7 + random() * 0.5, -16, 0.8 + random() * 0.9)
      }
      // 中央水柱
      for (let i = 0; i < 10; i++) {
        dropletPool.spawn(x + (random() - 0.5) * 0.4, 0.2, z + (random() - 0.5) * 0.4, (random() - 0.5) * 0.8, 9 + random() * 4, (random() - 0.5) * 0.8, 0.9, -16, 1.3)
      }
      ripples.spawn(x, 0.25, z, 0xe6f8ff, 0.4, 3.8, 1.0)
      ripples.spawn(x, 0.25, z, 0x8be0ff, 0.2, 2.4, 0.7)
    },
    iceBurst(x: number, z: number, count: number) {
      for (let i = 0; i < count; i++) {
        const a = random() * Math.PI * 2
        const sp = 1.5 + random() * 3
        puffPool.spawn(x, ICE_TOP + 0.6, z, Math.cos(a) * sp, 1.2 + random() * 2.5, Math.sin(a) * sp, 0.4 + random() * 0.2, -6, 0.8 + random() * 0.8)
      }
    },
    snowPuff(x: number, z: number, vx: number, vz: number) {
      puffPool.spawn(x + (random() - 0.5) * 0.4, ICE_TOP + 0.15, z + (random() - 0.5) * 0.4, vx, 0.6 + random() * 0.8, vz, 0.32, -2, 0.7 + random() * 0.7)
    },
    ripple(x: number, z: number, color: number, r0: number, r1: number, life: number, y = ICE_TOP + 0.04) {
      ripples.spawn(x, y, z, color, r0, r1, life)
    },
    breakEdge(r: number, count: number) {
      for (let i = 0; i < count; i++) {
        const a = random() * Math.PI * 2
        const cx = Math.cos(a)
        const cz = Math.sin(a)
        const sp = 0.6 + random() * 0.9
        chunkPool.spawn(cx * (r + 0.15), ICE_TOP - 0.1, cz * (r + 0.15), cx * sp, 0.3 + random() * 0.6, cz * sp, 1.4 + random() * 0.5, -1.4, 0.8 + random() * 0.9, true)
        // 碎裂瞬間的小冰屑
        for (let k = 0; k < 3; k++) {
          dropletPool.spawn(cx * r, ICE_TOP, cz * r, cx * (1 + random() * 2), 2 + random() * 2, cz * (1 + random() * 2), 0.45, -14, 0.6)
        }
      }
    },
    updateAmbient(dt: number, t: number) {
      // 低多邊形波浪（flatShading 由片元著色器求法線，不必重算 normals）
      for (let i = 0; i < seaPos.count; i++) {
        const x = seaBase[i * 2]
        const z = seaBase[i * 2 + 1]
        const d = Math.hypot(x, z)
        // 冰台底下保持平靜，避免穿模
        const damp = d < iceR + 0.5 ? 0.25 : 1
        seaPos.setY(i, (Math.sin(x * 0.42 + t * 1.3) * 0.12 + Math.cos(z * 0.36 + t * 1.05) * 0.1) * damp)
      }
      seaPos.needsUpdate = true

      for (const f of floes) {
        f.mesh.position.y = f.baseY + Math.sin(t * 1.4 + f.phase) * 0.08
        f.mesh.rotation.z = Math.sin(t * 0.9 + f.phase) * 0.04
      }
      for (const c of clouds) {
        c.g.position.x += c.speed * dt
        if (c.g.position.x > 70) c.g.position.x = -70
      }
      dropletPool.update(dt)
      chunkPool.update(dt)
      puffPool.update(dt)
      ripples.update(dt)
    },
  }
}
