import * as THREE from 'three'
import { three } from '@/sdk'
import { BOARD_H, BOARD_W, BOARD_X, BOARD_Y, COLS, CRACK_DURATION, ROWS, TILE_SIZE, type Tile } from './logic'

/** 2D 邏輯座標（px）→ 3D 世界座標：x→x、y→z，比例 1/60 */
export const S = 1 / 60
export const BOARD_CX = BOARD_X + BOARD_W / 2
export const BOARD_CY = BOARD_Y + BOARD_H / 2
export const WORLD_W = BOARD_W * S
export const WORLD_D = BOARD_H * S

export function toWorldX(x: number) {
  return (x - BOARD_CX) * S
}
export function toWorldZ(y: number) {
  return (y - BOARD_CY) * S
}

const TILE_FALL_LIFE = 2.6
const CLOUD_SEA_Y = -26

const INTACT_A = new THREE.Color(0xf7fbff)
const INTACT_B = new THREE.Color(0xd6ecff)
const CRACK_1 = new THREE.Color(0xffe066)
const CRACK_2 = new THREE.Color(0xff9f43)
const CRACK_3 = new THREE.Color(0xff5252)

function toonMat(color: number, roughness = 0.7, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

interface TileRig {
  group: THREE.Group
  topMat: THREE.MeshStandardMaterial
  bar: THREE.Mesh
  crack: THREE.Mesh
  cx: number
  cz: number
  even: boolean
  spinX: number
  spinZ: number
}

interface CloudPuff {
  group: THREE.Group
  speed: number
}

export interface FallingFloorSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  center: THREE.Vector3
  syncTiles(tiles: readonly Tile[], now: number): void
  update(dt: number, t: number): void
}

