import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { ARENA, ARENA_CX, ARENA_CY, type FlagKind } from './logic'

/** 邏輯座標（px）→ 世界座標（公尺）比例 */
export const WS = 1 / 60
export const FIELD_W = (ARENA.right - ARENA.left) * WS
export const FIELD_D = (ARENA.bottom - ARENA.top) * WS
/** 角色放大倍率（讓 2～8 人在大場地上也看得清楚） */
export const CHAR_SCALE = 1.18

export function toWorldX(lx: number) {
  return (lx - ARENA_CX) * WS
}
export function toWorldZ(ly: number) {
  return (ly - ARENA_CY) * WS
}

function toonMat(color: number, roughness = 0.6, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 會飄動的布面：PlaneGeometry 左緣固定在旗桿上，右側依正弦波擺動 */
export class WavingCloth {
  readonly mesh: THREE.Mesh
  private base: Float32Array
  private pos: THREE.BufferAttribute
  private width: number

  constructor(w: number, h: number, mat: THREE.Material, segs = 8) {
    const geo = new THREE.PlaneGeometry(w, h, segs, 2)
    geo.translate(w / 2, 0, 0)
    this.pos = geo.attributes.position as THREE.BufferAttribute
    this.base = Float32Array.from(this.pos.array as Float32Array)
    this.mesh = new THREE.Mesh(geo, mat)
    this.mesh.castShadow = true
    this.width = w
  }

  /** amp：擺動幅度（公尺）；phase：每面旗錯開 */
  wave(t: number, amp: number, phase: number, speed = 6.5) {
    const arr = this.pos.array as Float32Array
    for (let i = 0; i < arr.length; i += 3) {
      const x = this.base[i]
      const k = x / this.width
      arr[i + 2] = Math.sin(t * speed + phase - x * 3.2) * amp * k
      arr[i + 1] = this.base[i + 1] + Math.sin(t * speed * 0.7 + phase - x * 2.4) * amp * 0.25 * k
    }
    this.pos.needsUpdate = true
  }
}

/** 場上一面可搶的 3D 旗（普通紅旗或金色大旗） */
export interface FieldFlagRig {
  kind: FlagKind
  group: THREE.Group
  lift: THREE.Group
  cloth: WavingCloth
  baseDisc: THREE.Mesh
  glow: THREE.Mesh | null
  glowMat: THREE.MeshBasicMaterial | null
  timerRing: THREE.Mesh | null
  timerGeo: THREE.RingGeometry | null
  star: THREE.Mesh | null
  badge: THREE.Sprite | null
  landed: boolean
}

export const TIMER_SEGS = 48

/** 玩家背上的旗架（依搶到的旗數插 1～3 面玩家色小旗，搶過金旗加金星） */
export interface BackFlagRig {
  group: THREE.Group
  poles: THREE.Group[]
  cloths: WavingCloth[]
  star: THREE.Mesh
}

/** 玩家腳下的衝刺冷卻環與衝刺光暈 */
export interface PlayerFxRig {
  cdGeo: THREE.RingGeometry
  cdRing: THREE.Mesh
  cdMat: THREE.MeshBasicMaterial
  dashDisc: THREE.Mesh
  dashMat: THREE.MeshBasicMaterial
  crown: THREE.Group
}

export interface RingFx {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  at: number
  life: number
  r0: number
  r1: number
  active: boolean
}

export interface FlyFlag {
  group: THREE.Group
  clothMat: THREE.MeshStandardMaterial
  from: THREE.Vector3
  to: string
  at: number
  active: boolean
}

export interface FlagGrabSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  feverBorder: THREE.Group
  feverMat: THREE.MeshStandardMaterial
  backFlags: Map<string, BackFlagRig>
  playerFx: Map<string, PlayerFxRig>
  rings: RingFx[]
  flyers: FlyFlag[]
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  acquireFlag(kind: FlagKind): FieldFlagRig
  releaseFlag(rig: FieldFlagRig): void
  updateAmbient(dt: number, t: number): void
}

function makeTextSprite(text: string, bg: string, fg: string, w = 1.0, h = 0.5): THREE.Sprite {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 64
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = bg
    g.strokeStyle = '#ffffff'
    g.lineWidth = 5
    g.beginPath()
    g.roundRect(6, 6, 116, 52, 26)
    g.fill()
    g.stroke()
    g.fillStyle = fg
    g.font = '900 36px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, 64, 34)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }))
  sp.scale.set(w, h, 1)
  return sp
}

