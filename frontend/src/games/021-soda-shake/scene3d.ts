import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { BURST, SAFE_HIGH, SAFE_LOW, type Zone } from './logic'

const GAUGE_MAX = 110
const GAUGE_HEIGHT = 2.05

export const ZONE_HEX: Record<Zone, number> = {
  low: 0x38bdf8,
  mid: 0xfacc15,
  safe: 0x22c55e,
  danger: 0xff7a2f,
  burst: 0xef4444,
}

export const ZONE_CSS: Record<Zone, string> = {
  low: '#7fd8ff',
  mid: '#fde047',
  safe: '#4ade80',
  danger: '#fb923c',
  burst: '#ff4d4d',
}

interface BottleBubble {
  mesh: THREE.Mesh
  angle: number
  radius: number
  y: number // 0..1
  speed: number
  size: number
}

interface FoamParticle {
  mesh: THREE.Mesh
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
  baseScale: number
}

export interface StationRefs {
  playerId: string
  root: THREE.Group
  charPos: THREE.Vector3
  bottlePivot: THREE.Group
  bottleBaseY: number
  glassMat: THREE.MeshStandardMaterial
  liquidMesh: THREE.Mesh
  liquidMat: THREE.MeshStandardMaterial
  capGroup: THREE.Group
  capVel: THREE.Vector3
  capLaunched: boolean
  haloMesh: THREE.Mesh
  haloMat: THREE.MeshStandardMaterial
  gaugeFill: THREE.Mesh
  gaugeFillMat: THREE.MeshStandardMaterial
  bubbles: BottleBubble[]
  readoutSprite: THREE.Sprite
  readoutCanvas: HTMLCanvasElement
  readoutCtx: CanvasRenderingContext2D | null
  readoutTex: THREE.CanvasTexture
  lastReadoutText: string
  mouthWorldPos: THREE.Vector3
}

export interface BeachSodaSceneRefs {
  root: THREE.Group
  stations: Map<string, StationRefs>
  podium: three.PodiumRig
  isTwoRows: boolean
  spanX: number
  updateAmbient(dt: number, t: number): void
  spawnFoamBurst(pos: THREE.Vector3, count: number, power?: number): void
  updateFoam(dt: number): void
  updateReadout(station: StationRefs, text: string, colorCss: string): void
  disposeExtras(): void
}

