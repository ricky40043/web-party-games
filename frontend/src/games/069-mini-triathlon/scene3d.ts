import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { BIKE_END, FINISH, STAGE_INFO, SWIM_END } from './logic'

/** 公尺 → 世界單位（畫面位置 = 判定位置） */
export const M = 0.1
export const LANE_W = 2.6
export const COURSE_LEN = FINISH * M
export const SWIM_X = SWIM_END * M
export const BIKE_X = BIKE_END * M
export const WATER_Y = -0.3

function toonMat(color: number, roughness = 0.6, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface TextSprite {
  sprite: THREE.Sprite
  canvas: HTMLCanvasElement
  tex: THREE.CanvasTexture
  text: string
}

export function makeTextSprite(scale: number, w = 256, h = 96, depthTest = true): TextSprite {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest }))
  sprite.scale.set(scale, (scale * h) / w, 1)
  return { sprite, canvas, tex, text: '' }
}

export function paintText(ts: TextSprite, text: string, fg: string, bg: string | null, font = 48, border?: string) {
  if (ts.text === text) return
  ts.text = text
  const g = ts.canvas.getContext('2d')
  if (!g) return
  const w = ts.canvas.width
  const h = ts.canvas.height
  g.clearRect(0, 0, w, h)
  if (bg) {
    g.fillStyle = bg
    g.beginPath()
    g.roundRect(5, 5, w - 10, h - 10, Math.min(30, h / 2 - 5))
    g.fill()
    if (border) {
      g.strokeStyle = border
      g.lineWidth = 6
      g.stroke()
    }
  }
  g.fillStyle = fg
  g.font = `900 ${font}px "PingFang TC", "Noto Sans TC", system-ui, sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, w / 2, h / 2 + 3)
  ts.tex.needsUpdate = true
}

export interface AthleteRig {
  z: number
  /** 角色位置（游泳時沉入水面） */
  holder: THREE.Group
  /** 姿勢（游泳趴姿、騎車前傾） */
  pose: THREE.Group
  bike: THREE.Group
  bikeWheels: THREE.Mesh[]
  medal: TextSprite
  splash: THREE.Sprite
}

export interface TriSceneRefs {
  root: THREE.Group
  athletes: Map<string, AthleteRig>
  laneZ: number[]
  trackWidth: number
  podium: three.PodiumRig
  updateAmbient(dt: number, t: number): void
}

function buildBike(color: number, tireMat: THREE.Material, metalMat: THREE.Material) {
  const bike = new THREE.Group()
  const frameMat = toonMat(color, 0.4, 0.2)
  const wheelGeo = new THREE.TorusGeometry(0.42, 0.07, 5, 12)
  const wheels: THREE.Mesh[] = []
  for (const wx of [-0.62, 0.62]) {
    const wheel = new THREE.Mesh(wheelGeo, tireMat)
    wheel.position.set(wx, 0.45, 0)
    wheel.castShadow = true
    bike.add(wheel)
    // 輪輻
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.04, 0.04), metalMat)
    wheel.add(spoke)
    const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.78, 0.04), metalMat)
    wheel.add(spoke2)
    wheels.push(wheel)
  }
  const bar = (x1: number, y1: number, x2: number, y2: number) => {
    const len = Math.hypot(x2 - x1, y2 - y1)
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.08), frameMat)
    m.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0)
    m.rotation.z = Math.atan2(y2 - y1, x2 - x1)
    m.castShadow = true
    bike.add(m)
  }
  bar(-0.62, 0.45, -0.05, 0.45) // 下叉
  bar(-0.05, 0.45, -0.2, 0.95) // 立管
  bar(-0.62, 0.45, -0.2, 0.95) // 後上叉
  bar(-0.2, 0.95, 0.45, 0.95) // 上管
  bar(-0.05, 0.45, 0.45, 0.95) // 下管
  bar(0.62, 0.45, 0.45, 1.1) // 前叉
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.2), toonMat(0x1f2937, 0.6))
  seat.position.set(-0.22, 1.0, 0)
  bike.add(seat)
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.6), metalMat)
  handle.position.set(0.45, 1.12, 0)
  bike.add(handle)
  return { bike, wheels }
}

/**
 * 069 迷你三項：同一條路線上依序排開泳池（0～333m）、自行車道（333～666m）、田徑跑道（666～1000m）。
 * 每位玩家一條平行水道／車道／跑道，角色由 index.ts 依邏輯距離擺放。
 */
export function buildTriScene(players: RosterPlayer[], random: () => number): TriSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const trackWidth = n * LANE_W
  const halfW = trackWidth / 2
  const laneZ = players.map((_, i) => -halfW + LANE_W * (i + 0.5))

  // ── 1. 地面（留出泳池凹槽）──
  const grassMat = toonMat(0x5bbf5f, 0.95)
  const deckMat = toonMat(0xf1f5f9, 0.6)
  const addGround = (x0: number, x1: number, z0: number, z1: number, mat: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 2, z1 - z0), mat)
    b.position.set((x0 + x1) / 2, -1, (z0 + z1) / 2)
    b.receiveShadow = true
    root.add(b)
  }
  const poolZ0 = -halfW - 0.1
  const poolZ1 = halfW + 0.1
  addGround(-140, -2.5, -120, 160, grassMat)
  addGround(SWIM_X + 1.5, 260, -120, 160, grassMat)
  addGround(-2.5, SWIM_X + 1.5, -120, poolZ0 - 2.2, grassMat)
  addGround(-2.5, SWIM_X + 1.5, poolZ1 + 2.2, 160, grassMat)
  // 泳池白色池畔
  addGround(-2.5, SWIM_X + 1.5, poolZ0 - 2.2, poolZ0, deckMat)
  addGround(-2.5, SWIM_X + 1.5, poolZ1, poolZ1 + 2.2, deckMat)
  addGround(-2.5, 0, poolZ0, poolZ1, deckMat)
  addGround(SWIM_X, SWIM_X + 1.5, poolZ0, poolZ1, deckMat)

  // ── 2. 泳池：池底、半透明水面、水道浮標繩 ──
  const basin = new THREE.Mesh(new THREE.BoxGeometry(SWIM_X, 0.2, poolZ1 - poolZ0), toonMat(0x7dd3fc, 0.5))
  basin.position.set(SWIM_X / 2, -1.5, 0)
  root.add(basin)
  const laneTileMat = toonMat(0x1e40af, 0.5)
  laneZ.forEach((z) => {
    const tile = new THREE.Mesh(new THREE.BoxGeometry(SWIM_X - 2, 0.02, 0.25), laneTileMat)
    tile.position.set(SWIM_X / 2, -1.39, z)
    root.add(tile)
  })
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x22a7e0,
    transparent: true,
    opacity: 0.72,
    roughness: 0.15,
    metalness: 0.1,
    flatShading: true,
  })
  const waterGeo = new THREE.PlaneGeometry(SWIM_X, poolZ1 - poolZ0, 40, 6)
  const water = new THREE.Mesh(waterGeo, waterMat)
  water.rotation.x = -Math.PI / 2
  water.position.set(SWIM_X / 2, WATER_Y, 0)
  root.add(water)
  const waterBase = (waterGeo.getAttribute('position') as THREE.BufferAttribute).array.slice() as Float32Array

  const floatGeo = new THREE.SphereGeometry(0.12, 6, 4)
  const floatRed = toonMat(0xff6b6b, 0.4)
  const floatWhite = toonMat(0xffffff, 0.4)
  for (let i = 1; i < n; i++) {
    const z = -halfW + i * LANE_W
    const count = Math.floor(SWIM_X / 0.6)
    const reds = new THREE.InstancedMesh(floatGeo, floatRed, Math.ceil(count / 2))
    const whites = new THREE.InstancedMesh(floatGeo, floatWhite, Math.ceil(count / 2))
    const d = new THREE.Object3D()
    let r = 0
    let w = 0
    for (let k = 0; k < count; k++) {
      d.position.set(0.3 + k * 0.6, WATER_Y + 0.04, z)
      d.updateMatrix()
      if (k % 2 === 0) reds.setMatrixAt(r++, d.matrix)
      else whites.setMatrixAt(w++, d.matrix)
    }
    reds.count = r
    whites.count = w
    root.add(reds, whites)
  }

  // ── 3. 自行車道（柏油＋黃色中線）──
  const road = new THREE.Mesh(new THREE.BoxGeometry(BIKE_X - SWIM_X - 1.5, 0.06, trackWidth + 0.8), toonMat(0x3f4650, 0.85))
  road.position.set((SWIM_X + 1.5 + BIKE_X) / 2, 0.03, 0)
  road.receiveShadow = true
  root.add(road)
  const dashGeo = new THREE.BoxGeometry(1.2, 0.02, 0.12)
  const dashMat = toonMat(0xffd43b, 0.5)
  const dashCount = Math.floor((BIKE_X - SWIM_X - 3) / 2.4)
  laneZ.forEach((z, i) => {
    const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashCount)
    const d = new THREE.Object3D()
    for (let k = 0; k < dashCount; k++) {
      d.position.set(SWIM_X + 2.6 + k * 2.4, 0.07, z)
      d.updateMatrix()
      dashes.setMatrixAt(k, d.matrix)
    }
    root.add(dashes)
    if (i > 0) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(BIKE_X - SWIM_X - 1.5, 0.02, 0.06), toonMat(0xe2e8f0, 0.5))
      line.position.set((SWIM_X + 1.5 + BIKE_X) / 2, 0.07, z - LANE_W / 2)
      root.add(line)
    }
  })

  // ── 4. 田徑跑道（紅土＋白線）──
  const runLen = COURSE_LEN + 6 - BIKE_X
  const track = new THREE.Mesh(new THREE.BoxGeometry(runLen, 0.06, trackWidth + 0.8), toonMat(0xd9623b, 0.82))
  track.position.set(BIKE_X + runLen / 2, 0.03, 0)
  track.receiveShadow = true
  root.add(track)
  for (let i = 0; i <= n; i++) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(runLen, 0.02, 0.08), toonMat(0xffffff, 0.5))
    line.position.set(BIKE_X + runLen / 2, 0.07, -halfW + i * LANE_W)
    root.add(line)
  }

  // ── 5. 轉換區 T1／T2 與終點 ──
  const yellowMat = toonMat(0xffd43b, 0.45)
  const blackMat = toonMat(0x212529, 0.5)
  const archMat = toonMat(0x1e293b, 0.5)
  const addArch = (x: number, label: string, color: string) => {
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.4, 0.35), archMat)
      post.position.set(x, 2.2, side * (halfW + 0.9))
      post.castShadow = true
      root.add(post)
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, trackWidth + 2.2), toonMat(0xffd43b, 0.4))
    bar.position.set(x, 4.3, 0)
    root.add(bar)
    const tag = makeTextSprite(3.6, 320, 96)
    paintText(tag, label, '#ffffff', color, 46, '#ffffff')
    tag.sprite.position.set(x, 5.3, 0)
    root.add(tag.sprite)
  }
  for (const tx of [SWIM_X, BIKE_X]) {
    const stripes = Math.ceil((trackWidth + 0.8) / 0.5)
    for (let k = 0; k < stripes; k++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.5), k % 2 === 0 ? yellowMat : blackMat)
      s.position.set(tx + (tx === SWIM_X ? 0.75 : 0), 0.06, -halfW - 0.4 + 0.25 + k * 0.5)
      root.add(s)
    }
  }
  addArch(SWIM_X + 0.75, `T1 🚴 ${SWIM_END}m`, '#0c8599')
  addArch(BIKE_X, `T2 🏃 ${BIKE_END}m`, '#c92a2a')

  // 終點黑白格線與拱門
  const sq = 0.5
  const rows = Math.ceil((trackWidth + 0.8) / sq)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 2; c++) {
      const cell = new THREE.Mesh(new THREE.BoxGeometry(sq, 0.04, sq), (r + c) % 2 === 0 ? toonMat(0xffffff, 0.5) : blackMat)
      cell.position.set(COURSE_LEN - sq / 2 + c * sq - sq / 2, 0.08, -halfW - 0.4 + sq / 2 + r * sq)
      root.add(cell)
    }
  }
  addArch(COURSE_LEN, '🏁 終點 1000m', '#b45309')

  // 各段起點看板：圖示、名稱、操作要訣
  const stageSigns: Array<{ x: number; stage: 'swim' | 'bike' | 'run'; bg: string }> = [
    { x: 1.5, stage: 'swim', bg: 'rgba(12, 133, 153, 0.9)' },
    { x: SWIM_X + 4, stage: 'bike', bg: 'rgba(73, 80, 87, 0.92)' },
    { x: BIKE_X + 3.5, stage: 'run', bg: 'rgba(201, 42, 42, 0.92)' },
  ]
  for (const s of stageSigns) {
    const info = STAGE_INFO[s.stage]
    const sign = makeTextSprite(6.4, 512, 96)
    paintText(sign, `${info.icon} ${info.name}｜${info.shortTip}`, '#ffffff', s.bg, 38, '#ffffff')
    sign.sprite.position.set(s.x + 2.4, 2.4, -halfW - 2.6)
    root.add(sign.sprite)
  }

  // 每 100m 距離小牌
  for (let m = 100; m < FINISH; m += 100) {
    if (m === SWIM_END || m === BIKE_END) continue
    const t = makeTextSprite(1.4, 160, 64)
    paintText(t, `${m}m`, '#ffe066', 'rgba(15,23,42,0.75)', 38)
    t.sprite.position.set(m * M, 0.7, halfW + 1.1)
    root.add(t.sprite)
  }

  // ── 6. 遠側看台、樹、氣球 ──
  const standMat = toonMat(0x94a3b8, 0.7)
  const crowdColors = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93, 0xff924c, 0xf72585, 0x4cc9f0]
  const crowdGeo = new THREE.DodecahedronGeometry(0.34, 0)
  const crowdMats = crowdColors.map((c) => toonMat(c, 0.6))
  const crowd: { mesh: THREE.Mesh; baseY: number; phase: number }[] = []
  for (const sx of [BIKE_X + 6, BIKE_X + 22]) {
    for (let row = 0; row < 3; row++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(14, 0.7, 1.4), standMat)
      step.position.set(sx, 0.35 + row * 0.7, -halfW - 5 - row * 1.4)
      root.add(step)
      for (let c = 0; c < 8; c++) {
        const sp = new THREE.Mesh(crowdGeo, crowdMats[Math.floor(random() * crowdMats.length)])
        const baseY = 1.05 + row * 0.7
        sp.position.set(sx - 6.3 + c * 1.8, baseY, -halfW - 5 - row * 1.4)
        root.add(sp)
        crowd.push({ mesh: sp, baseY, phase: random() * Math.PI * 2 })
      }
    }
  }
  for (let k = 0; k < 14; k++) {
    const x = SWIM_X + 3 + k * 2.6 + random() * 1.2
    root.add(three.createTree(x, -halfW - 5 - random() * 4, 0.9 + random() * 0.4))
  }
  for (let k = 0; k < 6; k++) {
    root.add(three.createTree(-6 - random() * 8, -halfW - 4 - k * 3, 1 + random() * 0.3))
  }
  root.add(three.createBalloonPost(COURSE_LEN + 2.5, -halfW - 2.2, 0))
  root.add(three.createBalloonPost(COURSE_LEN + 2.5, halfW + 2.2, 3))
  root.add(three.createBalloonPost(-1.5, -halfW - 2.2, 1))
  // 泳池邊的陽傘
  for (let k = 0; k < 3; k++) {
    const umb = new THREE.Group()
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 5), toonMat(0xffffff, 0.5))
    pole.position.y = 1.2
    const top = new THREE.Mesh(new THREE.ConeGeometry(1.3, 0.6, 8), toonMat([0xff4d6d, 0x38bdf8, 0xfacc15][k], 0.5))
    top.position.y = 2.5
    top.castShadow = true
    umb.add(pole, top)
    umb.position.set(6 + k * 10, 0, poolZ0 - 4)
    root.add(umb)
  }

  // ── 7. 每位選手的外層、單車、獎牌與水花 ──
  const tireMat = toonMat(0x1f2937, 0.8)
  const metalMat = toonMat(0xcbd5e1, 0.3, 0.6)
  const athletes = new Map<string, AthleteRig>()
  players.forEach((p, i) => {
    const z = laneZ[i]
    const holder = new THREE.Group()
    holder.position.set(0, 0, z)
    const pose = new THREE.Group()
    holder.add(pose)
    root.add(holder)
    const { bike, wheels } = buildBike(new THREE.Color(p.hex).getHex(), tireMat, metalMat)
    bike.position.set(0, 0, z)
    bike.visible = false
    root.add(bike)
    const medal = makeTextSprite(1.9, 256, 96)
    medal.sprite.visible = false
    holder.add(medal.sprite)
    const splashTs = makeTextSprite(0.9, 128, 128)
    paintText(splashTs, '💦', '#ffffff', null, 96)
    splashTs.sprite.visible = false
    holder.add(splashTs.sprite)
    athletes.set(p.id, { z, holder, pose, bike, bikeWheels: wheels, medal, splash: splashTs.sprite })
  })

  const podium = new three.PodiumRig(new THREE.Vector3(COURSE_LEN * 0.5, 0, 80))
  root.add(podium.group)

  return {
    root,
    athletes,
    laneZ,
    trackWidth,
    podium,
    updateAmbient(_dt, t) {
      // 水面輕微波動
      const pos = waterGeo.getAttribute('position') as THREE.BufferAttribute
      const arr = pos.array as Float32Array
      for (let k = 0; k < arr.length; k += 3) {
        const x = waterBase[k]
        const y = waterBase[k + 1]
        arr[k + 2] = Math.sin(x * 0.9 + t * 2.2) * 0.05 + Math.cos(y * 1.3 + t * 1.7) * 0.04
      }
      pos.needsUpdate = true
      for (const c of crowd) c.mesh.position.y = c.baseY + Math.abs(Math.sin(t * 6 + c.phase)) * 0.18
    },
  }
}
