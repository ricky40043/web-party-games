import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import {
  CX,
  CY,
  INNER_WALL_R,
  KART_R,
  LX,
  OUTER_WALL_R,
  RX,
  TRACK_HALF_W,
  TRACK_R,
  sampleTrack,
  type BoostPad,
} from './logic'

/** 畫布像素 → 世界單位（邏輯座標直接等比例換算，畫面位置 = 判定位置） */
export const S = 1 / 20

export function toWorldX(x: number) {
  return (x - CX) * S
}
export function toWorldZ(y: number) {
  return (y - CY) * S
}

function toonMat(color: number, roughness = 0.7, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 跑道形（Stadium）外框，r 為像素半徑；x/y 為世界座標（對 z=0 對稱，旋轉後不需翻轉） */
function stadiumPath(path: THREE.Path, r: number, reverse = false) {
  const lx = (LX - CX) * S
  const rx = (RX - CX) * S
  const rr = r * S
  if (!reverse) {
    path.moveTo(lx, -rr)
    path.lineTo(rx, -rr)
    path.absarc(rx, 0, rr, -Math.PI / 2, Math.PI / 2, false)
    path.lineTo(lx, rr)
    path.absarc(lx, 0, rr, Math.PI / 2, Math.PI * 1.5, false)
  } else {
    path.moveTo(lx, -rr)
    path.absarc(lx, 0, rr, Math.PI * 1.5, Math.PI / 2, true)
    path.lineTo(rx, rr)
    path.absarc(rx, 0, rr, Math.PI / 2, -Math.PI / 2, true)
    path.lineTo(lx, -rr)
  }
}

function ringMesh(rOuter: number, rInner: number, y: number, mat: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape()
  stadiumPath(shape, rOuter)
  if (rInner > 0) {
    const hole = new THREE.Path()
    stadiumPath(hole, rInner, true)
    shape.holes.push(hole)
  }
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape, 24), mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = y
  mesh.receiveShadow = true
  return mesh
}

/** 沿跑道某個偏移量鋪一圈交錯紅白方塊（路肩、護欄） */
function stripedLoop(
  offset: number,
  segments: number,
  height: number,
  width: number,
  y: number,
  colors: [number, number],
): THREE.Group {
  const group = new THREE.Group()
  const geo = new THREE.BoxGeometry(1, height, width)
  const meshes = colors.map((c) => {
    const m = new THREE.InstancedMesh(geo, toonMat(c, 0.5), Math.ceil(segments / 2))
    m.castShadow = height > 0.3
    m.receiveShadow = true
    group.add(m)
    return m
  })
  const counts = [0, 0]
  const dummy = new THREE.Object3D()
  for (let i = 0; i < segments; i++) {
    const a = sampleTrack(i / segments, offset)
    const b = sampleTrack((i + 1) / segments, offset)
    const ax = toWorldX(a.x)
    const az = toWorldZ(a.y)
    const bx = toWorldX(b.x)
    const bz = toWorldZ(b.y)
    const len = Math.hypot(bx - ax, bz - az)
    dummy.position.set((ax + bx) / 2, y, (az + bz) / 2)
    dummy.rotation.set(0, -Math.atan2(bz - az, bx - ax), 0)
    dummy.scale.set(len + 0.02, 1, 1)
    dummy.updateMatrix()
    const k = i % 2
    meshes[k].setMatrixAt(counts[k]++, dummy.matrix)
  }
  meshes.forEach((m, k) => {
    m.count = counts[k]
    m.instanceMatrix.needsUpdate = true
  })
  return group
}

function canvasPlane(w: number, h: number, pw: number, ph: number, paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = pw
  c.height = ph
  const g = c.getContext('2d')
  if (g) paint(g)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat), canvas: c, tex }
}

export interface TagSprite {
  sprite: THREE.Sprite
  canvas: HTMLCanvasElement
  tex: THREE.CanvasTexture
  text: string
}

export function makeTag(scale = 1.9): TagSprite {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 80
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }))
  sprite.scale.set(scale, (scale * 80) / 256, 1)
  sprite.renderOrder = 5
  return { sprite, canvas, tex, text: '' }
}

export function paintTag(tag: TagSprite, text: string, fg: string, bg: string) {
  if (tag.text === text) return
  tag.text = text
  const g = tag.canvas.getContext('2d')
  if (!g) return
  g.clearRect(0, 0, 256, 80)
  g.fillStyle = bg
  g.beginPath()
  g.roundRect(6, 6, 244, 68, 30)
  g.fill()
  g.fillStyle = fg
  g.font = '900 40px "PingFang TC", "Noto Sans TC", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 128, 42)
  tag.tex.needsUpdate = true
}