/**
 * 060 搶旗大戰：陽光草地競技場（條紋草皮、白線、白色護欄、場外樹木與氣球柱）
 */
export function buildFlagGrabScene(players: RosterPlayer[]): FlagGrabSceneRefs {
  const root = new THREE.Group()

  // ── 1. 場外草地與遠景 ──
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), toonMat(0x86d46f, 0.95))
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.32
  ground.receiveShadow = true
  root.add(ground)

  const hillMat = toonMat(0x5cc15a, 0.9)
  for (const [hx, hz, hr, hh] of [
    [-40, -40, 18, 7],
    [-10, -48, 22, 9],
    [26, -44, 20, 8],
    [48, -26, 16, 6.5],
    [-52, -10, 15, 6],
  ]) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(hr, 1), hillMat)
    hill.scale.set(1.2, hh / hr, 0.9)
    hill.position.set(hx, -2, hz)
    root.add(hill)
  }

  // ── 2. 競技場底座（略高的白色看台邊）──
  const curb = new THREE.Mesh(new THREE.BoxGeometry(FIELD_W + 1.2, 0.34, FIELD_D + 1.2), toonMat(0xf8fafc, 0.5))
  curb.position.y = -0.17
  curb.receiveShadow = true
  root.add(curb)

  // 條紋草皮（12 條深淺交錯）
  const stripeN = 12
  const sw = FIELD_W / stripeN
  const stripeGeo = new THREE.PlaneGeometry(sw, FIELD_D)
  const stripeA = toonMat(0x67cc5a, 0.92)
  const stripeB = toonMat(0x58bd4c, 0.92)
  for (let i = 0; i < stripeN; i++) {
    const s = new THREE.Mesh(stripeGeo, i % 2 === 0 ? stripeA : stripeB)
    s.rotation.x = -Math.PI / 2
    s.position.set(-FIELD_W / 2 + sw * (i + 0.5), 0.005, 0)
    s.receiveShadow = true
    root.add(s)
  }

  // 球場白線
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false })
  const inset = 20 * WS
  const lw = 0.1
  const addLine = (x: number, z: number, w: number, d: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat)
    m.rotation.x = -Math.PI / 2
    m.position.set(x, 0.02, z)
    root.add(m)
  }
  addLine(0, -FIELD_D / 2 + inset, FIELD_W - inset * 2, lw)
  addLine(0, FIELD_D / 2 - inset, FIELD_W - inset * 2, lw)
  addLine(-FIELD_W / 2 + inset, 0, lw, FIELD_D - inset * 2)
  addLine(FIELD_W / 2 - inset, 0, lw, FIELD_D - inset * 2)
  addLine(0, 0, lw, FIELD_D - inset * 2)
  const circle = new THREE.Mesh(new THREE.RingGeometry(130 * WS - 0.05, 130 * WS + 0.05, 48), lineMat)
  circle.rotation.x = -Math.PI / 2
  circle.position.y = 0.02
  root.add(circle)
  const dot = new THREE.Mesh(new THREE.CircleGeometry(12 * WS, 16), lineMat)
  dot.rotation.x = -Math.PI / 2
  dot.position.y = 0.02
  root.add(dot)
  const cornerR = 48 * WS
  for (const [cx, cz, start] of [
    [-1, -1, -Math.PI / 2],
    [1, -1, Math.PI],
    [1, 1, Math.PI / 2],
    [-1, 1, 0],
  ]) {
    const arc = new THREE.Mesh(new THREE.RingGeometry(cornerR - 0.05, cornerR + 0.05, 12, 1, start, Math.PI / 2), lineMat)
    arc.rotation.x = -Math.PI / 2
    arc.position.set(cx * (FIELD_W / 2 - inset), 0.02, cz * (FIELD_D / 2 - inset))
    root.add(arc)
  }

  // ── 3. 白色護欄（InstancedMesh 立柱 + 彩色橫桿）──
  const postGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.8, 6)
  const postMat = toonMat(0xffffff, 0.45)
  const postSpots: [number, number][] = []
  const hw = FIELD_W / 2 + 0.45
  const hd = FIELD_D / 2 + 0.45
  const stepLen = 2.0
  for (let x = -hw; x <= hw + 0.01; x += (hw * 2) / Math.round((hw * 2) / stepLen)) {
    postSpots.push([x, -hd], [x, hd])
  }
  for (let z = -hd + (hd * 2) / Math.round((hd * 2) / stepLen); z < hd - 0.01; z += (hd * 2) / Math.round((hd * 2) / stepLen)) {
    postSpots.push([-hw, z], [hw, z])
  }
  const posts = new THREE.InstancedMesh(postGeo, postMat, postSpots.length)
  const tmp = new THREE.Object3D()
  postSpots.forEach(([x, z], i) => {
    tmp.position.set(x, 0.4, z)
    tmp.updateMatrix()
    posts.setMatrixAt(i, tmp.matrix)
  })
  posts.castShadow = true
  root.add(posts)
  const railMat = toonMat(0x2d7a2d, 0.5)
  const railBack = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.1, 0.12), railMat)
  railBack.position.set(0, 0.72, -hd)
  root.add(railBack)
  const railFront = railBack.clone()
  railFront.position.z = hd
  root.add(railFront)
  const railSideGeo = new THREE.BoxGeometry(0.12, 0.1, hd * 2)
  for (const sx of [-hw, hw]) {
    const r = new THREE.Mesh(railSideGeo, railMat)
    r.position.set(sx, 0.72, 0)
    root.add(r)
  }

  // 狂熱模式：場邊發光橘紅邊框
  const feverMat = new THREE.MeshStandardMaterial({
    color: 0xff6b35,
    emissive: 0xff5a1f,
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0.85,
  })
  const feverBorder = new THREE.Group()
  const fbw = 0.28
  for (const [x, z, w, d] of [
    [0, -FIELD_D / 2 + fbw / 2, FIELD_W, fbw],
    [0, FIELD_D / 2 - fbw / 2, FIELD_W, fbw],
    [-FIELD_W / 2 + fbw / 2, 0, fbw, FIELD_D],
    [FIELD_W / 2 - fbw / 2, 0, fbw, FIELD_D],
  ]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), feverMat)
    m.position.set(x, 0.03, z)
    feverBorder.add(m)
  }
  feverBorder.visible = false
  root.add(feverBorder)

  // ── 4. 場外裝飾（樹木、氣球柱、花叢）──
  const treeSpots: [number, number, number][] = [
    [-20, -11, 1.2],
    [-23, -4, 1.0],
    [-21.5, 4, 1.1],
    [20, -11, 1.15],
    [23, -3, 1.0],
    [21.5, 5, 1.1],
    [-12, -13.5, 1.0],
    [-4, -14.5, 1.15],
    [5, -14, 1.05],
    [13, -13.5, 1.1],
    [-26, -14, 1.3],
    [27, -14, 1.25],
  ]
  for (const [x, z, s] of treeSpots) root.add(three.createTree(x, z, s))
  root.add(three.createBalloonPost(-FIELD_W / 2 - 1.8, -FIELD_D / 2 - 1.4, 0))
  root.add(three.createBalloonPost(FIELD_W / 2 + 1.8, -FIELD_D / 2 - 1.4, 3))
  const bushGeo = new THREE.DodecahedronGeometry(0.55, 0)
  const bushMats = [toonMat(0x3fa34d), toonMat(0xff8fab, 0.5), toonMat(0xffd23f, 0.5)]
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? -1 : 1
    const b = new THREE.Mesh(bushGeo, bushMats[i % 3])
    b.position.set(side * (FIELD_W / 2 + 1.6 + (i % 3) * 0.6), 0, -FIELD_D / 2 + (i / 13) * FIELD_D)
    b.scale.setScalar(0.7 + (i % 4) * 0.12)
    root.add(b)
  }

  // ── 5. 共用旗幟零件 ──
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.06, 2.0, 6)
  poleGeo.translate(0, 1.0, 0)
  const poleMat = toonMat(0xf8fafc, 0.35, 0.25)
  const goldPoleMat = toonMat(0xfacc15, 0.3, 0.5)
  const knobGeo = new THREE.SphereGeometry(0.1, 8, 6)
  const redCloth = new THREE.MeshStandardMaterial({ color: 0xff4d4d, roughness: 0.6, flatShading: true, side: THREE.DoubleSide })
  const goldCloth = new THREE.MeshStandardMaterial({
    color: 0xffd43b,
    emissive: 0xffa500,
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.3,
    flatShading: true,
    side: THREE.DoubleSide,
  })
  const discGeo = new THREE.CircleGeometry(0.55, 20)
  const discMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false })
  const glowGeo = new THREE.CircleGeometry(0.66, 28)
  const starGeo = new THREE.OctahedronGeometry(0.22, 0)
  const starMat = new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffb300, emissiveIntensity: 0.8, flatShading: true })
  const badgeMat = makeTextSprite('+3', '#ff595e', '#ffffff').material

  const pool: Record<FlagKind, FieldFlagRig[]> = { normal: [], golden: [] }

  const createFlag = (kind: FlagKind): FieldFlagRig => {
    const golden = kind === 'golden'
    const group = new THREE.Group()
    const lift = new THREE.Group()
    group.add(lift)
    const pole = new THREE.Mesh(poleGeo, golden ? goldPoleMat : poleMat)
    pole.castShadow = true
    lift.add(pole)
    const knob = new THREE.Mesh(knobGeo, golden ? starMat : goldPoleMat)
    knob.position.y = 2.02
    lift.add(knob)
    const cloth = new WavingCloth(golden ? 1.2 : 0.95, golden ? 0.78 : 0.6, golden ? goldCloth : redCloth)
    cloth.mesh.position.y = golden ? 1.58 : 1.66
    lift.add(cloth.mesh)
    const baseDisc = new THREE.Mesh(discGeo, discMat)
    baseDisc.rotation.x = -Math.PI / 2
    baseDisc.position.y = 0.03
    group.add(baseDisc)

    let glow: THREE.Mesh | null = null
    let glowMat: THREE.MeshBasicMaterial | null = null
    let timerRing: THREE.Mesh | null = null
    let timerGeo: THREE.RingGeometry | null = null
    let star: THREE.Mesh | null = null
    let badge: THREE.Sprite | null = null
    if (golden) {
      glowMat = new THREE.MeshBasicMaterial({ color: 0xffd740, transparent: true, opacity: 0.32, depthWrite: false })
      glow = new THREE.Mesh(glowGeo, glowMat)
      glow.rotation.x = -Math.PI / 2
      glow.position.y = 0.035
      group.add(glow)
      timerGeo = new THREE.RingGeometry(0.7, 0.8, TIMER_SEGS, 1, Math.PI / 2, Math.PI * 2)
      timerRing = new THREE.Mesh(
        timerGeo,
        new THREE.MeshBasicMaterial({ color: 0xff9f1c, transparent: true, opacity: 0.95, depthWrite: false }),
      )
      timerRing.rotation.x = -Math.PI / 2
      timerRing.scale.x = -1
      timerRing.position.y = 0.045
      group.add(timerRing)
      star = new THREE.Mesh(starGeo, starMat)
      star.position.y = 2.42
      star.scale.set(1.3, 1.6, 1.3)
      lift.add(star)
      badge = new THREE.Sprite(badgeMat)
      badge.scale.set(0.9, 0.45, 1)
      badge.position.set(0.55, 2.85, 0)
      lift.add(badge)
    }
    group.scale.setScalar(golden ? 1.55 : 1.35)
    root.add(group)
    return { kind, group, lift, cloth, baseDisc, glow, glowMat, timerRing, timerGeo, star, badge, landed: false }
  }

  // ── 6. 玩家背旗、冷卻環、領先皇冠 ──
  const backFlags = new Map<string, BackFlagRig>()
  const playerFx = new Map<string, PlayerFxRig>()
  const backPoleGeo = new THREE.CylinderGeometry(0.03, 0.035, 1.25, 5)
  backPoleGeo.translate(0, 0.62, 0)
  const backStarGeo = new THREE.OctahedronGeometry(0.13, 0)
  const dashGeo = new THREE.CircleGeometry(0.95, 24)
  const crownBaseGeo = new THREE.CylinderGeometry(0.26, 0.22, 0.18, 8, 1, true)
  const crownTipGeo = new THREE.ConeGeometry(0.07, 0.2, 4)
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.5,
    metalness: 0.5,
    roughness: 0.3,
    flatShading: true,
    side: THREE.DoubleSide,
  })
  players.forEach((p) => {
    const hex = new THREE.Color(p.hex).getHex()
    const clothMat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55, flatShading: true, side: THREE.DoubleSide })
    const group = new THREE.Group()
    const poles: THREE.Group[] = []
    const cloths: WavingCloth[] = []
    const angles = [0, -0.32, 0.32]
    for (let k = 0; k < 3; k++) {
      const pg = new THREE.Group()
      pg.rotation.z = angles[k]
      pg.position.set(angles[k] * 0.35, 0, -k * 0.02)
      const pole = new THREE.Mesh(backPoleGeo, poleMat)
      pg.add(pole)
      const cloth = new WavingCloth(0.55, 0.36, clothMat, 6)
      cloth.mesh.position.y = 1.04
      cloth.mesh.rotation.y = Math.PI / 2 // 布面朝後方飄
      pg.add(cloth.mesh)
      pg.visible = false
      group.add(pg)
      poles.push(pg)
      cloths.push(cloth)
    }
    const star = new THREE.Mesh(backStarGeo, starMat)
    star.position.y = 1.36
    star.visible = false
    group.add(star)
    group.position.set(0, 0.7, -0.42)
    backFlags.set(p.id, { group, poles, cloths, star })

    const cdGeo = new THREE.RingGeometry(0.74, 0.86, 40, 1, Math.PI / 2, Math.PI * 2)
    const cdMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false })
    const cdRing = new THREE.Mesh(cdGeo, cdMat)
    cdRing.rotation.x = -Math.PI / 2
    cdRing.scale.x = -1
    cdRing.position.y = 0.04
    root.add(cdRing)
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xfff582, transparent: true, opacity: 0.45, depthWrite: false })
    const dashDisc = new THREE.Mesh(dashGeo, dashMat)
    dashDisc.rotation.x = -Math.PI / 2
    dashDisc.position.y = 0.035
    dashDisc.visible = false
    root.add(dashDisc)

    const crown = new THREE.Group()
    const cb = new THREE.Mesh(crownBaseGeo, crownMat)
    crown.add(cb)
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2
      const tip = new THREE.Mesh(crownTipGeo, crownMat)
      tip.position.set(Math.cos(a) * 0.22, 0.17, Math.sin(a) * 0.22)
      crown.add(tip)
    }
    crown.position.y = 3.35
    crown.visible = false
    playerFx.set(p.id, { cdGeo, cdRing, cdMat, dashDisc, dashMat, crown })
  })

  // ── 7. 擴散光環特效池 ──
  const ringGeo = new THREE.RingGeometry(0.86, 1.0, 40)
  const rings: RingFx[] = []
  for (let i = 0; i < 18; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
    const mesh = new THREE.Mesh(ringGeo, mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = 0.06
    mesh.visible = false
    root.add(mesh)
    rings.push({ mesh, mat, at: 0, life: 0.55, r0: 0.4, r1: 2, active: false })
  }

  // ── 8. 搶到旗子後飛向背上的小旗池 ──
  const flyClothGeo = new THREE.PlaneGeometry(0.7, 0.45)
  flyClothGeo.translate(0.35, 0, 0)
  const flyers: FlyFlag[] = []
  for (let i = 0; i < 8; i++) {
    const group = new THREE.Group()
    const pole = new THREE.Mesh(backPoleGeo, poleMat)
    group.add(pole)
    const clothMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, flatShading: true, side: THREE.DoubleSide })
    const cloth = new THREE.Mesh(flyClothGeo, clothMat)
    cloth.position.y = 1.0
    group.add(cloth)
    group.visible = false
    root.add(group)
    flyers.push({ group, clothMat, from: new THREE.Vector3(), to: '', at: 0, active: false })
  }

  // ── 9. 賽後頒獎台 ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  root.add(podium.group)

  // ── 10. 相機錨點（俯瞰整座競技場，2～8 人全部入鏡）──
  const camLook = new THREE.Vector3(0, 0, 2.2)
  const camPos = new THREE.Vector3(0, 22.5, 22)
  const introCamPos = new THREE.Vector3(-14, 30, 30)
  const introCamLook = new THREE.Vector3(0, 0, -1.5)

  return {
    root,
    podium,
    feverBorder,
    feverMat,
    backFlags,
    playerFx,
    rings,
    flyers,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    acquireFlag(kind) {
      const rig = pool[kind].pop() ?? createFlag(kind)
      rig.group.visible = true
      rig.landed = false
      return rig
    },
    releaseFlag(rig) {
      rig.group.visible = false
      pool[rig.kind].push(rig)
    },
    updateAmbient(_dt, t) {
      if (feverBorder.visible) {
        feverMat.emissiveIntensity = 0.7 + 0.5 * Math.sin(t * 8)
      }
    },
  }
}
