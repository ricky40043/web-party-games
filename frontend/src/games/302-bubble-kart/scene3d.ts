import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import type { KartRenderSnapshot } from './logic'
import type { Track3DDefinition, TrackSample } from './tracks'

export interface KartPaletteEntry {
  id: string
  hex: string
  roster?: RosterPlayer
}

interface KartRig {
  root: THREE.Group
  pitchPivot: THREE.Group
  bodyPivot: THREE.Group
  fallbackBody: THREE.Group
  glbSlot: THREE.Group
  driver: three.PartyCharacter | null
  flameL: THREE.Mesh
  flameR: THREE.Mesh
  shieldMesh: THREE.Mesh
  bubbleMesh: THREE.Mesh
  sparkL: THREE.Mesh
  sparkR: THREE.Mesh
  curX: number
  curY: number
  curZ: number
  curH: number
  curPitch: number
  curSlip: number
  initialized: boolean
}

/** 依賽道 3D 樣條擠出帶連續 UV 的路面／路肩（讓真實 PBR 柏油貼圖高速往後飛掠） */
function buildTexturedRibbonGeometry(
  samples: TrackSample[],
  offsetLeft: number,
  offsetRight: number,
  yOffset: number,
  uvRepeatLength = 14,
  colorA?: number,
  colorB?: number,
  stripeStep = 2,
): THREE.BufferGeometry {
  const n = samples.length
  const positions: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
  const useVertexColors = colorA !== undefined
  const cA = new THREE.Color(colorA ?? 0xffffff)
  const cB = new THREE.Color(colorB ?? colorA ?? 0xffffff)

  for (let i = 0; i < n; i++) {
    const s0 = samples[i]!
    const s1 = samples[(i + 1) % n]!
    const d0 = s0.dist / uvRepeatLength
    const d1 = (i === n - 1 ? s0.dist + Math.hypot(s1.x - s0.x, s1.z - s0.z) : s1.dist) / uvRepeatLength
    const col = Math.floor(i / stripeStep) % 2 === 0 ? cA : cB

    const l0x = s0.x + s0.rx * offsetLeft
    const l0z = s0.z + s0.rz * offsetLeft
    const r0x = s0.x + s0.rx * offsetRight
    const r0z = s0.z + s0.rz * offsetRight

    const l1x = s1.x + s1.rx * offsetLeft
    const l1z = s1.z + s1.rz * offsetLeft
    const r1x = s1.x + s1.rx * offsetRight
    const r1z = s1.z + s1.rz * offsetRight

    const y0 = s0.y + yOffset
    const y1 = s1.y + yOffset

    positions.push(
      l0x, y0, l0z,
      l1x, y1, l1z,
      r0x, y0, r0z,
      r0x, y0, r0z,
      l1x, y1, l1z,
      r1x, y1, r1z,
    )
    uvs.push(
      0, d0,
      0, d1,
      1, d0,
      1, d0,
      0, d1,
      1, d1,
    )
    if (useVertexColors) {
      for (let k = 0; k < 6; k++) colors.push(col.r, col.g, col.b)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  if (useVertexColors) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}

/** 沿賽道兩側建立立體防撞護欄與高架橋側裙（讓高架坡道立體厚實、絕不浮空） */
function buildRailWallGeometry(samples: TrackSample[], sideOffset: number, yBottom: number, yTop: number): THREE.BufferGeometry {
  const n = samples.length
  const positions: number[] = []
  for (let i = 0; i < n; i++) {
    const s0 = samples[i]!
    const s1 = samples[(i + 1) % n]!
    const x0 = s0.x + s0.rx * sideOffset
    const z0 = s0.z + s0.rz * sideOffset
    const x1 = s1.x + s1.rx * sideOffset
    const z1 = s1.z + s1.rz * sideOffset
    const y0 = s0.y
    const y1 = s1.y

    positions.push(
      x0, y0 + yBottom, z0,
      x1, y1 + yBottom, z1,
      x0, y0 + yTop, z0,
      x0, y0 + yTop, z0,
      x1, y1 + yBottom, z1,
      x1, y1 + yTop, z1,
    )
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.computeVertexNormals()
  return geo
}

function createKartRig(entry: KartPaletteEntry, slotIdx: number, usePartyCharacter: boolean): KartRig {
  const hex = entry.hex
  const root = new THREE.Group()
  const pitchPivot = new THREE.Group()
  const bodyPivot = new THREE.Group()
  root.add(pitchPivot)
  pitchPivot.add(bodyPivot)

  const glbSlot = new THREE.Group()
  bodyPivot.add(glbSlot)

  // 載入真實 go_kart.glb 前的臨時備援，載入完成後立刻隱藏
  const fallbackBody = new THREE.Group()
  const paintMat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.35, metalness: 0.25 })
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.6, 3.2), paintMat)
  chassis.position.set(0, 0.65, 0)
  fallbackBody.add(chassis)
  bodyPivot.add(fallbackBody)

  // 玩家顏色霓虹底盤燈（讓 8 台真實 go_kart 一眼就能分清誰是誰！）
  const glowRing = new THREE.Mesh(
    new THREE.RingGeometry(1.45, 1.85, 24),
    new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }),
  )
  glowRing.rotation.x = -Math.PI / 2
  glowRing.position.y = 0.14
  bodyPivot.add(glowRing)

  let driver: three.PartyCharacter | null = null
  if (usePartyCharacter) {
    // 使用玩家大廳原本的 3D 本尊角色（PartyCharacter）坐進卡丁車駕駛座！
    const botChars = ['bear', 'cat', 'fox', 'bunny'] as const
    const roster: RosterPlayer = entry.roster ?? {
      id: entry.id,
      name: entry.id,
      avatar: '',
      color: 'blue',
      hex,
      character: botChars[slotIdx % botChars.length]!,
      emoji: '🏎️',
    }
    driver = new three.PartyCharacter(roster, slotIdx)
    driver.setLabelVisible(false)
    driver.root.scale.setScalar(0.76)
    driver.root.position.set(0, 0.36, -0.5)
    driver.setFacing(0)
    driver.setAnimation('idle', 1)
    bodyPivot.add(driver.root)
  } else {
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 10, 8),
      new THREE.MeshStandardMaterial({ color: hex, roughness: 0.3 }),
    )
    helmet.position.set(0, 1.4, -0.15)
    bodyPivot.add(helmet)
  }

  // 超長雙排氣管氮氣等離子尾焰（小噴橘金、超級氮氣超長藍白！）
  const flameGeo = new THREE.ConeGeometry(0.32, 3.2, 12)
  flameGeo.rotateX(-Math.PI / 2)
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 })
  const flameL = new THREE.Mesh(flameGeo, flameMat)
  flameL.position.set(-0.46, 0.62, -2.9)
  flameL.visible = false
  bodyPivot.add(flameL)
  const flameR = new THREE.Mesh(flameGeo, flameMat)
  flameR.position.set(0.46, 0.62, -2.9)
  flameR.visible = false
  bodyPivot.add(flameR)

  // 甩尾橘黃火花光球
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
  const sparkGeo = new THREE.SphereGeometry(0.4, 8, 8)
  const sparkL = new THREE.Mesh(sparkGeo, sparkMat)
  sparkL.position.set(-1.18, 0.38, -1.55)
  sparkL.visible = false
  bodyPivot.add(sparkL)
  const sparkR = new THREE.Mesh(sparkGeo, sparkMat)
  sparkR.position.set(1.18, 0.38, -1.55)
  sparkR.visible = false
  bodyPivot.add(sparkR)

  // 天使護盾 3D 光球
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.65, 18, 14),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
  )
  shieldMesh.position.set(0, 1.3, 0)
  shieldMesh.visible = false
  root.add(shieldMesh)

  // 大水泡受困 3D 球體
  const bubbleMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.85, 20, 16),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.52,
    }),
  )
  bubbleMesh.position.set(0, 1.5, 0)
  bubbleMesh.visible = false
  root.add(bubbleMesh)

  return {
    root,
    pitchPivot,
    bodyPivot,
    fallbackBody,
    glbSlot,
    driver,
    flameL,
    flameR,
    shieldMesh,
    bubbleMesh,
    sparkL,
    sparkR,
    curX: 0,
    curY: 0,
    curZ: 0,
    curH: 0,
    curPitch: 0,
    curSlip: 0,
    initialized: false,
  }
}

