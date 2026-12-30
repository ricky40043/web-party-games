import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import type { Topping } from './logic'

export const TOP_Y = 8.4
export const JUDGE_Y = 1.48
export const BUN_BASE_Y = 1.06
export const BUN_Z = 0.85
export const CHAR_Z = -0.35
export const CHAR_OFFSET_X = -0.42

export interface BunStation {
  playerId: string
  x: number
  root: THREE.Group
  bunGroup: THREE.Group
  stackGroup: THREE.Group
  ringMesh: THREE.Mesh
  ringMat: THREE.MeshStandardMaterial
  guideMat: THREE.MeshBasicMaterial
  baseColor: THREE.Color
  flashColor: THREE.Color
  flashTimer: number
  bounceTimer: number
  stackCount: number
  groundItems: THREE.Object3D[]
}

export interface HotdogSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  stations: Map<string, BunStation>
  span: number
  spacing: number
  clouds: { mesh: THREE.Group; speed: number }[]
  flags: { mesh: THREE.Mesh; phase: number }[]
  roofHotdog: THREE.Group
  fallingLayer: THREE.Group
  dropLayer: THREE.Group
  groundLayer: THREE.Group
  updateAmbient(dt: number, t: number, beatPhase: number): void
}

function toonMat(color: number, roughness = 0.58, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 建立 3D 低多邊形配料模型（支援 half=true 呈現「還行掉一半」） */
export function createToppingMesh(kind: Topping, half = false): THREE.Group {
  const g = new THREE.Group()

  switch (kind) {
    case 'sausage': {
      const len = half ? 0.34 : 0.68
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, len, 5, 8), toonMat(0xc04628, 0.45))
      mesh.rotation.z = Math.PI / 2
      if (half) mesh.position.x = -0.14
      mesh.castShadow = true
      g.add(mesh)
      // 烤痕線條
      const markCount = half ? 2 : 3
      for (let i = 0; i < markCount; i++) {
        const mark = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.27, 0.27), toonMat(0x6b2210, 0.7))
        mark.position.x = half ? -0.24 + i * 0.18 : -0.22 + i * 0.22
        g.add(mark)
      }
      break
    }
    case 'ketchup':
    case 'mustard': {
      const color = kind === 'ketchup' ? 0xe6202a : 0xffd21f
      const mat = toonMat(color, 0.32, 0.08)
      const segs = half ? 4 : 8
      const startX = -0.34
      const width = half ? 0.34 : 0.68
      for (let i = 0; i < segs; i++) {
        const u = i / (segs - 1)
        const px = startX + u * width
        const pz = Math.sin(u * Math.PI * (half ? 1.5 : 3)) * 0.14
        const blob = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 5), mat)
        blob.position.set(px, 0, pz)
        blob.scale.set(1.3, 0.75, 1.0)
        blob.castShadow = true
        g.add(blob)
      }
      break
    }
    case 'cheese': {
      const w = half ? 0.36 : 0.72
      const slice = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.56), toonMat(0xfacc15, 0.4))
      slice.rotation.y = 0.22
      if (half) slice.position.x = -0.16
      slice.castShadow = true
      g.add(slice)
      break
    }
    case 'lettuce': {
      const mat = toonMat(0x22c55e, 0.65)
      const count = half ? 2 : 4
      for (let i = 0; i < count; i++) {
        const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), mat)
        leaf.scale.set(1.25, 0.38, 1.1)
        leaf.position.set(-0.24 + i * 0.17, (i % 2) * 0.03, ((i % 2) - 0.5) * 0.12)
        leaf.rotation.y = i * 0.9
        leaf.castShadow = true
        g.add(leaf)
      }
      break
    }
    case 'onion': {
      const outer = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.055, 6, 12, half ? Math.PI : Math.PI * 2),
        toonMat(0xc084fc, 0.45),
      )
      outer.rotation.x = Math.PI / 2
      outer.castShadow = true
      const inner = new THREE.Mesh(
        new THREE.TorusGeometry(0.14, 0.04, 6, 10, half ? Math.PI : Math.PI * 2),
        toonMat(0xf5f3ff, 0.45),
      )
      inner.rotation.x = Math.PI / 2
      inner.position.y = 0.02
      g.add(outer, inner)
      break
    }
    case 'pickle': {
      const count = half ? 1 : 2
      const skinMat = toonMat(0x15803d, 0.5)
      const fleshMat = toonMat(0x86efac, 0.5)
      for (let i = 0; i < count; i++) {
        const px = half ? -0.1 : i === 0 ? -0.17 : 0.17
        const pz = i === 0 ? -0.05 : 0.06
        const skin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 10), skinMat)
        skin.position.set(px, i * 0.03, pz)
        skin.castShadow = true
        const flesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.09, 10), fleshMat)
        flesh.position.set(px, i * 0.03, pz)
        g.add(skin, flesh)
      }
      break
    }
    case 'chili': {
      const bodyLen = half ? 0.24 : 0.46
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.11, bodyLen, 7), toonMat(0xdc2626, 0.35))
      body.rotation.z = -Math.PI / 2 + 0.18
      body.position.x = half ? -0.12 : 0.04
      body.castShadow = true
      g.add(body)
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.14, 6), toonMat(0x16a34a, 0.55))
      stem.rotation.z = Math.PI / 2 - 0.25
      stem.position.set(half ? -0.26 : -0.22, 0.05, 0)
      g.add(stem)
      break
    }
  }

  return g
}

