import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { FIELD, type Block } from './logic'

export const SLOT_FIELD_W = 5.0
export const BLOCK_D = 2.4
export const BLOCK_H = 0.72
export const BASE_TOP_Y = 0.62

const SKY_LOW_TOP = new THREE.Color(0x1d8cf8)
const SKY_LOW_BOT = new THREE.Color(0xdbeafe)
const SKY_MID_TOP = new THREE.Color(0x1d4ed8)
const SKY_MID_BOT = new THREE.Color(0x93c5fd)
const SKY_HIGH_TOP = new THREE.Color(0x1e1b4b)
const SKY_HIGH_BOT = new THREE.Color(0xfde68a)

const CITY_COLORS = [0xfef3c7, 0xfecdd3, 0xbfdbfe, 0xddd6fe, 0xbbf7d0, 0xfed7aa, 0xe0f2fe]
const FLAG_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number | THREE.Color, roughness = 0.52, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

export interface TowerSlotVisual {
  playerId: string
  slotX: number
  baseHex: string
  baseColor: THREE.Color
  group: THREE.Group
  blocks: THREE.Group[]
  moverMesh: THREE.Group
  moverBodyMat: THREE.MeshStandardMaterial
  guideLeft: THREE.Mesh
  guideRight: THREE.Mesh
  rimMat: THREE.MeshStandardMaterial
  charSpot: THREE.Vector3
}

interface FallingDebris {
  mesh: THREE.Mesh
  vx: number
  vy: number
  vz: number
  rx: number
  ry: number
  rz: number
  age: number
  maxAge: number
}

interface PerfectRing {
  mesh: THREE.Mesh
  age: number
  maxAge: number
  baseScaleX: number
  baseScaleZ: number
}

interface CloudItem {
  group: THREE.Group
  speed: number
  minX: number
  maxX: number
}

interface FlagItem {
  mesh: THREE.Mesh
  phase: number
}

interface BalloonItem {
  group: THREE.Group
  baseY: number
  phase: number
}

/**
 * 016 疊疊高塔：3D 陽光派對積木城市廣場場景
 * - 動態天空漸層（隨塔高過渡到高空雲海）
 * - 遠景 Low Poly 積木城市、樹木、氣球柱、彩旗、低空與高空雲海
 * - 1～8 座玩家專屬發光底座、立體彩色積木塔、滑動塊與對齊導引線
 * - 完美金色 3D 光環、切落 3D 物理碎塊翻滾下墜
 */
export class TowerCityScene {
  readonly root = new THREE.Group()
  readonly slots = new Map<string, TowerSlotVisual>()
  readonly totalSpan: number
  readonly slotSpacing: number

  private skyMat: THREE.ShaderMaterial
  private curSkyTop = SKY_LOW_TOP.clone()
  private curSkyBot = SKY_LOW_BOT.clone()
  private clouds: CloudItem[] = []
  private flags: FlagItem[] = []
  private balloons: BalloonItem[] = []
  private debris: FallingDebris[] = []
  private rings: PerfectRing[] = []
  private blockGeo = new THREE.BoxGeometry(1, 1, 1)
  private capGeo = new THREE.BoxGeometry(0.94, 0.08, 0.92)
  private ringGeo = new THREE.TorusGeometry(0.58, 0.065, 8, 28)

