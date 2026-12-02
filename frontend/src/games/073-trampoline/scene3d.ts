import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { COLLECTIBLE_SLOTS, type CollectibleKind } from './logic'

/** 彈跳床床面靜止高度（世界座標 y） */
export const BED_Y = 1.0
/** 彈跳床半徑 */
export const BED_R = 1.25
/** 床面最大下陷深度 */
export const MAX_DIP = 0.62
/**
 * 判定基準點離腳底的高度：logic 的 jumper.y 與收集物 y 都在同一條垂直軸上比較，
 * 3D 版把「jumper.y = 0」對齊到床面，並把收集物整體上移 CHEST，
 * 讓星星被摘到的瞬間剛好碰到角色胸口（畫面與判定一致）。
 */
export const CHEST = 1.0
/** logic 1 公尺 = 3D 1 單位 */
export const HEIGHT_SCALE = 1.0

export const KIND_COLOR: Record<CollectibleKind, number> = {
  bronze: 0xe08a4b,
  silver: 0xdbeafe,
  gold: 0xffd84d,
  crown: 0xffc21a,
}

export interface ItemRig {
  slot: number
  group: THREE.Group
  body: THREE.Object3D
  glow: THREE.Sprite
  label: THREE.Sprite
  ghost: THREE.Mesh
}

export interface TrampolineRig {
  playerId: string
  x: number
  bed: THREE.Mesh
  bedMat: THREE.MeshStandardMaterial
  padMat: THREE.MeshStandardMaterial
  zoneRing: THREE.Mesh
  zoneMat: THREE.MeshBasicMaterial
  items: ItemRig[]
  /** 床面回彈（負值 = 向上鼓起）動畫用 */
  rebound: number
  reboundVel: number
}

export interface TrampolineSceneRefs {
  root: THREE.Group
  rigs: Map<string, TrampolineRig>
  podium: three.PodiumRig
  camLook: THREE.Vector3
  camPos: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  center: THREE.Vector3
  updateAmbient(dt: number, t: number): void
}

