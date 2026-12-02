import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { DEEP_LINE, SEA, SURFACE_LINE } from './logic'

/** logic 1 px = 3D 0.02 單位；海域是 z = 0 的垂直平面（側視），判定與畫面完全一致 */
export const K = 0.02
/** 畫面上的水面位置（logic y） */
export const WATER_Y = SEA.top + 26

export function wx(x: number) {
  return (x - (SEA.left + SEA.right) / 2) * K
}
export function wy(y: number) {
  return (SEA.bottom - y) * K
}

const SEA_W = (SEA.right - SEA.left) * K
const SEA_H = (SEA.bottom - SEA.top) * K
const BUBBLE_POOL = 220

export interface BubbleP {
  mesh: THREE.Mesh
  /** logic 座標 */
  x: number
  y: number
  vx: number
  vy: number
  r: number
  age: number
  life: number
}

export interface DiverRig {
  holder: THREE.Group
  turn: THREE.Group
  tankMat: THREE.MeshStandardMaterial
  shield: THREE.Mesh
  shieldMat: THREE.MeshBasicMaterial
  facing: number
}

export interface TreasureRig {
  kind: 'shell' | 'chest' | 'crown'
  group: THREE.Group
  spin: THREE.Object3D
  lid?: THREE.Object3D
}

export interface DiveSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  bubbles: BubbleP[]
  makeDiverGear(hex: string): DiverRig
  makeTreasure(kind: 'shell' | 'chest' | 'crown'): TreasureRig
  makeJelly(): { group: THREE.Group; bell: THREE.Mesh; tentacles: THREE.Mesh[] }
  updateAmbient(dt: number, t: number): void
}

