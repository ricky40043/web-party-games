import * as THREE from 'three'
import { three } from '@/sdk'
import { ARENA_LEFT, ARENA_RIGHT, ARENA_TOP, FLOOR_Y, PLATFORMS } from './logic'

/** 2D 邏輯像素 → 3D 世界單位（側視：x → X、y → 高度） */
export const S = 1 / 50
/** 跳台的前後深度 */
export const DEPTH = 6

export function toWorldX(x: number) {
  return (x - (ARENA_LEFT + ARENA_RIGHT) / 2) * S
}
/** 2D 的 y（往下為正）→ 世界高度（地板頂面 = 0） */
export function toWorldY(y: number) {
  return (FLOOR_Y - y) * S
}

function toonMat(color: number, roughness = 0.6, metalness = 0.05) {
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

/** 共用幾何＋材質的粒子池（星星、煙塵），不在每幀 new 物件 */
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

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, gravity: number, scale: number, spin = 6) {
    const mesh = this.free.pop()
    if (!mesh) return
    mesh.visible = true
    mesh.position.set(x, y, z)
    mesh.rotation.set(0, 0, 0)
    mesh.scale.setScalar(scale)
    this.live.push({ mesh, vx, vy, vz, spin, life: 0, maxLife: life, gravity, baseScale: scale })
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
      p.vx *= Math.exp(-1.6 * dt)
      p.vz *= Math.exp(-1.6 * dt)
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y += p.vy * dt
      p.mesh.position.z += p.vz * dt
      p.mesh.rotation.z += p.spin * dt
      p.mesh.rotation.y += p.spin * 0.5 * dt
      const k = p.life / p.maxLife
      p.mesh.scale.setScalar(Math.max(0.05, p.baseScale * (k > 0.6 ? (1 - k) / 0.4 : 1)))
    }
  }
}

interface Wave {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  life: number
  maxLife: number
  r1: number
  active: boolean
}

function starShape(outer: number, inner: number) {
  const shape = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5
    const r = i % 2 === 0 ? outer : inner
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  return shape
}

export interface FighterRig {
  /** 腳下投影（正下方最近的跳台／地板） */
  shadow: THREE.Mesh
  shadowMat: THREE.MeshBasicMaterial
  /** 暈眩時繞頭轉的三顆星星 */
  stars: THREE.Group
  /** 下落踩頭時腳底的金色光盤 */
  stompGlow: THREE.Mesh
  /** 無敵保護泡泡 */
  shield: THREE.Mesh
  /** 空中連踩金環 */
  comboRing: THREE.Mesh
  /** 第一名皇冠 */
  crown: THREE.Group
}

export interface StompSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  rigs: Map<string, FighterRig>
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introPos: THREE.Vector3
  introLook: THREE.Vector3
  starBurst(x: number, y: number, z: number, count: number, speed: number): void
  dust(x: number, y: number, z: number, count: number): void
  wave(x: number, y: number, z: number, color: number, r1: number): void
  updateAmbient(dt: number, t: number): void
}

/**
 * 建立 080 踩踩大戰：陽光運動場上的側視立體跳台（地板＋3 座中層＋1 座高空金台）。
 */