function toonMat(color: number, roughness = 0.62, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 建立 3D 夏日海灘派對汽水吧完整場景 */
export function buildBeachSodaScene(
  players: RosterPlayer[],
  random: () => number,
): BeachSodaSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const isTwoRows = n >= 5

  // ── 1. 金黃沙灘地面 + 木棧板平台 ──
  const sand = new THREE.Mesh(new THREE.CylinderGeometry(48, 52, 1.4, 32), toonMat(0xfde68a, 0.9))
  sand.position.set(0, -0.7, 6)
  sand.receiveShadow = true
  root.add(sand)

  // 沙灘起伏小沙丘
  const duneConfigs = [
    { x: -16, z: -2, rx: 6, ry: 1.1, rz: 4.5 },
    { x: 17, z: -1, rx: 6.5, ry: 1.2, rz: 4.8 },
    { x: -19, z: 9, rx: 5, ry: 0.9, rz: 4 },
    { x: 19, z: 10, rx: 5.2, ry: 0.95, rz: 4.2 },
  ]
  const duneMat = toonMat(0xfcd34d, 0.92)
  for (const d of duneConfigs) {
    const dune = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), duneMat)
    dune.scale.set(d.rx, d.ry, d.rz)
    dune.position.set(d.x, -0.1, d.z)
    dune.receiveShadow = true
    root.add(dune)
  }

  // ── 2. 湛藍海面與動態白色浪花 ──
  const oceanDeep = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 120),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25, metalness: 0.15 }),
  )
  oceanDeep.rotation.x = -Math.PI / 2
  oceanDeep.position.set(0, -0.32, -64)
  root.add(oceanDeep)

  const oceanShallow = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 26),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.22, metalness: 0.12 }),
  )
  oceanShallow.rotation.x = -Math.PI / 2
  oceanShallow.position.set(0, -0.26, -21)
  root.add(oceanShallow)

  const waves: { mesh: THREE.Mesh; baseZ: number; phase: number }[] = []
  const foamStripMat = new THREE.MeshStandardMaterial({
    color: 0xf0f9ff,
    roughness: 0.4,
    transparent: true,
    opacity: 0.85,
  })
  for (let i = 0; i < 3; i++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(110, 0.08, 0.9 - i * 0.15), foamStripMat)
    const baseZ = -10.2 - i * 2.8
    strip.position.set(0, -0.18, baseZ)
    root.add(strip)
    waves.push({ mesh: strip, baseZ, phase: i * 1.9 })
  }

  // ── 3. 海灘木質吧台甲板（雙排時含後方階梯高台） ──
  const deckW = isTwoRows ? 17.5 : Math.max(9.5, n * 3.8 + 2.6)
  const deckD = isTwoRows ? 9.2 : 5.2
  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.3, deckD), toonMat(0xd97706, 0.8))
  deck.position.set(0, -0.12, isTwoRows ? 0.2 : 0.0)
  deck.receiveShadow = true
  root.add(deck)

  // 甲板前緣裝飾條
  const deckTrim = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.16, 0.14, deckD + 0.16), toonMat(0xfef3c7, 0.6))
  deckTrim.position.set(0, -0.22, isTwoRows ? 0.2 : 0.0)
  root.add(deckTrim)

  const backRiseY = 1.65
  if (isTwoRows) {
    // 後排階梯高台，確保後排玩家與汽水瓶完全不被前排遮擋
    const riser = new THREE.Mesh(new THREE.BoxGeometry(deckW - 0.6, backRiseY, 3.6), toonMat(0xb45309, 0.78))
    riser.position.set(0, backRiseY / 2, -2.35)
    riser.castShadow = true
    riser.receiveShadow = true
    root.add(riser)

    const riserTop = new THREE.Mesh(new THREE.BoxGeometry(deckW - 0.4, 0.14, 3.75), toonMat(0xf59e0b, 0.65))
    riserTop.position.set(0, backRiseY + 0.02, -2.35)
    riserTop.receiveShadow = true
    root.add(riserTop)
  }

  // ── 4. 椰子樹、海灘陽傘、氣球柱、彩旗、白雲 ──
  const palms: { crown: THREE.Group; phase: number }[] = []
  const palmSpots = [
    { x: -deckW / 2 - 3.6, z: -5.8, scale: 1.15, tilt: 0.18 },
    { x: deckW / 2 + 3.6, z: -5.5, scale: 1.2, tilt: -0.16 },
    { x: -deckW / 2 - 5.5, z: 2.2, scale: 1.0, tilt: 0.14 },
    { x: deckW / 2 + 5.5, z: 2.5, scale: 1.05, tilt: -0.15 },
    { x: -6.5, z: -8.8, scale: 0.95, tilt: 0.1 },
    { x: 6.8, z: -8.6, scale: 0.98, tilt: -0.12 },
  ]
  for (let i = 0; i < palmSpots.length; i++) {
    const sp = palmSpots[i]
    const palm = createPalmTree(sp.x, sp.z, sp.scale, sp.tilt)
    root.add(palm.group)
    palms.push({ crown: palm.crown, phase: i * 1.1 })
  }

  // 海灘陽傘
  const umbrellaSpots = [
    { x: -deckW / 2 - 2.3, z: -1.4, c1: 0xff4d6d, c2: 0xffffff, tilt: 0.18 },
    { x: deckW / 2 + 2.3, z: -1.2, c1: 0x0ea5e9, c2: 0xfef08a, tilt: -0.16 },
    { x: -deckW / 2 - 3.0, z: 5.0, c1: 0x22c55e, c2: 0xffffff, tilt: 0.14 },
    { x: deckW / 2 + 3.0, z: 4.8, c1: 0xf97316, c2: 0xffffff, tilt: -0.15 },
  ]
  for (const u of umbrellaSpots) {
    root.add(createBeachUmbrella(u.x, u.z, u.c1, u.c2, u.tilt))
  }

  // 派對氣球柱
  const postX = deckW / 2 + 0.65
  const postZ = isTwoRows ? -3.8 : -2.2
  root.add(three.createBalloonPost(-postX, postZ, 0))
  root.add(three.createBalloonPost(postX, postZ, 3))

  // 兩柱之間的派對彩旗
  const flags: { mesh: THREE.Mesh; phase: number }[] = []
  const flagColors = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]
  const flagCount = 15
  for (let i = 0; i < flagCount; i++) {
    const t = i / (flagCount - 1)
    const fx = THREE.MathUtils.lerp(-postX + 0.4, postX - 0.4, t)
    const sag = Math.sin(t * Math.PI) * 1.1
    const fy = 4.35 - sag
    const fz = postZ - 0.15
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.56, 3), toonMat(flagColors[i % flagColors.length], 0.45))
    flag.rotation.z = Math.PI
    flag.position.set(fx, fy, fz)
    root.add(flag)
    flags.push({ mesh: flag, phase: i * 0.55 })
  }

  // 漂浮白雲
  const clouds: { mesh: THREE.Group; speed: number }[] = []
  for (let i = 0; i < 6; i++) {
    const cl = createCloud()
    cl.position.set(-34 + i * 14 + random() * 4, 12.5 + (i % 3) * 2.2, -26 - (i % 2) * 10)
    cl.scale.setScalar(0.9 + random() * 0.55)
    root.add(cl)
    clouds.push({ mesh: cl, speed: 0.45 + random() * 0.45 })
  }

  // ── 5. 配置 1～8 座 3D 海灘汽水吧台 ──
  const stations = new Map<string, StationRefs>()
  let spanX = 0

  const frontCount = isTwoRows ? Math.ceil(n / 2) : n
  const backCount = isTwoRows ? n - frontCount : 0

  players.forEach((p, idx) => {
    let x = 0
    let y = 0
    let z = 0

    if (!isTwoRows) {
      const spacing = n === 1 ? 0 : n === 2 ? 4.4 : n === 3 ? 3.9 : 3.55
      x = (idx - (n - 1) / 2) * spacing
      y = 0
      z = 0
      spanX = Math.max(spanX, Math.abs(x) * 2 + 3.2)
    } else if (idx < frontCount) {
      // 前排（0..frontCount-1）
      const spacing = frontCount <= 3 ? 4.2 : 3.8
      x = (idx - (frontCount - 1) / 2) * spacing
      y = 0
      z = 2.45
      spanX = Math.max(spanX, Math.abs(x) * 2 + 3.2)
    } else {
      // 後排（墊高在階梯高台上）
      const bIdx = idx - frontCount
      const spacing = backCount <= 2 ? 4.8 : backCount === 3 ? 4.2 : 3.8
      x = (bIdx - (backCount - 1) / 2) * spacing
      y = backRiseY + 0.08
      z = -2.35
      spanX = Math.max(spanX, Math.abs(x) * 2 + 3.2)
    }

    const st = createSodaStation(p, x, y, z, random)
    root.add(st.root)
    stations.set(p.id, st)
  })

  // ── 6. 3D 泡沫噴泉粒子池（專屬汽水爆裂用） ──
  const foamGroup = new THREE.Group()
  root.add(foamGroup)
  const foamPool: FoamParticle[] = []
  const foamGeo = new THREE.DodecahedronGeometry(0.18, 1)
  const foamMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.35,
    metalness: 0.02,
    emissive: 0xe0f2fe,
    emissiveIntensity: 0.15,
  })

  function spawnFoamBurst(pos: THREE.Vector3, count: number, power = 1) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(foamGeo, foamMat)
      mesh.position.set(
        pos.x + (random() - 0.5) * 0.24,
        pos.y + random() * 0.16,
        pos.z + (random() - 0.5) * 0.24,
      )
      foamGroup.add(mesh)
      const angle = random() * Math.PI * 2
      const spread = (0.45 + random() * 2.2) * power
      foamPool.push({
        mesh,
        vx: Math.cos(angle) * spread,
        vy: (4.8 + random() * 6.2) * power,
        vz: Math.sin(angle) * spread,
        life: 0,
        maxLife: 0.85 + random() * 0.75,
        baseScale: 0.7 + random() * 1.15,
      })
    }
  }

  function updateFoam(dt: number) {
    for (let i = foamPool.length - 1; i >= 0; i--) {
      const fp = foamPool[i]
      fp.life += dt
      if (fp.life >= fp.maxLife) {
        foamGroup.remove(fp.mesh)
        foamPool.splice(i, 1)
        continue
      }
      fp.vy -= 12.5 * dt
      fp.mesh.position.x += fp.vx * dt
      fp.mesh.position.y = Math.max(0.08, fp.mesh.position.y + fp.vy * dt)
      fp.mesh.position.z += fp.vz * dt
      const progress = fp.life / fp.maxLife
      const s = fp.baseScale * (progress < 0.2 ? 0.5 + progress * 2.5 : Math.max(0.05, 1 - (progress - 0.2) / 0.8))
      fp.mesh.scale.setScalar(s)
    }
  }

  // ── 7. 賽後 3D 頒獎台（置於偏遠位置 z = 80） ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  root.add(podium.group)

  return {
    root,
    stations,
    podium,
    isTwoRows,
    spanX,
    updateAmbient(dt: number, t: number) {
      for (const w of waves) {
        w.mesh.position.z = w.baseZ + Math.sin(t * 1.7 + w.phase) * 0.55
      }
      for (const pm of palms) {
        pm.crown.rotation.z = Math.sin(t * 1.5 + pm.phase) * 0.055
        pm.crown.rotation.x = Math.cos(t * 1.2 + pm.phase) * 0.035
      }
      for (const fl of flags) {
        fl.mesh.rotation.x = Math.sin(t * 4.2 + fl.phase) * 0.26
      }
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt
        if (cl.mesh.position.x > 46) cl.mesh.position.x = -46
      }
    },
    spawnFoamBurst,
    updateFoam,
    updateReadout(station: StationRefs, text: string, colorCss: string) {
      if (station.lastReadoutText === text) return
      station.lastReadoutText = text
      drawReadoutBadge(station.readoutCtx, text, colorCss)
      station.readoutTex.needsUpdate = true
    },
    disposeExtras() {
      for (const fp of foamPool) foamGroup.remove(fp.mesh)
      foamPool.length = 0
      foamGeo.dispose()
      foamMat.dispose()
    },
  }
}

