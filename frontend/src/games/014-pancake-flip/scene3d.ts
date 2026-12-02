import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import type { FlipKind } from './logic'

const FLAG_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xfb923c, 0xc084fc]

function toonMat(color: number, roughness = 0.58, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface StationRefs {
  playerId: string
  root: THREE.Group
  panPivot: THREE.Group
  pancakeGroup: THREE.Group
  pancakeMesh: THREE.Group
  butterMesh: THREE.Mesh
  stackGroup: THREE.Group
  flames: { mesh: THREE.Mesh; baseScale: number; phase: number }[]
  feedbackSprite: THREE.Sprite
  feedbackCanvas: HTMLCanvasElement
  feedbackCtx: CanvasRenderingContext2D | null
  feedbackTex: THREE.CanvasTexture
  feedbackUntil: number
  feedbackStart: number
  chefHat: THREE.Group
  panWorldPos: THREE.Vector3
  stackCount: number
  swingKick: number
  landedAt: number
  dropDir: number
  /** 角色站立位置（相對於世界） */
  charBasePos: THREE.Vector3
}

export interface KitchenSceneRefs {
  root: THREE.Group
  stations: Map<string, StationRefs>
  chars: Map<string, three.PartyCharacter>
  flags: { mesh: THREE.Mesh; phase: number }[]
  lamps: { mat: THREE.MeshStandardMaterial; phase: number }[]
  camReadyPos: THREE.Vector3
  camReadyLook: THREE.Vector3
  camIntroPos: THREE.Vector3
  camIntroLook: THREE.Vector3
  updateAmbient(dt: number, t: number): void
  setFeedback(playerId: string, kind: FlipKind, now: number): void
  syncStack(playerId: string, count: number): void
}

/** 建立棋盤格木質／早午餐復古地板貼圖 */
function createCheckeredFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const g = c.getContext('2d')
  if (g) {
    const tiles = 8
    const s = c.width / tiles
    for (let y = 0; y < tiles; y++) {
      for (let x = 0; x < tiles; x++) {
        g.fillStyle = (x + y) % 2 === 0 ? '#fff6e5' : '#e6be8a'
        g.fillRect(x * s, y * s, s, s)
        // 柔和木紋細線
        g.fillStyle = 'rgba(138, 75, 20, 0.06)'
        g.fillRect(x * s, y * s + s * 0.25, s, 2)
        g.fillRect(x * s, y * s + s * 0.7, s, 2)
      }
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(8, 8)
  return tex
}

/** 建立紅白／橘白條紋美式早午餐遮陽棚貼圖 */
function createAwningTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const g = c.getContext('2d')
  if (g) {
    const stripes = 8
    const w = c.width / stripes
    for (let i = 0; i < stripes; i++) {
      g.fillStyle = i % 2 === 0 ? '#ea580c' : '#fff7ed'
      g.fillRect(i * w, 0, w, c.height)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.repeat.set(4, 1)
  return tex
}

/** 建立可愛 3D 白色蓬鬆廚師帽 */
function createChefHat(): THREE.Group {
  const hat = new THREE.Group()
  const whiteMat = toonMat(0xffffff, 0.45)
  const bandMat = toonMat(0xfef3c7, 0.5)

  // 帽箍
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.18, 10), bandMat)
  band.position.y = 0.09
  band.castShadow = true
  hat.add(band)

  // 蓬鬆雲朵帽頂
  const puffs: [number, number, number, number][] = [
    [0, 0.34, 0, 0.28],
    [-0.18, 0.28, 0.08, 0.21],
    [0.18, 0.28, 0.08, 0.21],
    [-0.14, 0.29, -0.14, 0.2],
    [0.14, 0.29, -0.14, 0.2],
  ]
  for (const [x, y, z, r] of puffs) {
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), whiteMat)
    puff.position.set(x, y, z)
    puff.castShadow = true
    hat.add(puff)
  }
  return hat
}

