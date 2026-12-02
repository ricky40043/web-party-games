import * as THREE from 'three'

export const TRACK_LEN = 48
export const LANE_W = 2.6

export interface StadiumRefs {
  root: THREE.Group
  laneZ: number[]
  trackWidth: number
  ribbonLeft: THREE.Mesh
  ribbonRight: THREE.Mesh
  ribbonBroken: boolean
  podiumGroup: THREE.Group
  podiumSpots: THREE.Vector3[]
  spectators: { mesh: THREE.Object3D; baseY: number; phase: number }[]
  flags: { mesh: THREE.Object3D; phase: number }[]
  clouds: { mesh: THREE.Object3D; speed: number }[]
}

const FLAG_COLORS = [0xff4d6d, 0xffd23f, 0x3a86ff, 0x2ec27e, 0xff8c1a, 0xc084fc]
const CROWD_COLORS = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93, 0xff924c, 0xf72585, 0x4cc9f0]

function mat(color: number, roughness = 0.72, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/**
 * 建立完整 Low Poly 3D 動物田徑運動場。
 * 依實際玩家人數（1～8）動態決定跑道寬度與周邊觀眾席／裝飾位置，
 * 確保 2 人與 8 人畫面皆緊湊飽滿、不會出現大片空白。
 */
export function buildStadium(playerCount: number, random: () => number): StadiumRefs {
  const root = new THREE.Group()
  const lanes = Math.max(1, Math.min(8, playerCount))
  const trackWidth = lanes * LANE_W
  const halfW = trackWidth / 2
  const laneZ: number[] = []
  for (let i = 0; i < lanes; i++) {
    laneZ.push(-halfW + LANE_W * (i + 0.5))
  }

  // ── 1. 雙色條紋草地大平原 ──
  const grassBase = new THREE.Mesh(new THREE.PlaneGeometry(220, 160), mat(0x4caf50, 0.92))
  grassBase.rotation.x = -Math.PI / 2
  grassBase.position.set(TRACK_LEN * 0.5, -0.06, 0)
  grassBase.receiveShadow = true
  root.add(grassBase)

  const stripeMat = mat(0x5ec762, 0.92)
  for (let x = -24; x <= TRACK_LEN + 32; x += 6) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(3, 120), stripeMat)
    strip.rotation.x = -Math.PI / 2
    strip.position.set(x, -0.05, 0)
    strip.receiveShadow = true
    root.add(strip)
  }

  // ── 2. 紅土田徑跑道與白色緣石 ──
  const trackLenFull = TRACK_LEN + 18
  const trackMesh = new THREE.Mesh(new THREE.BoxGeometry(trackLenFull, 0.14, trackWidth + 0.9), mat(0xd9623b, 0.82))
  trackMesh.position.set(TRACK_LEN * 0.5 + 1, -0.02, 0)
  trackMesh.receiveShadow = true
  root.add(trackMesh)

  // 跑道交替深淺微調（增加每條跑道辨識度）
  const altLaneMat = mat(0xe36f47, 0.82)
  for (let i = 0; i < lanes; i++) {
    if (i % 2 === 1) {
      const lm = new THREE.Mesh(new THREE.BoxGeometry(trackLenFull - 0.4, 0.02, LANE_W - 0.1), altLaneMat)
      lm.position.set(TRACK_LEN * 0.5 + 1, 0.055, laneZ[i])
      lm.receiveShadow = true
      root.add(lm)
    }
  }

  // 白色跑道邊緣護欄緣石
  const curbMat = mat(0xf8fafc, 0.5)
  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(trackLenFull + 0.6, 0.24, 0.36), curbMat)
    curb.position.set(TRACK_LEN * 0.5 + 1, 0.08, side * (halfW + 0.6))
    curb.castShadow = true
    curb.receiveShadow = true
    root.add(curb)
  }

  // 白色分道線
  const lineMat = mat(0xffffff, 0.45)
  for (let i = 0; i <= lanes; i++) {
    const z = -halfW + i * LANE_W
    const line = new THREE.Mesh(new THREE.BoxGeometry(trackLenFull - 1, 0.025, 0.1), lineMat)
    line.position.set(TRACK_LEN * 0.5 + 1, 0.06, z)
    line.receiveShadow = true
    root.add(line)
  }

  // 起跑白線 + 起跑器
  const startLine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, trackWidth), lineMat)
  startLine.position.set(0.55, 0.062, 0)
  root.add(startLine)

  const blockMat = mat(0x334155, 0.45, 0.25)
  for (let i = 0; i < lanes; i++) {
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 0.9), blockMat)
    block.position.set(-0.7, 0.14, laneZ[i])
    block.castShadow = true
    root.add(block)

    // 跑道號碼標記貼片
    const numMesh = createLaneNumberMesh(i + 1)
    numMesh.position.set(2.1, 0.075, laneZ[i])
    root.add(numMesh)
  }

  // 中段距離刻度線（1/4, 1/2, 3/4）
  const markMat = mat(0xfef08a, 0.5)
  for (const frac of [0.25, 0.5, 0.75]) {
    const x = TRACK_LEN * frac
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, trackWidth), markMat)
    dash.position.set(x, 0.06, 0)
    root.add(dash)
  }

  // 黑白棋盤格終點線
  const checkerTex = createCheckerTexture()
  const finishLine = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, trackWidth),
    new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.5 }),
  )
  finishLine.rotation.x = -Math.PI / 2
  finishLine.position.set(TRACK_LEN, 0.078, 0)
  finishLine.receiveShadow = true
  root.add(finishLine)

  // ── 3. 終點拱門與衝線彩帶 ──
  const archGroup = new THREE.Group()
  archGroup.position.set(TRACK_LEN, 0, 0)
  const archH = Math.max(6.2, 5.2 + lanes * 0.22)
  const pillarMat = mat(0xef4444, 0.45)
  const pillarTrim = mat(0xffffff, 0.4)
  for (const side of [-1, 1]) {
    const z = side * (halfW + 1.15)
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, archH, 8), pillarMat)
    pillar.position.set(0, archH / 2, z)
    pillar.castShadow = true
    archGroup.add(pillar)

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.6, 8), pillarTrim)
    base.position.set(0, 0.3, z)
    base.castShadow = true
    archGroup.add(base)

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.48, 8, 6), mat(0xffd23f, 0.35, 0.25))
    cap.position.set(0, archH + 0.2, z)
    cap.castShadow = true
    archGroup.add(cap)
  }
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 1.35, trackWidth + 2.7),
    new THREE.MeshStandardMaterial({ map: createFinishBannerTexture(), roughness: 0.4 }),
  )
  banner.position.set(0, archH - 0.5, 0)
  banner.castShadow = true
  archGroup.add(banner)

  // 紅色衝線彩帶（左右兩半，第一名衝線時分開飛揚）
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0xff2e63,
    roughness: 0.35,
    emissive: 0x440011,
    side: THREE.DoubleSide,
  })
  const ribbonHalfLen = trackWidth / 2 + 1.0
  const ribbonLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, ribbonHalfLen), ribbonMat)
  ribbonLeft.position.set(0, 1.25, -ribbonHalfLen / 2)
  ribbonLeft.castShadow = true
  const ribbonRight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, ribbonHalfLen), ribbonMat)
  ribbonRight.position.set(0, 1.25, ribbonHalfLen / 2)
  ribbonRight.castShadow = true
  archGroup.add(ribbonLeft, ribbonRight)
  root.add(archGroup)

  // ── 4. 階梯觀眾席與歡呼小人（貼近跑道遠側 -Z，動態跟隨跑道寬度）──
  const spectators: { mesh: THREE.Object3D; baseY: number; phase: number }[] = []
  const standZ = -(halfW + 3.4)
  const standLen = TRACK_LEN + 18
  const tierColors = [0xe2e8f0, 0xcbd5e1, 0x94a3b8, 0x64748b]
  const headGeo = new THREE.DodecahedronGeometry(0.32, 0)
  const bodyGeo = new THREE.CylinderGeometry(0.24, 0.32, 0.7, 6)

  for (let tier = 0; tier < 4; tier++) {
    const y = 0.55 + tier * 1.15
    const z = standZ - tier * 1.45
    const step = new THREE.Mesh(new THREE.BoxGeometry(standLen, 1.15, 1.45), mat(tierColors[tier], 0.7))
    step.position.set(TRACK_LEN * 0.5 + 1, y, z)
    step.castShadow = true
    step.receiveShadow = true
    root.add(step)

    // 每排滿滿的可愛歡呼觀眾
    for (let x = -4; x <= TRACK_LEN + 6; x += 2.1) {
      if (random() < 0.14) continue
      const fan = new THREE.Group()
      const shirtColor = CROWD_COLORS[Math.floor(random() * CROWD_COLORS.length)]
      const body = new THREE.Mesh(bodyGeo, mat(shirtColor, 0.6))
      body.position.y = 0.35
      const head = new THREE.Mesh(headGeo, mat(0xfde68a, 0.65))
      head.position.y = 0.92
      fan.add(body, head)
      const baseY = y + 0.58
      fan.position.set(x + (random() - 0.5) * 0.5, baseY, z + (random() - 0.5) * 0.25)
      fan.castShadow = true
      root.add(fan)
      spectators.push({ mesh: fan, baseY, phase: random() * Math.PI * 2 })
    }
  }

  // 觀眾席遮陽頂棚與背牆
  const roof = new THREE.Mesh(new THREE.BoxGeometry(standLen + 1, 0.35, 6.8), mat(0x2563eb, 0.5))
  roof.position.set(TRACK_LEN * 0.5 + 1, 7.6, standZ - 2.6)
  roof.rotation.x = 0.12
  roof.castShadow = true
  root.add(roof)

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(standLen + 1, 7.5, 0.4), mat(0x1e3a8a, 0.7))
  backWall.position.set(TRACK_LEN * 0.5 + 1, 3.75, standZ - 5.6)
  backWall.receiveShadow = true
  root.add(backWall)

  // ── 5. 彩色三角旗串（遠側觀眾席前雙排飄揚，近側留空確保鏡頭完全無遮擋）──
  const flags: { mesh: THREE.Object3D; phase: number }[] = []
  const flagGeo = new THREE.ConeGeometry(0.45, 0.9, 3)
  const poleMat = mat(0xf1f5f9, 0.4, 0.2)
  const farFlagZ = -(halfW + 1.8)
  for (let x = -4; x <= TRACK_LEN + 8; x += 8) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.8, 6), poleMat)
    pole.position.set(x, 1.9, farFlagZ)
    pole.castShadow = true
    root.add(pole)
  }
  for (let x = -3; x <= TRACK_LEN + 7; x += 1.6) {
    const c = FLAG_COLORS[Math.abs(Math.floor(x)) % FLAG_COLORS.length]
    const pennant = new THREE.Mesh(flagGeo, mat(c, 0.5))
    pennant.rotation.x = Math.PI
    pennant.position.set(x, 3.45 - Math.sin(((x + 4) / 8) * Math.PI) * 0.25, farFlagZ)
    root.add(pennant)
    flags.push({ mesh: pennant, phase: x * 0.4 })
  }

  // ── 6. 球場探照燈塔（整齊立於觀眾席後方 -Z，絕不遮擋鏡頭）、Low Poly 樹木與花圃 ──
  const towerPositions: [number, number][] = [
    [-4, standZ - 5.2],
    [TRACK_LEN * 0.35, standZ - 5.2],
    [TRACK_LEN * 0.72, standZ - 5.2],
    [TRACK_LEN + 8, standZ - 5.2],
  ]
  for (const [tx, tz] of towerPositions) {
    root.add(createLightTower(tx, tz, 0.35))
  }

  // 裝飾樹木與矮灌木（分佈在跑道兩端外圍與近側草地邊緣，不擋鏡頭視線）
  for (let x = -14; x <= TRACK_LEN + 18; x += 7.5) {
    if (x < -4 || x > TRACK_LEN + 6) {
      root.add(createLowPolyTree(x, -(halfW + 4.5 + random() * 3.5), 0.9 + random() * 0.45))
    }
    root.add(createLowPolyTree(x + 2, halfW + 8.5 + random() * 4.5, 0.85 + random() * 0.5))
  }

  // 跑道近側花圃（可愛點綴）
  for (let x = 0; x <= TRACK_LEN; x += 6) {
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), mat(0x22c55e, 0.75))
    bush.position.set(x, 0.4, halfW + 3.8)
    bush.scale.set(1.4, 0.75, 0.9)
    bush.castShadow = true
    root.add(bush)
    const flower = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 6, 5),
      mat(FLAG_COLORS[Math.floor(random() * FLAG_COLORS.length)], 0.4),
    )
    flower.position.set(x + 0.2, 0.85, halfW + 3.8)
    root.add(flower)
  }

  // ── 7. 飄浮白雲 ──
  const clouds: { mesh: THREE.Object3D; speed: number }[] = []
  for (let i = 0; i < 9; i++) {
    const cloud = createCloud()
    cloud.position.set(-30 + i * 16 + random() * 5, 22 + random() * 8, -28 - random() * 22)
    root.add(cloud)
    clouds.push({ mesh: cloud, speed: 0.4 + random() * 0.5 })
  }

  // ── 8. 3D 頒獎台（置於終點後方空地，比賽結束時鏡頭切換至此）──
  const podiumGroup = new THREE.Group()
  podiumGroup.position.set(TRACK_LEN + 10.5, 0, 0)
  const podiumConfigs = [
    { rank: 1, x: 0, z: 0, h: 2.2, color: 0xfacc15, label: '1' },
    { rank: 2, x: 0, z: -2.6, h: 1.5, color: 0xe2e8f0, label: '2' },
    { rank: 3, x: 0, z: 2.6, h: 1.0, color: 0xd97706, label: '3' },
  ]
  const podiumSpots: THREE.Vector3[] = []
  for (const pc of podiumConfigs) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.3, pc.h, 2.3), mat(pc.color, 0.35, 0.22))
    box.position.set(pc.x, pc.h / 2, pc.z)
    box.castShadow = true
    box.receiveShadow = true
    podiumGroup.add(box)

    const badge = createPodiumBadge(pc.label)
    badge.position.set(pc.x - 1.18, pc.h * 0.55, pc.z)
    badge.rotation.y = -Math.PI / 2
    podiumGroup.add(badge)

    podiumSpots.push(new THREE.Vector3(podiumGroup.position.x + pc.x, pc.h, podiumGroup.position.z + pc.z))
  }
  // 頒獎台背景慶典裝飾（氣球柱與樹木，讓頒獎畫面更豐富熱鬧）
  const balloonColors = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc]
  for (const bz of [-4.6, 4.6]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 4.5, 6), mat(0xffffff, 0.4))
    post.position.set(2.4, 2.25, bz)
    post.castShadow = true
    podiumGroup.add(post)
    for (let k = 0; k < 3; k++) {
      const bal = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.55, 1),
        mat(balloonColors[(k + (bz > 0 ? 2 : 0)) % balloonColors.length], 0.35),
      )
      bal.position.set(2.4 + (k - 1) * 0.45, 4.8 + (k === 1 ? 0.5 : 0), bz + (k - 1) * 0.3)
      bal.castShadow = true
      podiumGroup.add(bal)
    }
  }
  podiumGroup.add(createLowPolyTree(4.5, -6.5, 1.15))
  podiumGroup.add(createLowPolyTree(5.2, 6.2, 1.25))
  podiumGroup.add(createLowPolyTree(6.2, 0.5, 1.05))
  podiumGroup.visible = false
  root.add(podiumGroup)

  return {
    root,
    laneZ,
    trackWidth,
    ribbonLeft,
    ribbonRight,
    ribbonBroken: false,
    podiumGroup,
    podiumSpots,
    spectators,
    flags,
    clouds,
  }
}