/** 建立單座玩家海灘汽水吧台（桌子 + 巨型透明汽水瓶 + 翻騰氣泡 + 金色光環 + 3D 壓力計） */
function createSodaStation(
  player: RosterPlayer,
  x: number,
  y: number,
  z: number,
  random: () => number,
): StationRefs {
  const root = new THREE.Group()
  root.position.set(x, y, z)

  const playerColor = new THREE.Color(player.hex)
  const playerHex = playerColor.getHex()

  // ── 吧台桌（偏向中央與右側，左邊留空讓動物完整現身） ──
  const tableH = 0.82
  const tableX = 0.42
  const tableBody = new THREE.Mesh(new THREE.BoxGeometry(1.95, tableH, 1.15), toonMat(0x92400e, 0.78))
  tableBody.position.set(tableX, tableH / 2, 0.08)
  tableBody.castShadow = true
  tableBody.receiveShadow = true
  root.add(tableBody)

  // 玩家專屬色吧台前飾板
  const tableFront = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.32, 0.08), toonMat(playerHex, 0.42))
  tableFront.position.set(tableX, tableH * 0.55, 0.66)
  root.add(tableFront)

  // 淺木色桌面
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.14, 1.3), toonMat(0xfef3c7, 0.55))
  tableTop.position.set(tableX, tableH + 0.04, 0.08)
  tableTop.castShadow = true
  tableTop.receiveShadow = true
  root.add(tableTop)

  // 動物站立世界座標（站在桌旁左側，稍微朝前）
  const charPos = new THREE.Vector3(x - 0.92, y, z + 0.05)

  // ── 安全高區金色光環（繞著汽水瓶底部桌面） ──
  const bottleLocalX = 0.16
  const bottleBaseY = tableH + 0.12
  const bottleLocalZ = 0.1

  const haloMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xfacc15,
    emissiveIntensity: 0.9,
    roughness: 0.2,
    metalness: 0.35,
  })
  const haloMesh = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.065, 8, 24), haloMat)
  haloMesh.rotation.x = Math.PI / 2
  haloMesh.position.set(bottleLocalX, bottleBaseY + 0.06, bottleLocalZ)
  haloMesh.visible = false
  root.add(haloMesh)

  // ── 巨型 3D 透明彩色汽水瓶 ──
  const bottlePivot = new THREE.Group()
  bottlePivot.position.set(bottleLocalX, bottleBaseY, bottleLocalZ)
  root.add(bottlePivot)

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xe0f7ff,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  })

  // 圓柱瓶身
  const bodyMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.47, 1.36, 14), glassMat)
  bodyMesh.position.y = 0.68
  bottlePivot.add(bodyMesh)

  // 瓶肩（錐台）
  const shoulderMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.45, 0.44, 14), glassMat)
  shoulderMesh.position.y = 1.58
  bottlePivot.add(shoulderMesh)

  // 瓶頸
  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.34, 12), glassMat)
  neckMesh.position.y = 1.97
  bottlePivot.add(neckMesh)

  // 瓶口白環
  const lipMesh = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 8, 14), toonMat(0xffffff, 0.3))
  lipMesh.rotation.x = Math.PI / 2
  lipMesh.position.y = 2.13
  bottlePivot.add(lipMesh)

  // 內部彩色汽水液體（以底部為基準縮放，方便表現膨脹或爆開洩液）
  const sodaColor = playerColor.clone().lerp(new THREE.Color(0xff9f43), 0.35)
  const liquidMat = new THREE.MeshStandardMaterial({
    color: sodaColor,
    emissive: sodaColor,
    emissiveIntensity: 0.18,
    roughness: 0.25,
    metalness: 0.05,
    transparent: true,
    opacity: 0.88,
  })
  const liquidGeo = new THREE.CylinderGeometry(0.39, 0.41, 1.0, 14)
  liquidGeo.translate(0, 0.5, 0) // pivot 在底部 y=0
  const liquidMesh = new THREE.Mesh(liquidGeo, liquidMat)
  liquidMesh.position.y = 0.06
  liquidMesh.scale.set(1, 0.95, 1)
  bottlePivot.add(liquidMesh)

  // 玩家專屬色腰封標籤
  const labelMat = toonMat(playerHex, 0.4)
  const labelMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.465, 0.47, 0.32, 14, 1, true), labelMat)
  labelMesh.position.y = 0.64
  bottlePivot.add(labelMesh)

  // 瓶內翻騰氣泡球（12 顆）
  const bubbles: BottleBubble[] = []
  const bubGeo = new THREE.SphereGeometry(0.065, 6, 5)
  const bubMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 0.25,
    roughness: 0.2,
    transparent: true,
    opacity: 0.82,
  })
  for (let i = 0; i < 12; i++) {
    const bm = new THREE.Mesh(bubGeo, bubMat)
    const size = 0.55 + random() * 0.85
    bm.scale.setScalar(size)
    const angle = random() * Math.PI * 2
    const radius = 0.08 + random() * 0.26
    const by = random()
    bm.position.set(Math.cos(angle) * radius, 0.12 + by * 0.9, Math.sin(angle) * radius)
    bottlePivot.add(bm)
    bubbles.push({
      mesh: bm,
      angle,
      radius,
      y: by,
      speed: 0.35 + random() * 0.55,
      size,
    })
  }

  // 3D 瓶蓋（爆開時衝天飛出）
  const capGroup = new THREE.Group()
  capGroup.position.set(0, 2.2, 0)
  const capMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.22, 0.16, 12), toonMat(0xff4d6d, 0.3))
  capMesh.castShadow = true
  capGroup.add(capMesh)
  bottlePivot.add(capGroup)

  // ── 瓶旁 3D 壓力安全區標尺 ──
  const gaugeGroup = new THREE.Group()
  gaugeGroup.position.set(1.02, bottleBaseY, 0.12)
  root.add(gaugeGroup)

  // 標尺背板
  const gaugeBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, GAUGE_HEIGHT + 0.12, 0.16),
    toonMat(0x0f172a, 0.5),
  )
  gaugeBack.position.y = GAUGE_HEIGHT / 2
  gaugeBack.castShadow = true
  gaugeGroup.add(gaugeBack)

  // 綠色安全高區（SAFE_LOW=85 .. SAFE_HIGH=95）標示帶
  const safeBottom = (SAFE_LOW / GAUGE_MAX) * GAUGE_HEIGHT
  const safeTop = (SAFE_HIGH / GAUGE_MAX) * GAUGE_HEIGHT
  const safeBand = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, safeTop - safeBottom, 0.18),
    new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    }),
  )
  safeBand.position.set(0, (safeBottom + safeTop) / 2, 0.01)
  gaugeGroup.add(safeBand)

  // 紅色爆裂線以上區域（BURST=100 .. 110）
  const burstBottom = (BURST / GAUGE_MAX) * GAUGE_HEIGHT
  const burstBand = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, GAUGE_HEIGHT - burstBottom, 0.18),
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.5,
      roughness: 0.3,
    }),
  )
  burstBand.position.set(0, (burstBottom + GAUGE_HEIGHT) / 2, 0.01)
  gaugeGroup.add(burstBand)

  // 動態壓力能量柱（從 y=0 往上伸長）
  const fillGeo = new THREE.BoxGeometry(0.18, 1.0, 0.12)
  fillGeo.translate(0, 0.5, 0)
  const gaugeFillMat = new THREE.MeshStandardMaterial({
    color: ZONE_HEX.low,
    emissive: ZONE_HEX.low,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  })
  const gaugeFill = new THREE.Mesh(fillGeo, gaugeFillMat)
  gaugeFill.position.set(0, 0.02, 0.08)
  gaugeFill.scale.set(1, 0.01, 1)
  gaugeGroup.add(gaugeFill)

  // 標尺頂端即時數值 Sprite
  const readoutCanvas = document.createElement('canvas')
  readoutCanvas.width = 192
  readoutCanvas.height = 72
  const readoutCtx = readoutCanvas.getContext('2d')
  drawReadoutBadge(readoutCtx, '0.0', ZONE_CSS.low)
  const readoutTex = new THREE.CanvasTexture(readoutCanvas)
  readoutTex.colorSpace = THREE.SRGBColorSpace
  const readoutSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: readoutTex, transparent: true, depthTest: false }),
  )
  readoutSprite.position.set(0, GAUGE_HEIGHT + 0.42, 0.1)
  readoutSprite.scale.set(1.25, 0.48, 1)
  gaugeGroup.add(readoutSprite)

  const mouthWorldPos = new THREE.Vector3(x + bottleLocalX, y + bottleBaseY + 2.15, z + bottleLocalZ)

  return {
    playerId: player.id,
    root,
    charPos,
    bottlePivot,
    bottleBaseY,
    glassMat,
    liquidMesh,
    liquidMat,
    capGroup,
    capVel: new THREE.Vector3(),
    capLaunched: false,
    haloMesh,
    haloMat,
    gaugeFill,
    gaugeFillMat,
    bubbles,
    readoutSprite,
    readoutCanvas,
    readoutCtx,
    readoutTex,
    lastReadoutText: '0.0',
    mouthWorldPos,
  }
}