  constructor(
    players: RosterPlayer[],
    private random: () => number = Math.random,
  ) {
    const n = Math.max(1, players.length)
    this.slotSpacing = n <= 1 ? 0 : n <= 4 ? 7.2 : n <= 6 ? 6.5 : 6.0
    this.totalSpan = (n - 1) * this.slotSpacing + SLOT_FIELD_W

    // 1. 動態漸層天空穹頂（半徑 205，覆蓋引擎預設天空以便隨塔高平順變色）
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: this.curSkyTop.clone() },
        bottomColor: { value: this.curSkyBot.clone() },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        varying vec3 vPos;
        void main() {
          float h = normalize(vPos).y;
          float t = clamp(pow(max(h + 0.08, 0.0), 0.58), 0.0, 1.0);
          gl_FragColor = vec4(mix(bottomColor, topColor, t), 1.0);
        }
      `,
    })
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(205, 24, 16), this.skyMat)
    this.root.add(skyDome)

    // 2. 陽光草地與積木廣場
    this.buildPlaza(n)

    // 3. 遠景 Low Poly 積木城市、樹木、氣球柱與彩旗
    this.buildCityBackdrop()
    this.buildClouds()

    // 4. 1～8 座玩家專屬底座平台與塔結構
    players.forEach((p, i) => {
      const slotX = n === 1 ? 0 : (i - (n - 1) / 2) * this.slotSpacing
      const slot = this.createPlayerSlot(p, i, slotX)
      this.slots.set(p.id, slot)
      this.root.add(slot.group)
    })
  }

  private buildPlaza(playerCount: number) {
    // 遼闊陽光草地
    const grass = new THREE.Mesh(new THREE.CylinderGeometry(140, 145, 1.2, 36), toonMat(0x5ec962, 0.85))
    grass.position.y = -0.62
    grass.receiveShadow = true
    this.root.add(grass)

    // 廣場主平台
    const plazaW = Math.max(22, this.totalSpan + 14)
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(plazaW, 0.24, 14.5), toonMat(0xfef9ec, 0.72))
    plaza.position.set(0, -0.1, 0.8)
    plaza.receiveShadow = true
    this.root.add(plaza)

    // 廣場前緣彩色積木裝飾條
    const trim = new THREE.Mesh(new THREE.BoxGeometry(plazaW + 0.5, 0.28, 0.55), toonMat(0x38bdf8, 0.45))
    trim.position.set(0, -0.06, 8.15)
    trim.receiveShadow = true
    this.root.add(trim)

    const backTrim = new THREE.Mesh(new THREE.BoxGeometry(plazaW + 0.5, 0.28, 0.55), toonMat(0xfacc15, 0.45))
    backTrim.position.set(0, -0.06, -6.55)
    this.root.add(backTrim)

    // 廣場磚格紋理點綴
    const tileCount = Math.min(18, Math.max(8, playerCount * 2 + 4))
    const step = (plazaW - 2) / tileCount
    for (let i = 0; i < tileCount; i++) {
      if (i % 2 === 0) continue
      const tile = new THREE.Mesh(
        new THREE.BoxGeometry(step * 0.92, 0.04, 12.6),
        toonMat(0xf3ebd8, 0.82),
      )
      tile.position.set(-plazaW / 2 + 1 + (i + 0.5) * step, 0.02, 0.8)
      tile.receiveShadow = true
      this.root.add(tile)
    }
  }

  private buildCityBackdrop() {
    const halfW = Math.max(18, this.totalSpan * 0.5 + 10)

    // 兩側派對氣球柱與彩旗柱
    const postPositions = [-halfW + 1.5, halfW - 1.5, -halfW * 0.52, halfW * 0.52]
    postPositions.forEach((px, idx) => {
      const bp = three.createBalloonPost(px, -6.4, idx * 2)
      this.root.add(bp)
      this.balloons.push({ group: bp, baseY: 0, phase: idx * 1.1 })
    })

    // 廣場後方橫向彩旗繩
    const flagSpan = halfW * 1.75
    const flagCount = Math.min(26, Math.max(12, Math.floor(flagSpan / 2.2)))
    const flagGeo = new THREE.ConeGeometry(0.42, 0.9, 3)
    for (let i = 0; i < flagCount; i++) {
      const t = i / (flagCount - 1)
      const x = (t - 0.5) * flagSpan
      const sag = Math.sin(t * Math.PI) * 1.1
      const mat = toonMat(FLAG_COLORS[i % FLAG_COLORS.length], 0.45)
      const f = new THREE.Mesh(flagGeo, mat)
      f.position.set(x, 4.6 - sag, -6.4)
      f.rotation.z = Math.PI
      this.root.add(f)
      this.flags.push({ mesh: f, phase: i * 0.55 })
    }

    // 廣場周邊 Low Poly 樹木
    const treeSpots: [number, number, number][] = [
      [-halfW - 3.5, -4.5, 1.2],
      [halfW + 3.5, -4.5, 1.25],
      [-halfW - 6.5, 2.5, 1.1],
      [halfW + 6.5, 2.5, 1.15],
      [-halfW - 2.2, -11.5, 1.35],
      [halfW + 2.2, -11.5, 1.3],
      [-halfW * 0.6, -12.5, 1.1],
      [halfW * 0.6, -12.5, 1.15],
      [0, -13.5, 1.25],
    ]
    for (const [tx, tz, sc] of treeSpots) {
      this.root.add(three.createTree(tx, tz, sc))
    }

    // 遠景 Low Poly 積木城市群（雙層天際線，色彩明亮活潑）
    const windowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfef08a,
      emissiveIntensity: 0.32,
      roughness: 0.3,
    })
    const citySpan = Math.max(76, this.totalSpan + 48)
    const count = 30
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1)
      const x = (t - 0.5) * citySpan + (this.random() - 0.5) * 2.4
      const farRow = i % 2 === 1
      const z = farRow ? -34 - this.random() * 14 : -19 - this.random() * 10
      const w = 3.2 + this.random() * 3.8
      const d = 3.2 + this.random() * 3.4
      const h = (farRow ? 10 : 6) + this.random() * (farRow ? 18 : 11)
      const col = CITY_COLORS[i % CITY_COLORS.length]

      const bldg = new THREE.Group()
      bldg.position.set(x, 0, z)

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toonMat(col, 0.72))
      body.position.y = h / 2
      bldg.add(body)

      // 彩色屋頂層（像樂高積木凸粒或斜屋頂）
      const roofCol = FLAG_COLORS[(i + 2) % FLAG_COLORS.length]
      if (i % 3 === 0) {
        const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.min(w, d) * 0.62, 2.6, 4), toonMat(roofCol, 0.55))
        roof.position.y = h + 1.3
        roof.rotation.y = Math.PI / 4
        bldg.add(roof)
      } else {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.9, d * 0.76), toonMat(roofCol, 0.55))
        cap.position.y = h + 0.45
        bldg.add(cap)
      }

      // 簡潔發光窗格
      const rows = Math.min(5, Math.floor(h / 3.4))
      for (let r = 0; r < rows; r++) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.75, 0.12), windowMat)
        win.position.set(0, 2.4 + r * 3.0, d / 2 + 0.04)
        bldg.add(win)
      }

      // 遠景大樓維持粉彩牆面；貼上柏油或草皮會變成黑樓和綠樓
      bldg.traverse((o) => { o.userData.skipDetailedPbr = true })
      this.root.add(bldg)
    }
  }

  private buildClouds() {
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      flatShading: true,
    })
    const cloudSpan = Math.max(70, this.totalSpan + 42)
    // 14 朵低空到高空雲海的立體白雲
    for (let i = 0; i < 18; i++) {
      const g = new THREE.Group()
      const isHighSea = i >= 8
      const scale = isHighSea ? 1.5 + this.random() * 1.4 : 0.95 + this.random() * 0.75
      const puffs = 3 + (i % 3)
      for (let k = 0; k < puffs; k++) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4 + (k === 1 ? 0.5 : 0), 0), cloudMat)
        puff.position.set((k - (puffs - 1) / 2) * 1.5, k === 1 ? 0.45 : 0, (k % 2) * 0.4)
        puff.scale.set(1.25, 0.72, 0.95)
        g.add(puff)
      }
      g.scale.setScalar(scale)
      const x = (this.random() - 0.5) * cloudSpan * 1.4
      const y = isHighSea ? 22 + this.random() * 24 : 11 + this.random() * 9
      const z = isHighSea ? -14 - this.random() * 28 : -10 - this.random() * 22
      g.position.set(x, y, z)
      this.root.add(g)
      this.clouds.push({
        group: g,
        speed: 0.5 + this.random() * 0.9,
        minX: -cloudSpan * 0.85,
        maxX: cloudSpan * 0.85,
      })
    }
  }

  private createPlayerSlot(player: RosterPlayer, index: number, slotX: number): TowerSlotVisual {
    const group = new THREE.Group()
    const baseColor = new THREE.Color(player.hex)

    // 專屬發光底座平台
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(SLOT_FIELD_W + 0.55, BASE_TOP_Y, BLOCK_D + 1.1),
      toonMat(0x334155, 0.58),
    )
    pad.position.set(slotX, BASE_TOP_Y / 2, 0)
    pad.castShadow = true
    pad.receiveShadow = true
    group.add(pad)

    // 彩色外框飾條
    const rimMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      emissive: baseColor,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      flatShading: true,
    })
    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(SLOT_FIELD_W + 0.72, 0.18, BLOCK_D + 1.26),
      rimMat,
    )
    rim.position.set(slotX, BASE_TOP_Y - 0.08, 0)
    rim.userData.skipDetailedPbr = true // the player's colour, not another floor
    group.add(rim)

    // 滑動軌道兩端小護欄（標示 FIELD 左右邊界）
    const railMat = toonMat(0xe2e8f0, 0.4)
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.5, 6), railMat)
      post.position.set(slotX + side * (SLOT_FIELD_W / 2 + 0.12), BASE_TOP_Y + 0.25, 0)
      group.add(post)
    }

    // 底座正面編號牌
    const plate = createSlotNumberPlate(index + 1, player.hex)
    plate.position.set(slotX, BASE_TOP_Y * 0.5, (BLOCK_D + 1.28) / 2 + 0.02)
    group.add(plate)

    // 滑動中的 3D 積木塊（重複利用，每幀更新位置與寬度）
    const moverBodyMat = new THREE.MeshStandardMaterial({
      color: baseColor.clone(),
      emissive: baseColor.clone(),
      emissiveIntensity: 0.16,
      roughness: 0.38,
      metalness: 0.08,
      flatShading: true,
    })
    const moverMesh = this.buildBlockMesh(moverBodyMat)
    moverMesh.visible = false
    group.add(moverMesh)

    // 下層左右對齊參考光柱（幫助在 3D 視角精準對齊）
    const guideMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
    })
    const guideGeo = new THREE.BoxGeometry(0.055, BLOCK_H * 1.25, BLOCK_D + 0.14)
    const guideLeft = new THREE.Mesh(guideGeo, guideMat)
    const guideRight = new THREE.Mesh(guideGeo, guideMat)
    guideLeft.visible = false
    guideRight.visible = false
    group.add(guideLeft, guideRight)

    // 動物站立位置：底座前左側（看得到正面又不擋塔）
    const charSpot = new THREE.Vector3(slotX - SLOT_FIELD_W * 0.34, 0, BLOCK_D * 0.5 + 1.75)

    return {
      playerId: player.id,
      slotX,
      baseHex: player.hex,
      baseColor,
      group,
      blocks: [],
      moverMesh,
      moverBodyMat,
      guideLeft,
      guideRight,
      rimMat,
      charSpot,
    }
  }

  private buildBlockMesh(bodyMat: THREE.MeshStandardMaterial): THREE.Group {
    const g = new THREE.Group()
    const body = new THREE.Mesh(this.blockGeo, bodyMat)
    body.castShadow = true
    body.receiveShadow = true
    g.add(body)

    // 頂面柔和亮條，讓層與層之間立體分界清晰
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.24,
      roughness: 0.25,
      flatShading: true,
    })
    const cap = new THREE.Mesh(this.capGeo, capMat)
    cap.position.y = 0.5 - 0.03
    g.add(cap)
    return g
  }

  /** 依玩家顏色與層數產生亮麗漸層積木色 */
  blockColorFor(baseColor: THREE.Color, row: number): THREE.Color {
    if (row === 0) return new THREE.Color(0x9a7352) // 穩固原木/石磚地基
    const hsl = { h: 0, s: 0, l: 0 }
    baseColor.getHSL(hsl)
    const nextH = (hsl.h + (row - 1) * 0.038) % 1
    const nextL = Math.min(0.68, Math.max(0.44, hsl.l + (row % 2 === 0 ? 0.04 : -0.03)))
    const nextS = Math.min(0.95, Math.max(0.65, hsl.s + 0.08))
    return new THREE.Color().setHSL(nextH, nextS, nextL)
  }

  blockCenterX(slotX: number, block: Block): number {
    return slotX + ((block.left + block.width / 2) / FIELD - 0.5) * SLOT_FIELD_W
  }

  blockWidth3D(block: Block): number {
    return Math.max(0.06, (block.width / FIELD) * SLOT_FIELD_W)
  }

  rowCenterY(row: number): number {
    return BASE_TOP_Y + (row + 0.5) * BLOCK_H
  }

  /** 同步某座塔的固定積木層（只新增缺少的層，效能最佳） */
  syncTowerBlocks(playerId: string, blocks: Block[]) {
    const slot = this.slots.get(playerId)
    if (!slot) return
    while (slot.blocks.length < blocks.length) {
      const row = slot.blocks.length
      const b = blocks[row]
      const col = this.blockColorFor(slot.baseColor, row)
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        roughness: row === 0 ? 0.72 : 0.42,
        metalness: 0.06,
        flatShading: true,
      })
      const mesh = this.buildBlockMesh(mat)
      const w = this.blockWidth3D(b)
      mesh.scale.set(w, BLOCK_H * 0.96, BLOCK_D)
      mesh.position.set(this.blockCenterX(slot.slotX, b), this.rowCenterY(row), 0)
      slot.group.add(mesh)
      slot.blocks.push(mesh)
    }
  }

  /** 更新滑動中方塊與下層對齊導引線 */
  updateMover(
    playerId: string,
    row: number,
    moverBlock: Block | null,
    belowBlock: Block | null,
  ) {
    const slot = this.slots.get(playerId)
    if (!slot) return
    if (!moverBlock) {
      slot.moverMesh.visible = false
      slot.guideLeft.visible = false
      slot.guideRight.visible = false
      return
    }
    const w = this.blockWidth3D(moverBlock)
    const x = this.blockCenterX(slot.slotX, moverBlock)
    const y = this.rowCenterY(row)
    const col = this.blockColorFor(slot.baseColor, row)
    slot.moverBodyMat.color.copy(col)
    slot.moverBodyMat.emissive.copy(col)
    slot.moverMesh.scale.set(w, BLOCK_H * 0.96, BLOCK_D)
    slot.moverMesh.position.set(x, y, 0)
    slot.moverMesh.visible = true

    if (belowBlock) {
      const leftX = slot.slotX + (belowBlock.left / FIELD - 0.5) * SLOT_FIELD_W
      const rightX = slot.slotX + ((belowBlock.left + belowBlock.width) / FIELD - 0.5) * SLOT_FIELD_W
      slot.guideLeft.position.set(leftX, y, 0)
      slot.guideRight.position.set(rightX, y, 0)
      slot.guideLeft.visible = true
      slot.guideRight.visible = true
    } else {
      slot.guideLeft.visible = false
      slot.guideRight.visible = false
    }
  }

  /** 標記某座塔倒塌（底座邊框轉紅） */
  markCollapsed(playerId: string) {
    const slot = this.slots.get(playerId)
    if (!slot) return
    slot.rimMat.color.setHex(0xef4444)
    slot.rimMat.emissive.setHex(0xef4444)
    slot.rimMat.emissiveIntensity = 0.65
  }

  /** 完美對齊：在該層外圍生成擴散的金色 3D 光環 */
  spawnPerfectRing(playerId: string, block: Block, row: number) {
    const slot = this.slots.get(playerId)
    if (!slot) return
    const mat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xffd23f,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      transparent: true,
      opacity: 0.95,
    })
    const mesh = new THREE.Mesh(this.ringGeo, mat)
    mesh.rotation.x = Math.PI / 2
    const w = this.blockWidth3D(block)
    mesh.position.set(this.blockCenterX(slot.slotX, block), this.rowCenterY(row), 0)
    mesh.scale.set(w * 0.95, BLOCK_D * 0.95, 1)
    this.root.add(mesh)
    this.rings.push({
      mesh,
      age: 0,
      maxAge: 0.65,
      baseScaleX: w * 0.95,
      baseScaleZ: BLOCK_D * 0.95,
    })
  }

  /** 偏差切割或出局：生成切落/墜落的 3D 物理翻滾碎塊 */
  spawnFallingCut(
    playerId: string,
    cut: Block,
    row: number,
    sideDir: number,
    isCollapse: boolean,
  ) {
    const slot = this.slots.get(playerId)
    if (!slot) return
    const col = isCollapse ? new THREE.Color(0xef4444) : this.blockColorFor(slot.baseColor, row)
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: isCollapse ? new THREE.Color(0xef4444) : new THREE.Color(0x000000),
      emissiveIntensity: isCollapse ? 0.35 : 0,
      roughness: 0.48,
      transparent: true,
      opacity: 1,
      flatShading: true,
    })
    const mesh = new THREE.Mesh(this.blockGeo, mat)
    mesh.castShadow = true
    const w = this.blockWidth3D(cut)
    mesh.scale.set(w, BLOCK_H * 0.96, BLOCK_D)
    mesh.position.set(this.blockCenterX(slot.slotX, cut), this.rowCenterY(row), 0)
    this.root.add(mesh)

    const dir = sideDir === 0 ? (this.random() > 0.5 ? 1 : -1) : sideDir
    this.debris.push({
      mesh,
      vx: dir * (1.8 + this.random() * 1.6),
      vy: isCollapse ? 1.4 : 0.8,
      vz: (this.random() - 0.5) * 1.4,
      rx: (this.random() - 0.5) * 3.5,
      ry: (this.random() - 0.5) * 3.0,
      rz: -dir * (3.2 + this.random() * 2.6),
      age: 0,
      maxAge: 1.65,
    })
  }

  /** 隨最高塔高度平滑更新天空漸層與背景霧色 */
  updateSkyAltitude(maxLayers: number, dt: number, scene: THREE.Scene, resetToDay = false) {
    const alt = resetToDay ? 0 : Math.min(1, maxLayers / 26)
    const targetTop = new THREE.Color()
    const targetBot = new THREE.Color()
    if (alt < 0.5) {
      const k = alt * 2
      targetTop.lerpColors(SKY_LOW_TOP, SKY_MID_TOP, k)
      targetBot.lerpColors(SKY_LOW_BOT, SKY_MID_BOT, k)
    } else {
      const k = (alt - 0.5) * 2
      targetTop.lerpColors(SKY_MID_TOP, SKY_HIGH_TOP, k)
      targetBot.lerpColors(SKY_MID_BOT, SKY_HIGH_BOT, k)
    }
    const lerp = Math.min(1, dt * 2.5)
    this.curSkyTop.lerp(targetTop, lerp)
    this.curSkyBot.lerp(targetBot, lerp)
    this.skyMat.uniforms.topColor.value.copy(this.curSkyTop)
    this.skyMat.uniforms.bottomColor.value.copy(this.curSkyBot)
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(this.curSkyBot)
    }
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(this.curSkyBot)
    }
  }

  /** 更新雲朵、彩旗、氣球、光環與物理碎塊 */
  update(dt: number, t: number) {
    for (const c of this.clouds) {
      c.group.position.x += c.speed * dt
      if (c.group.position.x > c.maxX) c.group.position.x = c.minX
    }
    for (const f of this.flags) {
      f.mesh.rotation.x = Math.sin(t * 4.2 + f.phase) * 0.24
    }
    for (const b of this.balloons) {
      b.group.position.y = b.baseY + Math.sin(t * 2.6 + b.phase) * 0.14
    }

    // 擴散金色完美光環
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]
      r.age += dt
      if (r.age >= r.maxAge) {
        this.root.remove(r.mesh)
        ;(r.mesh.material as THREE.Material).dispose()
        this.rings.splice(i, 1)
        continue
      }
      const p = r.age / r.maxAge
      const expand = 1 + p * 1.15
      r.mesh.scale.set(r.baseScaleX * expand, r.baseScaleZ * expand, 1)
      const mat = r.mesh.material as THREE.MeshStandardMaterial
      mat.opacity = Math.max(0, (1 - p) * 0.95)
    }

    // 切落 3D 物理翻滾碎塊
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]
      d.age += dt
      if (d.age >= d.maxAge) {
        this.root.remove(d.mesh)
        ;(d.mesh.material as THREE.Material).dispose()
        this.debris.splice(i, 1)
        continue
      }
      d.vy -= 26 * dt
      d.mesh.position.x += d.vx * dt
      d.mesh.position.y += d.vy * dt
      d.mesh.position.z += d.vz * dt
      d.mesh.rotation.x += d.rx * dt
      d.mesh.rotation.y += d.ry * dt
      d.mesh.rotation.z += d.rz * dt
      if (d.mesh.position.y < 0.22) {
        d.mesh.position.y = 0.22
        d.vy = Math.abs(d.vy) * 0.28
        d.vx *= 0.72
      }
      const p = d.age / d.maxAge
      if (p > 0.6) {
        const mat = d.mesh.material as THREE.MeshStandardMaterial
        mat.opacity = Math.max(0, 1 - (p - 0.6) / 0.4)
      }
    }
  }

  dispose() {
    for (const d of this.debris) {
      this.root.remove(d.mesh)
      ;(d.mesh.material as THREE.Material).dispose()
    }
    this.debris = []
    for (const r of this.rings) {
      this.root.remove(r.mesh)
      ;(r.mesh.material as THREE.Material).dispose()
    }
    this.rings = []
    this.blockGeo.dispose()
    this.capGeo.dispose()
    this.ringGeo.dispose()
  }
}

function createSlotNumberPlate(num: number, hex: string): THREE.Mesh {
  const c = document.createElement('canvas')
  c.width = 160
  c.height = 64
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = 'rgba(15, 23, 42, 0.85)'
    g.beginPath()
    g.roundRect(4, 4, 152, 56, 16)
    g.fill()
    g.strokeStyle = hex
    g.lineWidth = 5
    g.stroke()
    g.fillStyle = '#ffffff'
    g.font = '900 32px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(`P${num}`, 80, 34)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.46),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
  )
}
