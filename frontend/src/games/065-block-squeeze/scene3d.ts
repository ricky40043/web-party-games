import * as THREE from 'three'
import { three } from '@/sdk'
import {
  ARENA_BOTTOM,
  ARENA_CX,
  ARENA_CY,
  ARENA_H,
  ARENA_LEFT,
  ARENA_RIGHT,
  ARENA_TOP,
  ARENA_W,
  NOTCH_HALF_DEPTH,
  gapRect,
  solidSegments,
  wallFronts,
  type Gap,
  type SqueezeAxis,
} from './logic'

/**
 * 2D 邏輯座標（1920×1080 畫布像素）→ 3D 世界座標。
 * 畫布 +x → 世界 +X；畫布 +y（往下）→ 世界 +Z（朝向鏡頭）。
 * 「左右夾擊」= 牆從 ±X 推進；「上下夾擊」= 牆從遠端（-Z）與近端（+Z）推進。
 */
export const WORLD_SCALE = 1 / 60
export const toWorldX = (x: number) => (x - ARENA_CX) * WORLD_SCALE
export const toWorldZ = (y: number) => (y - ARENA_CY) * WORLD_SCALE
export const toWorldLen = (v: number) => v * WORLD_SCALE

export const HALF_W = toWorldLen(ARENA_W / 2)
export const HALF_D = toWorldLen(ARENA_H / 2)

/** 磚塊：沿推進方向 64px 一塊，三層堆疊 */
const BRICK_PX = 64
const LAYERS = 3
const LAYER_H = 0.66
const MAX_BRICKS = 1800

const BRICK_COLORS = [0xff6b6b, 0xffa94d, 0xffd43b, 0x69db7c, 0x4dabf7, 0x9775fa, 0xf783ac, 0x38d9a9]
const HAZARD_YELLOW = 0xffd43b
const HAZARD_DARK = 0x343a40

export interface SafePad {
  group: THREE.Group
  fill: THREE.Mesh
  border: THREE.Mesh
  fillMat: THREE.MeshStandardMaterial
  arrows: THREE.Mesh[]
}

export interface BlockSqueezeSceneRefs {
  root: THREE.Group
  walls: THREE.InstancedMesh
  pads: SafePad[]
  dangerStrips: THREE.Mesh[]
  dangerMat: THREE.MeshStandardMaterial
  centerLineH: THREE.Group
  centerLineV: THREE.Group
  rings: Map<string, { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }>
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  updateAmbient(dt: number, t: number): void
  /** 依 logic 的軸向、進度與缺口重排兩側磚牆（與 logic.pushFromWalls 的前沿完全相同） */
  layoutWalls(axis: SqueezeAxis, progress: number, gaps: Gap[], jitterPx: number): void
}

function toonMat(color: number, roughness = 0.6, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

function hash(a: number, b: number, c: number) {
  let h = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791)
  h = (h ^ (h >>> 13)) >>> 0
  return h
}