/** 建立金黃蓬鬆 3D 雙面鬆餅（正面較淺奶油金黃，背面香濃焦糖烤色＋焦斑＋融化奶油） */
function createPancake3D(): { group: THREE.Group; butter: THREE.Mesh } {
  const group = new THREE.Group()

  // 圓潤邊緣（側邊淺奶油餅身）
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.1, 16), toonMat(0xfde68a, 0.65))
  rim.castShadow = true
  group.add(rim)

  // 正面（+Y）：生面金黃色
  const topFace = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.025, 16), toonMat(0xf6c26b, 0.55))
  topFace.position.y = 0.052
  topFace.castShadow = true
  group.add(topFace)

  // 背面（-Y）：煎好的香濃焦糖色
  const botFace = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.42, 0.025, 16), toonMat(0xc9822e, 0.52))
  botFace.position.y = -0.052
  botFace.castShadow = true
  group.add(botFace)

  // 焦糖烤色斑點（附在背面）
  const spotMat = toonMat(0x9a4d12, 0.6)
  for (let k = 0; k < 4; k++) {
    const a = k * 1.65 + 0.4
    const spot = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.012, 7), spotMat)
    spot.position.set(Math.cos(a) * 0.2, -0.065, Math.sin(a) * 0.2)
    group.add(spot)
  }

  // 一小塊融化奶油（附在正面中心）
  const butter = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.075, 0.18), toonMat(0xfef08a, 0.3))
  butter.position.set(0.02, 0.095, -0.02)
  butter.rotation.y = 0.4
  butter.castShadow = true
  group.add(butter)

  return { group, butter }
}

/** 建立堆疊在瓷盤上的單片完成鬆餅 */
function createStackedPancakeMesh(index: number): THREE.Group {
  const g = new THREE.Group()
  const topColor = index % 2 === 0 ? 0xd98a2b : 0xeab354
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.33, 0.075, 12), toonMat(0xfde68a, 0.65))
  const crust = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.3, 0.02, 12), toonMat(topColor, 0.5))
  crust.position.y = 0.042
  body.castShadow = true
  g.add(body, crust)
  return g
}

/** 建立浮空結果回饋 Sprite（完美！/ 翻面！/ 太小力 / 飛走了！） */
function createFeedbackSprite() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 96
  const ctx = canvas.getContext('2d')
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, opacity: 0 })
  const sprite = new THREE.Sprite(mat)
  sprite.scale.set(2.3, 0.86, 1)
  sprite.visible = false
  return { sprite, canvas, ctx, tex }
}

