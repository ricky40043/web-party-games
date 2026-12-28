import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { ARENA_BOTTOM, ARENA_LEFT, ARENA_RIGHT, ARENA_TOP, CX, CY } from './logic'

/** 邏輯座標（px）→ 世界座標（公尺）比例 */
export const WS = 1 / 60
export const FIELD_W = (ARENA_RIGHT - ARENA_LEFT) * WS
export const FIELD_D = (ARENA_BOTTOM - ARENA_TOP) * WS
export const CHAR_SCALE = 1.18
export const RING_SEGS = 40
export const MAX_HEATERS = 3

export function toWorldX(lx: number) {
  return (lx - CX) * WS
}
export function toWorldZ(ly: number) {
  return (ly - CY) * WS
}

function toonMat(color: number, roughness = 0.6, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 一座暖爐／營火：安全圈（依半徑縮放）＋石圈木柴火焰（固定大小）＋暖光 */
export interface HeaterRig {
  group: THREE.Group
  zone: THREE.Group
  zoneMat: THREE.MeshBasicMaterial
  edgeMat: THREE.MeshBasicMaterial
  dashes: THREE.Group
  core: THREE.Group
  flameOuter: THREE.Mesh
  flameMid: THREE.Mesh
  flameInner: THREE.Mesh
  halo: THREE.Sprite
  light: THREE.PointLight
  heaterId: number
  bornAt: number
}

export interface PlayerFxRig {
  chillGeo: THREE.RingGeometry
  chillRing: THREE.Mesh
  chillMat: THREE.MeshBasicMaterial
  warmRing: THREE.Mesh
  iceBlock: THREE.Mesh
}

export interface ColdFrontSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  heaters: HeaterRig[]
  playerFx: Map<string, PlayerFxRig>
  fogBand: THREE.Group
  fogMats: THREE.MeshBasicMaterial[]
  fogTex: THREE.CanvasTexture
  haze: THREE.Mesh
  hazeMat: THREE.MeshBasicMaterial
  snowMat: THREE.MeshStandardMaterial
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  /** 更新飄雪：windX 為每秒水平位移（公尺），fall 為落下速度倍率 */
  updateSnow(dt: number, t: number, windX: number, fall: number, streak: boolean): void
}

function makeGradientTexture(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w = 256, h = 256) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (g) draw(g, w, h)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createPine(x: number, z: number, s: number, trunkMat: THREE.Material, leafMat: THREE.Material, capMat: THREE.Material) {
  const g = new THREE.Group()
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.0, 6), trunkMat)
  trunk.position.y = 0.5
  g.add(trunk)
  for (const [r, h, y] of [
    [1.5, 1.6, 1.4],
    [1.15, 1.4, 2.3],
    [0.8, 1.2, 3.1],
  ]) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), leafMat)
    leaf.position.y = y
    g.add(leaf)
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, h * 0.4, 7), capMat)
    cap.position.y = y + h * 0.32
    g.add(cap)
  }
  g.position.set(x, 0, z)
  g.scale.setScalar(s)
  g.traverse((o) => (o.castShadow = true))
  return g
}

/**
 * 082 寒流來襲：雪原場地、營火暖爐（發光火焰＋暖光暈）、掃過場地的藍白雪霧帶
 */