export function buildBlockSqueezeScene(playerIds: string[]): BlockSqueezeSceneRefs {
  const root = new THREE.Group()

  // ── 草地與遠景 ──
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), toonMat(0x86d46b, 0.95))
  grass.rotation.x = -Math.PI / 2
  grass.position.y = -0.45
  grass.receiveShadow = true
  root.add(grass)

  const hillMat = toonMat(0x51cf66, 0.9)
  for (const [hx, hz, hr, hh] of [
    [-36, -34, 16, 7],
    [-8, -42, 20, 9],
    [24, -38, 18, 8],
    [46, -22, 14, 6],
    [-48, 0, 14, 6],
  ]) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(hr, 1), hillMat)
    hill.scale.set(1.2, hh / hr, 0.9)
    hill.position.set(hx, -2.5, hz)
    root.add(hill)
  }

  // ── 場地底座與地磚（InstancedMesh 一次畫完） ──
  const base = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2 + 2.4, 0.5, HALF_D * 2 + 2.4), toonMat(0x495057, 0.8))
  base.position.y = -0.27
  base.receiveShadow = true
  root.add(base)

  const tilePx = 80
  const cols = Math.ceil(ARENA_W / tilePx)
  const rows = Math.ceil(ARENA_H / tilePx)
  const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.06, 1), toonMat(0xffffff, 0.85), cols * rows)
  const m4 = new THREE.Matrix4()
  const col = new THREE.Color()
  let ti = 0
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const x0 = ARENA_LEFT + c * tilePx
      const y0 = ARENA_TOP + r * tilePx
      const x1 = Math.min(ARENA_RIGHT, x0 + tilePx)
      const y1 = Math.min(ARENA_BOTTOM, y0 + tilePx)
      m4.makeScale(toWorldLen(x1 - x0) * 0.98, 1, toWorldLen(y1 - y0) * 0.98)
      m4.setPosition(toWorldX((x0 + x1) / 2), -0.03, toWorldZ((y0 + y1) / 2))
      tiles.setMatrixAt(ti, m4)
      tiles.setColorAt(ti, col.setHex((c + r) % 2 === 0 ? 0xf8f1e3 : 0xeadfc8))
      ti++
    }
  }
  tiles.receiveShadow = true
  root.add(tiles)

  // ── 四邊機關外框（磚牆從這裡推出） ──
  const rimMat = toonMat(0x5c677d, 0.6, 0.2)
  const rimTrimMat = toonMat(0xffc12e, 0.4, 0.2)
  const rimT = 1.1
  const rimH = 0.9
  const rims: [number, number, number, number][] = [
    [-(HALF_W + rimT / 2), 0, rimT, HALF_D * 2 + rimT * 2],
    [HALF_W + rimT / 2, 0, rimT, HALF_D * 2 + rimT * 2],
    [0, -(HALF_D + rimT / 2), HALF_W * 2, rimT],
    [0, HALF_D + rimT / 2, HALF_W * 2, rimT],
  ]
  for (const [x, z, w, d] of rims) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(w, rimH, d), rimMat)
    rim.position.set(x, rimH / 2 - 0.05, z)
    rim.castShadow = true
    rim.receiveShadow = true
    root.add(rim)
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.12, d + 0.02), rimTrimMat)
    trim.position.set(x, rimH, z)
    root.add(trim)
  }

  // ── 中央合攏基準線（虛線，依軸向顯示） ──
  const dashMat = toonMat(0xb8a98f, 0.8)
  const centerLineH = new THREE.Group()
  const centerLineV = new THREE.Group()
  const dashGeoH = new THREE.BoxGeometry(0.1, 0.02, 0.4)
  const dashGeoV = new THREE.BoxGeometry(0.4, 0.02, 0.1)
  for (let z = -HALF_D + 0.3; z < HALF_D; z += 0.8) {
    const d = new THREE.Mesh(dashGeoH, dashMat)
    d.position.set(0, 0.02, z)
    centerLineH.add(d)
  }
  for (let x = -HALF_W + 0.3; x < HALF_W; x += 0.8) {
    const d = new THREE.Mesh(dashGeoV, dashMat)
    d.position.set(x, 0.02, 0)
    centerLineV.add(d)
  }
  root.add(centerLineH, centerLineV)

  // ── 危險帶（缺口以外的合攏線）──
  const dangerMat = new THREE.MeshStandardMaterial({
    color: 0xff4d4d,
    emissive: 0xff2d2d,
    emissiveIntensity: 0.4,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  })
  const planeGeo = new THREE.PlaneGeometry(1, 1)
  planeGeo.rotateX(-Math.PI / 2)
  const dangerStrips: THREE.Mesh[] = []
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(planeGeo, dangerMat)
    s.position.y = 0.025
    s.visible = false
    root.add(s)
    dangerStrips.push(s)
  }

  // ── 安全缺口綠色地墊＋指向箭頭 ──
  const borderMat = toonMat(0x0ca678, 0.5)
  const arrowGeo = new THREE.ConeGeometry(0.34, 0.75, 4)
  arrowGeo.rotateZ(-Math.PI / 2) // 尖端朝 +X
  const arrowMat = new THREE.MeshStandardMaterial({ color: 0x20c997, emissive: 0x12b886, emissiveIntensity: 0.6, flatShading: true })
  const pads: SafePad[] = []
  for (let i = 0; i < 2; i++) {
    const group = new THREE.Group()
    const border = new THREE.Mesh(planeGeo, borderMat)
    border.position.y = 0.03
    const fillMat = new THREE.MeshStandardMaterial({
      color: 0x51cf66,
      emissive: 0x2fbf5a,
      emissiveIntensity: 0.5,
      roughness: 0.5,
      flatShading: true,
    })
    const fill = new THREE.Mesh(planeGeo, fillMat)
    fill.position.y = 0.04
    group.add(border, fill)
    const arrows: THREE.Mesh[] = []
    for (let k = 0; k < 2; k++) {
      const a = new THREE.Mesh(arrowGeo, arrowMat)
      a.position.y = 0.5
      a.castShadow = true
      group.add(a)
      arrows.push(a)
    }
    group.visible = false
    root.add(group)
    pads.push({ group, fill, border, fillMat, arrows })
  }

  // ── 兩側彩色磚牆（InstancedMesh） ──
  const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), toonMat(0xffffff, 0.55), MAX_BRICKS)
  walls.count = 0
  walls.castShadow = true
  walls.receiveShadow = true
  walls.frustumCulled = false
  root.add(walls)

  // ── 每位玩家腳下的安全／危險光圈 ──
  const rings = new Map<string, { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }>()
  const ringGeo = new THREE.TorusGeometry(0.72, 0.07, 4, 20)
  ringGeo.rotateX(Math.PI / 2)
  playerIds.forEach((id) => {
    const mat = new THREE.MeshStandardMaterial({ color: 0x20c997, emissive: 0x20c997, emissiveIntensity: 0.7 })
    const mesh = new THREE.Mesh(ringGeo, mat)
    mesh.position.y = 0.06
    mesh.visible = false
    root.add(mesh)
    rings.set(id, { mesh, mat })
  })

  // ── 裝飾 ──
  for (const [tx, tz, ts] of [
    [-16, -11, 1.3],
    [-17.5, 2, 1.15],
    [-15.5, 10, 1.1],
    [16, -11, 1.25],
    [17.5, 2, 1.2],
    [15.5, 10, 1.05],
    [-6, -13.5, 1.2],
    [7, -13.8, 1.3],
  ]) {
    const t = three.createTree(tx, tz, ts)
    t.position.y = -0.45
    root.add(t)
  }
  for (const [bx, bz, off] of [
    [-13.4, -9.6, 0],
    [13.4, -9.6, 3],
  ]) {
    const b = three.createBalloonPost(bx, bz, off)
    b.position.y = -0.45
    root.add(b)
  }

  const clouds: THREE.Group[] = []
  const cloudMat = toonMat(0xffffff, 0.9)
  const puffGeo = new THREE.DodecahedronGeometry(1.4, 1)
  for (let i = 0; i < 6; i++) {
    const cg = new THREE.Group()
    for (let k = 0; k < 3; k++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat)
      puff.position.set((k - 1) * 1.6, k === 1 ? 0.4 : 0, 0)
      puff.scale.set(1.2, 0.7, 0.9)
      cg.add(puff)
    }
    cg.position.set(-42 + i * 16, 15 + (i % 3) * 3, -28 - (i % 3) * 7)
    root.add(cg)
    clouds.push(cg)
  }

  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 90))
  root.add(podium.group)

  // ── 牆面排列 ──
  const tmpM = new THREE.Matrix4()
  const tmpC = new THREE.Color()
  function layoutWalls(axis: SqueezeAxis, progress: number, gaps: Gap[], jitterPx: number) {
    let n = 0
    if (progress <= 0.001) {
      walls.count = 0
      return
    }
    const { a, b } = wallFronts(axis, progress)
    const lo = axis === 'horizontal' ? ARENA_LEFT : ARENA_TOP
    const hi = axis === 'horizontal' ? ARENA_RIGHT : ARENA_BOTTOM
    // 沿合攏線切成「實心段」與「缺口段」，缺口段前沿內縮 NOTCH_HALF_DEPTH（與 logic 相同）
    const segs: { start: number; end: number; notch: boolean }[] = [
      ...solidSegments(axis, gaps).map((s) => ({ ...s, notch: false })),
      ...gaps.map((g) => ({ start: g.start, end: g.end, notch: true })),
    ].sort((p, q) => p.start - q.start)

    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? 1 : -1 // side 0：從 lo 往 + 推；side 1：從 hi 往 - 推
      let alongIdx = 0
      for (const seg of segs) {
        const front = side === 0
          ? Math.max(lo, (seg.notch ? a - NOTCH_HALF_DEPTH : a)) + jitterPx
          : Math.min(hi, (seg.notch ? b + NOTCH_HALF_DEPTH : b)) - jitterPx
        const len = seg.end - seg.start
        const nAlong = Math.max(1, Math.round(len / BRICK_PX))
        const alongSize = len / nAlong
        for (let k = 0; ; k++) {
          // 第 k 排磚：front 往後退 k 塊
          const inner = front - sign * k * BRICK_PX
          const center = inner - sign * BRICK_PX / 2
          if (side === 0 ? center < lo : center > hi) break
          for (let j = 0; j < nAlong; j++) {
            const alongC = seg.start + (j + 0.5) * alongSize
            for (let layer = 0; layer < LAYERS; layer++) {
              if (n >= MAX_BRICKS) break
              const y = LAYER_H * (layer + 0.5)
              const along = toWorldLen(alongSize) * 0.94
              const depth = toWorldLen(BRICK_PX) * 0.94
              if (axis === 'horizontal') {
                tmpM.makeScale(depth, LAYER_H * 0.92, along)
                tmpM.setPosition(toWorldX(center), y, toWorldZ(alongC))
              } else {
                tmpM.makeScale(along, LAYER_H * 0.92, depth)
                tmpM.setPosition(toWorldX(alongC), y, toWorldZ(center))
              }
              walls.setMatrixAt(n, tmpM)
              let hex: number
              if (k === 0) hex = (alongIdx + j + layer) % 2 === 0 ? HAZARD_YELLOW : HAZARD_DARK
              else hex = BRICK_COLORS[hash(k, alongIdx + j, layer + side * 7) % BRICK_COLORS.length]
              walls.setColorAt(n, tmpC.setHex(hex))
              n++
            }
          }
        }
        alongIdx += nAlong
      }
    }
    walls.count = n
    walls.instanceMatrix.needsUpdate = true
    if (walls.instanceColor) walls.instanceColor.needsUpdate = true
  }

  // 相機：前上方俯瞰整個場地（底部留排名列空間）
  const camLook = new THREE.Vector3(0, 0, 0.6)
  const camPos = new THREE.Vector3(0, 19.5, 12.8)
  const introCamPos = new THREE.Vector3(-13, 11, 17)
  const introCamLook = new THREE.Vector3(0, 0.5, 0)

  return {
    root,
    walls,
    pads,
    dangerStrips,
    dangerMat,
    centerLineH,
    centerLineV,
    rings,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    layoutWalls,
    updateAmbient(dt: number) {
      for (const c of clouds) {
        c.position.x += 0.8 * dt
        if (c.position.x > 55) c.position.x = -55
      }
    },
  }
}