/** 建立單座 3D 料理台＋鑄鐵平底鍋＋瓦斯爐火＋瓷盤鬆餅堆疊 */
function buildStation(
  player: RosterPlayer,
  index: number,
  x: number,
  y: number,
  z: number,
): { station: StationRefs; char: three.PartyCharacter } {
  const root = new THREE.Group()
  root.position.set(x, y, z)

  const playerColor = new THREE.Color(player.hex).getHex()

  // 1. 料理台木櫃底座（玩家專屬代表色門板）
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.15, 1.45), toonMat(playerColor, 0.55))
  cabinet.position.set(0, 0.575, 0)
  cabinet.castShadow = true
  cabinet.receiveShadow = true
  root.add(cabinet)

  // 前面板裝飾框線（奶油白）
  const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 0.06), toonMat(0xfffbeb, 0.55))
  frontPanel.position.set(0, 0.56, 0.73)
  root.add(frontPanel)

  // 兩個小金屬抽屜把手
  const knobMat = toonMat(0xfacc15, 0.3, 0.45)
  for (const sx of [-0.55, 0.55]) {
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 7, 6), knobMat)
    knob.position.set(sx, 0.68, 0.79)
    root.add(knob)
  }

  // 奶油大理石檯面
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.14, 1.62), toonMat(0xfff7ed, 0.35))
  counterTop.position.set(0, 1.22, 0)
  counterTop.castShadow = true
  counterTop.receiveShadow = true
  root.add(counterTop)

  // 2. 嵌入式瓦斯爐台（偏左中央，與廚師手部對齊）
  const burnerX = -0.18
  const burnerZ = 0.08
  const burnerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.62, 0.09, 14), toonMat(0x1f2937, 0.45, 0.35))
  burnerBase.position.set(burnerX, 1.33, burnerZ)
  burnerBase.receiveShadow = true
  root.add(burnerBase)

  // 爐架鐵圈
  const grate = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.035, 6, 16), toonMat(0x374151, 0.4, 0.4))
  grate.rotation.x = Math.PI / 2
  grate.position.set(burnerX, 1.4, burnerZ)
  root.add(grate)

  // 跳動 3D 瓦斯火焰
  const flames: { mesh: THREE.Mesh; baseScale: number; phase: number }[] = []
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2
    const flameMat = new THREE.MeshStandardMaterial({
      color: k % 2 === 0 ? 0xf97316 : 0xfacc15,
      emissive: k % 2 === 0 ? 0xea580c : 0xf59e0b,
      emissiveIntensity: 0.9,
      roughness: 0.3,
      flatShading: true,
    })
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.24, 5), flameMat)
    flame.position.set(burnerX + Math.cos(a) * 0.24, 1.45, burnerZ + Math.sin(a) * 0.24)
    root.add(flame)
    flames.push({ mesh: flame, baseScale: 0.85 + (k % 2) * 0.25, phase: k * 1.1 + index * 0.7 })
  }

  // 3. 黑色鑄鐵平底鍋（掛在 panPivot 上，支點靠近鍋柄連接處以便向上甩鍋）
  const panPivot = new THREE.Group()
  panPivot.position.set(burnerX - 0.56, 1.48, burnerZ)
  root.add(panPivot)

  const ironMat = toonMat(0x1e2028, 0.38, 0.55)
  const panBody = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.5, 0.14, 18), ironMat)
  panBody.position.set(0.56, 0.04, 0)
  panBody.castShadow = true
  panBody.receiveShadow = true
  panPivot.add(panBody)

  // 鍋內深色底面
  const panInner = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.48, 0.04, 16), toonMat(0x111318, 0.5, 0.35))
  panInner.position.set(0.56, 0.1, 0)
  panPivot.add(panInner)

  // 木質鍋柄（朝 -X 延伸至廚師手中）
  const handleNeck = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.12), ironMat)
  handleNeck.position.set(-0.08, 0.08, 0)
  handleNeck.rotation.z = -0.15
  panPivot.add(handleNeck)

  const handleWood = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.62, 8), toonMat(0x92400e, 0.65))
  handleWood.rotation.z = Math.PI / 2 - 0.15
  handleWood.position.set(-0.46, 0.14, 0)
  handleWood.castShadow = true
  panPivot.add(handleWood)

  // 4. 鍋中的 3D 立體鬆餅（獨立群組方便做 3D 拋物線與空翻）
  const pancakeGroup = new THREE.Group()
  pancakeGroup.position.set(burnerX, 1.63, burnerZ)
  root.add(pancakeGroup)

  const { group: pancakeMesh, butter: butterMesh } = createPancake3D()
  pancakeGroup.add(pancakeMesh)

  // 5. 右側白瓷盤與鬆餅堆疊塔
  const plateX = 0.88
  const plateZ = 0.14
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.34, 0.08, 16), toonMat(0xffffff, 0.25))
  plate.position.set(plateX, 1.33, plateZ)
  plate.castShadow = true
  plate.receiveShadow = true
  root.add(plate)

  const stackGroup = new THREE.Group()
  stackGroup.position.set(plateX, 1.38, plateZ)
  root.add(stackGroup)

  // 6. 玩家專屬 3D 動物角色（站在料理台左後方手持鍋柄）
  const char = new three.PartyCharacter(player, index)
  const charLocalX = -1.12
  const charLocalZ = -0.45
  char.root.position.set(x + charLocalX, y, z + charLocalZ)
  char.setFacing(0.32) // 微向右前方看平底鍋與鏡頭
  char.setAnimation('idle', 1)

  // 戴上可愛 3D 白色廚師帽
  const chefHat = createChefHat()
  chefHat.position.set(0, 2.06, 0)
  char.root.add(chefHat)

  // 7. 浮空結果回饋 Sprite（位於平底鍋正上方）
  const fb = createFeedbackSprite()
  fb.sprite.position.set(burnerX, 3.0, burnerZ)
  root.add(fb.sprite)

  const station: StationRefs = {
    playerId: player.id,
    root,
    panPivot,
    pancakeGroup,
    pancakeMesh,
    butterMesh,
    stackGroup,
    flames,
    feedbackSprite: fb.sprite,
    feedbackCanvas: fb.canvas,
    feedbackCtx: fb.ctx,
    feedbackTex: fb.tex,
    feedbackUntil: 0,
    feedbackStart: 0,
    chefHat,
    panWorldPos: new THREE.Vector3(x + burnerX, y + 1.65, z + burnerZ),
    stackCount: 0,
    swingKick: 0,
    landedAt: -1,
    dropDir: index % 2 === 0 ? 1 : -1,
    charBasePos: new THREE.Vector3(x + charLocalX, y, z + charLocalZ),
  }

  return { station, char }
}

