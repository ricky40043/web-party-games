import * as THREE from 'three'
import { three } from '@/sdk'
import { CX, CY, START_R, WARN_BAND, WAVE_R } from './logic'

/** 2D 邏輯像素 → 3D 世界單位 */
export const S = 1 / 40
/** 能量舞台頂面高度（雲海在下方） */
export const STAGE_TOP = 0
export const ARENA_R0 = START_R * S
const WARN_W = WARN_BAND * S

export const NEON = [0x00f5ff, 0xff5ca8, 0xffd23f, 0xa855f7]

export function toWorldX(x: number) {
  return (x - CX) * S
}
export function toWorldZ(y: number) {
  return (y - CY) * S
}

function toonMat(color: number, roughness = 0.55, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 柔和放射光暈貼圖（光波光暈 sprite 共用） */
function createGlowTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  let g: CanvasRenderingContext2D | null = null
  try {
    g = c.getContext('2d')
  } catch {
    g = null
  }
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(0.3, 'rgba(255,255,255,0.65)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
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

/** 共用幾何＋材質的粒子池，不在每幀 new 物件 */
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
    this.live.push({ mesh, vx, vy, vz, spin: 7, life: 0, maxLife: life, gravity, baseScale: scale })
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
      p.vx *= Math.exp(-3.2 * dt)
      p.vz *= Math.exp(-3.2 * dt)
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y += p.vy * dt
      p.mesh.position.z += p.vz * dt
      p.mesh.rotation.x += p.spin * dt
      p.mesh.rotation.y += p.spin * 0.6 * dt
      const k = p.life / p.maxLife
      p.mesh.scale.setScalar(Math.max(0.05, p.baseScale * (1 - k)))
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

class RipplePool {
  private items: Ripple[] = []

  constructor(parent: THREE.Object3D, size: number) {
    const geo = new THREE.RingGeometry(0.8, 1, 32)
    geo.rotateX(-Math.PI / 2)
    for (let i = 0; i < size; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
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
      it.mat.opacity = 0.95 * (1 - k)
    }
  }
}

/** 一顆飛行中的光波（發光能量球＋拖尾光束＋光暈 sprite） */
export interface WaveRig {
  group: THREE.Group
  coreMat: THREE.MeshStandardMaterial
  shellMat: THREE.MeshBasicMaterial
  trailMat: THREE.MeshBasicMaterial
  glowMat: THREE.SpriteMaterial
  shell: THREE.Mesh
  waveId: number | null
}

export interface PlayerRig {
  base: THREE.Group
  ringMat: THREE.MeshStandardMaterial
  arrowMat: THREE.MeshStandardMaterial
  aim: THREE.Group
}

export interface WaveSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  rigs: Map<string, PlayerRig>
  wavePool: WaveRig[]
  cameraFor(radius: number): { pos: THREE.Vector3; look: THREE.Vector3 }
  introPos: THREE.Vector3
  introLook: THREE.Vector3
  setArenaRadius(r: number, t: number): void
  shards(x: number, y: number, z: number, count: number): void
  ripple(x: number, z: number, color: number, r0: number, r1: number, life: number, y?: number): void
  updateAmbient(dt: number, t: number): void
}

/**
 * 建立 081 光波對決：雲海上方的霓虹圓形能量舞台（會隨時間縮小）。
 */
export function buildWaveScene(players: { id: string; hex: string }[], random: () => number): WaveSceneRefs {
  const root = new THREE.Group()

  // ── 1. 雲海與遠方浮島 ──
  const cloudMat = toonMat(0xffffff, 0.9)
  const cloudMat2 = toonMat(0xe0e7ff, 0.9)
  const cloudGeo = new THREE.DodecahedronGeometry(1, 1)
  const seaClouds: { m: THREE.Mesh; phase: number; y: number }[] = []
  for (let i = 0; i < 70; i++) {
    const a = random() * Math.PI * 2
    const d = 4 + random() * 60
    const s = 3 + random() * 5
    const m = new THREE.Mesh(cloudGeo, i % 3 === 0 ? cloudMat2 : cloudMat)
    m.scale.set(s * 1.4, s * 0.55, s)
    m.userData.skipDetailedPbr = true // a cloud, not a boulder
    const y = -15 - random() * 4
    m.position.set(Math.cos(a) * d * 1.3, y, Math.sin(a) * d - 8)
    root.add(m)
    seaClouds.push({ m, phase: random() * Math.PI * 2, y })
  }
  const cloudFloor = new THREE.Mesh(new THREE.CircleGeometry(260, 32), toonMat(0xb9cdf0, 0.95))
  cloudFloor.rotation.x = -Math.PI / 2
  cloudFloor.userData.skipDetailedPbr = true
  cloudFloor.position.y = -17
  root.add(cloudFloor)

  const islands: { g: THREE.Group; phase: number; y: number }[] = []
  const rockMat = toonMat(0x8b6b5c, 0.8)
  const isleGrass = toonMat(0x4ade80, 0.8)
  for (const [x, y, z, s] of [
    [-34, -2, -30, 1.4],
    [30, 1, -36, 1.7],
    [-44, -5, 2, 1.1],
    [46, -4, -4, 1.2],
  ] as [number, number, number, number][]) {
    const g = new THREE.Group()
    const rock = new THREE.Mesh(new THREE.ConeGeometry(3 * s, 5 * s, 6), rockMat)
    rock.rotation.x = Math.PI
    rock.position.y = -2.5 * s
    const top = new THREE.Mesh(new THREE.CylinderGeometry(3 * s, 3 * s, 0.6, 6), isleGrass)
    g.add(rock, top)
    const tree = three.createTree(0.6 * s, 0, s * 0.8)
    tree.position.y = 0.3
    g.add(tree)
    g.position.set(x, y, z)
    root.add(g)
    islands.push({ g, phase: random() * 6, y })
  }

  // ── 2. 霓虹能量舞台（半徑 1 的幾何，依目前半徑縮放） ──
  const arena = new THREE.Group()
  root.add(arena)
  const sideMat = new THREE.MeshStandardMaterial({ color: 0x3e4a9c, emissive: 0x1a1f60, emissiveIntensity: 0.4, roughness: 0.35, metalness: 0.3, flatShading: true })
  const topMat = new THREE.MeshStandardMaterial({ color: 0x2e3f82, roughness: 0.4, metalness: 0.25, flatShading: true })
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.94, 0.9, 36), [sideMat, topMat, sideMat])
  disc.position.y = STAGE_TOP - 0.45
  disc.receiveShadow = true
  arena.add(disc)
  const crystal = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.6, 8), new THREE.MeshStandardMaterial({ color: 0x7c3aed, emissive: 0x00f5ff, emissiveIntensity: 0.35, roughness: 0.3, flatShading: true }))
  crystal.name = 'arena-under-crystal'
  crystal.rotation.x = Math.PI
  crystal.position.y = STAGE_TOP - 0.9 - 0.8
  arena.add(crystal)

  const deco = new THREE.Group()
  deco.position.y = STAGE_TOP + 0.01
  arena.add(deco)

  // 6 條旋轉能量導線
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x00f5ff, transparent: true, opacity: 0.35, depthWrite: false })
  const lines = new THREE.Group()
  for (let i = 0; i < 6; i++) {
    const ln = new THREE.Mesh(new THREE.BoxGeometry(1, 0.01, 0.012), lineMat)
    const a = (i / 6) * Math.PI * 2
    ln.position.set(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5)
    ln.rotation.y = -a
    lines.add(ln)
  }
  deco.add(lines)

  // 同心能量軌道圈（固定像素半徑，超出舞台就隱藏）
  const orbitMat = new THREE.MeshBasicMaterial({ color: 0x78dcff, transparent: true, opacity: 0.35, depthWrite: false })
  const orbits: { mesh: THREE.Mesh; r: number }[] = []
  for (const rr of [90, 185, 285, 385]) {
    const r = rr * S
    const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.04, r + 0.04, 48), orbitMat)
    m.rotation.x = -Math.PI / 2
    m.position.y = STAGE_TOP + 0.015
    arena.add(m)
    orbits.push({ mesh: m, r })
  }

  // 中央旋轉電漿核心
  const core = new THREE.Mesh(new THREE.TorusGeometry(44 * S, 0.06, 4, 6), new THREE.MeshStandardMaterial({ color: 0x00f5ff, emissive: 0x00f5ff, emissiveIntensity: 0.8 }))
  core.rotation.x = Math.PI / 2
  core.position.y = STAGE_TOP + 0.03
  arena.add(core)
  const coreDisc = new THREE.Mesh(new THREE.CircleGeometry(62 * S, 24), new THREE.MeshBasicMaterial({ color: 0x00f5ff, transparent: true, opacity: 0.18, depthWrite: false }))
  coreDisc.rotation.x = -Math.PI / 2
  coreDisc.position.y = STAGE_TOP + 0.02
  arena.add(coreDisc)

  // 邊緣霓虹警戒帶（粉紅／深色交錯，持續旋轉）
  const warnPink = new THREE.MeshStandardMaterial({ color: 0xff5ca8, emissive: 0xff5ca8, emissiveIntensity: 0.5, roughness: 0.4 })
  const warnDark = new THREE.MeshStandardMaterial({ color: 0x14193f, roughness: 0.5 })
  const warnGeo = new THREE.BoxGeometry(1, 0.03, 1)
  const warnSegs: THREE.Mesh[] = []
  for (let i = 0; i < 36; i++) {
    const m = new THREE.Mesh(warnGeo, i % 2 === 0 ? warnPink : warnDark)
    arena.add(m)
    warnSegs.push(m)
  }

  // 霓虹外圈與流動節點
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x00f5ff, emissive: 0x00f5ff, emissiveIntensity: 1.0, roughness: 0.3 })
  const rimGeo = new THREE.BoxGeometry(1, 0.16, 0.16)
  const rimSegs: THREE.Mesh[] = []
  for (let i = 0; i < 48; i++) {
    const m = new THREE.Mesh(rimGeo, rimMat)
    arena.add(m)
    rimSegs.push(m)
  }
  const nodeGeo = new THREE.OctahedronGeometry(0.16, 0)
  const nodeLit = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.0 })
  const nodeMats = NEON.map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.7 }))
  const nodes: THREE.Mesh[] = []
  for (let i = 0; i < 24; i++) {
    const m = new THREE.Mesh(nodeGeo, nodeMats[i % 4])
    arena.add(m)
    nodes.push(m)
  }

  // 原始邊界虛影環
  const ghost = new THREE.Mesh(
    new THREE.RingGeometry(ARENA_R0 - 0.05, ARENA_R0 + 0.05, 64),
    new THREE.MeshBasicMaterial({ color: 0x00f5ff, transparent: true, opacity: 0, depthWrite: false }),
  )
  ghost.rotation.x = -Math.PI / 2
  ghost.position.y = STAGE_TOP - 0.2
  root.add(ghost)
  const ghostMat = ghost.material as THREE.MeshBasicMaterial

  // ── 3. 每位玩家腳下圓環＋方向箭頭＋瞄準虛線 ──
  const rigs = new Map<string, PlayerRig>()
  const ringGeo = new THREE.RingGeometry(0.98, 1.2, 24)
  ringGeo.rotateX(-Math.PI / 2)
  const arrowGeo = new THREE.ConeGeometry(0.3, 0.7, 3)
  arrowGeo.rotateX(Math.PI / 2)
  const dashGeo = new THREE.BoxGeometry(0.08, 0.02, 0.32)
  const aimMat = new THREE.MeshBasicMaterial({ color: 0x00f5ff, transparent: true, opacity: 0.6, depthWrite: false })
  for (const p of players) {
    const color = new THREE.Color(p.hex)
    const base = new THREE.Group()
    const ringMat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.4, roughness: 0.4 })
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.position.y = 0.02
    base.add(ring)
    const arrowMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffd23f, emissiveIntensity: 0.6, roughness: 0.4, flatShading: true })
    const arrow = new THREE.Mesh(arrowGeo, arrowMat)
    arrow.scale.y = 0.35
    arrow.position.set(0, 0.08, 1.55)
    base.add(arrow)
    const aim = new THREE.Group()
    for (let k = 0; k < 3; k++) {
      const d = new THREE.Mesh(dashGeo, aimMat)
      d.position.set(0, 0.04, 2.15 + k * 0.5)
      aim.add(d)
    }
    base.add(aim)
    root.add(base)
    rigs.set(p.id, { base, ringMat, arrowMat, aim })
  }

  // ── 4. 光波池（發光能量球＋光束拖尾＋光暈 sprite） ──
  const glowTex = createGlowTexture()
  const coreGeo = new THREE.IcosahedronGeometry(WAVE_R * S * 0.75, 1)
  const shellGeo = new THREE.IcosahedronGeometry(WAVE_R * S * 1.25, 1)
  const trailGeo = new THREE.ConeGeometry(WAVE_R * S * 1.0, 2.4, 10, 1, true)
  trailGeo.rotateX(-Math.PI / 2) // 尖端朝 -Z（往後拖）
  trailGeo.translate(0, 0, -1.2)
  const wavePool: WaveRig[] = []
  for (let i = 0; i < 28; i++) {
    const group = new THREE.Group()
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.2 })
    const shellMat = new THREE.MeshBasicMaterial({ color: 0x00f5ff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })
    const trailMat = new THREE.MeshBasicMaterial({ color: 0x00f5ff, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    const glowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0x00f5ff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })
    const coreMesh = new THREE.Mesh(coreGeo, coreMat)
    const shell = new THREE.Mesh(shellGeo, shellMat)
    const trail = new THREE.Mesh(trailGeo, trailMat)
    const glow = new THREE.Sprite(glowMat)
    glow.scale.setScalar(2.6)
    group.add(trail, shell, coreMesh, glow)
    group.visible = false
    root.add(group)
    wavePool.push({ group, coreMat, shellMat, trailMat, glowMat, shell, waveId: null })
  }

  // ── 5. 特效池 ──
  const fxGroup = new THREE.Group()
  root.add(fxGroup)
  const shardPools = NEON.map(
    (c) => new FxPool(fxGroup, new THREE.BoxGeometry(0.28, 0.14, 0.14), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.8, flatShading: true }), 40),
  )
  const ripples = new RipplePool(fxGroup, 18)

  // ── 6. 頒獎台（另一座浮島上） ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 95))
  root.add(podium.group)
  const podiumRock = new THREE.Mesh(new THREE.ConeGeometry(11, 12, 8), rockMat)
  podiumRock.rotation.x = Math.PI
  podiumRock.position.set(0, -6.4, 95)
  root.add(podiumRock)

  const cameraFor = (radius: number) => {
    const k = Math.max(0.55, Math.min(1, (radius + 1.2) / (ARENA_R0 + 1.2)))
    const dist = 31 * k
    const pitch = THREE.MathUtils.degToRad(50)
    const look = new THREE.Vector3(0, STAGE_TOP, 1.8 * k)
    return { pos: new THREE.Vector3(0, look.y + Math.sin(pitch) * dist, look.z + Math.cos(pitch) * dist), look }
  }


  return {
    root,
    podium,
    rigs,
    wavePool,
    cameraFor,
    // 倒數從舞台上方開始，避免從舞台底面穿過角色視線。
    introPos: new THREE.Vector3(-12, 28, 36),
    introLook: new THREE.Vector3(0, STAGE_TOP, 0),
    setArenaRadius(r: number, t: number) {
      disc.scale.set(r, 1, r)
      const crystalHeightScale = Math.max(1, r * 0.6)
      crystal.scale.set(r, crystalHeightScale, r)
      // 倒錐的頂面在 local +0.8（旋轉後），縮放後仍須貼齊舞台底面。
      // 舊中心固定 -1.7，r=11.125 時頂面會穿出舞台至 y=3.64。
      crystal.position.y = STAGE_TOP - 0.9 - 0.8 * crystalHeightScale
      deco.scale.set(r, 1, r)
      lines.rotation.y = -t * 0.08
      for (const o of orbits) o.mesh.visible = o.r < r - 18 * S
      core.rotation.z = t * 0.45
      ghostMat.opacity = ARENA_R0 - r > 0.1 ? 0.3 : 0

      const inner = Math.max(0, r - WARN_W)
      const mid = (inner + r) / 2
      const segLen = ((Math.PI * 2 * mid) / warnSegs.length) * 1.02
      warnPink.emissiveIntensity = 0.35 + 0.25 * Math.sin(t * 6)
      for (let i = 0; i < warnSegs.length; i++) {
        const a = ((i + 0.5) / warnSegs.length) * Math.PI * 2 + t * 0.15
        const m = warnSegs[i]
        m.position.set(Math.cos(a) * mid, STAGE_TOP + 0.02, Math.sin(a) * mid)
        m.rotation.y = -a
        m.scale.set(r - inner, 1, segLen)
      }
      const rimLen = ((Math.PI * 2 * (r + 0.05)) / rimSegs.length) * 1.05
      for (let i = 0; i < rimSegs.length; i++) {
        const a = (i / rimSegs.length) * Math.PI * 2
        const m = rimSegs[i]
        m.position.set(Math.cos(a) * (r + 0.05), STAGE_TOP + 0.08, Math.sin(a) * (r + 0.05))
        m.rotation.y = -a - Math.PI / 2
        m.scale.x = rimLen
      }
      const step = Math.floor(t * 8)
      for (let i = 0; i < nodes.length; i++) {
        const a = (i / nodes.length) * Math.PI * 2 + t * 0.35
        const m = nodes[i]
        m.position.set(Math.cos(a) * (r + 0.3), STAGE_TOP + 0.25, Math.sin(a) * (r + 0.3))
        m.material = (i + step) % 3 === 0 ? nodeLit : nodeMats[i % 4]
        m.rotation.y = t * 3
      }
    },
    shards(x, y, z, count) {
      for (let i = 0; i < count; i++) {
        const a = random() * Math.PI * 2
        const sp = 3 + random() * 7
        shardPools[i % 4].spawn(x, y, z, Math.cos(a) * sp, 2 + random() * 4, Math.sin(a) * sp, 0.6 + random() * 0.3, -9, 0.8 + random() * 0.8)
      }
    },
    ripple(x, z, color, r0, r1, life, y = STAGE_TOP + 0.05) {
      ripples.spawn(x, y, z, color, r0, r1, life)
    },
    updateAmbient(dt: number, t: number) {
      for (const c of seaClouds) c.m.position.y = c.y + Math.sin(t * 0.6 + c.phase) * 0.3
      for (const is of islands) is.g.position.y = is.y + Math.sin(t * 0.8 + is.phase) * 0.4
      for (const p of shardPools) p.update(dt)
      ripples.update(dt)
    },
  }
}