/** 建立切分音提示光環 */
export function createSyncHalo(): THREE.Mesh {
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.05, 6, 16),
    new THREE.MeshStandardMaterial({
      color: 0xff5ca8,
      emissive: 0xff5ca8,
      emissiveIntensity: 0.75,
      roughness: 0.25,
    }),
  )
  halo.rotation.x = Math.PI / 2
  return halo
}

function buildFoodTruck(): { group: THREE.Group; roofHotdog: THREE.Group } {
  const g = new THREE.Group()
  g.position.set(0, 0, -6.8)

  // 餐車底盤與主體（奶油白 + 鮮紅下半部）
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(11.6, 1.85, 4.2), toonMat(0xe11d48, 0.45))
  lowerBody.position.set(0, 1.45, 0)
  lowerBody.castShadow = true
  lowerBody.receiveShadow = true
  g.add(lowerBody)

  const upperBody = new THREE.Mesh(new THREE.BoxGeometry(11.6, 2.35, 4.2), toonMat(0xfffbeb, 0.55))
  upperBody.position.set(0, 3.55, 0)
  upperBody.castShadow = true
  upperBody.receiveShadow = true
  g.add(upperBody)

  // 金黃腰線裝飾
  const trim = new THREE.Mesh(new THREE.BoxGeometry(11.75, 0.22, 4.32), toonMat(0xfacc15, 0.35))
  trim.position.set(0, 2.4, 0)
  g.add(trim)

  // 車頂
  const roof = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.38, 4.5), toonMat(0xe11d48, 0.45))
  roof.position.set(0, 4.88, 0)
  roof.castShadow = true
  g.add(roof)

  // 開放式點餐窗口（深色內部 + 暖黃櫃台燈光）
  const winBg = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.75, 0.3), toonMat(0x451a03, 0.8))
  winBg.position.set(-0.5, 3.45, 2.02)
  g.add(winBg)

  const winGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(6.9, 1.5),
    new THREE.MeshBasicMaterial({ color: 0xfef08a }),
  )
  winGlow.position.set(-0.5, 3.45, 2.18)
  g.add(winGlow)

  // 窗口外翻點餐台
  const counter = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.18, 0.72), toonMat(0xfde68a, 0.5))
  counter.position.set(-0.5, 2.55, 2.42)
  counter.castShadow = true
  g.add(counter)

  // 點餐台上的蕃茄醬與芥末醬罐
  const kBottle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.42, 8), toonMat(0xef4444, 0.35))
  kBottle.position.set(-3.2, 2.84, 2.45)
  const mBottle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.42, 8), toonMat(0xfacc15, 0.35))
  mBottle.position.set(-2.85, 2.84, 2.45)
  g.add(kBottle, mBottle)

  // 駕駛室前窗（右側）
  const cabWin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.4, 0.2), toonMat(0x7dd3fc, 0.2, 0.25))
  cabWin.position.set(4.3, 3.55, 2.08)
  g.add(cabWin)

  // 紅白條紋遮雨棚
  const stripeCount = 12
  const awningW = 8.4
  const sw = awningW / stripeCount
  for (let i = 0; i < stripeCount; i++) {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(sw + 0.02, 0.16, 1.7),
      toonMat(i % 2 === 0 ? 0xef4444 : 0xffffff, 0.48),
    )
    stripe.position.set(-0.5 - awningW / 2 + sw * (i + 0.5), 4.52, 2.82)
    stripe.rotation.x = 0.28
    stripe.castShadow = true
    g.add(stripe)
  }

  // 4 顆可愛輪胎
  const wheelMat = toonMat(0x1f2937, 0.8)
  const hubMat = toonMat(0xe5e7eb, 0.35, 0.3)
  for (const wx of [-3.6, 3.6]) {
    for (const wz of [-2.05, 2.05]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.42, 12), wheelMat)
      wheel.rotation.x = Math.PI / 2
      wheel.position.set(wx, 0.72, wz)
      wheel.castShadow = true
      g.add(wheel)
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.46, 8), hubMat)
      hub.rotation.x = Math.PI / 2
      hub.position.set(wx, 0.72, wz)
      g.add(hub)
    }
  }

  // 車頂巨型 3D 熱狗招牌
  const roofHotdog = new THREE.Group()
  roofHotdog.position.set(-0.4, 5.85, 0.2)

  // 招牌支柱
  for (const sx of [-1.4, 1.4]) {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.9, 6), toonMat(0xfacc15, 0.4))
    stand.position.set(sx, -0.45, 0)
    roofHotdog.add(stand)
  }
  // 巨型麵包上下半部
  const bunBack = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 2.7, 6, 10), toonMat(0xe8a85a, 0.55))
  bunBack.rotation.z = Math.PI / 2
  bunBack.position.set(0, 0.12, -0.18)
  bunBack.castShadow = true
  const bunFront = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 2.7, 6, 10), toonMat(0xf4bc73, 0.55))
  bunFront.rotation.z = Math.PI / 2
  bunFront.position.set(0, 0.06, 0.24)
  bunFront.castShadow = true
  // 巨型香腸
  const bigSausage = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 3.2, 6, 10), toonMat(0xc04628, 0.42))
  bigSausage.rotation.z = Math.PI / 2
  bigSausage.position.set(0, 0.36, 0.04)
  bigSausage.castShadow = true
  roofHotdog.add(bunBack, bunFront, bigSausage)

  // 巨型芥末醬波浪
  const mustMat = toonMat(0xfacc15, 0.3)
  for (let i = 0; i < 11; i++) {
    const u = i / 10
    const blob = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 5), mustMat)
    blob.position.set(-1.5 + u * 3.0, 0.76, 0.04 + Math.sin(u * Math.PI * 4) * 0.18)
    roofHotdog.add(blob)
  }

  g.add(roofHotdog)
  return { group: g, roofHotdog }
}