/** 建立完整 3D 溫馨美式早午餐廚房舞台 */
export function buildKitchenScene(players: RosterPlayer[]): KitchenSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const twoRows = n > 4

  // ── 1. 棋盤格早午餐地板 ──
  const floorTex = createCheckeredFloorTexture()
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 36),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72, metalness: 0.04 }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.set(0, 0, 1)
  floor.receiveShadow = true
  root.add(floor)

  // 暖木色廚房外框地墊
  const rug = new THREE.Mesh(new THREE.BoxGeometry(20, 0.06, 11.5), toonMat(0xfde68a, 0.8))
  rug.position.set(0, 0.02, 0.2)
  rug.receiveShadow = true
  root.add(rug)

  // ── 2. 後方溫馨料理牆與美式早午餐遮陽棚 ──
  const wallZ = twoRows ? -5.8 : -4.4
  const wall = new THREE.Mesh(new THREE.BoxGeometry(34, 12, 0.8), toonMat(0xfffbeb, 0.75))
  wall.position.set(0, 6, wallZ)
  wall.receiveShadow = true
  root.add(wall)

  // 木質腰板
  const wainscot = new THREE.Mesh(new THREE.BoxGeometry(34, 2.8, 0.92), toonMat(0xd97706, 0.72))
  wainscot.position.set(0, 1.4, wallZ + 0.08)
  wainscot.receiveShadow = true
  root.add(wainscot)

  const rail = new THREE.Mesh(new THREE.BoxGeometry(34, 0.22, 1.05), toonMat(0x92400e, 0.6))
  rail.position.set(0, 2.85, wallZ + 0.12)
  root.add(rail)

  // 美式早午餐橘白條紋遮陽棚
  const awningTex = createAwningTexture()
  const awning = new THREE.Mesh(
    new THREE.BoxGeometry(24, 0.25, 2.2),
    new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.5 }),
  )
  awning.position.set(0, 7.6, wallZ + 1.2)
  awning.rotation.x = 0.28
  awning.castShadow = true
  root.add(awning)

  // 後牆中央早午餐圓形木招牌（簡潔鬆餅裝飾）
  const signBoard = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.22, 18), toonMat(0x92400e, 0.55))
  signBoard.rotation.x = Math.PI / 2
  signBoard.position.set(0, 5.2, wallZ + 0.5)
  root.add(signBoard)
  const signInner = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.28, 0.26, 18), toonMat(0xfef3c7, 0.5))
  signInner.rotation.x = Math.PI / 2
  signInner.position.set(0, 5.2, wallZ + 0.52)
  root.add(signInner)
  // 招牌上的小立體鬆餅圖騰
  const emblem = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.65, 0.28, 14), toonMat(0xea580c, 0.45))
  emblem.rotation.x = Math.PI / 2
  emblem.position.set(0, 5.2, wallZ + 0.64)
  root.add(emblem)

  // 後牆木層架與早午餐楓糖罐裝飾
  for (const sx of [-5.8, 5.8]) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.18, 0.75), toonMat(0xb45309, 0.6))
    shelf.position.set(sx, 4.4, wallZ + 0.68)
    shelf.castShadow = true
    root.add(shelf)
    // 楓糖漿罐與奶油罐
    const jar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.62, 10), toonMat(0xd97706, 0.35))
    jar1.position.set(sx - 1.1, 4.8, wallZ + 0.72)
    const jar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.52, 10), toonMat(0xef4444, 0.4))
    jar2.position.set(sx, 4.75, wallZ + 0.72)
    const jar3 = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.58, 10), toonMat(0xfacc15, 0.4))
    jar3.position.set(sx + 1.1, 4.78, wallZ + 0.72)
    root.add(jar1, jar2, jar3)
  }

  // ── 3. 暖光吊燈 ──
  const lamps: { mat: THREE.MeshStandardMaterial; phase: number }[] = []
  for (let i = -2; i <= 2; i++) {
    const lx = i * 3.8
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 6), toonMat(0x374151, 0.5))
    cord.position.set(lx, 9.2, wallZ + 2.6)
    root.add(cord)
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.45, 10), toonMat(0xea580c, 0.4))
    shade.position.set(lx, 8.1, wallZ + 2.6)
    root.add(shade)
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfde047,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    })
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), bulbMat)
    bulb.position.set(lx, 7.86, wallZ + 2.6)
    root.add(bulb)
    lamps.push({ mat: bulbMat, phase: i * 0.9 })
  }

  // ── 4. 派對彩旗串（橫跨廚房上方） ──
  const flags: { mesh: THREE.Mesh; phase: number }[] = []
  const flagCount = 15
  const flagSpan = 19
  for (let i = 0; i < flagCount; i++) {
    const t = i / (flagCount - 1)
    const fx = (t - 0.5) * flagSpan
    const sag = Math.sin(t * Math.PI) * 0.95
    const tri = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.62, 3),
      toonMat(FLAG_COLORS[i % FLAG_COLORS.length], 0.45),
    )
    tri.rotation.x = Math.PI
    tri.position.set(fx, 7.0 - sag, wallZ + 2.4)
    root.add(tri)
    flags.push({ mesh: tri, phase: i * 0.55 })
  }

  // ── 5. 兩側派對氣球柱 ──
  const postX = twoRows ? 9.6 : Math.max(5.8, n * 1.9 + 2.0)
  root.add(three.createBalloonPost(-postX, wallZ + 1.8, 0))
  root.add(three.createBalloonPost(postX, wallZ + 1.8, 3))

  // ── 6. 雙排階梯（5～8 人時，後排架高 1.25 不遮擋） ──
  const frontCount = twoRows ? Math.ceil(n / 2) : n
  const backCount = twoRows ? n - frontCount : 0

  if (twoRows) {
    const riserW = Math.max(10, backCount * 3.6 + 2.6)
    const riser = new THREE.Mesh(new THREE.BoxGeometry(riserW, 1.25, 3.3), toonMat(0xb45309, 0.72))
    riser.position.set(0, 0.625, -2.55)
    riser.receiveShadow = true
    riser.castShadow = true
    root.add(riser)

    const riserTrim = new THREE.Mesh(new THREE.BoxGeometry(riserW + 0.16, 0.12, 3.45), toonMat(0xfde68a, 0.5))
    riserTrim.position.set(0, 1.26, -2.55)
    root.add(riserTrim)
  }

  // ── 7. 依人數配置 1～8 座 3D 料理台與動物廚師 ──
  const stations = new Map<string, StationRefs>()
  const chars = new Map<string, three.PartyCharacter>()
  const colSpacing = twoRows ? 3.55 : n <= 2 ? 3.8 : 3.45

  players.forEach((p, i) => {
    let x = 0
    let y = 0
    let z = 0.6
    if (!twoRows) {
      x = (i - (n - 1) / 2) * colSpacing + 0.3
      y = 0
      z = 0.7
    } else if (i < frontCount) {
      x = (i - (frontCount - 1) / 2) * colSpacing + 0.3
      y = 0
      z = 2.05
    } else {
      const bi = i - frontCount
      x = (bi - (backCount - 1) / 2) * colSpacing + 0.3
      y = 1.25
      z = -2.35
    }

    const { station, char } = buildStation(p, i, x, y, z)
    root.add(station.root)
    root.add(char.root)
    stations.set(p.id, station)
    chars.set(p.id, char)
  })

  // ── 8. 動態計算最佳鏡頭構圖（1～8 人滿版、無空白） ──
  const maxCols = twoRows ? Math.max(frontCount, backCount) : n
  const spanW = (maxCols - 1) * colSpacing + 4.4
  const distZ = twoRows ? Math.max(13.8, spanW * 0.86) : Math.max(8.8, spanW * 0.84)
  const camY = twoRows ? 7.6 + spanW * 0.08 : 5.1 + spanW * 0.08
  const lookY = twoRows ? 2.55 : 2.05
  const lookZ = twoRows ? -0.15 : 0.45

  const camReadyPos = new THREE.Vector3(0, camY, distZ)
  const camReadyLook = new THREE.Vector3(0, lookY, lookZ)
  const camIntroPos = new THREE.Vector3(-4.5, camY + 3.2, distZ + 4.2)
  const camIntroLook = new THREE.Vector3(0, lookY + 0.4, lookZ - 0.5)

  return {
    root,
    stations,
    chars,
    flags,
    lamps,
    camReadyPos,
    camReadyLook,
    camIntroPos,
    camIntroLook,
    updateAmbient(_dt, t) {
      for (const f of flags) {
        f.mesh.rotation.z = Math.sin(t * 3.8 + f.phase) * 0.16
      }
      for (const l of lamps) {
        l.mat.emissiveIntensity = 0.78 + Math.sin(t * 2.5 + l.phase) * 0.16
      }
      stations.forEach((st) => {
        for (const fl of st.flames) {
          const s = fl.baseScale * (0.85 + Math.sin(t * 17 + fl.phase) * 0.25)
          fl.mesh.scale.set(1, s, 1)
        }
      })
    },
    setFeedback(playerId: string, kind: FlipKind, now: number) {
      const st = stations.get(playerId)
      if (!st) return
      const g = st.feedbackCtx
      if (g) {
        const w = st.feedbackCanvas.width
        const h = st.feedbackCanvas.height
        g.clearRect(0, 0, w, h)
        const cfg: Record<FlipKind, { text: string; bg: string; border: string; fg: string }> = {
          perfect: { text: '🌟 完美 +1.5', bg: 'rgba(180,83,9,0.92)', border: '#fde047', fg: '#fef08a' },
          flip: { text: '👍 翻面 +1', bg: 'rgba(22,101,52,0.9)', border: '#86efac', fg: '#ffffff' },
          weak: { text: '😅 太小力', bg: 'rgba(51,65,85,0.88)', border: '#cbd5e1', fg: '#f1f5f9' },
          drop: { text: '💥 飛走了！', bg: 'rgba(153,27,27,0.92)', border: '#fca5a5', fg: '#ffffff' },
        }
        const c = cfg[kind]
        g.fillStyle = c.bg
        g.strokeStyle = c.border
        g.lineWidth = 6
        g.beginPath()
        g.roundRect(10, 14, w - 20, h - 28, 32)
        g.fill()
        g.stroke()
        g.fillStyle = c.fg
        g.font = '900 34px "PingFang TC", "Noto Sans TC", system-ui, sans-serif'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText(c.text, w / 2, h / 2 + 2)
      }
      st.feedbackTex.needsUpdate = true
      st.feedbackStart = now
      st.feedbackUntil = now + 1.05
      st.feedbackSprite.visible = true
      ;(st.feedbackSprite.material as THREE.SpriteMaterial).opacity = 1
    },
    syncStack(playerId: string, count: number) {
      const st = stations.get(playerId)
      if (!st) return
      const target = Math.min(24, Math.max(0, count))
      while (st.stackCount < target) {
        const idx = st.stackCount
        const cake = createStackedPancakeMesh(idx)
        cake.position.set(
          Math.sin(idx * 2.1) * 0.025,
          idx * 0.075 + 0.04,
          Math.cos(idx * 1.7) * 0.025,
        )
        cake.rotation.y = idx * 0.8
        st.stackGroup.add(cake)
        st.stackCount += 1
      }
    },
  }
}