/** 把缺口矩形（logic.gapRect）套到地墊上 */
export function placePad(pad: SafePad, axis: SqueezeAxis, gap: Gap) {
  const r = gapRect(axis, gap)
  const cx = toWorldX(r.x + r.w / 2)
  const cz = toWorldZ(r.y + r.h / 2)
  const w = toWorldLen(r.w)
  const d = toWorldLen(r.h)
  pad.group.position.set(cx, 0, cz)
  pad.border.scale.set(w, 1, d)
  pad.fill.scale.set(Math.max(0.1, w - 0.22), 1, Math.max(0.1, d - 0.22))
  // 箭頭在缺口兩側、指向缺口（horizontal：從 ±X 指入；vertical：從 ±Z 指入）
  const off = axis === 'horizontal' ? w / 2 + 0.9 : d / 2 + 0.9
  pad.arrows.forEach((ar, i) => {
    const s = i === 0 ? -1 : 1
    if (axis === 'horizontal') {
      ar.position.set(s * off, 0.5, 0)
      ar.rotation.set(0, s < 0 ? 0 : Math.PI, 0)
    } else {
      ar.position.set(0, 0.5, s * off)
      // 尖端 +X → 旋轉到 ∓Z 方向指向中心
      ar.rotation.set(0, s < 0 ? -Math.PI / 2 : Math.PI / 2, 0)
    }
    ar.userData.base = ar.position.clone()
    ar.userData.dir = s
  })
}