function createLowPolyTree(x: number, z: number, scale: number) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.scale.setScalar(scale)
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 2.2, 6), mat(0x92400e, 0.85))
  trunk.position.y = 1.1
  trunk.castShadow = true
  g.add(trunk)
  const foliage1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 0), mat(0x16a34a, 0.72))
  foliage1.position.y = 2.9
  foliage1.castShadow = true
  const foliage2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), mat(0x22c55e, 0.72))
  foliage2.position.set(0.5, 3.9, 0.2)
  foliage2.castShadow = true
  g.add(foliage1, foliage2)
  return g
}

function createLightTower(x: number, z: number, tiltX: number) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 15, 7), mat(0x94a3b8, 0.45, 0.4))
  pole.position.y = 7.5
  pole.castShadow = true
  g.add(pole)
  const panel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.8, 0.45), mat(0x334155, 0.4, 0.3))
  panel.position.set(0, 15.2, 0)
  panel.rotation.x = tiltX
  g.add(panel)
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.0, 1.4),
    new THREE.MeshBasicMaterial({ color: 0xfffbeb }),
  )
  glow.position.set(0, 15.2, tiltX > 0 ? 0.25 : -0.25)
  glow.rotation.x = tiltX
  if (tiltX < 0) glow.rotation.y = Math.PI
  g.add(glow)
  return g
}

