import * as THREE from 'three'
import { three } from '@/sdk'
import { ARENA, type Rock } from './logic'

/** 2D 邏輯座標（px）→ 3D 世界座標（單位）的比例：x→x、y→z */
export const S = 1 / 60
export const ARENA_CX = (ARENA.left + ARENA.right) / 2
export const ARENA_CY = (ARENA.top + ARENA.bottom) / 2
export const ARENA_W = (ARENA.right - ARENA.left) * S
export const ARENA_D = (ARENA.bottom - ARENA.top) * S

export function toWorldX(x: number) {
  return (x - ARENA_CX) * S
}
export function toWorldZ(y: number) {
  return (y - ARENA_CY) * S
}

const ROCK_POOL = 28
const LANDED_LIFE = 2.0
const FALL_HEIGHT = 30
const DUST_POOL = 90
const CHIP_POOL = 70

function toonMat(color: number, roughness = 0.75, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 隨機擾動頂點的低多邊形岩塊幾何 */
function makeRockGeo(random: () => number, detail = 0) {
  const geo = new THREE.DodecahedronGeometry(1, detail)
  const pos = geo.attributes.position as THREE.BufferAttribute
  // 同一個頂點位置要套同樣的擾動，避免裂開
  const cache = new Map<string, number>()
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`
    let k = cache.get(key)
    if (k === undefined) {
      k = 0.78 + random() * 0.38
      cache.set(key, k)
    }
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.86, pos.getZ(i) * k)
  }
  geo.computeVertexNormals()
  return geo
}

interface RockSlot {
  rockId: number | null
  mode: 'idle' | 'warn' | 'landed'
  rock: Rock | null
  landedAt: number
  spin: THREE.Vector3
  rockMesh: THREE.Mesh
  fill: THREE.Mesh
  fillMat: THREE.MeshBasicMaterial
  shadow: THREE.Mesh
  shadowMat: THREE.MeshBasicMaterial
  ring: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
  crater: THREE.Mesh
  craterMat: THREE.MeshBasicMaterial
}

interface Puff {
  mesh: THREE.Mesh
  mat: THREE.MeshStandardMaterial
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
  scale: number
  active: boolean
}

interface Chip {
  mesh: THREE.Mesh
  vx: number
  vy: number
  vz: number
  rx: number
  rz: number
  life: number
  maxLife: number
  active: boolean
}

export interface RockDodgeSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  center: THREE.Vector3
  dizzy: Map<string, THREE.Group>
  /** 依目前邏輯的落石清單同步預告圈與空中岩塊 */
  syncRocks(rocks: Rock[], now: number): void
  /** 岩石落地：切換成落地坑＋塵土碎石 */
  landRock(rock: Rock, now: number): void
  update(dt: number, now: number): void
}

const COLOR_WARN_START = new THREE.Color(0xffb347)
const COLOR_WARN_END = new THREE.Color(0xff1a1a)
const COLOR_SHADOW_START = new THREE.Color(0x3b2a1e)
const COLOR_SHADOW_END = new THREE.Color(0x8b0000)

export function buildRockDodgeScene(playerIds: string[], random: () => number): RockDodgeSceneRefs {
  const root = new THREE.Group()

  // ── 1. 遠景沙漠地面 ──
  const desert = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), toonMat(0xdcae6e, 0.95))
  desert.rotation.x = -Math.PI / 2
  desert.position.y = -0.06
  desert.receiveShadow = true
  root.add(desert)

  // ── 2. 山谷場地（玩家可活動範圍，邊界 = 邏輯 ARENA）──
  const floor = new THREE.Mesh(new THREE.BoxGeometry(ARENA_W, 0.3, ARENA_D), toonMat(0xf2d49b, 0.92))
  floor.position.y = -0.15
  floor.receiveShadow = true
  root.add(floor)

  // 沙地紋路（淺色橢圓圈）
  const swirlMat = new THREE.MeshBasicMaterial({ color: 0xe3b877, transparent: true, opacity: 0.45, depthWrite: false })
  for (let i = 0; i < 4; i++) {
    const sw = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 40), swirlMat)
    sw.rotation.x = -Math.PI / 2
    sw.scale.set(6 + i * 1.8, 2.6 + i * 0.9, 1)
    sw.position.set(i % 2 ? -4 : 3.6, 0.005, i < 2 ? -2.3 : 2.6)
    root.add(sw)
  }

  // 邊界石砌矮牆（清楚標出可走範圍）
  const curbMat = toonMat(0xb9875a, 0.8)
  const curbH = 0.35
  const curbT = 0.35
  const hw = ARENA_W / 2
  const hd = ARENA_D / 2
  const curbs: [number, number, number, number][] = [
    [0, -hd - curbT / 2, ARENA_W + curbT * 2, curbT],
    [0, hd + curbT / 2, ARENA_W + curbT * 2, curbT],
    [-hw - curbT / 2, 0, curbT, ARENA_D],
    [hw + curbT / 2, 0, curbT, ARENA_D],
  ]
  for (const [x, z, w, d] of curbs) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(w, curbH, d), curbMat)
    c.position.set(x, curbH / 2 - 0.05, z)
    c.castShadow = true
    c.receiveShadow = true
    root.add(c)
  }

  // 地上小石子（InstancedMesh 一次畫完）
  const pebbleGeo = new THREE.DodecahedronGeometry(0.16, 0)
  const pebbleMat = toonMat(0xb08a62, 0.9)
  const pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, 60)
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  for (let i = 0; i < 60; i++) {
    const s = 0.5 + random() * 1.3
    e.set(random() * 3, random() * 3, random() * 3)
    q.setFromEuler(e)
    m4.compose(
      new THREE.Vector3((random() - 0.5) * (ARENA_W - 1), 0.02, (random() - 0.5) * (ARENA_D - 1)),
      q,
      new THREE.Vector3(s, s * 0.55, s),
    )
    pebbles.setMatrixAt(i, m4)
  }
  pebbles.receiveShadow = true
  root.add(pebbles)

  // ── 3. 峽谷岩壁（後方與兩側高聳，前方低矮不擋鏡頭）──
  const cliffMats = [toonMat(0xc9683d, 0.85), toonMat(0xa8502c, 0.85), toonMat(0xe08a4f, 0.85)]
  const cliffGeo = makeRockGeo(random, 0)
  const addCliff = (x: number, z: number, r: number, h: number) => {
    const m = new THREE.Mesh(cliffGeo, cliffMats[Math.floor(random() * cliffMats.length)])
    m.scale.set(r * (0.9 + random() * 0.4), h, r * (0.8 + random() * 0.4))
    m.rotation.y = random() * Math.PI
    m.position.set(x, h * 0.45, z)
    m.castShadow = false
    m.receiveShadow = true
    root.add(m)
  }
  for (let x = -hw - 8; x <= hw + 8; x += 4.2) addCliff(x + (random() - 0.5) * 1.5, -hd - 4.2 - random() * 1.6, 3.2, 4.5 + random() * 3.5)
  for (let x = -hw - 10; x <= hw + 10; x += 6.5) addCliff(x, -hd - 10 - random() * 3, 5, 8 + random() * 5)
  for (let z = -hd - 2; z <= hd + 3; z += 3.6) {
    addCliff(-hw - 4 - random() * 1.2, z, 2.8, 3.2 + random() * 3 + Math.max(0, -z) * 0.25)
    addCliff(hw + 4 + random() * 1.2, z, 2.8, 3.2 + random() * 3 + Math.max(0, -z) * 0.25)
  }
  for (let x = -hw - 2; x <= hw + 2; x += 5) addCliff(x + (random() - 0.5) * 2, hd + 3.5 + random(), 1.6, 0.9 + random() * 0.7)

  // 遠方平頂台地（多層條紋）
  const mesaMats = [toonMat(0xd47a48, 0.85), toonMat(0xeaa86b, 0.85)]
  const mesaConfigs: [number, number, number, number][] = [
    [-42, -48, 9, 12],
    [-8, -62, 14, 16],
    [30, -52, 11, 13],
    [55, -30, 8, 10],
    [-58, -22, 8, 9],
  ]
  for (const [x, z, r, h] of mesaConfigs) {
    for (let layer = 0; layer < 3; layer++) {
      const lh = h / 3
      const mesa = new THREE.Mesh(
        new THREE.CylinderGeometry(r * (0.82 - layer * 0.08), r * (0.9 - layer * 0.08), lh, 7),
        mesaMats[layer % 2],
      )
      mesa.position.set(x, lh / 2 + layer * lh - 0.5, z)
      root.add(mesa)
    }
  }

  // 仙人掌
  const cactusMat = toonMat(0x4caf50, 0.7)
  const addCactus = (x: number, z: number, s: number) => {
    const g = new THREE.Group()
    const trunk = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.6, 3, 6), cactusMat)
    trunk.position.y = 1.0
    g.add(trunk)
    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.6, 3, 6), cactusMat)
    armL.position.set(-0.45, 1.25, 0)
    g.add(armL)
    const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.5, 3, 6), cactusMat)
    armR.position.set(0.45, 1.5, 0)
    g.add(armR)
    const jointL = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.35, 6), cactusMat)
    jointL.rotation.z = Math.PI / 2
    jointL.position.set(-0.28, 0.98, 0)
    g.add(jointL)
    const jointR = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.35, 6), cactusMat)
    jointR.rotation.z = Math.PI / 2
    jointR.position.set(0.28, 1.22, 0)
    g.add(jointR)
    g.scale.setScalar(s)
    g.position.set(x, 0, z)
    g.rotation.y = random() * Math.PI
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true
    })
    root.add(g)
  }
  addCactus(-hw - 1.6, -3, 1.0)
  addCactus(-hw - 1.4, 4.5, 0.85)
  addCactus(hw + 1.6, -4.5, 1.05)
  addCactus(hw + 1.5, 3.5, 0.8)
  addCactus(-9, hd + 2.2, 0.7)
  addCactus(11, hd + 2.0, 0.75)

  // ── 4. 落石物件池（預告圈、陰影、空中岩塊、落地坑）──
  const rockGeos = [makeRockGeo(random, 0), makeRockGeo(random, 0), makeRockGeo(random, 0)]
  const rockMat = toonMat(0x8a7666, 0.82)
  const giantMat = toonMat(0x6a4e3e, 0.85)
  const discGeo = new THREE.CircleGeometry(1, 32)
  const ringGeo = new THREE.RingGeometry(0.9, 1, 40)
  const slots: RockSlot[] = []
  for (let i = 0; i < ROCK_POOL; i++) {
    const rockMesh = new THREE.Mesh(rockGeos[i % rockGeos.length], rockMat)
    // 空中岩塊不投射太陽陰影（太陽斜射的影子會偏離真正落點，誤導玩家）
    rockMesh.castShadow = false
    rockMesh.visible = false
    root.add(rockMesh)

    const mkDisc = (geo: THREE.BufferGeometry, color: number, y: number, order: number) => {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, depthWrite: false })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.y = y
      mesh.renderOrder = order
      mesh.visible = false
      root.add(mesh)
      return { mesh, mat }
    }
    const crater = mkDisc(discGeo, 0x8b5e34, 0.012, 1)
    const fill = mkDisc(discGeo, 0xff3b30, 0.018, 2)
    const shadow = mkDisc(discGeo, 0x3b2a1e, 0.024, 3)
    const ring = mkDisc(ringGeo, 0xff1e1e, 0.03, 4)
    slots.push({
      rockId: null,
      mode: 'idle',
      rock: null,
      landedAt: 0,
      spin: new THREE.Vector3(),
      rockMesh,
      fill: fill.mesh,
      fillMat: fill.mat,
      shadow: shadow.mesh,
      shadowMat: shadow.mat,
      ring: ring.mesh,
      ringMat: ring.mat,
      crater: crater.mesh,
      craterMat: crater.mat,
    })
  }
  const slotByRock = new Map<number, RockSlot>()

  const hideSlot = (s: RockSlot) => {
    s.mode = 'idle'
    s.rockId = null
    s.rock = null
    s.rockMesh.visible = false
    s.fill.visible = false
    s.shadow.visible = false
    s.ring.visible = false
    s.crater.visible = false
  }

  const acquire = (rock: Rock): RockSlot | null => {
    let s = slots.find((sl) => sl.mode === 'idle')
    if (!s) {
      // 物件池滿了就回收最老的落地坑
      let oldest: RockSlot | null = null
      for (const sl of slots) {
        if (sl.mode === 'landed' && (!oldest || sl.landedAt < oldest.landedAt)) oldest = sl
      }
      if (!oldest) return null
      if (oldest.rockId !== null) slotByRock.delete(oldest.rockId)
      hideSlot(oldest)
      s = oldest
    }
    s.mode = 'warn'
    s.rockMesh.castShadow = false
    s.rockId = rock.id
    s.rock = rock
    s.rockMesh.material = rock.size === 'giant' ? giantMat : rockMat
    s.spin.set((rock.seed - 0.5) * 5, rock.seed * 3 + 1, (0.5 - rock.seed) * 4)
    s.rockMesh.rotation.set(rock.rotation, rock.seed * 6, 0)
    slotByRock.set(rock.id, s)
    return s
  }

  // ── 5. 塵土與碎石粒子池 ──
  const puffGeo = new THREE.DodecahedronGeometry(0.4, 0)
  const puffs: Puff[] = []
  for (let i = 0; i < DUST_POOL; i++) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xf3dcb0, roughness: 1, transparent: true, opacity: 0.8, flatShading: true })
    const mesh = new THREE.Mesh(puffGeo, mat)
    mesh.visible = false
    root.add(mesh)
    puffs.push({ mesh, mat, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, scale: 1, active: false })
  }
  const chipGeo = new THREE.TetrahedronGeometry(0.16, 0)
  const chipMat = toonMat(0x6b584b, 0.85)
  const chips: Chip[] = []
  for (let i = 0; i < CHIP_POOL; i++) {
    const mesh = new THREE.Mesh(chipGeo, chipMat)
    mesh.visible = false
    root.add(mesh)
    chips.push({ mesh, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, life: 0, maxLife: 1, active: false })
  }

  const spawnDust = (x: number, z: number, radius: number, count: number) => {
    let n = 0
    for (const p of puffs) {
      if (p.active) continue
      const a = (n / count) * Math.PI * 2 + random() * 0.4
      const sp = 1.6 + random() * 2.6 + radius * 0.8
      p.active = true
      p.life = 0
      p.maxLife = 0.7 + random() * 0.6
      p.scale = 0.6 + random() * 0.8 + radius * 0.25
      p.vx = Math.cos(a) * sp
      p.vz = Math.sin(a) * sp
      p.vy = 0.8 + random() * 1.6
      p.mesh.position.set(x + Math.cos(a) * radius * 0.7, 0.25, z + Math.sin(a) * radius * 0.7)
      p.mesh.visible = true
      if (++n >= count) break
    }
  }
  const spawnChips = (x: number, z: number, radius: number, count: number) => {
    let n = 0
    for (const c of chips) {
      if (c.active) continue
      const a = random() * Math.PI * 2
      const sp = 3 + random() * 5 + radius
      c.active = true
      c.life = 0
      c.maxLife = 0.6 + random() * 0.5
      c.vx = Math.cos(a) * sp
      c.vz = Math.sin(a) * sp
      c.vy = 4 + random() * 5
      c.rx = (random() - 0.5) * 16
      c.rz = (random() - 0.5) * 16
      c.mesh.position.set(x + Math.cos(a) * radius * 0.3, 0.4, z + Math.sin(a) * radius * 0.3)
      c.mesh.scale.setScalar(0.7 + random() * 0.9 + radius * 0.2)
      c.mesh.visible = true
      if (++n >= count) break
    }
  }

  // ── 6. 淘汰角色頭上的暈眩星星 ──
  const starGeo = new THREE.OctahedronGeometry(0.16, 0)
  const starMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffb300, emissiveIntensity: 0.6, flatShading: true })
  const dizzy = new Map<string, THREE.Group>()
  for (const id of playerIds) {
    const g = new THREE.Group()
    for (let i = 0; i < 3; i++) {
      const st = new THREE.Mesh(starGeo, starMat)
      const a = (i / 3) * Math.PI * 2
      st.position.set(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55)
      g.add(st)
    }
    g.visible = false
    root.add(g)
    dizzy.set(id, g)
  }

  // ── 7. 頒獎台（遠離場地）──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 90))
  root.add(podium.group)

  // ── 8. 相機（整個山谷框進畫面，所有玩家都在其中）──
  const center = new THREE.Vector3(0, 0, 0)
  const camLook = new THREE.Vector3(0, 0, 1.2)
  const camPos = new THREE.Vector3(0, 24, 17.6)
  const introCamPos = new THREE.Vector3(-14, 30, 30)
  const introCamLook = new THREE.Vector3(0, 2, -4)

  const tmpColor = new THREE.Color()

  return {
    root,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    center,
    dizzy,

    syncRocks(rocks, now) {
      for (const rock of rocks) {
        let s = slotByRock.get(rock.id)
        if (!s) {
          const got = acquire(rock)
          if (!got) continue
          s = got
        }
        if (s.mode !== 'warn') continue
        const wx = toWorldX(rock.x)
        const wz = toWorldZ(rock.y)
        const rr = rock.r * S
        const t = THREE.MathUtils.clamp((now - rock.spawnAt) / rock.warnDur, 0, 1)
        const isGiant = rock.size === 'giant'
        const pulse = 0.5 + 0.5 * Math.sin(now * (10 + t * 22))

        // 預告圈：從橘黃漸漸變成血紅
        tmpColor.copy(COLOR_WARN_START).lerp(COLOR_WARN_END, t)
        s.fill.visible = true
        s.fill.position.set(wx, 0.018, wz)
        s.fill.scale.set(rr, rr, 1)
        s.fillMat.color.copy(tmpColor)
        s.fillMat.opacity = (isGiant ? 0.2 : 0.14) + t * 0.22 + pulse * 0.08

        // 逐漸變大、變紅的落點陰影
        const shadowK = 0.18 + 0.8 * (t * t * 0.6 + t * 0.4)
        s.shadow.visible = true
        s.shadow.position.set(wx, 0.024, wz)
        s.shadow.scale.set(rr * shadowK, rr * shadowK * 0.92, 1)
        s.shadowMat.color.copy(COLOR_SHADOW_START).lerp(COLOR_SHADOW_END, t * 0.85)
        s.shadowMat.opacity = 0.22 + t * 0.48

        // 外框紅圈（脈動）
        s.ring.visible = true
        s.ring.position.set(wx, 0.03, wz)
        s.ring.scale.set(rr, rr, 1)
        s.ringMat.color.copy(tmpColor)
        s.ringMat.opacity = 0.55 + 0.45 * pulse

        // 空中岩塊：從高空加速落下（落地瞬間 = 判定時間）
        const fallH = (isGiant ? FALL_HEIGHT + 6 : FALL_HEIGHT) * (1 - t * t)
        s.rockMesh.visible = true
        s.rockMesh.position.set(wx, rr * 0.7 + fallH, wz)
        s.rockMesh.scale.setScalar(rr * 0.95)
        s.rockMesh.rotation.x = rock.rotation + t * s.spin.x
        s.rockMesh.rotation.y = rock.seed * 6 + t * s.spin.y
        s.rockMesh.rotation.z = t * s.spin.z
        s.crater.visible = false
      }
    },

    landRock(rock, now) {
      let s = slotByRock.get(rock.id)
      if (!s) {
        const got = acquire(rock)
        if (!got) return
        s = got
      }
      const wx = toWorldX(rock.x)
      const wz = toWorldZ(rock.y)
      const rr = rock.r * S
      s.mode = 'landed'
      s.landedAt = now
      s.fill.visible = false
      s.shadow.visible = false
      s.rockMesh.visible = true
      s.rockMesh.castShadow = true
      s.rockMesh.position.set(wx, rr * 0.55, wz)
      s.crater.visible = true
      s.crater.position.set(wx, 0.012, wz)
      s.crater.scale.set(rr * 0.95, rr * 0.8, 1)
      s.ring.visible = true
      s.ringMat.color.setHex(rock.size === 'giant' ? 0xff6b35 : 0xfff2cc)
      const isGiant = rock.size === 'giant'
      const isLarge = rock.size === 'large'
      spawnDust(wx, wz, rr, isGiant ? 26 : isLarge ? 18 : 12)
      spawnChips(wx, wz, rr, isGiant ? 22 : isLarge ? 14 : 9)
    },

    update(dt, now) {
      // 落地坑與衝擊波
      for (const s of slots) {
        if (s.mode !== 'landed' || !s.rock) continue
        const age = now - s.landedAt
        if (age >= LANDED_LIFE) {
          if (s.rockId !== null) slotByRock.delete(s.rockId)
          hideSlot(s)
          continue
        }
        const rr = s.rock.r * S
        const k = age / LANDED_LIFE
        // 岩塊落地後慢慢沉入沙中消失
        const sink = Math.max(0, age - 0.6) / (LANDED_LIFE - 0.6)
        s.rockMesh.position.y = rr * 0.55 - sink * rr * 1.4
        s.rockMesh.scale.setScalar(rr * 0.95 * (1 - sink * 0.35))
        s.craterMat.opacity = 0.6 * (1 - k)
        if (age < 0.35) {
          const w = age / 0.35
          s.ring.visible = true
          s.ring.scale.set(rr * (0.8 + w * 0.9), rr * (0.8 + w * 0.9), 1)
          s.ringMat.opacity = 0.9 * (1 - w)
        } else {
          s.ring.visible = false
        }
      }

      // 塵土
      for (const p of puffs) {
        if (!p.active) continue
        p.life += dt
        if (p.life >= p.maxLife) {
          p.active = false
          p.mesh.visible = false
          continue
        }
        const drag = Math.exp(-3.2 * dt)
        p.vx *= drag
        p.vz *= drag
        p.vy *= Math.exp(-1.5 * dt)
        p.mesh.position.x += p.vx * dt
        p.mesh.position.y += p.vy * dt
        p.mesh.position.z += p.vz * dt
        const t = p.life / p.maxLife
        p.mesh.scale.setScalar(p.scale * (0.6 + t * 1.2))
        p.mesh.rotation.y += dt * 1.5
        p.mat.opacity = 0.8 * (1 - t)
      }

      // 碎石
      for (const c of chips) {
        if (!c.active) continue
        c.life += dt
        if (c.life >= c.maxLife) {
          c.active = false
          c.mesh.visible = false
          continue
        }
        c.vy -= 18 * dt
        c.mesh.position.x += c.vx * dt
        c.mesh.position.y = Math.max(0.08, c.mesh.position.y + c.vy * dt)
        c.mesh.position.z += c.vz * dt
        if (c.mesh.position.y <= 0.08) {
          c.vx *= 0.6
          c.vz *= 0.6
          c.vy = Math.abs(c.vy) * 0.25
        }
        c.mesh.rotation.x += c.rx * dt
        c.mesh.rotation.z += c.rz * dt
      }

      // 暈眩星星旋轉
      dizzy.forEach((g) => {
        if (g.visible) g.rotation.y += dt * 4
      })
    },
  }
}
