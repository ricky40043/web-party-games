import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import type { Kind } from './logic'

export interface StationRef {
  playerId: string
  index: number
  x: number
  plateTopY: number
  counterGroup: THREE.Group
  stackGroup: THREE.Group
  stackMeshes: THREE.Object3D[]
  completedGroup: THREE.Group
  completedCount: number
  targetRing: THREE.Mesh
  targetRingMat: THREE.MeshStandardMaterial
  guideBeam: THREE.Mesh
  guideBeamMat: THREE.MeshBasicMaterial
  squashVel: number
  squashAmt: number
  /** 正在滑動的音符視覺池（以 note.id 為鍵） */
  noteMeshes: Map<number, THREE.Group>
  /** 完成動畫中的整份三明治 */
  doneFlyers: DoneFlyer[]
  /** 頂部發光星環動畫 */
  starRings: StarRing[]
}

export interface DoneFlyer {
  group: THREE.Group
  age: number
  startX: number
  startY: number
  targetX: number
  targetY: number
  targetZ: number
}

export interface StarRing {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  age: number
}

export interface FallingPiece {
  mesh: THREE.Object3D
  vx: number
  vy: number
  vz: number
  rx: number
  ry: number
  rz: number
  age: number
  maxAge: number
}

export interface BakerySceneRefs {
  root: THREE.Group
  stations: Map<string, StationRef>
  chars: Map<string, three.PartyCharacter>
  podium: three.PodiumRig
  spacing: number
  totalSpan: number
  flags: { mesh: THREE.Mesh; phase: number }[]
  ovenFlames: { mesh: THREE.Mesh; baseScale: number; phase: number }[]
  fallingPieces: FallingPiece[]
  spawnFallingPiece(kind: Kind, x: number, y: number, z: number, random: () => number, burst?: boolean): void
  spawnStarRing(st: StationRef, y: number, colorHex: number): void
  rebuildStack(st: StationRef, layers: Kind[], broken: boolean): void
  launchCompletedSandwich(st: StationRef, layers: Kind[]): void
  updateEffects(dt: number, t: number): void
}

const FLAG_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xfb923c, 0xc084fc]

function toonMat(color: number, roughness = 0.58, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

function enableShadow(obj: THREE.Object3D) {
  obj.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true
      c.receiveShadow = true
    }
  })
}

/** 建立木質格紋地板紋理（jsdom 安全降級） */
function createCheckeredWoodTexture(): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const g = canvas.getContext('2d')
  if (!g) return null

  const tiles = 8
  const sz = 512 / tiles
  for (let r = 0; r < tiles; r++) {
    for (let c = 0; c < tiles; c++) {
      const light = (r + c) % 2 === 0
      g.fillStyle = light ? '#f5deb3' : '#deb887'
      g.fillRect(c * sz, r * sz, sz, sz)
      // 木紋細線
      g.fillStyle = light ? 'rgba(180,120,60,0.12)' : 'rgba(130,75,30,0.14)'
      for (let k = 0; k < 4; k++) {
        g.fillRect(c * sz, r * sz + k * (sz / 4) + 4, sz, 2)
      }
      // 磚縫
      g.strokeStyle = 'rgba(120,72,32,0.22)'
      g.lineWidth = 2
      g.strokeRect(c * sz, r * sz, sz, sz)
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(7, 5)
  return tex
}

/** 建立紅磚紋理（烤箱用） */
function createBrickTexture(): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const g = canvas.getContext('2d')
  if (!g) return null

  g.fillStyle = '#e7d5c0'
  g.fillRect(0, 0, 256, 256)
  const rows = 8
  const cols = 4
  const rh = 256 / rows
  const cw = 256 / cols
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw / 2)
    for (let c = -1; c <= cols; c++) {
      const shade = (r * 7 + c * 13) % 3
      g.fillStyle = shade === 0 ? '#c8553d' : shade === 1 ? '#b84630' : '#d6654a'
      g.fillRect(c * cw + offset + 3, r * rh + 3, cw - 6, rh - 6)
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(2, 2)
  return tex
}