export class KartWorld3D {
  readonly root = new THREE.Group()
  readonly ready: Promise<void>
  private assets: three.AssetManager
  private particles: three.ParticleSystem
  private track: Track3DDefinition
  private karts = new Map<string, KartRig>()
  private boxMeshes = new Map<number, THREE.Mesh>()
  private hazardMeshes = new Map<number, THREE.Group>()
  private projMeshes = new Map<number, THREE.Group>()
  private groundMesh!: THREE.Mesh
  private roadMesh!: THREE.Mesh
  private bombTemplate: THREE.Object3D | null = null
  private beeTemplate: THREE.Object3D | null = null
  private camHeading = 0
  private camY = 0
  private camInit = false
  private disposed = false

  private boxGeo = new THREE.BoxGeometry(2.2, 2.2, 2.2)
  private boxMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.55,
    roughness: 0.22,
    metalness: 0.25,
  })

  constructor(
    private scene: THREE.Scene,
    track: Track3DDefinition,
    palette: KartPaletteEntry[],
    private loadRichScenery = true,
    _focusSelfId?: string,
  ) {
    this.track = track
    this.assets = new three.AssetManager('detailed')
    this.particles = new three.ParticleSystem()
    scene.add(this.root)
    this.root.add(this.assets.root)
    this.root.add(this.particles.group)

    this.buildEnvironment()
    this.buildTrackMeshes()
    this.buildBridgePillars()
    this.buildTurnSigns()
    this.buildStartGate()
    this.buildBoostPads()

    palette.forEach((entry, idx) => {
      // 主畫面全員載入本尊 PartyCharacter（VRoid 3D 角色）；手機端用輕量駕駛員確保秒開且不觸發多開 VRM 上傳停格
      const useChar = this.loadRichScenery
      const rig = createKartRig(entry, idx, useChar)
      this.karts.set(entry.id, rig)
      this.root.add(rig.root)
    })

    this.ready = this.loadRealAssets(palette)
  }

  private buildEnvironment() {
    this.groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2600, 2600),
      new THREE.MeshStandardMaterial({ color: this.track.groundColor, roughness: 0.92, metalness: 0.02 }),
    )
    this.groundMesh.rotation.x = -Math.PI / 2
    this.groundMesh.position.y = -0.35
    this.groundMesh.receiveShadow = true
    this.root.add(this.groundMesh)
  }

  private buildTrackMeshes() {
    const hw = this.track.roadHalfWidth
    const samples = this.track.samples

    // 主柏油賽道（帶 UV 以便貼上真實 asphalt_033 PBR 貼圖）
    const roadGeo = buildTexturedRibbonGeometry(samples, -hw, hw, 0.05, 14)
    this.roadMesh = new THREE.Mesh(
      roadGeo,
      new THREE.MeshStandardMaterial({ color: this.track.roadColor, roughness: 0.85, metalness: 0.05, side: THREE.DoubleSide }),
    )
    this.roadMesh.receiveShadow = true
    this.root.add(this.roadMesh)

    // 中央白色賽車虛線
    const dash = new THREE.Mesh(
      buildTexturedRibbonGeometry(samples, -0.38, 0.38, 0.12, 10, 0xffffff, this.track.roadColor, 2),
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    )
    this.root.add(dash)

    // 兩側紅白／主題交錯路肩
    const curbL = new THREE.Mesh(
      buildTexturedRibbonGeometry(samples, -hw - 1.9, -hw + 0.1, 0.14, 8, this.track.curbA, this.track.curbB, 1),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, side: THREE.DoubleSide }),
    )
    const curbR = new THREE.Mesh(
      buildTexturedRibbonGeometry(samples, hw - 0.1, hw + 1.9, 0.14, 8, this.track.curbA, this.track.curbB, 1),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, side: THREE.DoubleSide }),
    )
    this.root.add(curbL, curbR)

    // 兩側立體防撞護欄 + 厚實高架橋樑側裙（向下延伸 2.2m 消除薄紙感！）
    const railMat = new THREE.MeshStandardMaterial({
      color: this.track.railColor,
      emissive: this.track.theme === 'neon' ? this.track.railColor : 0x000000,
      emissiveIntensity: this.track.theme === 'neon' ? 0.6 : 0,
      roughness: 0.45,
      side: THREE.DoubleSide,
    })
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, side: THREE.DoubleSide })
    this.root.add(
      new THREE.Mesh(buildRailWallGeometry(samples, -hw - 1.9, 0, 2.2), railMat),
      new THREE.Mesh(buildRailWallGeometry(samples, hw + 1.9, 0, 2.2), railMat),
      new THREE.Mesh(buildRailWallGeometry(samples, -hw - 1.9, -2.4, 0), deckMat),
      new THREE.Mesh(buildRailWallGeometry(samples, hw + 1.9, -2.4, 0), deckMat),
    )
  }

  /** 在所有高於地面的高架路段下方建立成排立體高架橋墩柱（讓高低起伏一眼震撼！） */
  private buildBridgePillars() {
    const samples = this.track.samples
    const hw = this.track.roadHalfWidth
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.82 })
    const capMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78 })

    for (let i = 0; i < samples.length; i += 4) {
      const s = samples[i]!
      if (s.y < 2.2) continue
      const h = s.y + 0.5
      // 橋底橫樑
      const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 2, 1.5, 2.4), capMat)
      beam.position.set(s.x, s.y - 1.4, s.z)
      beam.rotation.y = Math.atan2(s.tx, s.tz)
      this.root.add(beam)

      // 左右兩根圓形高架橋墩柱直抵地面
      for (const side of [-1, 1]) {
        const px = s.x + s.rx * side * (hw - 2.5)
        const pz = s.z + s.rz * side * (hw - 2.5)
        const col = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, h, 10), pillarMat)
        col.position.set(px, h / 2 - 1.6, pz)
        this.root.add(col)
      }
    }
  }

  /** 在所有彎道外側建立跑跑卡丁車經典「發光彎道導引箭頭看板」（緩彎藍白、急彎橙紅！） */
  private buildTurnSigns() {
    const samples = this.track.samples
    const n = samples.length
    const hw = this.track.roadHalfWidth

    // 預製兩張發光彎道箭頭 Canvas 貼圖（藍白緩彎、橙黃急彎）
    const makeArrowTex = (bg: string, arrow: string, border: string) => {
      const c = document.createElement('canvas')
      c.width = 256
      c.height = 128
      const g = c.getContext('2d')!
      g.fillStyle = bg
      g.fillRect(0, 0, 256, 128)
      g.strokeStyle = border
      g.lineWidth = 10
      g.strokeRect(5, 5, 246, 118)
      g.strokeStyle = arrow
      g.lineWidth = 18
      g.lineCap = 'round'
      g.lineJoin = 'round'
      for (const ox of [64, 128, 192]) {
        g.beginPath()
        g.moveTo(ox - 24, 30)
        g.lineTo(ox + 16, 64)
        g.lineTo(ox - 24, 98)
        g.stroke()
      }
      const tex = new THREE.CanvasTexture(c)
      tex.colorSpace = THREE.SRGBColorSpace
      return tex
    }

    const mildMat = new THREE.MeshBasicMaterial({ map: makeArrowTex('#0c4a6e', '#38bdf8', '#bae6fd'), side: THREE.DoubleSide })
    const sharpMat = new THREE.MeshBasicMaterial({ map: makeArrowTex('#7c2d12', '#fde047', '#fb923c'), side: THREE.DoubleSide })
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })

    for (let i = 0; i < n; i += 3) {
      const prev = samples[(i - 2 + n) % n]!
      const cur = samples[i]!
      const next = samples[(i + 2) % n]!
      const h1 = Math.atan2(cur.tx, cur.tz)
      const h2 = Math.atan2(next.tx, next.tz)
      let turn = h2 - h1
      while (turn > Math.PI) turn -= Math.PI * 2
      while (turn < -Math.PI) turn += Math.PI * 2
      const absTurn = Math.abs(turn)
      if (absTurn < 0.085) continue

      // turn > 0 表示往左轉（外側在右邊 +1）；turn < 0 表示往右轉（外側在左邊 -1）
      const outerSide = turn > 0 ? 1 : -1
      const isSharp = absTurn >= 0.16
      const px = cur.x + cur.rx * outerSide * (hw + 2.4)
      const pz = cur.z + cur.rz * outerSide * (hw + 2.4)

      const group = new THREE.Group()
      group.position.set(px, cur.y, pz)
      // 讓看板面向來車方向
      const incomingYaw = Math.atan2(prev.tx, prev.tz)
      group.rotation.y = incomingYaw + Math.PI + outerSide * 0.35

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 4.2, 6), postMat)
      post.position.y = 2.1
      const board = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 2.6), isSharp ? sharpMat : mildMat)
      board.position.y = 4.2
      // 往左轉時水平翻轉貼圖讓箭頭指向左邊
      if (turn > 0) board.scale.x = -1
      group.add(post, board)
      this.root.add(group)
    }
  }

  private buildStartGate() {
    const s = this.track.samples[0]!
    const hw = this.track.roadHalfWidth
    const gate = new THREE.Group()
    gate.position.set(s.x, s.y, s.z)
    gate.rotation.y = Math.atan2(s.tx, s.tz)

    const pillarMat = new THREE.MeshStandardMaterial({ color: this.track.curbA, roughness: 0.35 })
    const bannerMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })

    const pL = new THREE.Mesh(new THREE.BoxGeometry(2.0, 14, 2.0), pillarMat)
    pL.position.set(-hw - 1.8, 7, 0)
    const pR = pL.clone()
    pR.position.x = hw + 1.8
    const topBar = new THREE.Mesh(new THREE.BoxGeometry((hw + 2.8) * 2, 3.0, 2.0), bannerMat)
    topBar.position.set(0, 13, 0)
    gate.add(pL, pR, topBar)

    const cols = 10
    const tileW = (hw * 2) / cols
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < 2; r++) {
        const sq = new THREE.Mesh(
          new THREE.PlaneGeometry(tileW, 2.4),
          new THREE.MeshBasicMaterial({ color: (c + r) % 2 === 0 ? 0xffffff : 0x0f172a }),
        )
        sq.rotation.x = -Math.PI / 2
        sq.position.set(-hw + (c + 0.5) * tileW, 0.16, (r - 0.5) * 2.4)
        gate.add(sq)
      }
    }
    this.root.add(gate)
  }

  private buildBoostPads() {
    const padMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
    const chevronMat = new THREE.MeshBasicMaterial({ color: 0x0ea5e9, side: THREE.DoubleSide })

    for (const idx of this.track.boostIndices) {
      const s = this.track.samples[idx]!
      const g = new THREE.Group()
      g.position.set(s.x, s.y + 0.18, s.z)
      // 必須使用 YXZ 歐拉角順序，先轉航向角 Y 再傾仰坡度 X，加速帶才會完美貼平 3D 坡道！
      g.rotation.order = 'YXZ'
      g.rotation.y = Math.atan2(s.tx, s.tz)
      g.rotation.x = -s.pitch

      const base = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 12), padMat)
      base.rotation.x = -Math.PI / 2
      g.add(base)

      for (const zOff of [-3.2, 0, 3.2]) {
        const arrow = new THREE.Mesh(new THREE.ConeGeometry(2.1, 2.6, 3), chevronMat)
        arrow.rotation.x = Math.PI / 2
        arrow.position.set(0, 0.08, zOff)
        g.add(arrow)
      }
      this.root.add(g)
    }
  }

  /** 透過共用 AssetManager 載入所有真實 GLB、PBR 貼圖與 360° HDRI 環境光 */
  private loadRealAssets(palette: KartPaletteEntry[]): Promise<void> {
    // 手機端使用輕量高速 3D 追尾視角，不重複下載/上傳大型 GLB 與 PBR 貼圖，確保秒開與 0 GPU 停格
    if (!this.loadRichScenery) return Promise.resolve()

    const tasks: Promise<unknown>[] = [
      // 1. 真實 360° HDRI 天空與環境反射光（太空霓虹保留深空星空背景，HDRI 提供車身金屬反射光）
      this.assets.applyHdri(this.scene, this.track.hdriId, {
        asBackground: this.track.theme !== 'neon',
        backgroundBlurriness: 0.04,
      }),

      // 2. 真實 PBR 柏油賽道貼圖（細密顆粒高速向後掠過，視覺速度感爆棚！）
      this.assets.loadPbrMaterial(this.track.roadMaterialId, { repeat: [3, 2], roughness: 0.82, metalness: 0.06 }).then((m) => {
        if (this.disposed || !m) return
        const mat = m as THREE.MeshStandardMaterial
        mat.side = THREE.DoubleSide
        if (this.track.theme === 'glacier') mat.color.setHex(0x6bb6e8)
        else if (this.track.theme === 'desert') mat.color.setHex(0xc8a47e)
        else if (this.track.theme === 'neon') mat.color.setHex(0x4b5580)
        ;(this.roadMesh.material as THREE.Material).dispose()
        this.roadMesh.material = mat
      }),

      // 3. 真實 PBR 大地貼圖（草地／雪地／沙漠／火山岩磚）
      this.assets.loadPbrMaterial(this.track.groundMaterialId, { repeat: [60, 60], roughness: 0.92, metalness: 0.02 }).then((m) => {
        if (this.disposed || !m) return
        ;(this.groundMesh.material as THREE.Material).dispose()
        this.groundMesh.material = m
      }),

      // 4. 真實 3D Go-Kart GLB 模型（正確朝向 +Z、精緻比例 1.38m！）
      this.assets.loadGltf('vehicle.kart.01').then((gltf) => {
        if (this.disposed) return
        const colorMap = new Map(palette.map((p) => [p.id, p.hex]))
        for (const [id, rig] of this.karts) {
          const shell = three.fitStaticProp(gltf.scene.clone(true), 1.38)
          // 經第 1 輪實機截圖確認：go_kart.glb 原始車頭朝 +Z，rotation.y = 0 即正對前方！
          shell.rotation.y = 0
          shell.position.set(0, 0.06, 0)
          const tint = new THREE.Color(colorMap.get(id) ?? '#38bdf8')
          shell.traverse((obj) => {
            if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
              const cloned = obj.material.clone()
              const hsl = { h: 0, s: 0, l: 0 }
              cloned.color.getHSL(hsl)
              if (hsl.l > 0.25) cloned.color.lerp(tint, 0.62)
              obj.material = cloned
            }
          })
          rig.glbSlot.add(shell)
          rig.fallbackBody.visible = false
        }
      }),

      // 5. 真實 3D 炸彈/水球 GLB 與真實 3D 水蒼蠅/蜜蜂 GLB（載入後藏於地下暖機 Shader，丟道具時 0ms 停格）
      this.assets.loadGltf('prop.bomb.01').then((gltf) => {
        if (this.disposed) return
        this.bombTemplate = gltf.scene
        const warm = three.fitStaticProp(gltf.scene.clone(true), 0.01)
        warm.position.set(0, -100, 0)
        this.root.add(warm)
      }),
      this.assets.loadGltf('animal.bee.01').then((gltf) => {
        if (this.disposed) return
        this.beeTemplate = gltf.scene
        const warm = three.fitStaticProp(gltf.scene.clone(true), 0.01)
        warm.position.set(0, -100, 0)
        this.root.add(warm)
      }),
    ]

    // 6. 批次載入真實 GLB 路邊地標與路燈（手機端僅載入車輛＋賽道 PBR 確保多開不搶 GPU 停格）
    if (this.loadRichScenery) {
      const grouped = new Map<string, three.ModelPlacement[]>()
      for (const p of this.track.glbProps) {
        let arr = grouped.get(p.assetId)
        if (!arr) {
          arr = []
          grouped.set(p.assetId, arr)
        }
        arr.push({
          x: p.x,
          y: p.y,
          z: p.z,
          height: p.height,
          rotationY: p.rotationY,
          tint: p.tint,
          emissive: p.emissive,
          emissiveIntensity: p.emissiveIntensity,
        })
      }
      for (const [assetId, list] of grouped) {
        tasks.push(this.assets.placeModel(assetId, list))
      }
    }

    return Promise.allSettled(tasks).then(() => undefined)
  }

  /** 將最新快照套用到 3D 場景（主畫面使用 directSync=true 消除雙重平滑拉扯抖動；手機端維持插值） */
  syncSnapshot(snap: KartRenderSnapshot, dt: number, now: number, directSync = false) {
    const smooth = directSync ? 1 : 1 - Math.exp(-16 * Math.min(0.05, Math.max(0.001, dt)))

    for (const k of snap.karts) {
      let rig = this.karts.get(k.id)
      if (!rig) {
        rig = createKartRig({ id: k.id, hex: '#38bdf8' }, this.karts.size, this.loadRichScenery)
        this.karts.set(k.id, rig)
        this.root.add(rig.root)
      }
      if (!rig.initialized) {
        rig.curX = k.x
        rig.curY = k.y
        rig.curZ = k.z
        rig.curH = k.h
        rig.curPitch = k.pitch
        rig.curSlip = k.slip
        rig.initialized = true
      } else {
        rig.curX += (k.x - rig.curX) * smooth
        rig.curY += (k.y - rig.curY) * smooth
        rig.curZ += (k.z - rig.curZ) * smooth
        let dh = k.h - rig.curH
        while (dh > Math.PI) dh -= Math.PI * 2
        while (dh < -Math.PI) dh += Math.PI * 2
        rig.curH += dh * smooth
        rig.curPitch += (k.pitch - rig.curPitch) * smooth
        rig.curSlip += (k.slip - rig.curSlip) * smooth
      }

      const bob = k.bubble ? 1.5 + Math.sin(now * 9) * 0.6 : 0
      rig.root.position.set(rig.curX, rig.curY + bob, rig.curZ)
      rig.root.rotation.y = rig.curH
      // 真實坡度俯仰：上坡抬頭、下坡低頭衝刺！
      rig.pitchPivot.rotation.x = -rig.curPitch
      rig.bodyPivot.rotation.y = rig.curSlip

      // 氮氣／小噴超長等離子雙尾焰＋3D 粒子
      const boosting = k.boostLv > 0
      rig.flameL.visible = boosting
      rig.flameR.visible = boosting
      if (boosting) {
        const isSuper = k.boostLv === 2
        const flameMat = rig.flameL.material as THREE.MeshBasicMaterial
        flameMat.color.setHex(isSuper ? (Math.floor(now * 28) % 2 === 0 ? 0x38bdf8 : 0xe0f2fe) : 0xf97316)
        const flScale = (isSuper ? 1.45 : 0.85) + Math.sin(now * 50) * 0.3
        rig.flameL.scale.set(isSuper ? 1.25 : 0.9, isSuper ? 1.25 : 0.9, flScale)
        rig.flameR.scale.set(isSuper ? 1.25 : 0.9, isSuper ? 1.25 : 0.9, flScale)
        // 噴發 3D 氮氣尾流粒子
        const bx = rig.curX - Math.sin(rig.curH) * 2.5
        const bz = rig.curZ - Math.cos(rig.curH) * 2.5
        this.particles.spawnSparks(bx, rig.curY + 0.8, bz, isSuper ? 0x38bdf8 : 0xfb923c, isSuper ? 3 : 1)
      }

      // 甩尾火花＋3D 火星粒子
      rig.sparkL.visible = k.drift
      rig.sparkR.visible = k.drift
      if (k.drift) {
        const spScale = 0.8 + Math.abs(Math.sin(now * 36)) * 0.75
        rig.sparkL.scale.setScalar(spScale)
        rig.sparkR.scale.setScalar(spScale)
        const bx = rig.curX - Math.sin(rig.curH) * 2.1
        const bz = rig.curZ - Math.cos(rig.curH) * 2.1
        this.particles.spawnSparks(bx, rig.curY + 0.35, bz, 0xfbbf24, 2)
      }

      rig.shieldMesh.visible = k.shield
      rig.bubbleMesh.visible = k.bubble
      if (rig.driver) {
        rig.driver.setAnimation(k.bubble || k.spin ? 'hit' : k.boostLv > 0 ? 'cheer' : 'idle', 1)
        rig.driver.update(dt)
      }
    }

    // 道具箱自轉懸浮
    for (const b of snap.boxes) {
      let mesh = this.boxMeshes.get(b.id)
      if (!mesh) {
        mesh = new THREE.Mesh(this.boxGeo, this.boxMat)
        this.boxMeshes.set(b.id, mesh)
        this.root.add(mesh)
      }
      mesh.visible = b.active
      mesh.position.set(b.x, b.y + Math.sin(now * 4.5 + b.id) * 0.4, b.z)
      mesh.rotation.y = now * 2.4 + b.id
      mesh.rotation.x = Math.sin(now * 1.6 + b.id) * 0.28
    }

    // 陷阱（香蕉皮／真實 bomb.glb 水球）
    const activeHazards = new Set(snap.hazards.map((h) => h.id))
    for (const [id, mesh] of this.hazardMeshes) {
      if (!activeHazards.has(id)) {
        mesh.removeFromParent()
        this.hazardMeshes.delete(id)
      }
    }
    for (const h of snap.hazards) {
      let g = this.hazardMeshes.get(h.id)
      if (!g) {
        g = new THREE.Group()
        if (h.type === 'banana') {
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry(0.95, 1.9, 8),
            new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.25, roughness: 0.35 }),
          )
          cone.position.y = 0.95
          g.add(cone)
        } else {
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(h.r - 0.7, h.r, 32),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.72 }),
          )
          ring.rotation.x = -Math.PI / 2
          ring.position.y = 0.22
          const holder = new THREE.Group()
          holder.name = 'ball'
          if (this.bombTemplate) {
            const bMesh = three.fitStaticProp(this.bombTemplate.clone(true), 3.6)
            holder.add(bMesh)
          } else {
            holder.add(
              new THREE.Mesh(
                new THREE.SphereGeometry(2.2, 16, 14),
                new THREE.MeshStandardMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.85 }),
              ),
            )
          }
          g.add(ring, holder)
        }
        this.hazardMeshes.set(h.id, g)
        this.root.add(g)
      }
      g.position.set(h.x, h.y, h.z)
      if (h.type === 'water_bomb') {
        const ball = g.getObjectByName('ball')
        if (ball) ball.position.y = 1.6 + Math.max(0, h.fuse / 0.8) * 16
      }
    }

    // 追蹤水蒼蠅（真實 animal.bee.01 模型＋水光環）
    const activeProjs = new Set(snap.projectiles.map((p) => p.id))
    for (const [id, mesh] of this.projMeshes) {
      if (!activeProjs.has(id)) {
        mesh.removeFromParent()
        this.projMeshes.delete(id)
      }
    }
    for (const pr of snap.projectiles) {
      let g = this.projMeshes.get(pr.id)
      if (!g) {
        g = new THREE.Group()
        if (this.beeTemplate) {
          g.add(three.fitStaticProp(this.beeTemplate.clone(true), 2.4))
        } else {
          g.add(new THREE.Mesh(new THREE.SphereGeometry(1.1, 14, 12), new THREE.MeshBasicMaterial({ color: 0x38bdf8 })))
        }
        this.projMeshes.set(pr.id, g)
        this.root.add(g)
      }
      g.position.set(pr.x, pr.y, pr.z)
      g.rotation.y = now * 8
    }

    this.particles.update(dt)
  }

  /**
   * 零震動、零忽近忽遠、零忽高忽低的穩定追尾鏡頭：
   * - 水平距離嚴格鎖死常數 distance，不隨加減速或氮氣伸縮
   * - FOV 永遠固定 62°，不隨氮氣放大縮小
   * - 高度只平順跟隨賽道地面高度 camY，不受坡度 pitch 上下抖動影響
   */
  updateChaseCamera(
    camera: THREE.PerspectiveCamera,
    targetId: string,
    dt: number,
    _boostLv: 0 | 1 | 2,
    _now: number,
    distance = 11.4,
    height = 5.4,
  ) {
    const rig = this.karts.get(targetId)
    if (!rig) return

    const safeDt = Math.min(0.05, Math.max(0.001, dt))
    if (!this.camInit) {
      this.camHeading = rig.curH
      this.camY = rig.curY
      this.camInit = true
    } else {
      const kH = 1 - Math.exp(-7 * safeDt)
      let dh = rig.curH - this.camHeading
      while (dh > Math.PI) dh -= Math.PI * 2
      while (dh < -Math.PI) dh += Math.PI * 2
      this.camHeading += dh * kH
      this.camY += (rig.curY - this.camY) * (1 - Math.exp(-6 * safeDt))
    }

    const fwdX = Math.sin(this.camHeading)
    const fwdZ = Math.cos(this.camHeading)
    camera.position.set(
      rig.curX - fwdX * distance,
      this.camY + height,
      rig.curZ - fwdZ * distance,
    )
    camera.lookAt(
      rig.curX + fwdX * 28,
      this.camY + 2.2,
      rig.curZ + fwdZ * 28,
    )

    if (Math.abs(camera.fov - 62) > 0.1) {
      camera.fov = 62
      camera.updateProjectionMatrix()
    }
  }

  dispose() {
    this.disposed = true
    for (const rig of this.karts.values()) rig.driver?.root.removeFromParent()
    this.assets.dispose()
    this.particles.dispose()
    this.root.removeFromParent()
    this.boxGeo.dispose()
    this.boxMat.dispose()
  }
}