export interface KartRig {
  group: THREE.Group
  /** 左右側傾（隨傾斜轉向） */
  lean: THREE.Group
  frontWheels: THREE.Group[]
  wheels: THREE.Mesh[]
  boostGlow: THREE.Mesh
  tag: TagSprite
}

export interface PadRig {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
}

export interface KartSceneRefs {
  root: THREE.Group
  karts: Map<string, KartRig>
  pads: PadRig[]
  board: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture }
  podium: three.PodiumRig
  surfaces: {
    ground: THREE.Mesh
    outerGrassRing: THREE.Mesh
    innerGrass: THREE.Mesh
    asphaltTrack: THREE.Mesh
    standSteps: THREE.Mesh[]
  }
  classicTrees: THREE.Group
  classicCrowd: THREE.Group
  standZ: number
  updateAmbient(dt: number, t: number): void
}

export function buildKartScene(players: RosterPlayer[], pads: BoostPad[], random: () => number): KartSceneRefs {
  const root = new THREE.Group()

  // ── 1. 草地、草地減速區、柏油路 ──
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 260), toonMat(0x3f9e4a, 0.95))
  ground.rotation.x = -Math.PI / 2
  ground.position.set(0, -0.05, 30)
  ground.receiveShadow = true
  root.add(ground)

  const outerGrassRing = ringMesh(OUTER_WALL_R, INNER_WALL_R, 0.0, toonMat(0x5cc466, 0.92))
  const trackBorder = ringMesh(TRACK_R + TRACK_HALF_W + 8, TRACK_R - TRACK_HALF_W - 8, 0.02, toonMat(0xf8fafc, 0.6))
  const asphaltTrack = ringMesh(TRACK_R + TRACK_HALF_W, TRACK_R - TRACK_HALF_W, 0.04, toonMat(0x3a404c, 0.85))
  const innerGrass = ringMesh(INNER_WALL_R, 0, 0.01, toonMat(0x338a40, 0.92))
  root.add(outerGrassRing, trackBorder, asphaltTrack, innerGrass)

  // 路肩紅白條
  root.add(stripedLoop(TRACK_HALF_W + 4, 120, 0.08, 8 * S + 0.05, 0.07, [0xe63946, 0xffffff]))
  root.add(stripedLoop(-TRACK_HALF_W - 4, 72, 0.08, 8 * S + 0.05, 0.07, [0xe63946, 0xffffff]))
  // 內外紅白護欄
  root.add(stripedLoop(OUTER_WALL_R - TRACK_R + 6, 140, 0.7, 0.45, 0.35, [0xef476f, 0xffffff]))
  root.add(stripedLoop(INNER_WALL_R - TRACK_R - 6, 48, 0.7, 0.45, 0.35, [0xef476f, 0xffffff]))

  // 中央導引虛線
  const dashGeo = new THREE.BoxGeometry(1.5, 0.02, 0.2)
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 })
  const dashCount = 60
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashCount)
  const dummy = new THREE.Object3D()
  for (let i = 0; i < dashCount; i++) {
    const p = sampleTrack(i / dashCount, 0)
    dummy.position.set(toWorldX(p.x), 0.06, toWorldZ(p.y))
    dummy.rotation.set(0, -p.angle, 0)
    dummy.updateMatrix()
    dashes.setMatrixAt(i, dummy.matrix)
  }
  root.add(dashes)

  // 順時針大箭頭
  const arrowShape = new THREE.Shape()
  arrowShape.moveTo(1.4, 0)
  arrowShape.lineTo(-0.7, -1.1)
  arrowShape.lineTo(-0.2, 0)
  arrowShape.lineTo(-0.7, 1.1)
  arrowShape.lineTo(1.4, 0)
  const arrowGeo = new THREE.ShapeGeometry(arrowShape)
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, depthWrite: false })
  for (const s of [0.16, 0.42, 0.66, 0.91]) {
    const p = sampleTrack(s, 0)
    const a = new THREE.Mesh(arrowGeo, arrowMat)
    a.rotation.set(-Math.PI / 2, 0, -p.angle)
    a.position.set(toWorldX(p.x), 0.065, toWorldZ(p.y))
    root.add(a)
  }

  // 檢查點淡藍標線
  const cpMat = new THREE.MeshBasicMaterial({ color: 0x4cc9f0, transparent: true, opacity: 0.4, depthWrite: false })
  for (const s of [0.25, 0.5, 0.75]) {
    const p = sampleTrack(s, 0)
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.3, TRACK_HALF_W * 2 * S - 0.4), cpMat)
    line.rotation.set(-Math.PI / 2, 0, -p.angle)
    line.position.set(toWorldX(p.x), 0.066, toWorldZ(p.y))
    root.add(line)
  }

  // ── 2. 起終點棋盤線與拱門（上方直道 x = CX）──
  const checker = canvasPlane(1.4, TRACK_HALF_W * 2 * S, 32, 224, (g) => {
    for (let r = 0; r < 14; r++) {
      for (let c = 0; c < 2; c++) {
        g.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#1b1f27'
        g.fillRect(c * 16, r * 16, 16, 16)
      }
    }
  })
  checker.mesh.rotation.x = -Math.PI / 2
  checker.mesh.position.set(-0.7, 0.07, toWorldZ(CY - TRACK_R))
  root.add(checker.mesh)
  const archMat = toonMat(0x1e293b, 0.5)
  const startZ = toWorldZ(CY - TRACK_R)
  const halfTrack = TRACK_HALF_W * S + 0.8
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 0.5), archMat)
    post.position.set(-0.7, 2.5, startZ + side * halfTrack)
    post.castShadow = true
    root.add(post)
  }
  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, halfTrack * 2 + 0.5), toonMat(0xfacc15, 0.4))
  crossbar.position.set(-0.7, 4.9, startZ)
  crossbar.castShadow = true
  root.add(crossbar)
  const archTag = makeTag(5.2)
  paintTag(archTag, '🏁 起點／終點', '#1b1f27', '#facc15')
  archTag.sprite.position.set(-0.7, 6.1, startZ)
  root.add(archTag.sprite)

  // ── 3. 金色加速帶 ──
  const padRigs: PadRig[] = []
  const padTex = canvasPlane(1, 1, 192, 88, (g) => {
    const grad = g.createLinearGradient(0, 0, 192, 0)
    grad.addColorStop(0, '#f59f00')
    grad.addColorStop(0.5, '#ffd43b')
    grad.addColorStop(1, '#fff3bf')
    g.fillStyle = grad
    g.beginPath()
    g.roundRect(2, 2, 188, 84, 16)
    g.fill()
    g.strokeStyle = '#7a2a00'
    g.lineWidth = 9
    g.lineCap = 'round'
    g.lineJoin = 'round'
    for (let i = 0; i < 3; i++) {
      const ax = 50 + i * 46
      g.beginPath()
      g.moveTo(ax - 14, 20)
      g.lineTo(ax + 12, 44)
      g.lineTo(ax - 14, 68)
      g.stroke()
    }
  })
  const padGeo = new THREE.PlaneGeometry(96 * S * 1.1, 44 * S * 1.1)
  for (const pad of pads) {
    const mat = new THREE.MeshBasicMaterial({ map: padTex.tex, transparent: true, depthWrite: false })
    const mesh = new THREE.Mesh(padGeo, mat)
    mesh.rotation.set(-Math.PI / 2, 0, -pad.angle)
    mesh.position.set(toWorldX(pad.x), 0.08, toWorldZ(pad.y))
    root.add(mesh)
    padRigs.push({ mesh, mat })
  }
  padTex.mesh.geometry.dispose()
  ;(padTex.mesh.material as THREE.Material).dispose()

  // ── 4. 內場大看板（標題與即時前三名）──
  const boardC = document.createElement('canvas')
  boardC.width = 640
  boardC.height = 220
  const boardTex = new THREE.CanvasTexture(boardC)
  boardTex.colorSpace = THREE.SRGBColorSpace
  const board = new THREE.Mesh(new THREE.PlaneGeometry(14, 4.8), new THREE.MeshBasicMaterial({ map: boardTex }))
  board.position.set(0, 4.2, 0.6)
  board.rotation.x = -0.35
  root.add(board)
  const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(14.6, 5.4, 0.4), toonMat(0x14532d, 0.6))
  boardFrame.position.set(0, 4.2, 0.35)
  boardFrame.rotation.x = -0.35
  root.add(boardFrame)
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3, 0.4), archMat)
    leg.position.set(side * 5.5, 1.4, -0.2)
    root.add(leg)
  }

  // ── 5. 看台（遠側直道後方）與樹 ──
  const standMat = toonMat(0x94a3b8, 0.7)
  const standZ = -OUTER_WALL_R * S - 3.2
  const standSteps: THREE.Mesh[] = []
  const classicCrowd = new THREE.Group()
  const classicTrees = new THREE.Group()
  root.add(classicCrowd, classicTrees)
  const spectators: { mesh: THREE.Mesh; baseY: number; phase: number }[] = []
  const crowdColors = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93, 0xff924c, 0xf72585, 0x4cc9f0]
  const crowdGeo = new THREE.DodecahedronGeometry(0.38, 0)
  const crowdMats = crowdColors.map((c) => toonMat(c, 0.6))
  for (let row = 0; row < 3; row++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(56, 0.8, 1.6), standMat)
    step.position.set(0, 0.4 + row * 0.8, standZ - row * 1.6)
    step.receiveShadow = true
    root.add(step)
    standSteps.push(step)
    for (let i = 0; i < 30; i++) {
      const sp = new THREE.Mesh(crowdGeo, crowdMats[Math.floor(random() * crowdMats.length)])
      const baseY = 1.2 + row * 0.8
      sp.position.set(-26.5 + i * 1.8 + random() * 0.4, baseY, standZ - row * 1.6)
      classicCrowd.add(sp)
      spectators.push({ mesh: sp, baseY, phase: random() * Math.PI * 2 })
    }
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(58, 0.3, 6), toonMat(0xe63946, 0.5))
  roof.position.set(0, 5.4, standZ - 1.6)
  roof.castShadow = true
  root.add(roof)

  const treeSpots: Array<[number, number, number]> = [
    [-44, -20, 1.2],
    [-40, -24, 1.0],
    [44, -20, 1.2],
    [40, -24, 1.0],
    [-46, 20, 1.3],
    [-40, 25, 1.0],
    [46, 20, 1.3],
    [40, 25, 1.0],
    [-8, 4, 0.8],
    [8, 4, 0.8],
    [-14, -2, 0.7],
    [14, -2, 0.7],
  ]
  for (const [x, z, s] of treeSpots) classicTrees.add(three.createTree(x, z, s))
  root.add(three.createBalloonPost(-6, startZ - halfTrack - 1.5, 0))
  root.add(three.createBalloonPost(5, startZ - halfTrack - 1.5, 2))

  // ── 6. 小車 ──
  const karts = new Map<string, KartRig>()
  const tireMat = toonMat(0x181b20, 0.8)
  const whiteMat = toonMat(0xffffff, 0.5)
  const darkMat = toonMat(0x1e242d, 0.5)
  const wheelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.26, 8)
  const glowGeo = new THREE.TorusGeometry(KART_R * S + 0.35, 0.09, 6, 20)
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.85 })
  players.forEach((p) => {
    const group = new THREE.Group()
    const lean = new THREE.Group()
    group.add(lean)
    const color = new THREE.Color(p.hex).getHex()
    const bodyMat = toonMat(color, 0.45, 0.1)
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.42, 1.2), bodyMat)
    body.position.y = 0.42
    body.castShadow = true
    lean.add(body)
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.55, 0.7, 6), bodyMat)
    nose.rotation.z = -Math.PI / 2
    nose.position.set(1.1, 0.38, 0)
    lean.add(nose)
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.3), whiteMat)
    stripe.position.set(0.6, 0.65, 0)
    lean.add(stripe)
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 1.4), darkMat)
    spoiler.position.set(-1.0, 0.95, 0)
    lean.add(spoiler)
    for (const sz of [-0.45, 0.45]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 0.08), darkMat)
      strut.position.set(-1.0, 0.75, sz)
      lean.add(strut)
    }
    const wheels: THREE.Mesh[] = []
    const frontWheels: THREE.Group[] = []
    for (const wx of [-0.6, 0.65]) {
      for (const wz of [-0.68, 0.68]) {
        const holder = new THREE.Group()
        holder.position.set(wx, 0.3, wz)
        const wheel = new THREE.Mesh(wheelGeo, tireMat)
        wheel.rotation.x = Math.PI / 2
        holder.add(wheel)
        group.add(holder)
        wheels.push(wheel)
        if (wx > 0) frontWheels.push(holder)
      }
    }
    const boostGlow = new THREE.Mesh(glowGeo, glowMat)
    boostGlow.rotation.x = Math.PI / 2
    boostGlow.position.y = 0.12
    boostGlow.visible = false
    group.add(boostGlow)

    const tag = makeTag()
    tag.sprite.position.set(0, 3.25, 0)
    group.add(tag.sprite)

    root.add(group)
    karts.set(p.id, { group, lean, frontWheels, wheels, boostGlow, tag })
  })

  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  root.add(podium.group)

  return {
    root,
    karts,
    pads: padRigs,
    board: { canvas: boardC, tex: boardTex },
    podium,
    surfaces: { ground, outerGrassRing, innerGrass, asphaltTrack, standSteps },
    classicTrees,
    classicCrowd,
    standZ,
    updateAmbient(_dt, t) {
      for (const sp of spectators) {
        sp.mesh.position.y = sp.baseY + Math.abs(Math.sin(t * 5 + sp.phase)) * 0.2
      }
      padRigs.forEach((pr, i) => {
        pr.mat.color.setScalar(0.85 + 0.15 * Math.sin(t * 8 - i))
      })
    },
  }
}