/** 為動物大廚加上可愛 3D 白色廚師帽 */
function attachChefHat(ch: three.PartyCharacter) {
  const hat = new THREE.Group()
  const whiteMat = toonMat(0xffffff, 0.45)
  const bandMat = toonMat(0xf8fafc, 0.5)
  const ribbonMat = toonMat(new THREE.Color(ch.player.hex).getHex(), 0.45)

  // 帽箍
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.36, 0.22, 10), bandMat)
  band.position.y = 0.11
  hat.add(band)

  // 玩家專屬色緞帶
  const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.37, 0.06, 10), ribbonMat)
  ribbon.position.y = 0.04
  hat.add(ribbon)

  // 蓬鬆廚師帽頂（三顆圓球組合出經典蘑菇狀）
  const puffOffsets = [
    { x: 0, y: 0.42, z: 0, r: 0.34 },
    { x: -0.22, y: 0.34, z: 0.08, r: 0.24 },
    { x: 0.22, y: 0.34, z: 0.08, r: 0.24 },
    { x: 0, y: 0.35, z: -0.2, r: 0.24 },
  ]
  for (const p of puffOffsets) {
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(p.r, 1), whiteMat)
    puff.position.set(p.x, p.y, p.z)
    hat.add(puff)
  }

  enableShadow(hat)
  // 掛在 bodyPivot（ch.root 的第一個子物件），這樣會隨角色跳躍/揮手一起動
  const bodyPivot = ch.root.children[0] ?? ch.root
  hat.position.set(0, 2.15, 0)
  bodyPivot.add(hat)
}