export function buildColdFrontScene(players: RosterPlayer[]): ColdFrontSceneRefs {
  const root = new THREE.Group()

  // ── 1. 雪原 ──
  const snowMat = toonMat(0xf2f8ff, 0.92)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), snowMat)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.3
  ground.receiveShadow = true
  root.add(ground)
  const hillMat = toonMat(0xe2edf9, 0.9)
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

  // 場地雪面（略高的平台，冷暖對比時會被染藍）
  const fieldMat = new THREE.MeshStandardMaterial({ color: 0xf5fbff, roughness: 0.85, metalness: 0.02 })
  const field = new THREE.Mesh(new THREE.BoxGeometry(FIELD_W, 0.3, FIELD_D), fieldMat)
  field.position.y = -0.15
  field.receiveShadow = true
  root.add(field)
  // 雪坡起伏：頂端（.025）必須低於暖圈光暈（.03 起），否則會蓋住半個暖圈
  const driftGeo = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)
  const driftMat = toonMat(0xffffff, 0.9)
  for (const [x, z, sx, sz] of [
    [-8.3, -3.6, 5.2, 1.8],
    [8, 4.4, 6, 2.1],
    [6.5, -4.5, 4, 1.4],
    [-6, 5, 3.6, 1.2],
  ]) {
    const d = new THREE.Mesh(driftGeo, driftMat)
    d.scale.set(sx, 0.045, sz)
    d.position.set(x, -0.02, z)
    d.receiveShadow = true
    d.userData.groundRound = true
    root.add(d)
  }

  // 場地邊框：矮木樁＋藍白繩
  const postGeo = new THREE.CylinderGeometry(0.1, 0.13, 0.9, 6)
  const postMat = toonMat(0x8b5a2b, 0.75)
  const capGeo = new THREE.SphereGeometry(0.17, 6, 4)
  const hw = FIELD_W / 2 + 0.35
  const hd = FIELD_D / 2 + 0.35
  const spots: [number, number][] = []
  const nx = Math.round((hw * 2) / 2.2)
  const nz = Math.round((hd * 2) / 2.2)
  for (let i = 0; i <= nx; i++) {
    const x = -hw + (i / nx) * hw * 2
    spots.push([x, -hd], [x, hd])
  }
  for (let i = 1; i < nz; i++) {
    const z = -hd + (i / nz) * hd * 2
    spots.push([-hw, z], [hw, z])
  }
  const posts = new THREE.InstancedMesh(postGeo, postMat, spots.length)
  const caps = new THREE.InstancedMesh(capGeo, snowMat, spots.length)
  const tmp = new THREE.Object3D()
  spots.forEach(([x, z], i) => {
    tmp.position.set(x, 0.45, z)
    tmp.updateMatrix()
    posts.setMatrixAt(i, tmp.matrix)
    tmp.position.y = 0.92
    tmp.updateMatrix()
    caps.setMatrixAt(i, tmp.matrix)
  })
  posts.castShadow = true
  root.add(posts, caps)
  const ropeMat = toonMat(0x7dd3fc, 0.5)
  for (const [x, z, w, d] of [
    [0, -hd, hw * 2, 0.06],
    [0, hd, hw * 2, 0.06],
    [-hw, 0, 0.06, hd * 2],
    [hw, 0, 0.06, hd * 2],
  ]) {
    const rope = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), ropeMat)
    rope.position.set(x, 0.7, z)
    root.add(rope)
  }

  // ── 2. 場外雪松、雪堆 ──
  const trunkMat = toonMat(0x5c3a21, 0.8)
  const leafMat = toonMat(0x1e5c4a, 0.8)
  const capMat = toonMat(0xf0f9ff, 0.8)
  for (const [x, z, s] of [
    [-19.5, -10, 1.1],
    [-22.5, -2, 0.95],
    [-21, 5.5, 1.05],
    [19.5, -10, 1.1],
    [22.5, -1, 0.95],
    [21, 6, 1.05],
    [-11, -12.5, 0.95],
    [-3, -13.5, 1.1],
    [5, -13, 1.0],
    [12.5, -12.5, 1.05],
    [-26, -13, 1.25],
    [26, -13, 1.2],
  ]) {
    root.add(createPine(x, z, s, trunkMat, leafMat, capMat))
  }
  const moundGeo = new THREE.DodecahedronGeometry(0.9, 1)
  for (let i = 0; i < 16; i++) {
    const side = i % 2 === 0 ? -1 : 1
    const m = new THREE.Mesh(moundGeo, driftMat)
    m.position.set(side * (hw + 1.4 + (i % 3) * 0.5), -0.2, -hd + (i / 15) * hd * 2)
    m.scale.set(1.3, 0.55, 1)
    root.add(m)
  }

  // ── 3. 暖爐池（最多 3 座；暖光 PointLight 常駐避免著色器重編）──
  const zoneTex = makeGradientTexture((g, w, h) => {
    const grad = g.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w / 2)
    grad.addColorStop(0, 'rgba(255, 224, 115, 0.95)')
    grad.addColorStop(0.5, 'rgba(255, 148, 56, 0.6)')
    grad.addColorStop(0.86, 'rgba(255, 102, 42, 0.38)')
    grad.addColorStop(1, 'rgba(255, 90, 35, 0.12)')
    g.fillStyle = grad
    g.fillRect(0, 0, w, h)
  })
  const haloTex = makeGradientTexture((g, w, h) => {
    const grad = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2)
    grad.addColorStop(0, 'rgba(255, 236, 160, 0.95)')
    grad.addColorStop(0.35, 'rgba(255, 170, 60, 0.55)')
    grad.addColorStop(1, 'rgba(255, 120, 40, 0)')
    g.fillStyle = grad
    g.fillRect(0, 0, w, h)
  })
  const zoneGeo = new THREE.CircleGeometry(1, 40)
  const edgeGeo = new THREE.RingGeometry(0.965, 1.0, 56)
  const dashGeo = new THREE.BoxGeometry(0.14, 0.02, 0.025)
  const stoneGeo = new THREE.DodecahedronGeometry(0.16, 0)
  const stoneMats = [toonMat(0x64748b, 0.8), toonMat(0x475569, 0.8)]
  const logGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.8, 6)
  const logMat = toonMat(0x7c3f1d, 0.8)
  const flameOuterGeo = new THREE.ConeGeometry(0.34, 1.0, 7)
  const flameMidGeo = new THREE.ConeGeometry(0.23, 0.72, 7)
  const flameInnerGeo = new THREE.ConeGeometry(0.12, 0.42, 6)
  const flameOuterMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xff4500, emissiveIntensity: 1.4, flatShading: true })
  const flameMidMat = new THREE.MeshStandardMaterial({ color: 0xffb703, emissive: 0xffa000, emissiveIntensity: 1.5, flatShading: true })
  const flameInnerMat = new THREE.MeshStandardMaterial({ color: 0xfff5cc, emissive: 0xfff0b0, emissiveIntensity: 1.6, flatShading: true })
  const heaters: HeaterRig[] = []
  for (let i = 0; i < MAX_HEATERS; i++) {
    const group = new THREE.Group()
    const zone = new THREE.Group()
    const zoneMat = new THREE.MeshBasicMaterial({ map: zoneTex, transparent: true, opacity: 0.85, depthWrite: false })
    const disc = new THREE.Mesh(zoneGeo, zoneMat)
    disc.rotation.x = -Math.PI / 2
    disc.position.y = 0.03
    zone.add(disc)
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xff8030, transparent: true, opacity: 0.9, depthWrite: false })
    const edge = new THREE.Mesh(edgeGeo, edgeMat)
    edge.rotation.x = -Math.PI / 2
    edge.position.y = 0.04
    zone.add(edge)
    group.add(zone)
    // 旋轉暖光虛線內環（半徑另外設定，不受縮放影響粗細）
    const dashes = new THREE.Group()
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xfff0b4, transparent: true, opacity: 0.8, depthWrite: false })
    for (let k = 0; k < 28; k++) {
      const m = new THREE.Mesh(dashGeo, dashMat)
      const a = (k / 28) * Math.PI * 2
      m.position.set(Math.cos(a), 0.05, Math.sin(a))
      m.rotation.y = -a + Math.PI / 2
      dashes.add(m)
    }
    group.add(dashes)

    const core = new THREE.Group()
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      const s = new THREE.Mesh(stoneGeo, stoneMats[k % 2])
      s.position.set(Math.cos(a) * 0.44, 0.08, Math.sin(a) * 0.38)
      s.castShadow = true
      core.add(s)
    }
    for (const r of [0.7, -0.7]) {
      const log = new THREE.Mesh(logGeo, logMat)
      log.rotation.set(Math.PI / 2, 0, r)
      log.position.y = 0.12
      log.castShadow = true
      core.add(log)
    }
    const flameOuter = new THREE.Mesh(flameOuterGeo, flameOuterMat)
    flameOuter.position.y = 0.6
    const flameMid = new THREE.Mesh(flameMidGeo, flameMidMat)
    flameMid.position.y = 0.48
    const flameInner = new THREE.Mesh(flameInnerGeo, flameInnerMat)
    flameInner.position.y = 0.32
    core.add(flameOuter, flameMid, flameInner)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthWrite: false, opacity: 0.8 }))
    halo.scale.set(2.8, 2.8, 1)
    halo.position.y = 0.7
    core.add(halo)
    core.scale.setScalar(1.35)
    group.add(core)

    const light = new THREE.PointLight(0xff9a3c, 0, 9, 1.6)
    light.position.y = 1.4
    group.add(light)

    group.visible = false
    root.add(group)
    heaters.push({
      group,
      zone,
      zoneMat,
      edgeMat,
      dashes,
      core,
      flameOuter,
      flameMid,
      flameInner,
      halo,
      light,
      heaterId: -1,
      bornAt: 0,
    })
  }

  // ── 4. 玩家：受寒進度環、暖圈保護環、結冰冰塊 ──
  const playerFx = new Map<string, PlayerFxRig>()
  const warmGeo = new THREE.RingGeometry(0.72, 0.86, 32)
  const warmMat = new THREE.MeshBasicMaterial({ color: 0xffc446, transparent: true, opacity: 0.85, depthWrite: false })
  const iceGeo = new THREE.BoxGeometry(1.25, 2.3, 1.25)
  const iceMat = new THREE.MeshStandardMaterial({
    color: 0xbfe9ff,
    emissive: 0x7dd3fc,
    emissiveIntensity: 0.25,
    roughness: 0.08,
    metalness: 0.2,
    transparent: true,
    opacity: 0.55,
    flatShading: true,
    depthWrite: false,
  })
  players.forEach((p) => {
    const chillGeo = new THREE.RingGeometry(0.76, 0.92, RING_SEGS, 1, Math.PI / 2, Math.PI * 2)
    const chillMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.95, depthWrite: false })
    const chillRing = new THREE.Mesh(chillGeo, chillMat)
    chillRing.rotation.x = -Math.PI / 2
    chillRing.scale.x = -1
    chillRing.visible = false
    root.add(chillRing)
    const warmRing = new THREE.Mesh(warmGeo, warmMat)
    warmRing.rotation.x = -Math.PI / 2
    warmRing.visible = false
    root.add(warmRing)
    const iceBlock = new THREE.Mesh(iceGeo, iceMat)
    iceBlock.position.y = 1.15
    iceBlock.visible = false
    root.add(iceBlock)
    playerFx.set(p.id, { chillGeo, chillRing, chillMat, warmRing, iceBlock })
  })

  // ── 5. 寒流雪霧帶（低空霧片 + 立體霧牆，沿風向掃過場地）──
  const fogTex = makeGradientTexture(
    (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, w, 0)
      grad.addColorStop(0, 'rgba(220, 240, 255, 0)')
      grad.addColorStop(0.3, 'rgba(225, 243, 255, 0.85)')
      grad.addColorStop(0.5, 'rgba(240, 250, 255, 1)')
      grad.addColorStop(0.7, 'rgba(200, 232, 255, 0.85)')
      grad.addColorStop(1, 'rgba(200, 232, 255, 0)')
      g.fillStyle = grad
      g.fillRect(0, 0, w, h)
      // 霧中雪團
      for (let i = 0; i < 40; i++) {
        const x = (i * 97) % w
        const y = (i * 53) % h
        g.fillStyle = 'rgba(255,255,255,0.35)'
        g.beginPath()
        g.arc(x, y, 6 + (i % 5) * 4, 0, Math.PI * 2)
        g.fill()
      }
    },
    256,
    256,
  )
  fogTex.wrapT = THREE.RepeatWrapping
  const fogBand = new THREE.Group()
  const fogMats: THREE.MeshBasicMaterial[] = []
  const sheetGeo = new THREE.PlaneGeometry(7, FIELD_D + 6)
  for (const y of [0.35, 1.3, 2.4]) {
    const mat = new THREE.MeshBasicMaterial({ map: fogTex, color: 0xdff1ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
    const sheet = new THREE.Mesh(sheetGeo, mat)
    sheet.rotation.x = -Math.PI / 2
    sheet.position.y = y
    fogBand.add(sheet)
    fogMats.push(mat)
  }
  const wallGeo = new THREE.PlaneGeometry(FIELD_D + 6, 4.2)
  for (const dx of [-1.6, 0, 1.6]) {
    const mat = new THREE.MeshBasicMaterial({ map: fogTex, color: 0xcfe8ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
    const wall = new THREE.Mesh(wallGeo, mat)
    wall.rotation.y = Math.PI / 2
    wall.position.set(dx, 2.1, 0)
    fogBand.add(wall)
    fogMats.push(mat)
  }
  fogBand.visible = false
  root.add(fogBand)

  // 暴風雪期間整片場地的冷色薄霧
  const hazeMat = new THREE.MeshBasicMaterial({ color: 0x5aa8e6, transparent: true, opacity: 0, depthWrite: false })
  const haze = new THREE.Mesh(new THREE.PlaneGeometry(FIELD_W + 30, FIELD_D + 24), hazeMat)
  haze.rotation.x = -Math.PI / 2
  haze.position.y = 0.6
  haze.visible = false
  root.add(haze)

  // 飄雪（Points）
  const flakeN = 320
  const flakePos = new Float32Array(flakeN * 3)
  const flakeSpd = new Float32Array(flakeN)
  for (let i = 0; i < flakeN; i++) {
    flakePos[i * 3] = ((i * 97) % 640) / 10 - 32
    flakePos[i * 3 + 1] = ((i * 53) % 160) / 10
    flakePos[i * 3 + 2] = ((i * 71) % 420) / 10 - 22
    flakeSpd[i] = 1.0 + ((i * 31) % 10) / 8
  }
  const flakeGeo = new THREE.BufferGeometry()
  flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3))
  const flakeMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.2, transparent: true, opacity: 0.85, depthWrite: false })
  const flakes = new THREE.Points(flakeGeo, flakeMat)
  flakes.frustumCulled = false
  root.add(flakes)

  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  root.add(podium.group)

  const camLook = new THREE.Vector3(0, 0, 2.0)
  const camPos = new THREE.Vector3(0, 22, 21.5)
  const introCamPos = new THREE.Vector3(18, 27, 30)
  const introCamLook = new THREE.Vector3(0, 0, -1.5)

  return {
    root,
    podium,
    heaters,
    playerFx,
    fogBand,
    fogMats,
    fogTex,
    haze,
    hazeMat,
    snowMat: fieldMat,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    updateSnow(dt, _t, windX, fall, streak) {
      flakeMat.size = streak ? 0.28 : 0.2
      flakeMat.opacity = streak ? 0.95 : 0.85
      if (dt <= 0) return
      for (let i = 0; i < flakeN; i++) {
        const k = i * 3
        flakePos[k + 1] -= flakeSpd[i] * fall * dt
        flakePos[k] += (windX + Math.sin(i) * 0.3) * dt
        if (flakePos[k + 1] < 0) {
          flakePos[k + 1] = 16
        }
        if (flakePos[k] > 32) flakePos[k] -= 64
        else if (flakePos[k] < -32) flakePos[k] += 64
      }
      flakeGeo.attributes.position.needsUpdate = true
    },
  }
}
