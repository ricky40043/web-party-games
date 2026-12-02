import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { BASKETS, CATEGORY_ICON, CATEGORY_LABEL, type Category } from './logic'

export const BASKET_HEX = [0xff595e, 0xffa726, 0x38bdf8] as const
export const BASKET_CSS = ['#ff595e', '#ffa726', '#38bdf8'] as const
export const BASKET_LOCAL_X = [-1.42, 0, 1.42] as const
export const SPOUT_TOP_Y = 6.1
export const FUNNEL_ENTRY_Y = 4.6
export const CHUTE_PIVOT_Y = 3.25
export const BASKET_Y = 0.72

function toonMat(color: number, roughness = 0.55, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

function addShadows(obj: THREE.Object3D) {
  obj.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true
      c.receiveShadow = true
    }
  })
}

/** 建立分類籃前方的清晰圖示看板 */
function createBasketSign(cat: Category, bgCss: string): THREE.Mesh {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 160
  const g = canvas.getContext('2d')
  if (g) {
    g.clearRect(0, 0, 256, 160)
    g.fillStyle = 'rgba(15, 23, 42, 0.82)'
    g.strokeStyle = bgCss
    g.lineWidth = 10
    g.beginPath()
    g.roundRect(10, 10, 236, 140, 24)
    g.fill()
    g.stroke()

    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '68px system-ui, "Apple Color Emoji", sans-serif'
    g.fillText(CATEGORY_ICON[cat], 128, 66)

    g.fillStyle = '#ffffff'
    g.font = '900 38px "PingFang TC", "Noto Sans TC", system-ui, sans-serif'
    g.fillText(CATEGORY_LABEL[cat], 128, 124)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true })
  return new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.66), mat)
}

/** 建立立體 3D 分類物品（水果球 / 罐頭圓柱 / 紙類鑽石方塊） */
export function create3DItemMesh(cat: Category): THREE.Group {
  const g = new THREE.Group()
  if (cat === 'fruit') {
    // 鮮紅立體水果球 + 果蒂 + 翠綠葉片
    const body = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.42, 1),
      new THREE.MeshStandardMaterial({
        color: 0xff4d6d,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.2,
        roughness: 0.35,
        flatShading: true,
      }),
    )
    body.scale.set(1.06, 0.96, 1.06)
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.24, 5), toonMat(0x78350f, 0.8))
    stem.position.set(0, 0.44, 0)
    const leaf = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), toonMat(0x22c55e, 0.45))
    leaf.scale.set(1.3, 0.45, 0.8)
    leaf.position.set(0.18, 0.46, 0)
    leaf.rotation.z = -0.35
    g.add(body, stem, leaf)
  } else if (cat === 'can') {
    // 亮橘金金屬罐頭圓柱 + 上下銀蓋 + 紅白腰帶
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.68, 10),
      new THREE.MeshStandardMaterial({
        color: 0xffa726,
        emissive: 0x9a3412,
        emissiveIntensity: 0.18,
        roughness: 0.28,
        metalness: 0.35,
        flatShading: true,
      }),
    )
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.355, 0.22, 10), toonMat(0xfffbeb, 0.4))
    const topRim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 10), toonMat(0xe2e8f0, 0.25, 0.5))
    topRim.position.y = 0.34
    const botRim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 10), toonMat(0xe2e8f0, 0.25, 0.5))
    botRim.position.y = -0.34
    g.add(body, stripe, topRim, botRim)
  } else {
    // 亮天藍立體紙類鑽石方塊 + 白色十字封帶
    const box = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 0),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0369a1,
        emissiveIntensity: 0.22,
        roughness: 0.32,
        flatShading: true,
      }),
    )
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), toonMat(0x7dd3fc, 0.4))
    core.rotation.set(0.4, 0.6, 0.3)
    const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 6, 12), toonMat(0xffffff, 0.3))
    ribbon.rotation.x = Math.PI / 4
    g.add(box, core, ribbon)
  }
  addShadows(g)
  return g
}

export interface BasketRef {
  group: THREE.Group
  bodyMat: THREE.MeshStandardMaterial
  rimMat: THREE.MeshStandardMaterial
  baseY: number
  flashTimer: number
  flashKind: 'none' | 'good' | 'bad'
}