export function buildFallingFloorScene(random: () => number): FallingFloorSceneRefs {
  const root = new THREE.Group()

  // ── 1. 下方雲海 ──
  const seaMat = toonMat(0xffffff, 0.95)
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), seaMat)
  sea.rotation.x = -Math.PI / 2
  sea.position.y = CLOUD_SEA_Y - 1.5
  root.add(sea)
  const blobGeo = new THREE.DodecahedronGeometry(1, 0)
  const blobMats = [toonMat(0xffffff, 0.95), toonMat(0xeef6ff, 0.95), toonMat(0xdbeafe, 0.95)]
  const blobs = new THREE.InstancedMesh(blobGeo, blobMats[0], 140)
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  for (let i = 0; i < 140; i++) {
    const a = random() * Math.PI * 2
    const r = random() * 90
    const s = 3 + random() * 6
    e.set(random(), random() * 3, random())
    q.setFromEuler(e)
    m4.compose(new THREE.Vector3(Math.cos(a) * r, CLOUD_SEA_Y + random() * 1.5, Math.sin(a) * r - 10), q, new THREE.Vector3(s * 1.4, s * 0.55, s))
    blobs.setMatrixAt(i, m4)
  }
  root.add(blobs)

  // 飄在高空的小雲
  const clouds: CloudPuff[] = []
  const makeCloud = (x: number, y: number, z: number, s: number) => {
    const g = new THREE.Group()
    const parts: [number, number, number, number][] = [
      [0, 0, 0, 1],
      [0.9, 0.2, 0.1, 0.8],
      [-0.9, 0.1, -0.1, 0.75],
      [0.3, 0.55, 0, 0.7],
    ]
    for (const [px, py, pz, ps] of parts) {
      const m = new THREE.Mesh(blobGeo, blobMats[Math.floor(random() * 2)])
      m.position.set(px, py, pz)
      m.scale.set(ps, ps * 0.75, ps * 0.85)
      g.add(m)
    }
    g.scale.setScalar(s)
    g.position.set(x, y, z)
    root.add(g)
    clouds.push({ group: g, speed: 0.6 + random() * 1.2 })
  }
  for (let i = 0; i < 9; i++) {
    makeCloud(-40 + random() * 80, -6 - random() * 10, -30 + random() * 40, 1.6 + random() * 1.8)
  }
  for (let i = 0; i < 5; i++) {
    makeCloud(-50 + random() * 100, 4 + random() * 8, -45 - random() * 20, 2.5 + random() * 2)
  }

  // ── 2. 懸空方形地磚（上面亮色石板＋下面倒錐岩塊）──
  const tileSize = TILE_SIZE * S
  const topGeo = new THREE.BoxGeometry(tileSize - 0.12, 0.36, tileSize - 0.12)
  const underGeo = new THREE.ConeGeometry(tileSize * 0.6, tileSize * 0.75, 4, 1)
  const underMats = [toonMat(0x9bb7d4, 0.85), toonMat(0x86a3c3, 0.85)]
  const barGeo = new THREE.PlaneGeometry(1, 1)
  const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false })
  const crackGeo = new THREE.PlaneGeometry(1, 1)
  const crackMat = new THREE.MeshBasicMaterial({
    map: makeCrackTexture(),
    transparent: true,
    depthWrite: false,
  })
  const tiles: TileRig[] = []
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const cx = toWorldX(BOARD_X + col * TILE_SIZE + TILE_SIZE / 2)
      const cz = toWorldZ(BOARD_Y + row * TILE_SIZE + TILE_SIZE / 2)
      const even = (col + row) % 2 === 0
      const group = new THREE.Group()
      const topMat = new THREE.MeshStandardMaterial({
        color: even ? INTACT_A : INTACT_B,
        roughness: 0.55,
        metalness: 0.04,
        flatShading: true,
        emissive: 0x000000,
      })
      const top = new THREE.Mesh(topGeo, topMat)
      top.position.y = -0.18
      top.receiveShadow = true
      top.castShadow = true
      group.add(top)
      const under = new THREE.Mesh(underGeo, underMats[(col * 7 + row * 3) % 2])
      under.rotation.x = Math.PI
      under.rotation.y = Math.PI / 4
      under.scale.set(1, 0.6 + random() * 0.6, 1)
      under.position.y = -0.36 - (tileSize * 0.75 * under.scale.y) / 2
      group.add(under)

      const crack = new THREE.Mesh(crackGeo, crackMat)
      crack.rotation.x = -Math.PI / 2
      crack.rotation.z = random() * Math.PI * 2
      crack.position.y = 0.012
      crack.scale.set(tileSize * 0.86, tileSize * 0.86, 1)
      crack.visible = false
      group.add(crack)

      const bar = new THREE.Mesh(barGeo, barMat)
      bar.rotation.x = -Math.PI / 2
      bar.position.set(0, 0.02, tileSize * 0.32)
      bar.visible = false
      group.add(bar)

      group.position.set(cx, 0, cz)
      root.add(group)
      tiles.push({
        group,
        topMat,
        bar,
        crack,
        cx,
        cz,
        even,
        spinX: (random() - 0.5) * 3,
        spinZ: (random() < 0.5 ? -1 : 1) * (1.2 + random() * 1.8),
      })
    }
  }

  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 90))
  root.add(podium.group)
  // 頒獎台下方也是懸空的雲島
  const podiumIsland = new THREE.Mesh(new THREE.ConeGeometry(12, 9, 7), underMats[0])
  podiumIsland.rotation.x = Math.PI
  podiumIsland.position.set(0, -4.9, 90)
  root.add(podiumIsland)

  const center = new THREE.Vector3(0, 0, 0)
  const camLook = new THREE.Vector3(0, -0.4, 0.2)
  const camPos = new THREE.Vector3(0, 19.5, 15.2)
  const introCamPos = new THREE.Vector3(0, -6, 30)
  const introCamLook = new THREE.Vector3(0, 0, 0)
  const tmp = new THREE.Color()

  return {
    root,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    center,

    syncTiles(states, now) {
      for (let i = 0; i < tiles.length; i++) {
        const tr = tiles[i]
        const st = states[i]
        if (!st) continue
        if (st.state === 'intact') {
          tr.group.visible = true
          tr.group.position.set(tr.cx, 0, tr.cz)
          tr.group.rotation.set(0, 0, 0)
          tr.topMat.color.copy(tr.even ? INTACT_A : INTACT_B)
          tr.topMat.emissive.setRGB(0, 0, 0)
          tr.bar.visible = false
          tr.crack.visible = false
          continue
        }
        if (st.state === 'cracking') {
          // 先晃動：越接近掉落晃得越兇，顏色黃→橘→紅
          const p = THREE.MathUtils.clamp(1 - st.crackTimer / CRACK_DURATION, 0, 1)
          const amp = 0.03 + p * 0.11
          const ph = now * (38 + p * 24) + tr.cx * 3.1 + tr.cz * 5.7
          tr.group.visible = true
          tr.group.position.set(tr.cx + Math.sin(ph) * amp, -p * 0.08, tr.cz + Math.cos(ph * 1.3) * amp)
          tr.group.rotation.set(Math.sin(ph * 0.7) * 0.05 * p, 0, Math.cos(ph * 0.9) * 0.05 * p)
          if (p < 0.45) tmp.copy(CRACK_1)
          else if (p < 0.78) tmp.copy(CRACK_1).lerp(CRACK_2, (p - 0.45) / 0.33)
          else tmp.copy(CRACK_2).lerp(CRACK_3, (p - 0.78) / 0.22)
          tr.topMat.color.copy(tmp)
          tr.topMat.emissive.setRGB(0.18 * p, 0.05 * p, 0)
          tr.crack.visible = true
          tr.bar.visible = true
          const w = TILE_SIZE * S * 0.7 * (1 - p)
          tr.bar.scale.set(Math.max(0.04, w), 0.12, 1)
          continue
        }
        // gone：帶旋轉往下掉，消失在雲海
        const age = st.fellAt === null ? TILE_FALL_LIFE : now - st.fellAt
        if (age >= TILE_FALL_LIFE || age < 0) {
          tr.group.visible = false
          continue
        }
        tr.group.visible = true
        tr.bar.visible = false
        tr.crack.visible = true
        tr.topMat.color.copy(CRACK_3)
        tr.group.position.set(tr.cx, -0.5 * 14 * age * age - 0.2, tr.cz)
        tr.group.rotation.set(age * tr.spinX, 0, age * tr.spinZ)
      }
    },

    update(dt, t) {
      for (const c of clouds) {
        c.group.position.x += c.speed * dt
        if (c.group.position.x > 60) c.group.position.x = -60
        c.group.position.y += Math.sin(t * 0.6 + c.speed * 7) * 0.002
      }
    },
  }
}

/** 裂痕貼圖（Canvas 畫一次，所有龜裂格共用） */
function makeCrackTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const g = c.getContext('2d')
  if (g) {
    g.clearRect(0, 0, 128, 128)
    g.strokeStyle = 'rgba(60, 26, 18, 0.85)'
    g.lineWidth = 5
    g.lineJoin = 'round'
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(20, 24)
    g.lineTo(52, 54)
    g.lineTo(66, 66)
    g.lineTo(106, 104)
    g.moveTo(52, 54)
    g.lineTo(98, 22)
    g.moveTo(66, 66)
    g.lineTo(28, 100)
    g.moveTo(80, 80)
    g.lineTo(96, 66)
    g.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