export function buildStompScene(players: { id: string; hex: string }[], random: () => number): StompSceneRefs {
  const root = new THREE.Group()
  const halfW = ((ARENA_RIGHT - ARENA_LEFT) / 2) * S
  const ceilY = toWorldY(ARENA_TOP)

  // ── 1. 草地與遠景丘陵 ──
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(260, 200), toonMat(0x6fcf6a, 0.92))
  grass.rotation.x = -Math.PI / 2
  grass.position.y = -1.9
  grass.receiveShadow = true
  root.add(grass)

  const hillMat = toonMat(0x5ec476, 0.9)
  const hillMat2 = toonMat(0x7cd48e, 0.9)
  const hills: [number, number, number, number, THREE.Material][] = [
    [-30, -40, 16, 8, hillMat2],
    [-5, -48, 22, 10, hillMat2],
    [24, -44, 18, 9, hillMat2],
    [-20, -26, 12, 5, hillMat],
    [16, -28, 13, 5.5, hillMat],
  ]
  for (const [hx, hz, hr, hh, m] of hills) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(hr, 1), m)
    hill.scale.set(1.3, hh / hr, 0.8)
    hill.position.set(hx, -2, hz)
    root.add(hill)
  }

  // ── 2. 跳台 ──
  const dirtMat = toonMat(0x8b5a2b, 0.85)
  const turfMat = toonMat(0x34c759, 0.75)
  const lineMat = toonMat(0xffffff, 0.5)
  const midMat = toonMat(0xfb923c, 0.5)
  const midTopMat = toonMat(0xffedd5, 0.5)
  const midTrimMat = toonMat(0x9a3412, 0.6)
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xffb020, emissiveIntensity: 0.25, roughness: 0.3, metalness: 0.35, flatShading: true })
  const goldTopMat = toonMat(0xfde68a, 0.35, 0.2)
  const supportMat = toonMat(0xe2e8f0, 0.45, 0.2)

  for (const plat of PLATFORMS) {
    const w = plat.w * S
    const cx = toWorldX(plat.x + plat.w / 2)
    const topY = toWorldY(plat.y)
    if (plat.tier === 'floor') {
      const h = plat.h * S
      const dirt = new THREE.Mesh(new THREE.BoxGeometry(w, h, DEPTH + 1), dirtMat)
      dirt.position.set(cx, topY - h / 2 - 0.25, 0)
      dirt.receiveShadow = true
      root.add(dirt)
      const turf = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.5, DEPTH + 1.2), turfMat)
      turf.position.set(cx, topY - 0.25, 0)
      turf.receiveShadow = true
      root.add(turf)
      for (let x = plat.x + 120; x < plat.x + plat.w - 80; x += 220) {
        const line = new THREE.Mesh(new THREE.BoxGeometry(52 * S, 0.02, DEPTH * 0.8), lineMat)
        line.position.set(toWorldX(x + 26), topY + 0.01, 0)
        line.receiveShadow = true
        root.add(line)
      }
      continue
    }
    const h = plat.h * S
    const isHigh = plat.tier === 'high'
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, DEPTH), [
      isHigh ? goldMat : midMat,
      isHigh ? goldMat : midMat,
      isHigh ? goldTopMat : midTopMat,
      isHigh ? goldMat : midTrimMat,
      isHigh ? goldMat : midMat,
      isHigh ? goldMat : midMat,
    ])
    slab.position.set(cx, topY - h / 2, 0)
    slab.castShadow = true
    slab.receiveShadow = true
    root.add(slab)

    // 前緣防滑條
    const trimCount = Math.floor(w / 1.1)
    for (let k = 0; k < trimCount; k++) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, 0.12), isHigh ? toonMat(0xffffff, 0.4) : midTrimMat)
      trim.position.set(cx - w / 2 + 0.55 + k * 1.1, topY - h * 0.5, DEPTH / 2 + 0.03)
      root.add(trim)
    }

    // 支柱（從跳台底面一路到地板）
    for (const side of [-1, 1]) {
      for (const zz of [-DEPTH / 2 + 0.5, DEPTH / 2 - 0.5]) {
        const len = topY - h
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, len, 6), supportMat)
        leg.position.set(cx + side * (w / 2 - 0.5), len / 2, zz)
        leg.castShadow = true
        root.add(leg)
      }
    }

    if (isHigh) {
      // 高空制高點星星徽章
      const badge = new THREE.Mesh(new THREE.ExtrudeGeometry(starShape(0.42, 0.18), { depth: 0.08, bevelEnabled: false }), goldTopMat)
      badge.position.set(cx, topY - h / 2, DEPTH / 2 + 0.05)
      root.add(badge)
    }
  }

  // ── 3. 左右護欄柱與天花板高度標示 ──
  const postMat = toonMat(0x334155, 0.5)
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xffd84d, emissive: 0xffc400, emissiveIntensity: 0.3, roughness: 0.3, flatShading: true })
  for (const px of [-halfW - 0.3, halfW + 0.3]) {
    for (const zz of [-DEPTH / 2, DEPTH / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, ceilY, 0.5), postMat)
      post.position.set(px, ceilY / 2, zz)
      post.castShadow = true
      root.add(post)
      const ball = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 0), ballMat)
      ball.position.set(px, ceilY + 0.3, zz)
      root.add(ball)
    }
  }

  // 彩旗線（背景，隨風擺動）
  const FLAG_COLORS = [0xff5ca8, 0xffd84d, 0x4cc9f0, 0x3ddc84, 0xff7b54]
  const flags: { mesh: THREE.Mesh; phase: number }[] = []
  const flagGeo = new THREE.ConeGeometry(0.4, 0.9, 3)
  flagGeo.rotateX(Math.PI)
  const flagZ = -DEPTH / 2 - 0.4
  for (let i = 1; i <= 17; i++) {
    const t = i / 18
    const x = -halfW + t * halfW * 2
    const y = ceilY - 1.2 - Math.sin(t * Math.PI) * 1.6
    const f = new THREE.Mesh(flagGeo, toonMat(FLAG_COLORS[i % FLAG_COLORS.length], 0.5))
    f.position.set(x, y - 0.45, flagZ)
    root.add(f)
    flags.push({ mesh: f, phase: i })
  }

  // 背景看台
  const standMat = toonMat(0x3a86ff, 0.6)
  const standMat2 = toonMat(0xc084fc, 0.6)
  for (let k = 0; k < 3; k++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 6, 1.2, 1.6), k % 2 === 0 ? standMat : standMat2)
    st.position.set(0, -1.3 + k * 1.2, -DEPTH / 2 - 2.5 - k * 1.6)
    st.receiveShadow = true
    root.add(st)
  }

  for (const [x, z, s] of [
    [-halfW - 5, -8, 1.4],
    [halfW + 5, -9, 1.3],
    [-halfW - 8, -3, 1.1],
    [halfW + 8, -2, 1.2],
  ] as [number, number, number][]) {
    const tree = three.createTree(x, z, s)
    tree.position.y = -1.9
    root.add(tree)
  }
  const bp1 = three.createBalloonPost(-halfW - 3, 1, 0)
  const bp2 = three.createBalloonPost(halfW + 3, 1, 3)
  bp1.position.y = bp2.position.y = -1.9
  root.add(bp1, bp2)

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
    cg.position.set(-50 + i * 15 + random() * 4, 20 + (i % 3) * 2.5, -30 - (i % 3) * 6)
    root.add(cg)
    clouds.push({ g: cg, speed: 0.6 + (i % 4) * 0.25 })
  }

  // ── 4. 每位玩家的影子、暈眩星星、光盤、護盾、連踩環、皇冠 ──
  const shadowGeo = new THREE.CircleGeometry(0.8, 20)
  shadowGeo.rotateX(-Math.PI / 2)
  const starGeo = new THREE.ExtrudeGeometry(starShape(0.2, 0.09), { depth: 0.06, bevelEnabled: false })
  const starMat = new THREE.MeshStandardMaterial({ color: 0xffd84d, emissive: 0xffc400, emissiveIntensity: 0.6, roughness: 0.3, flatShading: true })
  const glowGeo = new THREE.CircleGeometry(0.75, 20)
  glowGeo.rotateX(-Math.PI / 2)
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd84d, transparent: true, opacity: 0.7, depthWrite: false })
  const shieldGeo = new THREE.IcosahedronGeometry(1.05, 1)
  const shieldMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xbfe6ff, emissiveIntensity: 0.35, transparent: true, opacity: 0.25, depthWrite: false, flatShading: true })
  const comboGeo = new THREE.TorusGeometry(1.05, 0.08, 6, 24)
  const comboMat = new THREE.MeshStandardMaterial({ color: 0xffd84d, emissive: 0xffc400, emissiveIntensity: 0.9, roughness: 0.3 })
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffd84d, emissive: 0xffb020, emissiveIntensity: 0.5, roughness: 0.25, metalness: 0.4, flatShading: true })
  const crownBaseGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.18, 8, 1, true)
  const crownSpikeGeo = new THREE.ConeGeometry(0.08, 0.22, 4)

  const rigs = new Map<string, FighterRig>()
  for (const p of players) {
    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.3, depthWrite: false })
    const shadow = new THREE.Mesh(shadowGeo, shadowMat)
    shadow.renderOrder = 1
    root.add(shadow)

    const stars = new THREE.Group()
    for (let k = 0; k < 3; k++) {
      const st = new THREE.Mesh(starGeo, starMat)
      const a = (k * Math.PI * 2) / 3
      st.position.set(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55)
      stars.add(st)
    }
    stars.visible = false
    root.add(stars)

    const stompGlow = new THREE.Mesh(glowGeo, glowMat)
    stompGlow.visible = false
    root.add(stompGlow)

    const shield = new THREE.Mesh(shieldGeo, shieldMat)
    shield.visible = false
    root.add(shield)

    const comboRing = new THREE.Mesh(comboGeo, comboMat)
    comboRing.visible = false
    root.add(comboRing)

    const crown = new THREE.Group()
    const cb = new THREE.Mesh(crownBaseGeo, crownMat)
    crown.add(cb)
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2
      const sp = new THREE.Mesh(crownSpikeGeo, crownMat)
      sp.position.set(Math.cos(a) * 0.26, 0.18, Math.sin(a) * 0.26)
      crown.add(sp)
    }
    crown.visible = false
    root.add(crown)

    rigs.set(p.id, { shadow, shadowMat, stars, stompGlow, shield, comboRing, crown })
  }

  // ── 5. 特效池 ──
  const fxGroup = new THREE.Group()
  root.add(fxGroup)
  const starPool = new FxPool(fxGroup, starGeo, starMat, 120)
  const dustPool = new FxPool(
    fxGroup,
    new THREE.DodecahedronGeometry(0.2, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, transparent: true, opacity: 0.85 }),
    80,
  )
  const waveGeo = new THREE.RingGeometry(0.85, 1, 32)
  const waves: Wave[] = []
  for (let i = 0; i < 10; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(waveGeo, mat)
    mesh.visible = false
    fxGroup.add(mesh)
    waves.push({ mesh, mat, life: 0, maxLife: 0.35, r1: 2, active: false })
  }

  // ── 6. 頒獎台 ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 95))
  root.add(podium.group)

  // ── 7. 相機：正面微俯視（看得到跳台頂面與影子） ──
  const pitch = THREE.MathUtils.degToRad(13)
  const dist = 31
  const camLook = new THREE.Vector3(0, 6.6, 0)
  const camPos = new THREE.Vector3(0, camLook.y + Math.sin(pitch) * dist, Math.cos(pitch) * dist)
  const introPos = new THREE.Vector3(-20, 14, 22)
  const introLook = new THREE.Vector3(-4, 4, 0)

  return {
    root,
    podium,
    rigs,
    camPos,
    camLook,
    introPos,
    introLook,
    starBurst(x, y, z, count, speed) {
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + (random() - 0.5) * 0.45
        const v = speed * (0.45 + random() * 0.65)
        starPool.spawn(x, y, z + (random() - 0.5) * 0.6, Math.cos(a) * v, Math.sin(a) * v + 2.5, (random() - 0.5) * 2, 0.5 + random() * 0.35, -9, 0.9 + random() * 0.8, (random() - 0.5) * 14)
      }
    },
    dust(x, y, z, count) {
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? 1 : -1
        dustPool.spawn(x + side * 0.3, y + 0.1, z + (random() - 0.5) * 0.6, side * (1.2 + random() * 2), 0.6 + random() * 1.2, (random() - 0.5) * 1.2, 0.35 + random() * 0.2, -2, 0.7 + random() * 0.6)
      }
    },
    wave(x, y, z, color, r1) {
      const w = waves.find((it) => !it.active) ?? waves[0]
      w.active = true
      w.life = 0
      w.r1 = r1
      w.mat.color.setHex(color)
      w.mesh.position.set(x, y, z + 0.5)
      w.mesh.visible = true
    },
    updateAmbient(dt: number, t: number) {
      for (const f of flags) f.mesh.rotation.z = Math.sin(t * 3 + f.phase) * 0.2
      for (const c of clouds) {
        c.g.position.x += c.speed * dt
        if (c.g.position.x > 70) c.g.position.x = -70
      }
      starPool.update(dt)
      dustPool.update(dt)
      for (const w of waves) {
        if (!w.active) continue
        w.life += dt
        const k = w.life / w.maxLife
        if (k >= 1) {
          w.active = false
          w.mesh.visible = false
          continue
        }
        w.mesh.scale.setScalar(0.35 + (w.r1 - 0.35) * (1 - (1 - k) * (1 - k)))
        w.mat.opacity = 0.85 * (1 - k)
      }
    },
  }
}