function buildCloud(scale = 1): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(0xffffff, 0.85)
  const parts = [
    { x: 0, y: 0, z: 0, r: 1.4 },
    { x: -1.2, y: -0.25, z: 0.2, r: 1.0 },
    { x: 1.25, y: -0.2, z: -0.1, r: 1.05 },
    { x: 0.4, y: 0.55, z: 0.15, r: 0.9 },
  ]
  for (const p of parts) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(p.r, 1), mat)
    m.position.set(p.x, p.y, p.z)
    g.add(m)
  }
  g.scale.setScalar(scale)
  return g
}

function buildBunStation(player: RosterPlayer, x: number): BunStation {
  const root = new THREE.Group()
  root.position.set(x, 0, BUN_Z)

  const baseColor = new THREE.Color(player.hex)

  // 地面彩色小地墊
  const matMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.86, 0.92, 0.06, 16),
    toonMat(baseColor.getHex(), 0.65),
  )
  matMesh.position.set(0, 0.03, -0.55)
  matMesh.receiveShadow = true
  root.add(matMesh)

  // 半透明垂直落點導引光柱（方便玩家精準對齊節拍配料）
  const guideMat = new THREE.MeshBasicMaterial({
    color: baseColor,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
  })
  const guideHeight = TOP_Y - JUDGE_Y
  const guide = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, guideHeight, 8, 1, true), guideMat)
  guide.position.set(0, JUDGE_Y + guideHeight / 2, 0)
  root.add(guide)

  // 發光節拍判定圈
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: baseColor,
    emissiveIntensity: 0.65,
    roughness: 0.25,
    metalness: 0.1,
  })
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.055, 8, 20), ringMat)
  ringMesh.rotation.x = Math.PI / 2
  ringMesh.position.set(0, JUDGE_Y, 0)
  root.add(ringMesh)

  // 3D 立體熱狗麵包托盤群組（會隨接住彈跳）
  const bunGroup = new THREE.Group()
  bunGroup.position.set(0, BUN_BASE_Y, 0)
  root.add(bunGroup)

  // 玩家專屬彩色托盤
  const tray = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.56, 0.1, 14),
    toonMat(baseColor.getHex(), 0.4, 0.1),
  )
  tray.position.y = -0.14
  tray.castShadow = true
  tray.receiveShadow = true
  bunGroup.add(tray)

  const paper = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.03, 0.64), toonMat(0xffffff, 0.7))
  paper.position.y = -0.08
  bunGroup.add(paper)

  // 金黃熱狗麵包（前後兩瓣 + 中間凹槽）
  const bunMat = toonMat(0xe8a85a, 0.52)
  const bunInnerMat = toonMat(0xfde68a, 0.65)
  const bunBase = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.16, 0.44), bunInnerMat)
  bunBase.position.y = 0.02
  bunBase.castShadow = true
  bunBase.receiveShadow = true

  const bunSide1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.66, 5, 8), bunMat)
  bunSide1.rotation.z = Math.PI / 2
  bunSide1.position.set(0, 0.1, -0.17)
  bunSide1.castShadow = true

  const bunSide2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.66, 5, 8), bunMat)
  bunSide2.rotation.z = Math.PI / 2
  bunSide2.position.set(0, 0.1, 0.17)
  bunSide2.castShadow = true

  bunGroup.add(bunBase, bunSide1, bunSide2)

  // 堆疊配料容器
  const stackGroup = new THREE.Group()
  stackGroup.position.set(0, 0.24, 0)
  bunGroup.add(stackGroup)

  return {
    playerId: player.id,
    x,
    root,
    bunGroup,
    stackGroup,
    ringMesh,
    ringMat,
    guideMat,
    baseColor,
    flashColor: baseColor.clone(),
    flashTimer: 0,
    bounceTimer: 0,
    stackCount: 0,
    groundItems: [],
  }
}