function drawReadoutBadge(g: CanvasRenderingContext2D | null, text: string, colorCss: string) {
  if (!g) return
  g.clearRect(0, 0, 192, 72)
  g.fillStyle = 'rgba(15, 23, 42, 0.86)'
  g.strokeStyle = colorCss
  g.lineWidth = 5
  g.beginPath()
  g.roundRect(6, 6, 180, 60, 22)
  g.fill()
  g.stroke()
  g.fillStyle = colorCss
  g.font = '900 36px system-ui, "PingFang TC", sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 96, 38)
}

function createPalmTree(x: number, z: number, scale: number, tilt: number) {
  const group = new THREE.Group()
  group.position.set(x, 0, z)
  group.scale.setScalar(scale)

  const trunkMat = toonMat(0x92400e, 0.85)
  let curY = 0
  let curX = 0
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24 - i * 0.025, 0.28 - i * 0.025, 1.05, 6),
      trunkMat,
    )
    seg.position.set(curX, curY + 0.5, 0)
    seg.rotation.z = tilt * (0.4 + i * 0.16)
    seg.castShadow = true
    group.add(seg)
    curY += 0.96
    curX -= Math.sin(seg.rotation.z) * 0.88
  }

  const crown = new THREE.Group()
  crown.position.set(curX, curY, 0)
  group.add(crown)

  const leafMat = toonMat(0x16a34a, 0.65)
  const leafLightMat = toonMat(0x22c55e, 0.65)
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2
    const pivot = new THREE.Group()
    pivot.rotation.y = a
    const frond = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 2.5), k % 2 === 0 ? leafMat : leafLightMat)
    frond.position.set(0, 0.1, 1.25)
    frond.rotation.x = 0.28
    frond.castShadow = true
    pivot.add(frond)
    crown.add(pivot)
  }

  const cocoMat = toonMat(0x5c3a21, 0.8)
  for (let c = 0; c < 3; c++) {
    const ca = (c / 3) * Math.PI * 2
    const coco = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), cocoMat)
    coco.position.set(Math.cos(ca) * 0.28, -0.18, Math.sin(ca) * 0.28)
    crown.add(coco)
  }

  return { group, crown }
}