export interface StationRig {
  playerId: string
  root: THREE.Group
  shakeGroup: THREE.Group
  chutePivot: THREE.Group
  guideBeam: THREE.Mesh
  guideMat: THREE.MeshBasicMaterial
  gearRing: THREE.Mesh
  baskets: BasketRef[]
  char: three.PartyCharacter
  fallingContainer: THREE.Group
  currentVisualTilt: number
  shakeTimer: number
  charAnimTimer: number
  charAnimState: 'idle' | 'victory' | 'hit'
  /** 取得籃子開口的世界座標（用於粒子與飛行終點） */
  basketWorldPos(basketIdx: number, out?: THREE.Vector3): THREE.Vector3
  /** 取得導流板出口的世界座標（用於飛行起點） */
  chuteTipWorldPos(out?: THREE.Vector3): THREE.Vector3
}

export interface FactorySceneRefs {
  root: THREE.Group
  stations: Map<string, StationRig>
  gears: { mesh: THREE.Object3D; speed: number }[]
  flags: { mesh: THREE.Object3D; phase: number }[]
  /** 依據人數算出的最佳全景鏡頭位置與目標點 */
  camHomePos: THREE.Vector3
  camHomeLook: THREE.Vector3
  camIntroPos: THREE.Vector3
  camIntroLook: THREE.Vector3
}