function createCloud() {
  const g = new THREE.Group()
  const m = mat(0xffffff, 0.9)
  const parts: [number, number, number, number][] = [
    [0, 0, 0, 2.2],
    [-1.8, -0.3, 0.2, 1.6],
    [1.9, -0.2, -0.1, 1.7],
    [0.5, 0.8, 0.1, 1.4],
  ]
  for (const [x, y, z, r] of parts) {
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), m)
    puff.position.set(x, y, z)
    g.add(puff)
  }
  return g
}

function createCheckerTexture() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 256
  const g = c.getContext('2d')
  if (g) {
    const sz = 16
    for (let y = 0; y < 256; y += sz) {
      for (let x = 0; x < 64; x += sz) {
        g.fillStyle = (x / sz + y / sz) % 2 === 0 ? '#ffffff' : '#111827'
        g.fillRect(x, y, sz, sz)
      }
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createFinishBannerTexture() {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = '#1e3a8a'
    g.fillRect(0, 0, 512, 128)
    g.fillStyle = '#facc15'
    g.fillRect(0, 0, 512, 14)
    g.fillRect(0, 114, 512, 14)
    g.fillStyle = '#ffffff'
    g.font = '900 66px "PingFang TC", "Noto Sans TC", system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('FINISH 🏁 終點', 256, 66)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createLaneNumberMesh(num: number) {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const g = c.getContext('2d')
  if (g) {
    g.clearRect(0, 0, 128, 128)
    g.fillStyle = 'rgba(255,255,255,0.85)'
    g.font = '900 84px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(`${num}`, 64, 68)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.4),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.rotation.z = -Math.PI / 2
  return mesh
}

function createPodiumBadge(label: string) {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = 'rgba(15,23,42,0.75)'
    g.beginPath()
    g.arc(64, 64, 52, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#ffffff'
    g.font = '900 72px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(label, 64, 68)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), new THREE.MeshBasicMaterial({ map: tex, transparent: true }))
}