/** 建立 035 熱狗接接樂：陽光野餐美式餐車熱狗攤 3D 舞台 */
export function buildHotdogScene(players: RosterPlayer[], random: () => number): HotdogSceneRefs {
  const root = new THREE.Group()

  // 1. 陽光野餐草地與中央廣場
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), toonMat(0x65c466, 0.9))
  grass.rotation.x = -Math.PI / 2
  grass.position.y = -0.02
  grass.receiveShadow = true
  root.add(grass)

  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 15.2, 0.08, 32), toonMat(0x86efac, 0.85))
  plaza.position.set(0, -0.02, -0.8)
  plaza.receiveShadow = true
  root.add(plaza)

  // 野餐格紋地毯點綴（左右兩側）
  for (const side of [-1, 1]) {
    const blanket = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.04, 2.4), toonMat(0xfef2f2, 0.85))
    blanket.position.set(side * 10.5, 0.02, 2.2)
    blanket.rotation.y = side * 0.25
    blanket.receiveShadow = true
    root.add(blanket)
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.05, 0.8), toonMat(0xf87171, 0.85))
    stripe.position.set(side * 10.5, 0.025, 2.2)
    stripe.rotation.y = side * 0.25
    root.add(stripe)
  }

  // 2. 後方 3D 美式熱狗餐車
  const { group: truck, roofHotdog } = buildFoodTruck()
  root.add(truck)

  // 3. Low Poly 公園樹木與氣球柱
  const treeCoords: [number, number, number][] = [
    [-12.5, -9.5, 1.35],
    [-9.2, -12.5, 1.15],
    [12.5, -9.5, 1.3],
    [9.4, -12.2, 1.2],
    [-16.5, -3.5, 1.4],
    [16.5, -3.5, 1.35],
    [0, -15.5, 1.5],
    [-5.5, -15.2, 1.1],
    [5.8, -15.0, 1.2],
  ]
  for (const [tx, tz, sc] of treeCoords) {
    root.add(three.createTree(tx, tz, sc))
  }

  const n = Math.max(1, players.length)
  const spacing = n <= 4 ? 3.1 : n === 5 ? 2.8 : n === 6 ? 2.6 : n === 7 ? 2.45 : 2.35
  const span = (n - 1) * spacing

  const postX = Math.max(7.6, span / 2 + 2.8)
  root.add(three.createBalloonPost(-postX, -3.4, 0))
  root.add(three.createBalloonPost(postX, -3.4, 3))

  // 4. 派對彩旗（串連兩側氣球柱上方）
  const flags: { mesh: THREE.Mesh; phase: number }[] = []
  const flagColors = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xf97316, 0xc084fc]
  const flagCount = 15
  for (let i = 0; i < flagCount; i++) {
    const u = i / (flagCount - 1)
    const fx = THREE.MathUtils.lerp(-postX + 0.4, postX - 0.4, u)
    const sag = Math.sin(u * Math.PI) * 1.15
    const fy = 6.9 - sag
    const flag = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.56, 3),
      toonMat(flagColors[i % flagColors.length], 0.45),
    )
    flag.rotation.x = Math.PI
    flag.position.set(fx, fy, -3.4)
    root.add(flag)
    flags.push({ mesh: flag, phase: i * 0.55 })
  }

  // 5. 藍天蓬鬆白雲群
  const clouds: { mesh: THREE.Group; speed: number }[] = []
  for (let i = 0; i < 7; i++) {
    const cl = buildCloud(0.85 + random() * 0.75)
    cl.position.set(-28 + i * 9.5 + (random() - 0.5) * 4, 13.5 + random() * 4.5, -18 - random() * 14)
    root.add(cl)
    clouds.push({ mesh: cl, speed: 0.45 + random() * 0.55 })
  }

  // 6. 建立 1～8 名玩家專屬熱狗麵包托盤席位
  const stations = new Map<string, BunStation>()
  players.forEach((p, i) => {
    const x = (i - (n - 1) / 2) * spacing
    const st = buildBunStation(p, x)
    root.add(st.root)
    stations.set(p.id, st)
  })

  // 7. 動態配料圖層
  const fallingLayer = new THREE.Group()
  const dropLayer = new THREE.Group()
  const groundLayer = new THREE.Group()
  root.add(fallingLayer, dropLayer, groundLayer)

  // 8. 共用 3D 頒獎台（置於遠方 z=80）
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  root.add(podium.group)

  return {
    root,
    podium,
    stations,
    span,
    spacing,
    clouds,
    flags,
    roofHotdog,
    fallingLayer,
    dropLayer,
    groundLayer,
    updateAmbient(dt: number, t: number, beatPhase: number) {
      // 白雲緩慢飄移
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt
        if (cl.mesh.position.x > 34) cl.mesh.position.x = -34
      }
      // 彩旗隨微風搖擺
      for (const f of flags) {
        f.mesh.rotation.z = Math.sin(t * 3.8 + f.phase) * 0.18
      }
      // 餐車巨型熱狗隨節拍微跳
      const pulse = Math.pow(Math.max(0, 1 - beatPhase), 2)
      roofHotdog.scale.set(1 + pulse * 0.06, 1 + pulse * 0.08, 1 + pulse * 0.06)
      roofHotdog.rotation.z = Math.sin(t * 2.2) * 0.04
    },
  }
}
