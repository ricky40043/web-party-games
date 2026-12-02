import * as THREE from 'three'
import { three } from '@/sdk'
import { BRIDGE_H, BRIDGE_W, BRIDGE_X, BRIDGE_Y, CENTER_COLS, COLS, PLANK_H, PLANK_W, ROWS } from './logic'

/**
 * 2D 邏輯座標（1920×1080 畫布像素）→ 3D 世界座標。
 * 畫布 +x → 世界 +X（橋的長邊、左右兩端起火）；畫布 +y（往下）→ 世界 +Z（朝向鏡頭）。
 * 木板 (col,row) 的 3D 位置與 logic.plankAtPos 的格子完全對應。
 */
export const WORLD_SCALE = 1 / 64
const BRIDGE_CX = BRIDGE_X + BRIDGE_W / 2
const BRIDGE_CY = BRIDGE_Y + BRIDGE_H / 2
export const toWorldX = (x: number) => (x - BRIDGE_CX) * WORLD_SCALE
export const toWorldZ = (y: number) => (y - BRIDGE_CY) * WORLD_SCALE
export const HALF_LEN = (BRIDGE_W / 2) * WORLD_SCALE
export const HALF_WIDTH = (BRIDGE_H / 2) * WORLD_SCALE
export const PLANK_TOP = 0.12
export const CANYON_FLOOR_Y = -22

const PLANK_WX = PLANK_W * WORLD_SCALE
const PLANK_WZ = PLANK_H * WORLD_SCALE

export const plankCenterX = (col: number) => toWorldX(BRIDGE_X + (col + 0.5) * PLANK_W)
export const plankCenterZ = (row: number) => toWorldZ(BRIDGE_Y + (row + 0.5) * PLANK_H)

export interface PlankRig {
  mesh: THREE.Mesh
  mat: THREE.MeshStandardMaterial
  baseColor: THREE.Color
  x: number
  z: number
}

function toonMat(color: number, roughness = 0.65, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 固定數量的火焰／煙霧粒子池（不在每幀 new 物件） */
export class FlameFx {
  readonly group = new THREE.Group()
  private items: {
    mesh: THREE.Mesh
    vx: number
    vy: number
    vz: number
    life: number
    max: number
    size: number
    smoke: boolean
  }[] = []
  private cursor = 0

  constructor(count = 220) {
    const flameGeo = new THREE.ConeGeometry(0.22, 0.55, 5)
    const smokeGeo = new THREE.DodecahedronGeometry(0.28, 0)
    const mats = [
      new THREE.MeshBasicMaterial({ color: 0xffe066 }),
      new THREE.MeshBasicMaterial({ color: 0xff922b }),
      new THREE.MeshBasicMaterial({ color: 0xf03e3e }),
    ]
    const smokeMat = new THREE.MeshStandardMaterial({ color: 0x5c5f66, roughness: 1, flatShading: true, transparent: true, opacity: 0.55 })
    for (let i = 0; i < count; i++) {
      const smoke = i % 4 === 3
      const mesh = new THREE.Mesh(smoke ? smokeGeo : flameGeo, smoke ? smokeMat : mats[i % 3])
      mesh.visible = false
      this.group.add(mesh)
      this.items.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 1, smoke })
    }
  }

  spawn(x: number, y: number, z: number, intensity: number, random: () => number, wantSmoke = false) {
    // 依序找下一個（煙／火）粒子覆用
    for (let tries = 0; tries < 8; tries++) {
      const it = this.items[this.cursor]
      this.cursor = (this.cursor + 1) % this.items.length
      if (it.smoke !== wantSmoke) continue
      it.mesh.visible = true
      it.mesh.position.set(x + (random() - 0.5) * PLANK_WX * 0.7, y, z + (random() - 0.5) * PLANK_WZ * 0.7)
      it.vx = (random() - 0.5) * 0.4
      it.vy = (wantSmoke ? 1.2 : 1.6) + random() * 1.2
      it.vz = (random() - 0.5) * 0.4
      it.life = 0
      it.max = (wantSmoke ? 1.2 : 0.45) + random() * 0.35
      it.size = (0.6 + random() * 0.6) * (0.6 + intensity * 0.8)
      it.mesh.rotation.y = random() * Math.PI
      return
    }
  }

  update(dt: number) {
    for (const it of this.items) {
      if (!it.mesh.visible) continue
      it.life += dt
      if (it.life >= it.max) {
        it.mesh.visible = false
        continue
      }
      const t = it.life / it.max
      it.mesh.position.x += it.vx * dt
      it.mesh.position.y += it.vy * dt
      it.mesh.position.z += it.vz * dt
      const s = it.smoke ? it.size * (0.6 + t * 1.4) : it.size * (1 - t * 0.85)
      it.mesh.scale.setScalar(Math.max(0.01, s))
    }
  }

  dispose() {
    // geometry / material 由 engine.dispose() 走訪場景統一釋放
  }
}