/** 建立單座 3D 分揀機台 */
function buildStation(player: RosterPlayer, index: number, pos: THREE.Vector3): StationRig {
  const root = new THREE.Group()
  root.position.copy(pos)

  const shakeGroup = new THREE.Group()
  root.add(shakeGroup)

  const playerColor = new THREE.Color(player.hex).getHex()
  const accentMat = toonMat(playerColor, 0.42, 0.12)
  const metalMat = toonMat(0x475569, 0.45, 0.35)
  const lightMetalMat = toonMat(0xcbd5e1, 0.38, 0.25)

  // 1. 機台彩色底座平台
  const base = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.36, 2.7), toonMat(0x1e293b, 0.65))
  base.position.set(0, 0.18, 0)
  base.receiveShadow = true
  base.castShadow = true
  shakeGroup.add(base)

  const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(5.32, 0.14, 2.82), accentMat)
  baseTrim.position.set(0, 0.34, 0)
  shakeGroup.add(baseTrim)

  // 2. 後方支架柱與背板（低調不搶戲，突出漏斗與籃子）
  for (const sx of [-2.25, 2.25]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 6.2, 7), metalMat)
    pillar.position.set(sx, 3.3, -0.9)
    pillar.castShadow = true
    shakeGroup.add(pillar)
  }
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.28, 0.45), accentMat)
  topBar.position.set(0, 6.3, -0.9)
  topBar.castShadow = true
  shakeGroup.add(topBar)

  const backBoard = new THREE.Mesh(new THREE.BoxGeometry(4.4, 5.2, 0.14), toonMat(0x334155, 0.72))
  backBoard.position.set(0, 3.1, -1.05)
  backBoard.receiveShadow = true
  shakeGroup.add(backBoard)

  // 3. 上方輸送口（懸垂管道 + 旋轉齒輪環）
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.48, 1.1, 10), lightMetalMat)
  pipe.position.set(0, SPOUT_TOP_Y + 0.35, 0)
  pipe.castShadow = true
  shakeGroup.add(pipe)

  const pipeCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.22, 10), accentMat)
  pipeCollar.position.set(0, SPOUT_TOP_Y - 0.12, 0)
  shakeGroup.add(pipeCollar)

  const gearRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.1, 6, 12), toonMat(0xfacc15, 0.35, 0.3))
  gearRing.rotation.x = Math.PI / 2
  gearRing.position.set(0, SPOUT_TOP_Y + 0.15, 0)
  shakeGroup.add(gearRing)

  // 4. 立體 3D 漏斗（上寬下窄八角錐 + 彩色外環）
  const funnelMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    roughness: 0.25,
    metalness: 0.1,
    transparent: true,
    opacity: 0.82,
    flatShading: true,
  })
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 0.42, 1.35, 8, 1, true), funnelMat)
  funnel.material.side = THREE.DoubleSide
  funnel.position.set(0, 3.92, 0)
  shakeGroup.add(funnel)

  const funnelRim = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.09, 6, 16), accentMat)
  funnelRim.rotation.x = Math.PI / 2
  funnelRim.position.set(0, 4.58, 0)
  shakeGroup.add(funnelRim)

  const funnelNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.22, 8), metalMat)
  funnelNeck.position.set(0, CHUTE_PIVOT_Y, 0)
  shakeGroup.add(funnelNeck)

  // 5. 中央旋轉 3D 導流板 / 出口滑槽（隨傾斜旋轉）
  const chutePivot = new THREE.Group()
  chutePivot.position.set(0, CHUTE_PIVOT_Y, 0)
  shakeGroup.add(chutePivot)

  const pivotHub = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.42, 10), toonMat(0xfacc15, 0.35, 0.25))
  pivotHub.rotation.x = Math.PI / 2
  chutePivot.add(pivotHub)

  // 導流滑槽主體（向下延伸至 y = -1.45）
  const chuteTube = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.45, 0.62), accentMat)
  chuteTube.position.set(0, -0.72, 0)
  chuteTube.castShadow = true
  chutePivot.add(chuteTube)

  // 導流槽兩側亮白護條
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.42, 0.7), toonMat(0xffffff, 0.35))
    rail.position.set(side * 0.36, -0.72, 0)
    chutePivot.add(rail)
  }

  // 出口箭頭指示嘴
  const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.36, 4), toonMat(0xfef08a, 0.3))
  nozzle.rotation.x = Math.PI
  nozzle.rotation.y = Math.PI / 4
  nozzle.position.set(0, -1.52, 0)
  chutePivot.add(nozzle)

  // 瞄準光束（連接導流口與目標籃子）
  const guideMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.42,
  })
  const guideBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 1.15, 6), guideMat)
  guideBeam.position.set(0, -2.15, 0)
  chutePivot.add(guideBeam)

  // 6. 下方三個立體分類籃（左紅水果、中橘罐頭、右藍紙類）
  const baskets: BasketRef[] = BASKETS.map((cat, bIdx) => {
    const bg = new THREE.Group()
    bg.position.set(BASKET_LOCAL_X[bIdx], BASKET_Y, 0.12)

    const bodyMat = new THREE.MeshStandardMaterial({
      color: BASKET_HEX[bIdx],
      roughness: 0.45,
      metalness: 0.08,
      flatShading: true,
    })
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(BASKET_HEX[bIdx]),
      emissiveIntensity: 0.18,
      roughness: 0.35,
      flatShading: true,
    })

    // 籃身（上寬下窄）
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.48, 0.88, 4), bodyMat)
    bin.rotation.y = Math.PI / 4
    bin.castShadow = true
    bin.receiveShadow = true
    bg.add(bin)

    // 籃口發光邊框
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.14, 1.06), rimMat)
    rim.position.y = 0.45
    bg.add(rim)

    // 籃內深色底
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.06, 0.84), toonMat(0x0f172a, 0.8))
    inner.position.y = 0.47
    bg.add(inner)

    // 籃前清晰圖示牌
    const sign = createBasketSign(cat, BASKET_CSS[bIdx])
    sign.position.set(0, 0.02, 0.56)
    bg.add(sign)

    shakeGroup.add(bg)
    return {
      group: bg,
      bodyMat,
      rimMat,
      baseY: BASKET_Y,
      flashTimer: 0,
      flashKind: 'none',
    }
  })

  // 7. 站在一旁的 PartyCharacter 3D 動物操作員
  const char = new three.PartyCharacter(player, index)
  char.root.position.set(2.38, 0.36, 0.72)
  char.root.scale.setScalar(0.86)
  char.setFacing(-0.22) // 面向觀眾略帶微笑側看機台
  char.setAnimation('idle', 1)
  root.add(char.root)

  // 8. 正在掉落中的 3D 物品掛載容器
  const fallingContainer = new THREE.Group()
  shakeGroup.add(fallingContainer)

  return {
    playerId: player.id,
    root,
    shakeGroup,
    chutePivot,
    guideBeam,
    guideMat,
    gearRing,
    baskets,
    char,
    fallingContainer,
    currentVisualTilt: 0,
    shakeTimer: 0,
    charAnimTimer: 0,
    charAnimState: 'idle',
    basketWorldPos(basketIdx: number, out = new THREE.Vector3()) {
      const b = baskets[basketIdx] ?? baskets[1]
      b.group.getWorldPosition(out)
      out.y += 0.48
      return out
    },
    chuteTipWorldPos(out = new THREE.Vector3()) {
      out.set(0, -1.5, 0)
      chutePivot.localToWorld(out)
      return out
    },
  }
}

