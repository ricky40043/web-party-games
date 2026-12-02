import * as THREE from 'three'
import { three } from '@/sdk'
import { BOARD_BOTTOM, BOARD_LEFT, BOARD_RIGHT, BOARD_TOP, TILE_COUNT, TILE_SIZE, tileRect, type TileState } from './logic'

/** 2D 邏輯座標（px）→ 3D 世界座標：x→x、y→z，比例 1/60 */
export const S = 1 / 60
export const BOARD_CX = (BOARD_LEFT + BOARD_RIGHT) / 2
export const BOARD_CY = (BOARD_TOP + BOARD_BOTTOM) / 2
export const BOARD_W = (BOARD_RIGHT - BOARD_LEFT) * S
export const BOARD_D = (BOARD_BOTTOM - BOARD_TOP) * S
export const TILE_TOP = 0.2

export function toWorldX(x: number) {
  return (x - BOARD_CX) * S
}
export function toWorldZ(y: number) {
  return (y - BOARD_CY) * S
}

const STEAM_POOL = 140

const SAFE_A = new THREE.Color(0x5eead4)
const SAFE_B = new THREE.Color(0x99f6e4)
const WARN_A = new THREE.Color(0xffca2c)
const WARN_B = new THREE.Color(0xff8c1a)
const LAVA_A = new THREE.Color(0xff2a1a)
const LAVA_B = new THREE.Color(0xff6a00)

