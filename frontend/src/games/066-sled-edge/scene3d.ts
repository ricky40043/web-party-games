import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'

/** 雪道沿坡面長度（進度 0..1 對應 0..SLOPE_LEN） */
export const SLOPE_LEN = 40
/** 坡度（弧度） */
export const SLOPE_ANGLE = 0.16
export const LANE_W = 2.7
/** 坡頂高度（崖邊高度為 0） */
export const SLOPE_H = SLOPE_LEN * Math.sin(SLOPE_ANGLE)
/** 崖邊的世界 X 座標 */
export const EDGE_X = SLOPE_LEN * Math.cos(SLOPE_ANGLE)
/** 峽谷深度 */
export const CANYON_DEPTH = 34

const SLIP_COLORS: Record<1 | 2 | 3, { color: number; rough: number }> = {
  1: { color: 0xf4faff, rough: 0.9 },
  2: { color: 0xd4effd, rough: 0.45 },
  3: { color: 0xb2e0fa, rough: 0.22 },
}

function toonMat(color: number, roughness = 0.7, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 進度（可 >1）→ 雪橇在坡面上的世界座標（不含墜落） */
export function slopePoint(pos: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  const s = pos * SLOPE_LEN
  return out.set(s * Math.cos(SLOPE_ANGLE), (SLOPE_LEN - s) * Math.sin(SLOPE_ANGLE), z)
}

/** 以 Canvas 產生文字看板貼圖 */
export function makeLabelSprite(
  text: string,
  opts: { fg?: string; bg?: string; border?: string; w?: number; h?: number; font?: number; scale?: number } = {},
): THREE.Sprite {
  const w = opts.w ?? 256
  const h = opts.h ?? 96
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(mat)
  const sc = opts.scale ?? 2.4
  sprite.scale.set(sc, (sc * h) / w, 1)
  paintLabel(sprite, text, opts)
  return sprite
}

export function paintLabel(
  sprite: THREE.Sprite,
  text: string,
  opts: { fg?: string; bg?: string; border?: string; font?: number } = {},
) {
  const tex = (sprite.material as THREE.SpriteMaterial).map as THREE.CanvasTexture
  const canvas = tex.image as HTMLCanvasElement
  const g = canvas.getContext('2d')
  if (!g) return
  const w = canvas.width
  const h = canvas.height
  g.clearRect(0, 0, w, h)
  g.fillStyle = opts.bg ?? 'rgba(7, 25, 52, 0.85)'
  g.strokeStyle = opts.border ?? '#ffffff'
  g.lineWidth = 6
  g.beginPath()
  g.roundRect(5, 5, w - 10, h - 10, Math.min(28, h / 2 - 5))
  g.fill()
  g.stroke()
  g.fillStyle = opts.fg ?? '#ffffff'
  g.font = `900 ${opts.font ?? 42}px "PingFang TC", "Noto Sans TC", system-ui, sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, w / 2, h / 2 + 2)
  tex.needsUpdate = true
}

/** 雪橇前方的握把（車身座標，車頭朝 +X） */
export const SLED_GRIP = { x: 0.52, y: 1.06, z: 0 }

export interface SledRig {
  group: THREE.Group
  /** 讓角色與雪橇一起翻滾的內層 */
  body: THREE.Group
  trail: THREE.Mesh
  badge: THREE.Sprite
  badgeText: string
  laneZ: number
}

export interface SledSceneRefs {
  root: THREE.Group
  laneZ: number[]
  trackWidth: number
  sleds: Map<string, SledRig>
  podium: three.PodiumRig
  setSlipLevel(level: 1 | 2 | 3): void
  updateAmbient(dt: number, t: number): void
}

function buildPine(x: number, z: number, scale: number, trunkMat: THREE.Material, leafMat: THREE.Material, snowMat: THREE.Material) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.scale.setScalar(scale)
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 1.2, 5), trunkMat)
  trunk.position.y = 0.6
  g.add(trunk)
  for (let i = 0; i < 3; i++) {
    const r = 1.35 - i * 0.35
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, 1.5, 6), leafMat)
    cone.position.y = 1.5 + i * 0.85
    cone.castShadow = true
    g.add(cone)
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, 0.6, 6), snowMat)
    cap.position.y = 1.95 + i * 0.85
    g.add(cap)
  }
  return g
}

/**
 * 066 雪橇衝崖 Low Poly 3D 場景：往右下延伸的雪坡、紅白崖邊警戒帶、距離刻度看板、
 * 崖下冰谷與遠山松林。每位玩家一條雪道，雪橇與角色由 index.ts 依邏輯進度擺放。
 */
export function buildSledScene(players: RosterPlayer[], random: () => number): SledSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const trackWidth = n * LANE_W
  const halfW = trackWidth / 2
  const laneZ = players.map((_, i) => -halfW + LANE_W * (i + 0.5))

  const snowMat = toonMat(0xf8fcff, 0.95)
  const cliffMat = toonMat(0x7cc4ec, 0.55)
  const cliffDarkMat = toonMat(0x3b82b8, 0.6)
  const rockMat = toonMat(0x64748b, 0.85)

  // ── 1. 雪原地面（崖邊左側）與地基（崖壁）──
  const ground = new THREE.Mesh(new THREE.BoxGeometry(220, 1, 260), snowMat)
  ground.position.set(EDGE_X - 110, -0.5, 30)
  ground.receiveShadow = true
  root.add(ground)

  const cliffBlock = new THREE.Mesh(new THREE.BoxGeometry(6, CANYON_DEPTH, 260), cliffMat)
  cliffBlock.position.set(EDGE_X - 3, -CANYON_DEPTH / 2 - 1, 30)
  root.add(cliffBlock)
  // 崖壁冰柱稜面
  for (let i = 0; i < 26; i++) {
    const h = 4 + random() * 12
    const shard = new THREE.Mesh(new THREE.ConeGeometry(0.9 + random() * 0.8, h, 4), random() < 0.5 ? cliffMat : cliffDarkMat)
    shard.rotation.x = Math.PI
    shard.position.set(EDGE_X + 0.2, -1 - h / 2 - random() * 3, -40 + i * 3.4 + random())
    root.add(shard)
  }

  // ── 2. 冰谷：谷底、對岸峭壁、寒霧 ──
  const canyonFloor = new THREE.Mesh(new THREE.BoxGeometry(60, 1, 260), toonMat(0x1e3a8a, 0.9))
  canyonFloor.position.set(EDGE_X + 30, -CANYON_DEPTH - 1, 30)
  root.add(canyonFloor)
  const farCliff = new THREE.Mesh(new THREE.BoxGeometry(40, CANYON_DEPTH + 4, 260), cliffDarkMat)
  farCliff.position.set(EDGE_X + 46, -CANYON_DEPTH / 2 + 1, 30)
  root.add(farCliff)
  const farSnow = new THREE.Mesh(new THREE.BoxGeometry(40, 0.6, 260), snowMat)
  farSnow.position.set(EDGE_X + 46, 3.2, 30)
  root.add(farSnow)
  const mistMat = new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.32, depthWrite: false })
  for (let k = 0; k < 3; k++) {
    const mist = new THREE.Mesh(new THREE.PlaneGeometry(26, 200), mistMat)
    mist.rotation.x = -Math.PI / 2
    mist.position.set(EDGE_X + 13, -8 - k * 7, 30)
    root.add(mist)
  }

  // ── 3. 雪坡本體（楔形）──
  const shape = new THREE.Shape()
  shape.moveTo(-7, 0)
  shape.lineTo(-7, SLOPE_H)
  shape.lineTo(0, SLOPE_H)
  shape.lineTo(EDGE_X, 0)
  shape.lineTo(-7, 0)
  const wedgeDepth = trackWidth + 2.4
  const wedge = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: wedgeDepth, bevelEnabled: false }), toonMat(0xe2f1fb, 0.85))
  wedge.position.set(0, -0.001, -wedgeDepth / 2)
  wedge.receiveShadow = true
  root.add(wedge)

  // 坡面座標系（x 沿坡面、y 垂直坡面）
  const slope = new THREE.Group()
  slope.position.set(0, SLOPE_H, 0)
  slope.rotation.z = -SLOPE_ANGLE
  root.add(slope)

  const laneMat = toonMat(SLIP_COLORS[1].color, SLIP_COLORS[1].rough, 0.1)
  const laneAltMat = toonMat(0xe8f4fd, SLIP_COLORS[1].rough, 0.1)
  const laneGeo = new THREE.BoxGeometry(SLOPE_LEN, 0.08, LANE_W - 0.14)
  laneZ.forEach((z, i) => {
    const lane = new THREE.Mesh(laneGeo, i % 2 === 0 ? laneMat : laneAltMat)
    lane.position.set(SLOPE_LEN / 2, 0.04, z)
    lane.receiveShadow = true
    slope.add(lane)
  })
  // 雪道間的雪堆分隔
  const ridgeGeo = new THREE.BoxGeometry(SLOPE_LEN, 0.22, 0.14)
  for (let i = 0; i <= n; i++) {
    const ridge = new THREE.Mesh(ridgeGeo, snowMat)
    ridge.position.set(SLOPE_LEN / 2, 0.11, -halfW + i * LANE_W)
    slope.add(ridge)
  }

  // 80%～100% 高分危險區（金橘→紅半透明）
  const zoneGeo = new THREE.PlaneGeometry(SLOPE_LEN * 0.1, trackWidth)
  const zoneColors = [0xffc832, 0xff4b4b]
  zoneColors.forEach((c, k) => {
    const zone = new THREE.Mesh(
      zoneGeo,
      new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.22 + k * 0.12, depthWrite: false }),
    )
    zone.rotation.x = -Math.PI / 2
    zone.position.set(SLOPE_LEN * (0.85 + k * 0.1), 0.095, 0)
    slope.add(zone)
  })

  // 距離刻度線與看板
  const marks: Array<{ p: number; label: string; hot: boolean }> = [
    { p: 0, label: '起點', hot: false },
    { p: 0.25, label: '25%', hot: false },
    { p: 0.5, label: '50%', hot: false },
    { p: 0.75, label: '75%', hot: false },
    { p: 0.9, label: '90% 🔥', hot: true },
    { p: 1, label: '崖邊 100%', hot: true },
  ]
  const markGeo = new THREE.BoxGeometry(0.12, 0.03, trackWidth)
  const markMat = toonMat(0x2b6ea5, 0.6)
  const hotMat = toonMat(0xdc2626, 0.5)
  const poleMat = toonMat(0x334155, 0.6)
  for (const m of marks) {
    if (m.p > 0 && m.p < 1) {
      const line = new THREE.Mesh(markGeo, m.hot ? hotMat : markMat)
      line.position.set(m.p * SLOPE_LEN, 0.1, 0)
      slope.add(line)
    }
    // 遠側看板（立在最後一條雪道外）
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 5), poleMat)
    const anchor = slopePoint(m.p, -halfW - 1.0)
    pole.position.set(anchor.x, anchor.y + 1.2, anchor.z)
    root.add(pole)
    const sign = makeLabelSprite(m.label, {
      fg: m.hot ? '#ffe066' : '#ffffff',
      border: m.hot ? '#ff6b6b' : '#8be8ff',
      w: 320,
      h: 96,
      font: 46,
      scale: m.p === 1 ? 3.6 : 2.7,
    })
    sign.position.set(anchor.x, anchor.y + 2.9, anchor.z)
    root.add(sign)
  }

  // 起點閘門
  const gateMat = toonMat(0x2563eb, 0.5)
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.2, 0.4), gateMat)
    post.position.set(-0.6, SLOPE_H + 1.6, side * (halfW + 0.6))
    post.castShadow = true
    root.add(post)
  }
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.7, trackWidth + 1.6), toonMat(0xfacc15, 0.4))
  banner.position.set(-0.6, SLOPE_H + 3.1, 0)
  root.add(banner)

  // ── 4. 崖邊紅白警戒帶與警告看板 ──
  const stripeGeo = new THREE.BoxGeometry(0.42, 0.16, 0.6)
  const redMat = toonMat(0xff3b3b, 0.45)
  const whiteMat = toonMat(0xffffff, 0.45)
  const stripes = Math.ceil((trackWidth + 1.2) / 0.6)
  for (let i = 0; i < stripes; i++) {
    const st = new THREE.Mesh(stripeGeo, i % 2 === 0 ? redMat : whiteMat)
    st.position.set(SLOPE_LEN - 0.21, 0.12, -halfW - 0.6 + 0.3 + i * 0.6)
    slope.add(st)
  }
  const warn = makeLabelSprite('⚠️ 萬丈冰崖・越線 0 分！', {
    fg: '#ffe066',
    border: '#ff6b6b',
    bg: 'rgba(120, 10, 20, 0.85)',
    w: 512,
    h: 96,
    font: 44,
    scale: 6,
  })
  warn.position.set(EDGE_X + 5, 4.6, -halfW - 1)
  root.add(warn)

  // ── 5. 遠山與松林 ──
  const mountainMat = toonMat(0x8fb8de, 0.85)
  const capMat = toonMat(0xffffff, 0.8)
  for (let i = 0; i < 9; i++) {
    const h = 18 + random() * 20
    const r = 12 + random() * 10
    const mx = -30 + i * 14 + random() * 6
    const mz = -halfW - 34 - random() * 20
    const mtn = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), mountainMat)
    mtn.position.set(mx, h / 2 - 1, mz)
    root.add(mtn)
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.38, h * 0.38, 5), capMat)
    cap.position.set(mx, h - 1 - h * 0.19 + 0.05, mz)
    root.add(cap)
  }
  const trunkMat = toonMat(0x7c4a1e, 0.85)
  const leafMat = toonMat(0x166534, 0.75)
  for (let i = 0; i < 16; i++) {
    const tx = -10 + random() * (EDGE_X + 4)
    const tz = -halfW - 4 - random() * 10
    const tr = buildPine(tx, tz, 0.8 + random() * 0.6, trunkMat, leafMat, capMat)
    root.add(tr)
  }
  for (let i = 0; i < 6; i++) {
    root.add(buildPine(-12 - random() * 14, -halfW + random() * (trackWidth + 20), 0.9 + random() * 0.5, trunkMat, leafMat, capMat))
  }
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4, 0), rockMat)
  rock.position.set(EDGE_X - 4, 0.6, halfW + 4)
  root.add(rock)

  // ── 6. 每位玩家的雪橇 ──
  const sleds = new Map<string, SledRig>()
  const runnerMat = toonMat(0x334e68, 0.35, 0.5)
  const trailGeo = new THREE.BoxGeometry(1, 0.04, 0.5)
  const trailMat = new THREE.MeshBasicMaterial({ color: 0x64afdc, transparent: true, opacity: 0.55, depthWrite: false })
  players.forEach((p, i) => {
    const group = new THREE.Group()
    const body = new THREE.Group()
    group.add(body)
    const color = new THREE.Color(p.hex).getHex()
    const tub = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 0.95), toonMat(color, 0.45))
    tub.position.set(0, 0.42, 0)
    tub.castShadow = true
    body.add(tub)
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 1.0), whiteMat)
    rim.position.set(0, 0.69, 0)
    body.add(rim)
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.95, 6, 1, false, 0, Math.PI), toonMat(color, 0.45))
    nose.rotation.x = Math.PI / 2
    nose.rotation.z = -Math.PI / 2
    nose.position.set(0.74, 0.42, 0)
    body.add(nose)
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 8), runnerMat)
    grip.rotation.x = Math.PI / 2
    grip.position.set(SLED_GRIP.x, SLED_GRIP.y, 0)
    body.add(grip)
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 6), runnerMat)
      post.position.set(SLED_GRIP.x, SLED_GRIP.y - 0.17, side * 0.34)
      body.add(post)
    }
    for (const side of [-1, 1]) {
      const runner = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.08), runnerMat)
      runner.position.set(0.05, 0.06, side * 0.38)
      body.add(runner)
      const curl = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 4, 8, Math.PI), runnerMat)
      curl.position.set(1.0, 0.26, side * 0.38)
      curl.rotation.z = -Math.PI / 2
      body.add(curl)
      for (const sx of [-0.5, 0.5]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.06), runnerMat)
        strut.position.set(sx, 0.16, side * 0.38)
        body.add(strut)
      }
    }
    root.add(group)

    const trail = new THREE.Mesh(trailGeo, trailMat)
    trail.visible = false
    slope.add(trail)

    const badge = makeLabelSprite('', { w: 256, h: 84, font: 40, scale: 2.0 })
    badge.visible = false
    root.add(badge)

    sleds.set(p.id, { group, body, trail, badge, badgeText: '', laneZ: laneZ[i] })
  })

  // ── 7. 頒獎台（雪原上，比賽後鏡頭移過去）──
  const podium = new three.PodiumRig(new THREE.Vector3(-8, 0, 70))
  root.add(podium.group)

  // 雲朵
  const cloudMat = toonMat(0xffffff, 0.9)
  const clouds: { mesh: THREE.Group; speed: number }[] = []
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Group()
    for (let k = 0; k < 3; k++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(1.6 + random(), 0), cloudMat)
      puff.position.set(k * 1.8 - 1.8, random() * 0.6, random() * 0.8)
      c.add(puff)
    }
    c.position.set(-30 + random() * 90, 22 + random() * 8, -halfW - 20 - random() * 20)
    root.add(c)
    clouds.push({ mesh: c, speed: 0.6 + random() * 0.8 })
  }

  return {
    root,
    laneZ,
    trackWidth,
    sleds,
    podium,
    setSlipLevel(level) {
      const s = SLIP_COLORS[level]
      laneMat.color.setHex(s.color)
      laneMat.roughness = s.rough
      laneAltMat.color.setHex(s.color).offsetHSL(0, 0, -0.03)
      laneAltMat.roughness = s.rough
    },
    updateAmbient(dt) {
      for (const c of clouds) {
        c.mesh.position.x += c.speed * dt
        if (c.mesh.position.x > 70) c.mesh.position.x = -40
      }
    },
  }
}

/** 漫天飄雪（單一 Points，每幀只更新位置陣列） */
export class Snowfall {
  readonly points: THREE.Points
  private pos: Float32Array
  private speed: Float32Array
  private phase: Float32Array
  private tex: THREE.CanvasTexture

  constructor(
    private count: number,
    private box: { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number },
    random: () => number,
  ) {
    this.pos = new Float32Array(count * 3)
    this.speed = new Float32Array(count)
    this.phase = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      this.pos[i * 3] = box.x0 + random() * (box.x1 - box.x0)
      this.pos[i * 3 + 1] = box.y0 + random() * (box.y1 - box.y0)
      this.pos[i * 3 + 2] = box.z0 + random() * (box.z1 - box.z0)
      this.speed[i] = 1.4 + random() * 2.2
      this.phase[i] = random() * Math.PI * 2
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    const c = document.createElement('canvas')
    c.width = 32
    c.height = 32
    const g = c.getContext('2d')
    if (g) {
      const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16)
      grad.addColorStop(0, 'rgba(255,255,255,1)')
      grad.addColorStop(0.6, 'rgba(255,255,255,0.8)')
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = grad
      g.fillRect(0, 0, 32, 32)
    }
    this.tex = new THREE.CanvasTexture(c)
    const mat = new THREE.PointsMaterial({ size: 0.32, map: this.tex, transparent: true, depthWrite: false, color: 0xffffff })
    this.points = new THREE.Points(geo, mat)
    this.points.frustumCulled = false
  }

  update(dt: number, t: number) {
    const b = this.box
    for (let i = 0; i < this.count; i++) {
      const k = i * 3
      this.pos[k + 1] -= this.speed[i] * dt
      this.pos[k] += Math.sin(t * 0.9 + this.phase[i]) * 0.6 * dt + 0.3 * dt
      if (this.pos[k + 1] < b.y0) {
        this.pos[k + 1] = b.y1
      }
      if (this.pos[k] > b.x1) this.pos[k] = b.x0
    }
    ;(this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
  }
}