export interface BurningBridgeSceneRefs {
  root: THREE.Group
  planks: PlankRig[]
  flames: FlameFx
  braziers: THREE.Vector3[]
  lavaMat: THREE.MeshStandardMaterial
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  updateAmbient(dt: number, t: number): void
}

export function buildBurningBridgeScene(random: () => number): BurningBridgeSceneRefs {
  const root = new THREE.Group()

  // ── 深谷底部熔岩河（往下看會發光） ──
  const lavaMat = new THREE.MeshStandardMaterial({
    color: 0xff6b1a,
    emissive: 0xff4500,
    emissiveIntensity: 0.9,
    roughness: 0.6,
    flatShading: true,
  })
  const lava = new THREE.Mesh(new THREE.PlaneGeometry(140, 60, 20, 8), lavaMat)
  lava.rotation.x = -Math.PI / 2
  lava.position.y = CANYON_FLOOR_Y
  root.add(lava)

  // ── 兩端懸崖（橋頭）與後方峽谷岩壁 ──
  const rockA = toonMat(0xc2773a, 0.9)
  const rockB = toonMat(0xa85d2c, 0.9)
  const grassTop = toonMat(0x8bd16b, 0.9)
  for (const side of [-1, 1]) {
    const cliff = new THREE.Mesh(new THREE.BoxGeometry(30, 26, 40), side < 0 ? rockA : rockB)
    cliff.position.set(side * (HALF_LEN + 17.6), -13.05, -4)
    cliff.receiveShadow = true
    root.add(cliff)
    const top = new THREE.Mesh(new THREE.BoxGeometry(30, 0.3, 40), grassTop)
    top.position.set(side * (HALF_LEN + 17.6), 0, -4)
    top.receiveShadow = true
    root.add(top)
    // 崖邊碎岩
    for (let i = 0; i < 6; i++) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(1.6 + random() * 1.4, 0), i % 2 ? rockA : rockB)
      r.position.set(side * (HALF_LEN + 3.2 + random() * 0.8), -3 - i * 3.2, -6 + random() * 12)
      root.add(r)
    }
  }
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(HALF_LEN * 2 + 6, 26, 6), rockB)
  backWall.position.set(0, -13, -22)
  root.add(backWall)
  for (let i = 0; i < 10; i++) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(2 + random() * 2, 0), i % 2 ? rockA : rockB)
    r.position.set(-HALF_LEN + (i / 9) * HALF_LEN * 2, -2 - random() * 6, -19 + random() * 2)
    root.add(r)
  }
  const backTop = new THREE.Mesh(new THREE.BoxGeometry(HALF_LEN * 2 + 6, 0.3, 6), grassTop)
  backTop.position.set(0, 0.05, -22)
  root.add(backTop)

  // 懸崖上的樹
  for (const [tx, tz, ts] of [
    [-HALF_LEN - 5, -9, 1.3],
    [-HALF_LEN - 9, -2, 1.2],
    [-HALF_LEN - 7, 6, 1.1],
    [HALF_LEN + 5, -9, 1.25],
    [HALF_LEN + 9, -1, 1.2],
    [HALF_LEN + 7, 6, 1.05],
    [-6, -21, 1.3],
    [5, -21.5, 1.2],
  ]) {
    root.add(three.createTree(tx, tz, ts))
  }

  // ── 木板（14×4），位置與 logic 格子一一對應 ──
  const plankGeo = new THREE.BoxGeometry(PLANK_WX * 0.93, 0.24, PLANK_WZ * 0.94)
  const planks: PlankRig[] = []
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const isCenter = col === CENTER_COLS[0] || col === CENTER_COLS[1]
      const alt = (col + row) % 2 === 0
      const hex = isCenter ? (alt ? 0xf0c27b : 0xe6b46a) : alt ? 0xc98a4b : 0xb97a3d
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.75,
        metalness: 0.02,
        flatShading: true,
        emissive: 0x000000,
      })
      const mesh = new THREE.Mesh(plankGeo, mat)
      const x = plankCenterX(col)
      const z = plankCenterZ(row)
      mesh.position.set(x, 0, z)
      mesh.castShadow = true
      mesh.receiveShadow = true
      root.add(mesh)
      planks.push({ mesh, mat, baseColor: new THREE.Color(hex), x, z })
    }
  }

  // 橋下橫樑（純裝飾，位於木板下方）
  const beamMat = toonMat(0x6b3f1d, 0.8)
  for (const z of [-HALF_WIDTH + 0.3, HALF_WIDTH - 0.3]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(HALF_LEN * 2 + 2, 0.18, 0.22), beamMat)
    beam.position.set(0, -0.24, z)
    root.add(beam)
  }

  // ── 護欄木柱與繩索（兩側） ──
  const postMat = toonMat(0x7c4a1e, 0.8)
  const ropeMat = toonMat(0xe9c46a, 0.7)
  const postGeo = new THREE.CylinderGeometry(0.1, 0.13, 1.3, 6)
  const sideZ = HALF_WIDTH + 0.22
  for (const s of [-1, 1]) {
    for (let c = 0; c <= COLS; c++) {
      const post = new THREE.Mesh(postGeo, postMat)
      post.position.set(toWorldX(BRIDGE_X + c * PLANK_W), 0.55, s * sideZ)
      post.castShadow = true
      root.add(post)
    }
    for (const y of [0.65, 1.15]) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, HALF_LEN * 2 + 2.4, 5), ropeMat)
      rope.rotation.z = Math.PI / 2
      rope.position.set(0, y, s * sideZ)
      root.add(rope)
    }
    // 兩端高木塔＋下垂主纜
    for (const e of [-1, 1]) {
      // 橋墩木塔：從谷底一路撐到主纜高度
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 4.2 - CANYON_FLOOR_Y, 6), postMat)
      tower.position.set(e * (HALF_LEN + 0.6), (4.2 + CANYON_FLOOR_Y) / 2, s * sideZ)
      tower.castShadow = true
      root.add(tower)
    }
    const segs = 16
    for (let i = 0; i < segs; i++) {
      const x0 = -HALF_LEN - 0.6 + (i / segs) * (HALF_LEN * 2 + 1.2)
      const x1 = -HALF_LEN - 0.6 + ((i + 1) / segs) * (HALF_LEN * 2 + 1.2)
      const sag = (x: number) => 4.1 - 2.6 * (1 - Math.pow(x / (HALF_LEN + 0.6), 2))
      const y0 = sag(x0)
      const y1 = sag(x1)
      const len = Math.hypot(x1 - x0, y1 - y0)
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 5), ropeMat)
      cable.position.set((x0 + x1) / 2, (y0 + y1) / 2, s * sideZ)
      cable.rotation.z = Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2
      root.add(cable)
    }
  }

  // ── 中央安全區：綠色旗幟拱門（中央兩列木板） ──
  const flagMat = toonMat(0x40c057, 0.5)
  const flagPoleMat = toonMat(0xffffff, 0.4)
  const cx0 = toWorldX(BRIDGE_X + CENTER_COLS[0] * PLANK_W)
  const cx1 = toWorldX(BRIDGE_X + (CENTER_COLS[1] + 1) * PLANK_W)
  const flags: THREE.Mesh[] = []
  for (const s of [-1, 1]) {
    for (const x of [cx0, cx1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), flagPoleMat)
      pole.position.set(x, 1.3, s * (sideZ + 0.15))
      root.add(pole)
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.42, 0.04), flagMat)
      flag.position.set(x + 0.37, 2.35, s * (sideZ + 0.15))
      root.add(flag)
      flags.push(flag)
    }
  }
  // 中央區兩側綠色發光邊條
  const safeStripMat = new THREE.MeshStandardMaterial({ color: 0x69db7c, emissive: 0x2fbf5a, emissiveIntensity: 0.6, flatShading: true })
  for (const x of [cx0, cx1]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, HALF_WIDTH * 2), safeStripMat)
    strip.position.set(x, PLANK_TOP + 0.02, 0)
    root.add(strip)
  }

  // ── 兩端火盆（火從這裡開始燒） ──
  const braziers: THREE.Vector3[] = []
  const bowlMat = toonMat(0x495057, 0.5, 0.4)
  for (const e of [-1, 1]) {
    for (const s of [-1, 1]) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.25, 0.5, 8), bowlMat)
      const p = new THREE.Vector3(e * (HALF_LEN + 3.4), 0.4, s * (HALF_WIDTH - 0.3))
      bowl.position.copy(p)
      root.add(bowl)
      braziers.push(new THREE.Vector3(p.x, p.y + 0.3, p.z))
    }
  }

  const flames = new FlameFx()
  root.add(flames.group)

  // 雲
  const cloudMat = toonMat(0xffffff, 0.9)
  const puffGeo = new THREE.DodecahedronGeometry(1.4, 1)
  const clouds: THREE.Group[] = []
  for (let i = 0; i < 6; i++) {
    const cg = new THREE.Group()
    for (let k = 0; k < 3; k++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat)
      puff.position.set((k - 1) * 1.6, k === 1 ? 0.4 : 0, 0)
      puff.scale.set(1.2, 0.7, 0.9)
      cg.add(puff)
    }
    cg.position.set(-45 + i * 17, 14 + (i % 3) * 3, -34 - (i % 2) * 6)
    root.add(cg)
    clouds.push(cg)
  }

  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 90))
  root.add(podium.group)

  const camLook = new THREE.Vector3(0, -0.6, 0.6)
  const camPos = new THREE.Vector3(0, 16.5, 17.5)
  const introCamPos = new THREE.Vector3(-20, 8, 14)
  const introCamLook = new THREE.Vector3(-4, -2, 0)

  return {
    root,
    planks,
    flames,
    braziers,
    lavaMat,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    updateAmbient(dt: number, t: number) {
      lavaMat.emissiveIntensity = 0.8 + 0.2 * Math.sin(t * 2.2)
      for (const c of clouds) {
        c.position.x += 0.7 * dt
        if (c.position.x > 55) c.position.x = -55
      }
      flags.forEach((f, i) => (f.rotation.y = Math.sin(t * 4 + i) * 0.25))
    },
  }
}