function createBeachUmbrella(x: number, z: number, color1: number, color2: number, tilt: number) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.z = tilt

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.6, 6), toonMat(0xf8fafc, 0.4))
  pole.position.y = 1.8
  pole.castShadow = true
  g.add(pole)

  const canopy = new THREE.Mesh(new THREE.ConeGeometry(2.15, 0.72, 8), toonMat(color1, 0.5))
  canopy.position.y = 3.55
  canopy.castShadow = true
  g.add(canopy)

  const trim = new THREE.Mesh(new THREE.ConeGeometry(2.18, 0.35, 8), toonMat(color2, 0.45))
  trim.position.y = 3.74
  g.add(trim)

  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 5), toonMat(0xfacc15, 0.35))
  tip.position.y = 3.96
  g.add(tip)

  return g
}

function createCloud() {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true })
  const puffs = [
    { x: 0, y: 0, z: 0, r: 1.5 },
    { x: -1.25, y: -0.25, z: 0.1, r: 1.1 },
    { x: 1.3, y: -0.2, z: -0.1, r: 1.15 },
    { x: 0.4, y: 0.45, z: 0.2, r: 1.0 },
  ]
  for (const pf of puffs) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(pf.r, 1), mat)
    m.position.set(pf.x, pf.y, pf.z)
    g.add(m)
  }
  return g
}