function toonMat(color: number, roughness = 0.6, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

function makeLabelMaterial(text: string, bg: string): THREE.SpriteMaterial {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 64
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = bg
    g.beginPath()
    g.roundRect(10, 12, 108, 40, 20)
    g.fill()
    g.strokeStyle = '#ffffff'
    g.lineWidth = 4
    g.stroke()
    g.fillStyle = '#ffffff'
    g.font = '900 30px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, 64, 33)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
}

function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const g = c.getContext('2d')
  if (g) {
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(0.4, 'rgba(255,255,255,0.45)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * 建立 077 寶藏潛水 Low Poly 3D 水下場景（側視）：藍綠霧、光束、海草、沉船、氣泡粒子。
 */
export function buildDiveScene(players: RosterPlayer[], random: () => number): DiveSceneRefs {
  void players
  const root = new THREE.Group()
  const midX = 0
  const top = wy(SEA.top)

  // ── 1. 水體背景牆（垂直漸層）與三個深度區 ──
  const wallGeo = new THREE.PlaneGeometry(SEA_W + 60, SEA_H + 8, 1, 8)
  const cols: number[] = []
  const pos = wallGeo.attributes.position
  const cTop = new THREE.Color(0x5ce1e6)
  const cMid = new THREE.Color(0x0b72b5)
  const cDeep = new THREE.Color(0x05264d)
  const tmp = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const ty = (pos.getY(i) + (SEA_H + 8) / 2) / (SEA_H + 8) // 0 底 → 1 頂
    if (ty > 0.55) tmp.copy(cMid).lerp(cTop, (ty - 0.55) / 0.45)
    else tmp.copy(cDeep).lerp(cMid, ty / 0.55)
    cols.push(tmp.r, tmp.g, tmp.b)
  }
  wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
  const wall = new THREE.Mesh(wallGeo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }))
  wall.position.set(midX, (SEA_H + 8) / 2 - 4, -9)
  root.add(wall)

  // 水面以上天空區（亮）
  const skyBand = new THREE.Mesh(
    new THREE.PlaneGeometry(SEA_W + 60, 14),
    new THREE.MeshBasicMaterial({ color: 0xbfefff, fog: false }),
  )
  skyBand.position.set(midX, wy(WATER_Y) + 7, -9.05)
  root.add(skyBand)

  // 補給區亮帶（水面 ~ SURFACE_LINE）
  const surfH = (SURFACE_LINE - WATER_Y) * K
  const surfBand = new THREE.Mesh(
    new THREE.PlaneGeometry(SEA_W, surfH),
    new THREE.MeshBasicMaterial({ color: 0xbaffff, transparent: true, opacity: 0.22, depthWrite: false }),
  )
  surfBand.position.set(midX, wy(WATER_Y) - surfH / 2, -0.6)
  root.add(surfBand)

  // 水面（半透明波浪面，從前方延伸到後方）
  const waterGeo = new THREE.PlaneGeometry(SEA_W + 30, 16, 40, 6)
  waterGeo.rotateX(-Math.PI / 2)
  const waterMat = new THREE.MeshBasicMaterial({
    color: 0xa5f3fc,
    transparent: true,
    opacity: 0.6,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: false,
  })
  const water = new THREE.Mesh(waterGeo, waterMat)
  water.position.set(midX, wy(WATER_Y), -6)
  root.add(water)
  const waterBase = Float32Array.from(waterGeo.attributes.position.array as Float32Array)

  // 分區虛線（補給線 / 深海線）
  const dashMatA = new THREE.LineDashedMaterial({ color: 0xbeffff, dashSize: 0.3, gapSize: 0.25, transparent: true, opacity: 0.7 })
  const dashMatB = new THREE.LineDashedMaterial({ color: 0x7dd3fc, dashSize: 0.35, gapSize: 0.3, transparent: true, opacity: 0.45 })
  for (const [ly, mat] of [
    [SURFACE_LINE, dashMatA],
    [DEEP_LINE, dashMatB],
  ] as [number, THREE.LineDashedMaterial][]) {
    const lg = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(wx(SEA.left + 16), wy(ly), -0.3),
      new THREE.Vector3(wx(SEA.right - 16), wy(ly), -0.3),
    ])
    const line = new THREE.Line(lg, mat)
    line.computeLineDistances()
    root.add(line)
  }

  // ── 2. 海底沙地、岩石、珊瑚、海草 ──
  const sand = new THREE.Mesh(new THREE.BoxGeometry(SEA_W + 60, 2, 20), toonMat(0xe9c78f, 0.95))
  sand.position.set(midX, -1, -4)
  sand.receiveShadow = true
  root.add(sand)
  const rockMat = toonMat(0x52627a, 0.9)
  const rockGeo = new THREE.DodecahedronGeometry(1, 0)
  for (let i = 0; i < 16; i++) {
    const r = 0.5 + random() * 1.3
    const rock = new THREE.Mesh(rockGeo, rockMat)
    rock.scale.set(r * 1.3, r * 0.8, r)
    rock.position.set(-SEA_W / 2 - 4 + random() * (SEA_W + 8), 0.1, -2.5 - random() * 5)
    rock.rotation.y = random() * 3
    root.add(rock)
  }
  const coralColors = [0xff6b9d, 0xffa94d, 0xc084fc, 0xff8787]
  const coralGeo = new THREE.ConeGeometry(0.18, 1, 5)
  for (let i = 0; i < 22; i++) {
    const cg = new THREE.Group()
    const mat = toonMat(coralColors[i % coralColors.length], 0.6)
    for (let k = 0; k < 3; k++) {
      const br = new THREE.Mesh(coralGeo, mat)
      const h = 0.6 + random() * 0.8
      br.scale.set(1, h, 1)
      br.position.set((k - 1) * 0.2, h / 2, 0)
      br.rotation.z = (k - 1) * 0.35
      cg.add(br)
    }
    cg.position.set(-SEA_W / 2 + random() * SEA_W, 0, -1.5 - random() * 4)
    root.add(cg)
  }

  // 海草（分段、會搖擺）
  const kelps: { group: THREE.Group; phase: number }[] = []
  const kelpGeo = new THREE.BoxGeometry(0.22, 0.9, 0.08)
  kelpGeo.translate(0, 0.45, 0)
  const kelpMats = [toonMat(0x2f9e44, 0.7), toonMat(0x40c057, 0.7), toonMat(0x1b7a3a, 0.7)]
  for (let i = 0; i < 30; i++) {
    const base = new THREE.Group()
    const segs = 3 + Math.floor(random() * 4)
    let parent: THREE.Object3D = base
    for (let k = 0; k < segs; k++) {
      const seg = new THREE.Mesh(kelpGeo, kelpMats[i % 3])
      if (k > 0) seg.position.y = 0.88
      parent.add(seg)
      parent = seg
    }
    const front = i % 5 === 0
    base.position.set(-SEA_W / 2 - 2 + random() * (SEA_W + 4), 0, front ? 1.5 : -0.8 - random() * 5)
    if (front) base.position.x = (random() < 0.5 ? -1 : 1) * (SEA_W / 2 + 0.3 + random() * 1.2)
    root.add(base)
    kelps.push({ group: base, phase: random() * 6 })
  }

  // 海域左右邊界：堆疊岩柱（潛水員碰到這裡就停住）
  for (const side of [-1, 1]) {
    const colX = side * (SEA_W / 2 + 0.75)
    for (let k = 0; k < 9; k++) {
      const rr = 0.8 + random() * 0.5
      const rock = new THREE.Mesh(rockGeo, rockMat)
      rock.scale.set(rr, rr * 1.3, rr)
      rock.position.set(colX + (random() - 0.5) * 0.4, k * 2.1 + 0.5, -0.2 + (random() - 0.5) * 0.6)
      rock.rotation.set(random() * 3, random() * 3, 0)
      root.add(rock)
    }
  }

  // 深海沉船（背景）
  const wreck = new THREE.Group()
  const woodDark = toonMat(0x5c3b1e, 0.85)
  const woodMid = toonMat(0x7a4f2a, 0.85)
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 1.4, 9, 6, 1, false, 0, Math.PI), woodDark)
  hull.rotation.z = Math.PI / 2
  hull.rotation.y = Math.PI / 2
  hull.position.y = 1.4
  wreck.add(hull)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.25, 3.4), woodMid)
  deck.position.y = 1.45
  wreck.add(deck)
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 6, 6), woodMid)
  mast.position.set(0.8, 4.2, 0)
  mast.rotation.z = 0.35
  wreck.add(mast)
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 2.4), woodDark)
  cabin.position.set(-2.6, 2.3, 0)
  cabin.rotation.z = -0.08
  wreck.add(cabin)
  wreck.position.set(SEA_W * 0.18, 0, -6.5)
  wreck.rotation.set(0, -0.3, -0.12)
  root.add(wreck)

  // ── 3. 光束（從水面斜射，緩慢搖曳） ──
  const rayGeo = new THREE.CylinderGeometry(0.6, 2.4, 16, 6, 1, true)
  rayGeo.translate(0, -8, 0)
  const rayMat = new THREE.MeshBasicMaterial({
    color: 0xe0ffff,
    transparent: true,
    opacity: 0.09,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  })
  const rays: { mesh: THREE.Mesh; phase: number }[] = []
  for (let i = 0; i < 7; i++) {
    const ray = new THREE.Mesh(rayGeo, rayMat)
    ray.position.set(-SEA_W / 2 + 3 + i * (SEA_W / 6.5), wy(WATER_Y), -3 - (i % 3) * 1.5)
    ray.rotation.z = -0.25
    root.add(ray)
    rays.push({ mesh: ray, phase: i * 1.4 })
  }

  // ── 4. 背景小魚群 ──
  const fishGeo = new THREE.ConeGeometry(0.22, 0.7, 4)
  fishGeo.rotateZ(-Math.PI / 2)
  const tailGeo = new THREE.ConeGeometry(0.16, 0.3, 3)
  tailGeo.rotateZ(Math.PI / 2)
  tailGeo.translate(-0.45, 0, 0)
  const fishColors = [0xffd43b, 0xff922b, 0x74c0fc, 0xf783ac]
  const fishes: { group: THREE.Group; speed: number; y: number; phase: number }[] = []
  for (let i = 0; i < 10; i++) {
    const fg = new THREE.Group()
    const mat = toonMat(fishColors[i % 4], 0.5)
    fg.add(new THREE.Mesh(fishGeo, mat), new THREE.Mesh(tailGeo, mat))
    const dir = i % 2 === 0 ? 1 : -1
    fg.rotation.y = dir > 0 ? 0 : Math.PI
    const y = wy(SURFACE_LINE + 70 + (i % 5) * 90)
    fg.position.set(-SEA_W / 2 + random() * SEA_W, y, -2.5 - (i % 3) * 1.6)
    root.add(fg)
    fishes.push({ group: fg, speed: dir * (0.6 + (i % 3) * 0.3), y, phase: random() * 6 })
  }

  // ── 5. 氣泡粒子池 ──
  const bubbleGeo = new THREE.IcosahedronGeometry(1, 0)
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: 0xe0f7ff,
    transparent: true,
    opacity: 0.55,
    roughness: 0.1,
    metalness: 0.2,
    emissive: 0x99e9ff,
    emissiveIntensity: 0.25,
    flatShading: true,
    depthWrite: false,
  })
  const bubbles: BubbleP[] = []
  for (let i = 0; i < BUBBLE_POOL; i++) {
    const mesh = new THREE.Mesh(bubbleGeo, bubbleMat)
    mesh.visible = false
    root.add(mesh)
    bubbles.push({ mesh, x: 0, y: 0, vx: 0, vy: 0, r: 0, age: 0, life: 0 })
  }

  // ── 6. 寶物、水母、潛水裝備共用素材 ──
  const glowTex = makeGlowTexture()
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc933, emissive: 0xffa500, emissiveIntensity: 0.45, roughness: 0.3, metalness: 0.55, flatShading: true })
  const gemRed = toonMat(0xef4444, 0.2, 0.2)
  const gemBlue = new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x22d3ee, emissiveIntensity: 0.6, roughness: 0.15, flatShading: true })
  const shellMat = toonMat(0xffc9a8, 0.5)
  const pearlMat = new THREE.MeshStandardMaterial({ color: 0xfffdf5, emissive: 0xfff1c9, emissiveIntensity: 0.35, roughness: 0.15, metalness: 0.3 })
  const chestWood = toonMat(0x8b5a2b, 0.75)
  const chestBand = toonMat(0xd4a017, 0.35, 0.5)
  const shellGeo = new THREE.SphereGeometry(0.45, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)
  const pearlGeo = new THREE.IcosahedronGeometry(0.2, 1)
  const chestGeo = new THREE.BoxGeometry(0.9, 0.5, 0.6)
  const lidGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 6, 1, false, 0, Math.PI)
  lidGeo.rotateZ(Math.PI / 2)
  const bandGeo = new THREE.BoxGeometry(0.1, 0.52, 0.62)
  const crownBandGeo = new THREE.CylinderGeometry(0.45, 0.4, 0.3, 8, 1, true)
  const spikeGeo = new THREE.ConeGeometry(0.11, 0.32, 4)
  const gemGeo = new THREE.OctahedronGeometry(0.09, 0)
  const glowMats = {
    shell: new THREE.SpriteMaterial({ map: glowTex, color: 0xfff1c9, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
    chest: new THREE.SpriteMaterial({ map: glowTex, color: 0x38bdf8, transparent: true, opacity: 0.65, depthWrite: false, blending: THREE.AdditiveBlending }),
    crown: new THREE.SpriteMaterial({ map: glowTex, color: 0xffd166, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }),
  }
  const labelMats = {
    shell: makeLabelMaterial('+15', '#b45309'),
    chest: makeLabelMaterial('+35', '#0369a1'),
    crown: makeLabelMaterial('+60', '#d97706'),
  }

  const jellyBellGeo = new THREE.SphereGeometry(0.68, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.62)
  const jellyMat = new THREE.MeshStandardMaterial({
    color: 0xf0abfc,
    emissive: 0xe879f9,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.8,
    roughness: 0.2,
    flatShading: true,
    side: THREE.DoubleSide,
  })
  const tentGeo = new THREE.CylinderGeometry(0.035, 0.015, 0.9, 4)
  tentGeo.translate(0, -0.45, 0)
  const tentMat = new THREE.MeshBasicMaterial({ color: 0xf5d0fe, transparent: true, opacity: 0.85 })
  const jellyGlow = new THREE.SpriteMaterial({ map: glowTex, color: 0xe879f9, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending })

  const tankGeo = new THREE.CapsuleGeometry(0.16, 0.5, 3, 6)
  const maskGeo = new THREE.BoxGeometry(0.16, 0.22, 0.5)
  const maskMat = new THREE.MeshStandardMaterial({ color: 0x67e8f9, roughness: 0.1, metalness: 0.4, transparent: true, opacity: 0.8 })
  const snorkelGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.6, 5)
  const snorkelMat = toonMat(0xfde047, 0.4)
  const shieldGeo = new THREE.IcosahedronGeometry(0.95, 1)

  // ── 7. 頒獎台（設在遠方海灘小島） ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 95))
  root.add(podium.group)

  // ── 8. 相機：正側面，整個海域落在倒數條與底部排名條之間 ──
  const fov = 40
  const screenTop = 98
  const screenBot = 978
  const visH = (SEA_H * 1080) / (screenBot - screenTop)
  const dist = visH / 2 / Math.tan(THREE.MathUtils.degToRad(fov / 2))
  const centerScreen = (screenTop + screenBot) / 2
  // 讓 SEA.top..bottom 對齊上面兩條螢幕線：相機中心對應 540px
  const seaMidY = SEA_H / 2
  const camY = seaMidY + ((centerScreen - 540) / 1080) * visH
  const camLook = new THREE.Vector3(0, camY, 0)
  const camPos = new THREE.Vector3(0, camY, dist)
  const introCamPos = new THREE.Vector3(-4, top + 3, dist * 0.55)
  const introCamLook = new THREE.Vector3(0, wy(SURFACE_LINE), 0)

  return {
    root,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    bubbles,
    makeDiverGear(hex: string) {
      const holder = new THREE.Group()
      const turn = new THREE.Group()
      holder.add(turn)
      const tankMat = toonMat(new THREE.Color(hex).getHex(), 0.4, 0.3)
      tankMat.emissive = new THREE.Color(0x000000)
      const tank = new THREE.Mesh(tankGeo, tankMat)
      tank.position.set(-0.36, 0.12, 0)
      tank.rotation.z = 0.1
      turn.add(tank)
      const mask = new THREE.Mesh(maskGeo, maskMat)
      mask.position.set(0.42, 0.42, 0)
      turn.add(mask)
      const snorkel = new THREE.Mesh(snorkelGeo, snorkelMat)
      snorkel.position.set(0.2, 0.72, 0.2)
      snorkel.rotation.z = -0.2
      turn.add(snorkel)
      const shieldMat = new THREE.MeshBasicMaterial({ color: 0xff595e, transparent: true, opacity: 0.25, depthWrite: false })
      const shield = new THREE.Mesh(shieldGeo, shieldMat)
      shield.visible = false
      holder.add(shield)
      return { holder, turn, tankMat, shield, shieldMat, facing: 1 }
    },
    makeTreasure(kind) {
      const group = new THREE.Group()
      const spin = new THREE.Group()
      group.add(spin)
      let lid: THREE.Object3D | undefined
      if (kind === 'shell') {
        const bottom = new THREE.Mesh(shellGeo, shellMat)
        bottom.rotation.x = Math.PI
        bottom.scale.set(1, 0.45, 1)
        const topShell = new THREE.Mesh(shellGeo, shellMat)
        topShell.scale.set(1, 0.5, 1)
        topShell.position.set(-0.05, 0.02, 0)
        topShell.rotation.z = 0.55
        const pearl = new THREE.Mesh(pearlGeo, pearlMat)
        pearl.position.set(0.05, 0.12, 0)
        spin.add(bottom, topShell, pearl)
        spin.scale.setScalar(1.15)
        lid = topShell
      } else if (kind === 'chest') {
        const box = new THREE.Mesh(chestGeo, chestWood)
        const lidG = new THREE.Group()
        const lidM = new THREE.Mesh(lidGeo, chestWood)
        lidG.add(lidM)
        lidG.position.set(0, 0.25, -0.0)
        for (const bx of [-0.3, 0.3]) {
          const b = new THREE.Mesh(bandGeo, chestBand)
          b.position.x = bx
          spin.add(b)
        }
        const gem = new THREE.Mesh(gemGeo, gemBlue)
        gem.scale.setScalar(1.6)
        gem.position.set(0, 0.42, 0)
        spin.add(box, lidG, gem)
        lid = lidG
        spin.position.y = -0.05
      } else {
        const band = new THREE.Mesh(crownBandGeo, goldMat)
        spin.add(band)
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2
          const sp = new THREE.Mesh(spikeGeo, goldMat)
          sp.position.set(Math.cos(a) * 0.4, 0.3, Math.sin(a) * 0.4)
          spin.add(sp)
          const gm = new THREE.Mesh(gemGeo, gemRed)
          gm.position.set(Math.cos(a + 0.6) * 0.44, 0, Math.sin(a + 0.6) * 0.44)
          spin.add(gm)
        }
        spin.scale.setScalar(1.15)
      }
      const glow = new THREE.Sprite(glowMats[kind])
      glow.scale.setScalar(kind === 'crown' ? 2.4 : kind === 'chest' ? 1.9 : 1.5)
      group.add(glow)
      if (kind !== 'shell') {
        const label = new THREE.Sprite(labelMats[kind])
        label.scale.set(0.8, 0.4, 1)
        label.position.set(0.55, 0.7, 0.3)
        group.add(label)
      }
      return { kind, group, spin, lid }
    },
    makeJelly() {
      const group = new THREE.Group()
      const bell = new THREE.Mesh(jellyBellGeo, jellyMat)
      bell.position.y = -0.2
      group.add(bell)
      const glow = new THREE.Sprite(jellyGlow)
      glow.scale.setScalar(2.6)
      group.add(glow)
      const tentacles: THREE.Mesh[] = []
      for (let k = 0; k < 5; k++) {
        const t = new THREE.Mesh(tentGeo, tentMat)
        t.position.set((k - 2) * 0.2, -0.15, ((k % 2) - 0.5) * 0.25)
        group.add(t)
        tentacles.push(t)
      }
      return { group, bell, tentacles }
    },
    updateAmbient(dt, t) {
      // 水面波浪
      const arr = waterGeo.attributes.position.array as Float32Array
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] = waterBase[i + 1] + Math.sin(waterBase[i] * 0.7 + t * 2.6) * 0.08 + Math.cos(waterBase[i + 2] * 0.9 + t * 1.8) * 0.05
      }
      waterGeo.attributes.position.needsUpdate = true
      for (const k of kelps) {
        let seg: THREE.Object3D | undefined = k.group.children[0]
        let d = 0
        while (seg) {
          seg.rotation.z = Math.sin(t * 1.3 + k.phase + d * 0.6) * 0.18
          seg = seg.children[0]
          d++
        }
      }
      for (const r of rays) {
        r.mesh.rotation.z = -0.25 + Math.sin(t * 0.45 + r.phase) * 0.06
        ;(r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.09
      }
      for (const f of fishes) {
        f.group.position.x += f.speed * dt
        if (f.group.position.x > SEA_W / 2 + 4) f.group.position.x = -SEA_W / 2 - 4
        if (f.group.position.x < -SEA_W / 2 - 4) f.group.position.x = SEA_W / 2 + 4
        f.group.position.y = f.y + Math.sin(t * 2 + f.phase) * 0.2
      }
    },
  }
}