function toonMat(color: number, roughness = 0.7, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

interface TileRig {
  mesh: THREE.Mesh
  mat: THREE.MeshStandardMaterial
  inset: THREE.Mesh
  insetMat: THREE.MeshBasicMaterial
  glow: THREE.Mesh
  glowMat: THREE.MeshBasicMaterial
  cx: number
  cz: number
  checker: boolean
}

interface Steam {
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

export interface HotFloorSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  center: THREE.Vector3
  footRings: Map<string, { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; base: THREE.Color }>
  tileCenter(i: number): THREE.Vector3
  /** 依格子狀態更新顏色、閃爍、紅光；warnRatio = 預警剩餘比例（1→0） */
  syncTiles(tiles: readonly TileState[], warnRatio: number, t: number): void
  steamBurst(x: number, z: number, count: number): void
  update(dt: number, t: number, tiles: readonly TileState[]): void
}

export function buildHotFloorScene(playerIds: string[], playerHex: string[], random: () => number): HotFloorSceneRefs {
  const root = new THREE.Group()

  // ── 1. 海面與小島 ──
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(360, 360), toonMat(0x38bdf8, 0.35, 0.1))
  sea.rotation.x = -Math.PI / 2
  sea.position.y = -2.2
  root.add(sea)

  const island = new THREE.Mesh(new THREE.CylinderGeometry(24, 28, 2.4, 14), toonMat(0xf5deb3, 0.95))
  island.position.y = -1.5
  island.receiveShadow = true
  root.add(island)
  const grass = new THREE.Mesh(new THREE.CylinderGeometry(21, 23.5, 0.4, 14), toonMat(0x7dd36f, 0.9))
  grass.position.y = -0.25
  grass.receiveShadow = true
  root.add(grass)

  // ── 2. 火山（背景，冒煙）──
  const volcano = new THREE.Group()
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(5, 18, 20, 8, 1, true), toonMat(0x8b5a3c, 0.9))
  cone.position.y = 8
  volcano.add(cone)
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(4.6, 5, 0.8, 8),
    new THREE.MeshStandardMaterial({ color: 0xff6a00, emissive: 0xff4500, emissiveIntensity: 0.9, flatShading: true }),
  )
  rim.position.y = 18.2
  volcano.add(rim)
  const stripeMat = toonMat(0xff7a1a, 0.7)
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.9, 9 - i * 2, 0.4), stripeMat)
    const a = -0.5 + i * 0.5
    s.position.set(Math.sin(a) * 9.5, 12.5 - i, Math.cos(a) * 9.5)
    s.rotation.set(-0.55, a, 0)
    volcano.add(s)
  }
  volcano.position.set(-6, -2, -46)
  root.add(volcano)
  const smokeMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 1, transparent: true, opacity: 0.8, flatShading: true })
  const smokeGeo = new THREE.DodecahedronGeometry(1, 0)
  const smokes: THREE.Mesh[] = []
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(smokeGeo, smokeMat)
    root.add(m)
    smokes.push(m)
  }

  // 棕櫚樹
  const trunkMat = toonMat(0xa0703c, 0.85)
  const leafMat = toonMat(0x22c55e, 0.7)
  const addPalm = (x: number, z: number, s: number) => {
    const g = new THREE.Group()
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.22 - i * 0.03, 0.28 - i * 0.03, 1.1, 6), trunkMat)
      seg.position.set(i * 0.12, 0.55 + i * 1.05, 0)
      seg.rotation.z = -0.08
      g.add(seg)
    }
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.6, 4), leafMat)
      const a = (i / 6) * Math.PI * 2
      leaf.position.set(0.45 + Math.cos(a) * 1.0, 4.4, Math.sin(a) * 1.0)
      leaf.rotation.set(Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25)
      g.add(leaf)
    }
    g.scale.setScalar(s)
    g.position.set(x, 0, z)
    g.rotation.y = random() * Math.PI * 2
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true
    })
    root.add(g)
  }
  addPalm(-15.5, -6, 1.1)
  addPalm(-16, 4, 0.95)
  addPalm(15.5, -5, 1.05)
  addPalm(16.2, 5, 0.9)
  addPalm(-9, -12.5, 1.15)
  addPalm(10, -12.8, 1.0)

  // ── 3. 機關地板底座 ──
  const baseMat = toonMat(0x3d334c, 0.8)
  const base = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 1.2, 1.4, BOARD_D + 1.2), baseMat)
  base.position.y = -0.7
  base.receiveShadow = true
  root.add(base)
  const trimMat = toonMat(0xff9e2c, 0.5, 0.15)
  const trimT = 0.25
  for (const [x, z, w, d] of [
    [0, -BOARD_D / 2 - 0.45, BOARD_W + 1.2, trimT],
    [0, BOARD_D / 2 + 0.45, BOARD_W + 1.2, trimT],
    [-BOARD_W / 2 - 0.45, 0, trimT, BOARD_D + 1.2],
    [BOARD_W / 2 + 0.45, 0, trimT, BOARD_D + 1.2],
  ] as [number, number, number, number][]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), trimMat)
    t.position.set(x, 0.1, z)
    root.add(t)
  }

  // ── 4. 24 塊地板格 ──
  const tileSize = TILE_SIZE * S
  const tileGeo = new THREE.BoxGeometry(tileSize - 0.16, 0.4, tileSize - 0.16)
  const planeGeo = new THREE.PlaneGeometry(1, 1)
  const tiles: TileRig[] = []
  for (let i = 0; i < TILE_COUNT; i++) {
    const r = tileRect(i)
    const cx = toWorldX(r.cx)
    const cz = toWorldZ(r.cy)
    const checker = (r.col + r.row) % 2 === 0
    const mat = new THREE.MeshStandardMaterial({
      color: checker ? SAFE_A : SAFE_B,
      roughness: 0.45,
      metalness: 0.05,
      flatShading: true,
      emissive: 0x000000,
    })
    const mesh = new THREE.Mesh(tileGeo, mat)
    mesh.position.set(cx, 0, cz)
    mesh.receiveShadow = true
    root.add(mesh)

    // 預警倒數：由中心往外擴大的紅色方塊
    const insetMat = new THREE.MeshBasicMaterial({ color: 0xb82500, transparent: true, opacity: 0.4, depthWrite: false })
    const inset = new THREE.Mesh(planeGeo, insetMat)
    inset.rotation.x = -Math.PI / 2
    inset.position.set(cx, TILE_TOP + 0.012, cz)
    inset.visible = false
    root.add(inset)

    // 熔岩紅光（疊加發光層）
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xffb02e,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const glow = new THREE.Mesh(planeGeo, glowMat)
    glow.rotation.x = -Math.PI / 2
    glow.position.set(cx, TILE_TOP + 0.02, cz)
    glow.scale.set(tileSize * 0.9, tileSize * 0.9, 1)
    glow.visible = false
    root.add(glow)

    tiles.push({ mesh, mat, inset, insetMat, glow, glowMat, cx, cz, checker })
  }

  // ── 5. 熱氣粒子池 ──
  const steamGeo = new THREE.DodecahedronGeometry(0.32, 0)
  const steams: Steam[] = []
  for (let i = 0; i < STEAM_POOL; i++) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.7, flatShading: true })
    const mesh = new THREE.Mesh(steamGeo, mat)
    mesh.visible = false
    root.add(mesh)
    steams.push({ mesh, mat, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, scale: 1, active: false })
  }
  const spawnSteam = (x: number, z: number, spread: number, upward: number) => {
    const p = steams.find((s) => !s.active)
    if (!p) return
    p.active = true
    p.life = 0
    p.maxLife = 0.8 + random() * 0.7
    p.scale = 0.6 + random() * 0.8
    p.vx = (random() - 0.5) * 0.8
    p.vz = (random() - 0.5) * 0.8
    p.vy = upward + random() * 1.4
    p.mesh.position.set(x + (random() - 0.5) * spread, TILE_TOP + 0.1, z + (random() - 0.5) * spread)
    p.mesh.visible = true
  }

  // ── 6. 玩家腳下識別環（站在預警格時變紅閃爍）──
  const ringGeo = new THREE.RingGeometry(0.5, 0.66, 28)
  const footRings = new Map<string, { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; base: THREE.Color }>()
  playerIds.forEach((id, i) => {
    const baseColor = new THREE.Color(playerHex[i] ?? '#ffffff')
    const mat = new THREE.MeshBasicMaterial({ color: baseColor.clone(), transparent: true, opacity: 0.85, depthWrite: false })
    const mesh = new THREE.Mesh(ringGeo, mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.renderOrder = 5
    root.add(mesh)
    footRings.set(id, { mesh, mat, base: baseColor })
  })

  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 90))
  root.add(podium.group)

  const center = new THREE.Vector3(0, 0, 0)
  const camLook = new THREE.Vector3(0, 0, 0.2)
  const camPos = new THREE.Vector3(0, 20, 15.4)
  const introCamPos = new THREE.Vector3(12, 30, 30)
  const introCamLook = new THREE.Vector3(-2, 3, -8)

  const tmp = new THREE.Color()
  let steamAcc = 0

  return {
    root,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    center,
    footRings,

    tileCenter(i) {
      const t = tiles[i]
      return new THREE.Vector3(t.cx, TILE_TOP, t.cz)
    },

    syncTiles(states, warnRatio, t) {
      for (let i = 0; i < tiles.length; i++) {
        const tr = tiles[i]
        const st = states[i]
        if (st === 'safe') {
          tr.mat.color.copy(tr.checker ? SAFE_A : SAFE_B)
          tr.mat.emissive.setRGB(0, 0, 0)
          tr.mesh.position.y = 0
          tr.inset.visible = false
          tr.glow.visible = false
        } else if (st === 'warn') {
          // 越接近噴發閃得越急：在清涼色與橘黃色之間來回
          const freq = 8 + (1 - warnRatio) * 18
          const flash = 0.5 + 0.5 * Math.sin(t * freq + i * 0.4)
          const safeC = tr.checker ? SAFE_A : SAFE_B
          // 前段偏黃、後段偏橘；亮/暗交替閃爍
          tmp.copy(WARN_A).lerp(WARN_B, 1 - warnRatio)
          tr.mat.color.copy(safeC).lerp(tmp, flash > 0.5 ? 1 : 0.35)
          tr.mat.emissive.setRGB(0.25 * flash, 0.1 * flash, 0)
          tr.mesh.position.y = Math.sin(t * 40 + i) * 0.025 * (1 - warnRatio)
          const k = 0.15 + (1 - warnRatio) * 0.8
          const size = TILE_SIZE * S * 0.9 * k
          tr.inset.visible = true
          tr.inset.scale.set(size, size, 1)
          tr.insetMat.opacity = 0.3 + 0.25 * flash
          tr.glow.visible = false
        } else {
          // 燙！發紅光
          const pulse = 0.5 + 0.5 * Math.sin(t * 14 + i * 1.1)
          tr.mat.color.copy(LAVA_A).lerp(LAVA_B, pulse)
          tr.mat.emissive.setRGB(0.9 + pulse * 0.3, 0.22 + pulse * 0.12, 0.02)
          tr.mesh.position.y = 0
          tr.inset.visible = false
          tr.glow.visible = true
          tr.glowMat.opacity = 0.35 + pulse * 0.35
        }
      }
    },

    steamBurst(x, z, count) {
      for (let i = 0; i < count; i++) spawnSteam(x, z, 0.9, 2.5)
    },

    update(dt, t, states) {
      // 熔岩格持續冒熱氣
      steamAcc += dt
      const interval = 1 / 30
      while (steamAcc >= interval) {
        steamAcc -= interval
        for (let i = 0; i < tiles.length; i++) {
          if (states[i] === 'lava' && random() < 0.16) {
            spawnSteam(tiles[i].cx, tiles[i].cz, TILE_SIZE * S * 0.8, 1.6)
          }
        }
      }
      for (const p of steams) {
        if (!p.active) continue
        p.life += dt
        if (p.life >= p.maxLife) {
          p.active = false
          p.mesh.visible = false
          continue
        }
        p.mesh.position.x += p.vx * dt
        p.mesh.position.y += p.vy * dt
        p.mesh.position.z += p.vz * dt
        const k = p.life / p.maxLife
        p.mesh.scale.setScalar(p.scale * (0.5 + k * 1.4))
        p.mesh.rotation.y += dt * 2
        p.mat.opacity = 0.7 * (1 - k)
      }

      // 火山煙
      for (let i = 0; i < smokes.length; i++) {
        const k = ((t * 0.18 + i / smokes.length) % 1 + 1) % 1
        const m = smokes[i]
        m.position.set(-6 + Math.sin(i * 2.1) * 1.5 + k * 3, 17 + k * 12, -46 + Math.cos(i) * 1.2)
        m.scale.setScalar(1.5 + k * 3.5)
        m.rotation.y = t * 0.3 + i
      }
    },
  }
}