/** 依食材種類建立 Low Poly 3D 立體食材模型（原點在底面中心，高度約 0.14~0.22） */
export function createIngredientMesh(kind: Kind, scale = 1): THREE.Group {
  const g = new THREE.Group()
  g.scale.setScalar(scale)

  switch (kind) {
    case 'bread': {
      // 金黃烤吐司（外酥深棕邊 + 柔白內層）
      const crust = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.2, 1.12), toonMat(0xb86b27, 0.72))
      crust.position.y = 0.1
      const crumb = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.22, 0.98), toonMat(0xfde6b0, 0.78))
      crumb.position.y = 0.105
      // 上緣圓弧山峰吐司感
      const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.2, 10), toonMat(0xb86b27, 0.72))
      topCap.scale.set(1.25, 1, 0.52)
      topCap.position.set(0, 0.1, -0.36)
      g.add(crust, crumb, topCap)
      break
    }
    case 'lettuce': {
      // 波浪翠綠生菜葉
      const mat1 = toonMat(0x4ade80, 0.65)
      const mat2 = toonMat(0x22c55e, 0.68)
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.56, 0.1, 9), mat2)
      base.position.y = 0.06
      g.add(base)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), i % 2 === 0 ? mat1 : mat2)
        leaf.scale.set(1.15, 0.38, 1.0)
        leaf.position.set(Math.cos(a) * 0.42, 0.08 + (i % 2) * 0.03, Math.sin(a) * 0.42)
        leaf.rotation.y = a
        g.add(leaf)
      }
      break
    }
    case 'tomato': {
      // 兩片鮮紅番茄厚片
      const skinMat = toonMat(0xef4444, 0.35)
      const fleshMat = toonMat(0xf87171, 0.42)
      const seedMat = toonMat(0xfef08a, 0.5)
      for (const offset of [
        { x: -0.24, z: 0.12 },
        { x: 0.24, z: -0.1 },
      ]) {
        const slice = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.13, 12), skinMat)
        slice.position.set(offset.x, 0.065, offset.z)
        const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 12), fleshMat)
        inner.position.set(offset.x, 0.068, offset.z)
        g.add(slice, inner)
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + 0.4
          const seed = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.15, 0.05), seedMat)
          seed.position.set(offset.x + Math.cos(a) * 0.15, 0.07, offset.z + Math.sin(a) * 0.15)
          g.add(seed)
        }
      }
      break
    }
    case 'cheese': {
      // 金黃切達起司片（旋轉 45 度露出四角）
      const mat = toonMat(0xfacc15, 0.42)
      const slice = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.09, 1.06), mat)
      slice.position.y = 0.055
      slice.rotation.y = Math.PI / 4
      g.add(slice)
      break
    }
    case 'ham': {
      // 粉紅厚切火腿片
      const mat = toonMat(0xfb7185, 0.48)
      const rim = toonMat(0xe11d48, 0.52)
      const slab = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.13, 12), rim)
      slab.scale.set(1.12, 1, 0.92)
      slab.position.y = 0.065
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.14, 12), mat)
      top.scale.set(1.12, 1, 0.92)
      top.position.y = 0.068
      g.add(slab, top)
      break
    }
    case 'egg': {
      // 厚煎太陽蛋
      const whiteMat = toonMat(0xfffbeb, 0.52)
      const yolkMat = toonMat(0xf97316, 0.28)
      const white = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.58, 0.1, 10), whiteMat)
      white.scale.set(1.08, 1, 0.95)
      white.position.y = 0.05
      const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), yolkMat)
      yolk.scale.set(1, 0.58, 1)
      yolk.position.set(0.04, 0.12, 0.02)
      g.add(white, yolk)
      break
    }
    case 'cucumber': {
      // 三片清爽小黃瓜片
      const skin = toonMat(0x15803d, 0.48)
      const core = toonMat(0xbbf7d0, 0.55)
      for (const pos of [
        { x: -0.28, z: 0.16 },
        { x: 0.28, z: 0.14 },
        { x: 0, z: -0.24 },
      ]) {
        const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.1, 10), skin)
        outer.position.set(pos.x, 0.05, pos.z)
        const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.11, 10), core)
        inner.position.set(pos.x, 0.052, pos.z)
        g.add(outer, inner)
      }
      break
    }
    case 'bacon': {
      // 兩條焦香波浪培根
      const meat = toonMat(0x9a3412, 0.45)
      const fat = toonMat(0xfed7aa, 0.5)
      for (const zOff of [-0.2, 0.2]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.09, 0.28), meat)
        strip.position.set(0, 0.055, zOff)
        strip.rotation.y = zOff * 0.35
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.1, 0.08), fat)
        stripe.position.set(0, 0.058, zOff)
        stripe.rotation.y = zOff * 0.35
        g.add(strip, stripe)
      }
      break
    }
    case 'onion': {
      // 紫洋蔥雙環
      const purple = toonMat(0xa855f7, 0.42)
      const white = toonMat(0xf5f3ff, 0.5)
      for (const off of [
        { x: -0.18, z: 0.1, r: 0.34 },
        { x: 0.2, z: -0.12, r: 0.3 },
      ]) {
        const ring1 = new THREE.Mesh(new THREE.TorusGeometry(off.r, 0.06, 7, 14), purple)
        ring1.rotation.x = Math.PI / 2
        ring1.position.set(off.x, 0.06, off.z)
        const ring2 = new THREE.Mesh(new THREE.TorusGeometry(off.r * 0.68, 0.045, 7, 12), white)
        ring2.rotation.x = Math.PI / 2
        ring2.position.set(off.x, 0.06, off.z)
        g.add(ring1, ring2)
      }
      break
    }
  }

  enableShadow(g)
  return g
}

/** 食材堆疊高度 */
export function ingredientThickness(kind: Kind): number {
  if (kind === 'bread') return 0.21
  if (kind === 'egg' || kind === 'tomato' || kind === 'ham') return 0.14
  if (kind === 'lettuce') return 0.13
  return 0.11
}

/** 建立可滑動的音符視覺（食材 + 底部紅/藍軌道發光圈） */
export function createNoteVisual(kind: Kind, lane: 0 | 1): THREE.Group {
  const g = new THREE.Group()
  const color = lane === 0 ? 0xff4d6d : 0x3a86ff
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(lane === 1 ? 0.68 : 0.56, 0.07, 8, 20),
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.65,
      roughness: 0.3,
    }),
  )
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.04
  g.add(ring)

  const ing = createIngredientMesh(kind, lane === 1 ? 0.88 : 0.84)
  ing.position.y = 0.06
  g.add(ing)
  return g
}