/** 建立完整的 3D 派對玩具分揀工廠場景（自動適配 1～8 人） */
export function buildFactoryScene(players: RosterPlayer[], _random: () => number): FactorySceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)

  // ── 依人數計算機台陣列座標（1～4 人單排；5～8 人雙排階梯）──
  const twoRows = n > 4
  const cols = twoRows ? Math.ceil(n / 2) : n
  const spacingX = 6.2
  const stations = new Map<string, StationRig>()

  const layoutPositions: THREE.Vector3[] = []
  players.forEach((_, i) => {
    if (!twoRows) {
      const x = (i - (n - 1) / 2) * spacingX
      layoutPositions.push(new THREE.Vector3(x, 0, 0))
    } else {
      const row = i < cols ? 0 : 1 // 0 = 後排（較高）, 1 = 前排（較低）
      const rowCount = row === 0 ? cols : n - cols
      const colIdx = row === 0 ? i : i - cols
      const x = (colIdx - (rowCount - 1) / 2) * spacingX
      const y = row === 0 ? 3.4 : 0
      const z = row === 0 ? -4.8 : 2.2
      layoutPositions.push(new THREE.Vector3(x, y, z))
    }
  })

  const totalSpanX = Math.max(6, (cols - 1) * spacingX + 6.4)

  // ── 工廠主地板與安全條紋 ──
  const floorW = Math.max(46, totalSpanX + 26)
  const floor = new THREE.Mesh(new THREE.BoxGeometry(floorW, 0.8, 36), toonMat(0x2563eb, 0.75))
  floor.position.set(0, -0.4, -2)
  floor.receiveShadow = true
  root.add(floor)

  // 工廠中央舞台亮色地毯區
  const carpet = new THREE.Mesh(
    new THREE.BoxGeometry(totalSpanX + 4.5, 0.08, twoRows ? 13.5 : 7.5),
    toonMat(0x1d4ed8, 0.65),
  )
  carpet.position.set(0, 0.02, twoRows ? -1.2 : 0.2)
  carpet.receiveShadow = true
  root.add(carpet)

  // 雙排模式時幫後排加上立體階梯底座
  if (twoRows) {
    const riser = new THREE.Mesh(new THREE.BoxGeometry(totalSpanX + 3.2, 3.4, 5.2), toonMat(0x1e3a8a, 0.68))
    riser.position.set(0, 1.7, -5.0)
    riser.receiveShadow = true
    riser.castShadow = true
    root.add(riser)

    const riserTrim = new THREE.Mesh(new THREE.BoxGeometry(totalSpanX + 3.4, 0.24, 5.35), toonMat(0xfacc15, 0.4))
    riserTrim.position.set(0, 3.32, -5.0)
    root.add(riserTrim)
  }

  // 工廠警示條紋前緣
  const stripeCount = Math.floor((totalSpanX + 4) / 1.4)
  for (let i = 0; i < stripeCount; i++) {
    const sx = -((stripeCount - 1) * 1.4) / 2 + i * 1.4
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.09, 0.45),
      toonMat(i % 2 === 0 ? 0xfacc15 : 0x0f172a, 0.5),
    )
    stripe.position.set(sx, 0.03, twoRows ? 5.2 : 3.6)
    root.add(stripe)
  }

  // ── 工廠後方彩色牆與裝飾齒輪、管線 ──
  const backZ = twoRows ? -9.5 : -5.6
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(floorW, 18, 0.8), toonMat(0x1e1b4b, 0.8))
  backWall.position.set(0, 8.2, backZ)
  backWall.receiveShadow = true
  root.add(backWall)

  // 上方主輸送橫樑（串接所有機台的輸送口）
  const beamRows = twoRows ? [{ y: 10.6, z: -4.8 }, { y: 7.2, z: 2.2 }] : [{ y: 7.2, z: 0 }]
  for (const br of beamRows) {
    const girder = new THREE.Mesh(new THREE.BoxGeometry(totalSpanX + 4, 0.52, 0.9), toonMat(0xf59e0b, 0.42, 0.2))
    girder.position.set(0, br.y, br.z)
    girder.castShadow = true
    root.add(girder)
  }

  // 旋轉大齒輪裝飾（背景兩側）
  const gears: { mesh: THREE.Object3D; speed: number }[] = []
  const gearSpecs = [
    { x: -totalSpanX * 0.42, y: 10.2, r: 2.1, color: 0xfacc15, speed: 0.7 },
    { x: -totalSpanX * 0.42 + 2.8, y: 8.2, r: 1.4, color: 0xff595e, speed: -1.1 },
    { x: totalSpanX * 0.42, y: 10.2, r: 2.1, color: 0x38bdf8, speed: -0.7 },
    { x: totalSpanX * 0.42 - 2.8, y: 8.2, r: 1.4, color: 0x4ade80, speed: 1.1 },
  ]
  for (const gs of gearSpecs) {
    const gg = new THREE.Group()
    gg.position.set(gs.x, gs.y, backZ + 0.65)
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(gs.r, gs.r, 0.35, 12), toonMat(gs.color, 0.42, 0.2))
    wheel.rotation.x = Math.PI / 2
    gg.add(wheel)
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(gs.r * 0.35, gs.r * 0.35, 0.5, 8), toonMat(0x0f172a, 0.5))
    hub.rotation.x = Math.PI / 2
    gg.add(hub)
    for (let t = 0; t < 8; t++) {
      const a = (t / 8) * Math.PI * 2
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.36), toonMat(gs.color, 0.42, 0.2))
      tooth.position.set(Math.cos(a) * (gs.r + 0.14), Math.sin(a) * (gs.r + 0.14), 0)
      tooth.rotation.z = a
      gg.add(tooth)
    }
    root.add(gg)
    gears.push({ mesh: gg, speed: gs.speed })
  }

  // 兩側派對氣球柱與彩旗
  root.add(three.createBalloonPost(-totalSpanX / 2 - 2.4, twoRows ? 2.5 : 0.8, 0))
  root.add(three.createBalloonPost(totalSpanX / 2 + 2.4, twoRows ? 2.5 : 0.8, 3))

  const flags: { mesh: THREE.Object3D; phase: number }[] = []
  const flagColors = [0xff595e, 0xfacc15, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]
  const flagCount = 12
  for (let i = 0; i < flagCount; i++) {
    const fx = -totalSpanX * 0.52 + (i / (flagCount - 1)) * (totalSpanX * 1.04)
    const flag = new THREE.Mesh(
      new THREE.ConeGeometry(0.36, 0.72, 3),
      toonMat(flagColors[i % flagColors.length], 0.45),
    )
    flag.rotation.x = Math.PI
    flag.position.set(fx, twoRows ? 11.8 : 8.5, backZ + 1.2)
    root.add(flag)
    flags.push({ mesh: flag, phase: i * 0.65 })
  }

  // ── 建立每位玩家的 3D 分揀機台 ──
  players.forEach((p, i) => {
    const rig = buildStation(p, i, layoutPositions[i])
    root.add(rig.root)
    stations.set(p.id, rig)
  })

  // ── 依人數動態計算最佳相機位置（確保 1～8 人滿版、絕無大片空白）──
  let camHomePos: THREE.Vector3
  let camHomeLook: THREE.Vector3
  if (!twoRows) {
    // 1～4 人單排
    const dist = Math.max(10.8, totalSpanX * 0.72 + 4.4)
    camHomePos = new THREE.Vector3(0, 4.6 + n * 0.35, dist)
    camHomeLook = new THREE.Vector3(0, 3.1, 0)
  } else {
    // 5～8 人雙排階梯
    const dist = Math.max(17.8, totalSpanX * 0.74 + 6.8)
    camHomePos = new THREE.Vector3(0, 8.6, dist)
    camHomeLook = new THREE.Vector3(0, 4.3, -1.2)
  }

  const camIntroPos = camHomePos.clone().add(new THREE.Vector3(-4.5, 4.2, 5.5))
  const camIntroLook = camHomeLook.clone().add(new THREE.Vector3(0, 0.6, 0))

  return {
    root,
    stations,
    gears,
    flags,
    camHomePos,
    camHomeLook,
    camIntroPos,
    camIntroLook,
  }
}