function toonMat(color: number, roughness = 0.6, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const g = c.getContext('2d')
  if (g) {
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(0.35, 'rgba(255,255,255,0.55)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeLabelMaterial(text: string, color: string): THREE.SpriteMaterial {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 64
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = 'rgba(15,23,42,0.78)'
    g.beginPath()
    g.roundRect(8, 10, 112, 44, 22)
    g.fill()
    g.strokeStyle = color
    g.lineWidth = 4
    g.stroke()
    g.fillStyle = '#ffffff'
    g.font = '900 30px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, 64, 33)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
}

function starShape(outer: number, inner: number): THREE.Shape {
  const s = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner
    const a = (i * Math.PI) / 5 + Math.PI / 2
    const x = Math.cos(a) * r
    const y = Math.sin(a) * r
    if (i === 0) s.moveTo(x, y)
    else s.lineTo(x, y)
  }
  s.closePath()
  return s
}

/** 依人數決定彈跳床間距 */
export function laneSpacing(n: number): number {
  if (n <= 1) return 0
  return Math.min(5, 26 / (n - 1))
}

/**
 * 建立 073 彈跳床專屬 Low Poly 3D 場景：陽光遊樂園草地 + 每人一座並排彈跳床 + 高空發光旋轉星星。
 */
export function buildTrampolineScene(players: RosterPlayer[], random: () => number): TrampolineSceneRefs {
  const root = new THREE.Group()

  // ── 1. 草地與遠景 ──
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), toonMat(0x6fcf6a, 0.92))
  grass.rotation.x = -Math.PI / 2
  grass.receiveShadow = true
  root.add(grass)

  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(19, 19.5, 0.08, 28), toonMat(0xd9f99d, 0.88))
  plaza.scale.set(1, 1, 0.45)
  plaza.position.set(0, 0.0, 0)
  plaza.receiveShadow = true
  root.add(plaza)

  const hillMat = toonMat(0x4ade80, 0.9)
  for (const [hx, hz, hr, hh] of [
    [-40, -40, 20, 9],
    [-12, -52, 24, 11],
    [22, -48, 22, 10],
    [46, -36, 18, 8],
  ]) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(hr, 1), hillMat)
    hill.scale.set(1.2, hh / hr, 0.9)
    hill.position.set(hx, -2, hz)
    root.add(hill)
  }

  // ── 2. 每人一座彈跳床 ──
  const n = Math.max(1, players.length)
  const spacing = laneSpacing(n)
  const rigs = new Map<string, TrampolineRig>()

  const frameMat = toonMat(0xe2e8f0, 0.35, 0.4)
  const legMat = toonMat(0x94a3b8, 0.4, 0.4)
  const springMat = toonMat(0xcbd5e1, 0.3, 0.5)
  const bedGeo = new THREE.ConeGeometry(BED_R * 0.9, 1, 16, 1, true)
  bedGeo.translate(0, 0.5, 0)
  bedGeo.rotateX(Math.PI) // 尖端朝下：scale.y 即下陷深度
  const padGeo = new THREE.TorusGeometry(BED_R, 0.16, 6, 20)
  const frameGeo = new THREE.TorusGeometry(BED_R + 0.08, 0.06, 5, 24)
  const legGeo = new THREE.CylinderGeometry(0.06, 0.07, BED_Y, 6)
  const springGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.2, 4)
  const zoneGeo = new THREE.RingGeometry(BED_R + 0.2, BED_R + 0.55, 28)

  // 收集物共用幾何與材質
  const starGeo = new THREE.ExtrudeGeometry(starShape(0.42, 0.19), { depth: 0.16, bevelEnabled: false })
  starGeo.center()
  const crownBandGeo = new THREE.CylinderGeometry(0.4, 0.36, 0.26, 8, 1, true)
  const crownSpikeGeo = new THREE.ConeGeometry(0.1, 0.3, 4)
  const crownGemGeo = new THREE.OctahedronGeometry(0.08, 0)
  const ghostGeo = new THREE.TorusGeometry(0.42, 0.035, 4, 20)
  const glowTex = makeGlowTexture()
  const kindMats = new Map<CollectibleKind, THREE.MeshStandardMaterial>()
  const glowMats = new Map<CollectibleKind, THREE.SpriteMaterial>()
  const labelMats = new Map<CollectibleKind, THREE.SpriteMaterial>()
  const labelText: Record<CollectibleKind, [string, string]> = {
    bronze: ['+10', '#e08a4b'],
    silver: ['+20', '#bfdbfe'],
    gold: ['+40', '#ffd84d'],
    crown: ['+70', '#ffc21a'],
  }
  for (const kind of ['bronze', 'silver', 'gold', 'crown'] as CollectibleKind[]) {
    const col = KIND_COLOR[kind]
    kindMats.set(
      kind,
      new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: kind === 'silver' ? 0.35 : 0.55,
        roughness: 0.3,
        metalness: kind === 'silver' ? 0.5 : 0.35,
        flatShading: true,
      }),
    )
    glowMats.set(
      kind,
      new THREE.SpriteMaterial({
        map: glowTex,
        color: col,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: kind === 'crown' ? 0.95 : 0.75,
      }),
    )
    labelMats.set(kind, makeLabelMaterial(labelText[kind][0], labelText[kind][1]))
  }
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false })
  const gemMat = toonMat(0xef4444, 0.25, 0.2)

  players.forEach((p, i) => {
    const x = (i - (n - 1) / 2) * spacing
    const g = new THREE.Group()
    g.position.set(x, 0, 0)
    root.add(g)

    // 支腳
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4
      const leg = new THREE.Mesh(legGeo, legMat)
      leg.position.set(Math.cos(a) * (BED_R + 0.05), BED_Y / 2, Math.sin(a) * (BED_R + 0.05))
      leg.castShadow = true
      g.add(leg)
    }
    // 外框鋼圈
    const frame = new THREE.Mesh(frameGeo, frameMat)
    frame.rotation.x = Math.PI / 2
    frame.position.y = BED_Y - 0.04
    g.add(frame)
    // 彈簧（一圈小柱）
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2
      const sp = new THREE.Mesh(springGeo, springMat)
      sp.rotation.z = Math.PI / 2
      sp.rotation.y = -a
      sp.position.set(Math.cos(a) * (BED_R * 0.95), BED_Y - 0.02, Math.sin(a) * (BED_R * 0.95))
      g.add(sp)
    }
    // 玩家顏色護墊
    const padMat = toonMat(new THREE.Color(p.hex).getHex(), 0.5)
    padMat.emissive = new THREE.Color(0x000000)
    const pad = new THREE.Mesh(padGeo, padMat)
    pad.rotation.x = Math.PI / 2
    pad.position.y = BED_Y + 0.04
    pad.castShadow = true
    g.add(pad)
    // 床面（會凹陷 / 回彈）
    const bedMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.7,
      side: THREE.DoubleSide,
      flatShading: true,
      emissive: 0x000000,
    })
    const bed = new THREE.Mesh(bedGeo, bedMat)
    bed.position.y = BED_Y
    bed.scale.y = 0.02
    bed.receiveShadow = true
    g.add(bed)
    // 時機發光環
    const zoneMat = new THREE.MeshBasicMaterial({
      color: 0x3ddc84,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const zoneRing = new THREE.Mesh(zoneGeo, zoneMat)
    zoneRing.rotation.x = -Math.PI / 2
    zoneRing.position.y = BED_Y + 0.08
    zoneRing.visible = false
    g.add(zoneRing)

    // 高空收集物
    const items: ItemRig[] = COLLECTIBLE_SLOTS.map((spec, slot) => {
      const ig = new THREE.Group()
      let body: THREE.Object3D
      if (spec.kind === 'crown') {
        const cg = new THREE.Group()
        const band = new THREE.Mesh(crownBandGeo, kindMats.get('crown')!)
        cg.add(band)
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2
          const spike = new THREE.Mesh(crownSpikeGeo, kindMats.get('crown')!)
          spike.position.set(Math.cos(a) * 0.36, 0.26, Math.sin(a) * 0.36)
          cg.add(spike)
          const gem = new THREE.Mesh(crownGemGeo, gemMat)
          gem.position.set(Math.cos(a + 0.6) * 0.39, 0, Math.sin(a + 0.6) * 0.39)
          cg.add(gem)
        }
        cg.scale.setScalar(1.15)
        body = cg
      } else {
        const star = new THREE.Mesh(starGeo, kindMats.get(spec.kind)!)
        const s = spec.kind === 'gold' ? 1.15 : spec.kind === 'silver' ? 1.0 : 0.9
        star.scale.setScalar(s)
        body = star
      }
      body.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.castShadow = false
      })
      ig.add(body)
      const glow = new THREE.Sprite(glowMats.get(spec.kind)!)
      glow.scale.setScalar(spec.kind === 'crown' ? 2.2 : 1.6)
      ig.add(glow)
      const label = new THREE.Sprite(labelMats.get(spec.kind)!)
      label.scale.set(0.84, 0.42, 1)
      label.position.set(0, -0.72, 0)
      ig.add(label)
      const ghost = new THREE.Mesh(ghostGeo, ghostMat)
      ghost.visible = false
      g.add(ghost)
      g.add(ig)
      return { slot, group: ig, body, glow, label, ghost }
    })

    rigs.set(p.id, {
      playerId: p.id,
      x,
      bed,
      bedMat,
      padMat,
      zoneRing,
      zoneMat,
      items,
      rebound: 0,
      reboundVel: 0,
    })
  })

  // ── 3. 兩側高度標竿（銀星 / 金星 / 皇冠區） ──
  const halfSpan = ((n - 1) / 2) * spacing
  const poleMat = toonMat(0xffffff, 0.4)
  const tierDefs: [number, number][] = [
    [4.5, 0xdbeafe],
    [7.0, 0xffd84d],
    [10.0, 0xffc21a],
  ]
  for (const side of [-1, 1]) {
    const px = side * (halfSpan + BED_R + 1.6)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 13, 6), poleMat)
    pole.position.set(px, 6.5, -0.6)
    pole.castShadow = true
    root.add(pole)
    for (const [h, col] of tierDefs) {
      const flag = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.75, 3), toonMat(col, 0.4))
      flag.rotation.z = (side * Math.PI) / 2
      flag.position.set(px - side * 0.42, h * HEIGHT_SCALE + BED_Y + CHEST, -0.6)
      root.add(flag)
    }
  }

  // ── 4. 遊樂園裝飾 ──
  const decorX = Math.max(14, halfSpan + 7)
  for (const [tx, tz, ts] of [
    [-decorX - 2, -9, 1.5],
    [-decorX + 3, -14, 1.3],
    [decorX - 3, -14, 1.35],
    [decorX + 2, -9, 1.5],
    [-decorX - 5, -3, 1.2],
    [decorX + 5, -3, 1.25],
    [0, -18, 1.6],
    [-8, -20, 1.3],
    [9, -21, 1.4],
  ] as [number, number, number][]) {
    root.add(three.createTree(tx, tz, ts))
  }
  root.add(three.createBalloonPost(-decorX + 1, -5, 0))
  root.add(three.createBalloonPost(decorX - 1, -5, 3))

  const flowerGeo = new THREE.DodecahedronGeometry(0.2, 0)
  const flowerColors = [0xff4d6d, 0xfacc15, 0xf472b6, 0x38bdf8, 0xffffff]
  for (let i = 0; i < 26; i++) {
    const fx = (random() - 0.5) * (decorX * 2 + 6)
    const fz = -4 - random() * 10
    const flower = new THREE.Mesh(flowerGeo, toonMat(flowerColors[i % flowerColors.length], 0.5))
    flower.position.set(fx, 0.15, fz)
    root.add(flower)
  }

  // 高空白雲（強調高度感）
  const clouds: { mesh: THREE.Group; speed: number }[] = []
  const cloudMat = toonMat(0xffffff, 0.9)
  for (let i = 0; i < 10; i++) {
    const cg = new THREE.Group()
    for (let k = 0; k < 3; k++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(k === 1 ? 1.6 : 1.1, 1), cloudMat)
      puff.position.set((k - 1) * 1.3, k === 1 ? 0.3 : 0, 0)
      puff.scale.set(1.2, 0.7, 0.9)
      cg.add(puff)
    }
    cg.position.set(-48 + i * 10.5, 4 + (i % 4) * 3.6, -14 - (i % 3) * 7)
    root.add(cg)
    clouds.push({ mesh: cg, speed: 0.5 + (i % 4) * 0.22 })
  }

  // ── 5. 頒獎台 ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 95))
  root.add(podium.group)

  // ── 6. 相機：同時框住彈跳床（地面）與 12 公尺高空 ──
  const fovRad = THREE.MathUtils.degToRad(40)
  const tanV = Math.tan(fovRad / 2)
  const topY = BED_Y + CHEST + 12.3
  const botY = -0.6
  const T = (topY - botY) / (0.76 + 0.66)
  const lookY = topY - 0.76 * T
  const needW = halfSpan * 2 + BED_R * 2 + 3
  const dist = Math.max(T / tanV, needW / 2 / (tanV * (16 / 9)))
  const camLook = new THREE.Vector3(0, lookY, 0)
  const camPos = new THREE.Vector3(0, lookY + 2.4, dist)
  const introCamLook = new THREE.Vector3(0, BED_Y + 1.2, 0)
  const introCamPos = new THREE.Vector3(0, 3.2, Math.max(9, halfSpan + 7))

  return {
    root,
    rigs,
    podium,
    camLook,
    camPos,
    introCamPos,
    introCamLook,
    center: new THREE.Vector3(0, 0, 0),
    updateAmbient(dt, t) {
      for (const c of clouds) {
        c.mesh.position.x += c.speed * dt
        if (c.mesh.position.x > 55) c.mesh.position.x = -55
        c.mesh.position.y += Math.sin(t * 0.6 + c.speed * 10) * 0.002
      }
    },
  }
}