/** 建立後方紅磚烤箱 */
function buildBrickOven(): { group: THREE.Group; flames: { mesh: THREE.Mesh; baseScale: number; phase: number }[] } {
  const g = new THREE.Group()
  const brickTex = createBrickTexture()
  const brickMat = brickTex
    ? new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.82 })
    : toonMat(0xc8553d, 0.82)
  const stoneMat = toonMat(0xd6ccc2, 0.85)
  const darkMat = toonMat(0x1f1410, 0.95)

  // 底座
  const base = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.2, 2.6), stoneMat)
  base.position.y = 1.1
  g.add(base)

  // 磚砌穹頂主體
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.6, 2.4), brickMat)
  body.position.y = 3.5
  g.add(body)

  const dome = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.2, 1.1, 12), brickMat)
  dome.position.y = 5.2
  g.add(dome)

  // 煙囪
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.6, 0.95), brickMat)
  chimney.position.set(0, 6.8, -0.2)
  g.add(chimney)

  const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.22, 1.25), stoneMat)
  chimneyCap.position.set(0, 8.15, -0.2)
  g.add(chimneyCap)

  // 拱形爐口
  const arch = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.5, 0.5), darkMat)
  arch.position.set(0, 3.05, 1.05)
  g.add(arch)

  const archTop = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.5, 12), darkMat)
  archTop.rotation.x = Math.PI / 2
  archTop.position.set(0, 3.8, 1.05)
  g.add(archTop)

  // 爐口暖色點光
  const fireLight = new THREE.PointLight(0xff7b29, 2.6, 12)
  fireLight.position.set(0, 3.2, 1.65)
  g.add(fireLight)

  // 閃爍橘紅火焰
  const flames: { mesh: THREE.Mesh; baseScale: number; phase: number }[] = []
  const flameColors = [0xff5500, 0xff9900, 0xffdd33]
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.65, 5),
      new THREE.MeshBasicMaterial({ color: flameColors[i % flameColors.length] }),
    )
    f.position.set((i - 2) * 0.32, 2.65, 1.18)
    g.add(f)
    flames.push({ mesh: f, baseScale: 0.8 + (i % 2) * 0.35, phase: i * 1.3 })
  }

  enableShadow(g)
  return { group: g, flames }
}

/** 建立木質麵包展示架 */
function buildBreadShelf(x: number, z: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  const wood = toonMat(0x8d5524, 0.78)
  const lightWood = toonMat(0xc68642, 0.72)

  // 左右立柱
  for (const sx of [-1.4, 1.4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.6, 0.9), wood)
    post.position.set(sx, 2.3, 0)
    g.add(post)
  }

  // 三層層板與各式可愛麵包
  const breadMat = toonMat(0xe09f3e, 0.7)
  const crustMat = toonMat(0xb5651d, 0.72)
  for (let row = 0; row < 3; row++) {
    const y = 1.2 + row * 1.25
    const plank = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.14, 0.95), lightWood)
    plank.position.y = y
    g.add(plank)

    for (let k = 0; k < 3; k++) {
      const bx = (k - 1) * 0.82
      if ((row + k) % 2 === 0) {
        // 圓歐包
        const loaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), breadMat)
        loaf.scale.set(1.1, 0.7, 0.9)
        loaf.position.set(bx, y + 0.25, 0.05)
        g.add(loaf)
      } else {
        // 吐司山峰
        const toast = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 0.44), crustMat)
        toast.position.set(bx, y + 0.28, 0.05)
        g.add(toast)
      }
    }
  }

  enableShadow(g)
  return g
}

/** 建立紅白條紋歐式烘焙坊遮陽棚 */
function buildAwning(width: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(0, y, z)
  const stripeW = 1.2
  const count = Math.max(8, Math.ceil(width / stripeW))
  const totalW = count * stripeW
  const redMat = toonMat(0xe63946, 0.55)
  const creamMat = toonMat(0xfff8eb, 0.55)

  for (let i = 0; i < count; i++) {
    const sx = -totalW / 2 + (i + 0.5) * stripeW
    const mat = i % 2 === 0 ? redMat : creamMat
    const panel = new THREE.Mesh(new THREE.BoxGeometry(stripeW, 0.14, 2.4), mat)
    panel.position.set(sx, 0, 0.9)
    panel.rotation.x = 0.32
    g.add(panel)

    // 前緣波浪裙邊
    const scallop = new THREE.Mesh(new THREE.CylinderGeometry(stripeW * 0.48, stripeW * 0.48, 0.14, 8), mat)
    scallop.rotation.x = Math.PI / 2
    scallop.position.set(sx, -0.45, 2.02)
    g.add(scallop)
  }
  enableShadow(g)
  return g
}

/** 建立整個 3D 陽光烘焙坊三明治派對舞台 */
export function buildBakeryScene(players: RosterPlayer[]): BakerySceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const spacing = n <= 2 ? 4.4 : n <= 4 ? 3.8 : n <= 6 ? 3.25 : 3.05
  const totalSpan = (n - 1) * spacing
  const stageWidth = Math.max(18, totalSpan + 11)

  // 1. 溫暖木質格紋烘焙坊廣場地板
  const floorTex = createCheckeredWoodTexture()
  const floorMat = floorTex
    ? new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72 })
    : toonMat(0xecd4a7, 0.75)
  const floor = new THREE.Mesh(new THREE.BoxGeometry(stageWidth + 14, 0.8, 22), floorMat)
  floor.position.set(0, -0.4, 2)
  floor.receiveShadow = true
  root.add(floor)

  // 舞台木質暖色邊框
  const floorTrim = new THREE.Mesh(new THREE.BoxGeometry(stageWidth + 14.4, 0.4, 0.5), toonMat(0x9c6644, 0.7))
  floorTrim.position.set(0, -0.1, 13)
  root.add(floorTrim)

  // 2. 溫暖奶油色歐式烘焙坊後牆 + 腰線木板
  const wallH = 10.5
  const wallZ = -6.2
  const wall = new THREE.Mesh(new THREE.BoxGeometry(stageWidth + 12, wallH, 0.7), toonMat(0xfff3d6, 0.82))
  wall.position.set(0, wallH / 2, wallZ)
  wall.receiveShadow = true
  root.add(wall)

  const wainscot = new THREE.Mesh(new THREE.BoxGeometry(stageWidth + 12.1, 2.4, 0.82), toonMat(0xb07d4f, 0.76))
  wainscot.position.set(0, 1.2, wallZ + 0.06)
  root.add(wainscot)

  // 紅白條紋歐式遮陽棚
  root.add(buildAwning(stageWidth + 4, 8.2, wallZ + 0.4))

  // 3. 後方可愛紅磚烤箱與兩側麵包架
  const oven = buildBrickOven()
  oven.group.position.set(0, 0, wallZ + 1.55)
  root.add(oven.group)

  const shelfOffset = Math.max(5.8, stageWidth * 0.34)
  root.add(buildBreadShelf(-shelfOffset, wallZ + 1.2))
  root.add(buildBreadShelf(shelfOffset, wallZ + 1.2))

  // 4. 兩側派對氣球柱（使用共用 createBalloonPost）
  const balloonX = Math.max(8.5, totalSpan / 2 + 3.6)
  root.add(three.createBalloonPost(-balloonX, -3.2, 0))
  root.add(three.createBalloonPost(balloonX, -3.2, 3))
  root.add(three.createBalloonPost(-balloonX - 2.2, 1.8, 1))
  root.add(three.createBalloonPost(balloonX + 2.2, 1.8, 4))

  // 5. 橫跨全場的派對彩旗
  const flags: { mesh: THREE.Mesh; phase: number }[] = []
  const flagCount = Math.max(12, Math.floor((stageWidth + 4) / 1.3))
  const flagSpan = stageWidth + 2
  const rope = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, flagSpan, 6),
    toonMat(0x78350f, 0.8),
  )
  rope.rotation.z = Math.PI / 2
  rope.position.set(0, 7.2, -3.6)
  root.add(rope)

  for (let i = 0; i < flagCount; i++) {
    const t = i / (flagCount - 1)
    const fx = (t - 0.5) * flagSpan
    const sag = Math.sin(t * Math.PI) * 0.55
    const flag = new THREE.Mesh(
      new THREE.ConeGeometry(0.36, 0.72, 3),
      toonMat(FLAG_COLORS[i % FLAG_COLORS.length], 0.45),
    )
    flag.rotation.z = Math.PI
    flag.position.set(fx, 6.82 - sag, -3.6)
    root.add(flag)
    flags.push({ mesh: flag, phase: i * 0.55 })
  }

  // 6. 1～8 座玩家專屬餐檯、木餐盤、動物大廚與對齊導引框
  const stations = new Map<string, StationRef>()
  const chars = new Map<string, three.PartyCharacter>()
  const counterW = Math.min(2.45, spacing * 0.78)
  const plateTopY = 1.38

  players.forEach((p, i) => {
    const x = (i - (n - 1) / 2) * spacing
    const playerColorHex = new THREE.Color(p.hex).getHex()
    const counterGroup = new THREE.Group()
    counterGroup.position.set(x, 0, 0.6)

    // 木質吧台主體
    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(counterW, 1.15, 1.65),
      toonMat(0xfff7ed, 0.65),
    )
    cabinet.position.y = 0.575
    counterGroup.add(cabinet)

    // 玩家專屬色前面板飾條
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(counterW * 0.88, 0.55, 0.08),
      toonMat(playerColorHex, 0.45),
    )
    apron.position.set(0, 0.58, 0.84)
    counterGroup.add(apron)

    // 溫暖厚木桌面
    const topPlank = new THREE.Mesh(
      new THREE.BoxGeometry(counterW + 0.16, 0.14, 1.82),
      toonMat(0xc68642, 0.62),
    )
    topPlank.position.y = 1.21
    counterGroup.add(topPlank)

    // 專屬色木餐盤底座
    const plateRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.84, 0.78, 0.1, 16),
      toonMat(playerColorHex, 0.38),
    )
    plateRim.position.y = 1.32
    counterGroup.add(plateRim)

    const plateInner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.7, 0.11, 16),
      toonMat(0xfef3c7, 0.55),
    )
    plateInner.position.y = 1.33
    counterGroup.add(plateInner)

    enableShadow(counterGroup)
    root.add(counterGroup)

    // 餐盤上的三明治堆疊群組（原點在餐盤頂面中心）
    const stackGroup = new THREE.Group()
    stackGroup.position.set(x, plateTopY, 0.6)
    root.add(stackGroup)

    // 已完成小三明治堆放區（餐盤右側偏後）
    const completedGroup = new THREE.Group()
    completedGroup.position.set(x + counterW * 0.36, 1.28, 0.05)
    root.add(completedGroup)

    // 餐盤正上方發光對齊導引框
    const targetRingMat = new THREE.MeshStandardMaterial({
      color: 0xffd23f,
      emissive: 0xffd23f,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    })
    const targetRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.055, 8, 24), targetRingMat)
    targetRing.rotation.x = Math.PI / 2
    targetRing.position.set(x, plateTopY + 1.45, 0.6)
    root.add(targetRing)

    // 垂直柔和光柱導引（連接導引框到餐盤中心）
    const guideBeamMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    })
    const guideBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.62, 1.4, 14, 1, true), guideBeamMat)
    guideBeam.position.set(x, plateTopY + 0.72, 0.6)
    root.add(guideBeam)

    // 動物大廚站在餐檯後方（面向 +Z 鏡頭）；關閉頭頂名字牌避免遮擋疊起來的三明治，改由 HUD 顯示在餐檯下方
    const ch = new three.PartyCharacter(p, i)
    ch.root.position.set(x, 0, -1.05)
    ch.setFacing(0)
    ch.setAnimation('idle', 1)
    ch.setLabelVisible(false)
    attachChefHat(ch)
    root.add(ch.root)
    chars.set(p.id, ch)

    const st: StationRef = {
      playerId: p.id,
      index: i,
      x,
      plateTopY,
      counterGroup,
      stackGroup,
      stackMeshes: [],
      completedGroup,
      completedCount: 0,
      targetRing,
      targetRingMat,
      guideBeam,
      guideBeamMat,
      squashVel: 0,
      squashAmt: 0,
      noteMeshes: new Map(),
      doneFlyers: [],
      starRings: [],
    }

    // 初始底層金黃吐司
    rebuildStack(st, [], false)
    stations.set(p.id, st)
  })

  // 7. 賽後 3D 頒獎台（置於遠處 Z = 80）
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  root.add(podium.group)

  const fallingPieces: FallingPiece[] = []

  function clearGroupChildren(grp: THREE.Group) {
    while (grp.children.length > 0) {
      const child = grp.children[0]
      grp.remove(child)
    }
  }

  function rebuildStack(st: StationRef, layers: Kind[], broken: boolean) {
    clearGroupChildren(st.stackGroup)
    st.stackMeshes = []
    if (broken) return

    // 底層金黃吐司永遠在盤上
    let y = 0
    const bottomBread = createIngredientMesh('bread', 0.92)
    bottomBread.position.y = y
    st.stackGroup.add(bottomBread)
    st.stackMeshes.push(bottomBread)
    y += ingredientThickness('bread') * 0.92

    layers.forEach((kind, idx) => {
      const m = createIngredientMesh(kind, 0.92)
      // 微小左右交錯增加手作層次感
      const jitter = ((idx % 2) * 2 - 1) * 0.03
      m.position.set(jitter, y, -jitter * 0.6)
      m.rotation.y = (idx * 0.45) % (Math.PI * 2)
      st.stackGroup.add(m)
      st.stackMeshes.push(m)
      y += ingredientThickness(kind) * 0.92
    })
  }

  function spawnFallingPiece(kind: Kind, x: number, y: number, z: number, random: () => number, burst = false) {
    const mesh = createIngredientMesh(kind, 0.85)
    mesh.position.set(x, y, z)
    root.add(mesh)
    const ang = random() * Math.PI * 2
    const speed = burst ? 2.2 + random() * 3.0 : 0.8 + random() * 1.4
    fallingPieces.push({
      mesh,
      vx: Math.cos(ang) * speed,
      vy: burst ? 2.8 + random() * 3.2 : 0.8 + random() * 1.2,
      vz: Math.sin(ang) * speed + (burst ? 1.2 : 0.8),
      rx: (random() - 0.5) * 9,
      ry: (random() - 0.5) * 9,
      rz: (random() - 0.5) * 9,
      age: 0,
      maxAge: 0.95,
    })
  }

  function spawnStarRing(st: StationRef, y: number, colorHex: number) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.72, 24), mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(st.x, y, 0.6)
    root.add(mesh)
    st.starRings.push({ mesh, mat, age: 0 })
  }

  function launchCompletedSandwich(st: StationRef, layers: Kind[]) {
    const flyerGroup = new THREE.Group()
    let y = 0
    const all: Kind[] = ['bread', ...layers, 'bread']
    all.forEach((k, idx) => {
      const m = createIngredientMesh(k, 0.85)
      m.position.y = y
      m.rotation.y = idx * 0.4
      flyerGroup.add(m)
      y += ingredientThickness(k) * 0.85
    })
    flyerGroup.position.set(st.x, st.plateTopY, 0.6)
    root.add(flyerGroup)

    const col = st.completedCount % 2
    const row = Math.floor(st.completedCount / 2)
    st.doneFlyers.push({
      group: flyerGroup,
      age: 0,
      startX: st.x,
      startY: st.plateTopY,
      targetX: st.completedGroup.position.x + (col - 0.5) * 0.25,
      targetY: st.completedGroup.position.y + row * 0.36,
      targetZ: st.completedGroup.position.z,
    })
    st.completedCount++
  }

  function updateEffects(dt: number, t: number) {
    // 彩旗微風搖曳
    for (const f of flags) {
      f.mesh.rotation.z = Math.PI + Math.sin(t * 3.8 + f.phase) * 0.14
    }
    // 烤箱火焰閃爍
    for (const fl of oven.flames) {
      const s = fl.baseScale * (0.82 + 0.28 * Math.sin(t * 11 + fl.phase))
      fl.mesh.scale.set(1, s, 1)
    }

    // 每個工作站的擠壓彈簧、發光星環與完成飛出動畫
    stations.forEach((st) => {
      // 彈性擠壓回復（阻尼彈簧）
      if (Math.abs(st.squashAmt) > 0.001 || Math.abs(st.squashVel) > 0.001) {
        const springK = 190
        const damp = 14
        const acc = -springK * st.squashAmt - damp * st.squashVel
        st.squashVel += acc * dt
        st.squashAmt += st.squashVel * dt
        const sy = Math.max(0.65, 1 - st.squashAmt)
        const sxz = 1 + st.squashAmt * 0.55
        st.stackGroup.scale.set(sxz, sy, sxz)
      } else {
        st.stackGroup.scale.set(1, 1, 1)
      }

      // 星光環擴散淡出
      for (let i = st.starRings.length - 1; i >= 0; i--) {
        const sr = st.starRings[i]
        sr.age += dt
        const k = sr.age / 0.48
        if (k >= 1) {
          root.remove(sr.mesh)
          sr.mesh.geometry.dispose()
          sr.mat.dispose()
          st.starRings.splice(i, 1)
        } else {
          const s = 1 + k * 2.1
          sr.mesh.scale.setScalar(s)
          sr.mat.opacity = 0.95 * (1 - k)
        }
      }

      // 完成三明治飛向完成區縮小擺放
      for (let i = st.doneFlyers.length - 1; i >= 0; i--) {
        const df = st.doneFlyers[i]
        df.age += dt
        const k = Math.min(1, df.age / 0.55)
        const ease = 1 - Math.pow(1 - k, 3)
        const arc = Math.sin(k * Math.PI) * 1.45
        df.group.position.set(
          THREE.MathUtils.lerp(df.startX, df.targetX, ease),
          THREE.MathUtils.lerp(df.startY, df.targetY, ease) + arc,
          THREE.MathUtils.lerp(0.6, df.targetZ, ease),
        )
        df.group.rotation.y = ease * Math.PI * 2
        const s = THREE.MathUtils.lerp(1, 0.36, ease)
        df.group.scale.setScalar(s)
        if (k >= 1) {
          // 停駐於已完成三明治塔
          st.doneFlyers.splice(i, 1)
        }
      }
    })

    // 掉落/散開食材物理
    for (let i = fallingPieces.length - 1; i >= 0; i--) {
      const fp = fallingPieces[i]
      fp.age += dt
      if (fp.age >= fp.maxAge) {
        root.remove(fp.mesh)
        fallingPieces.splice(i, 1)
        continue
      }
      fp.vy -= 14 * dt
      fp.mesh.position.x += fp.vx * dt
      fp.mesh.position.y += fp.vy * dt
      fp.mesh.position.z += fp.vz * dt
      if (fp.mesh.position.y < 0.08) {
        fp.mesh.position.y = 0.08
        fp.vy = Math.abs(fp.vy) * 0.32
        fp.vx *= 0.72
        fp.vz *= 0.72
      }
      fp.mesh.rotation.x += fp.rx * dt
      fp.mesh.rotation.y += fp.ry * dt
      fp.mesh.rotation.z += fp.rz * dt
      const rem = 1 - fp.age / fp.maxAge
      if (rem < 0.25) fp.mesh.scale.setScalar(Math.max(0.01, rem / 0.25))
    }
  }

  return {
    root,
    stations,
    chars,
    podium,
    spacing,
    totalSpan,
    flags,
    ovenFlames: oven.flames,
    fallingPieces,
    spawnFallingPiece,
    spawnStarRing,
    rebuildStack,
    launchCompletedSandwich,
    updateEffects,
  }
}
