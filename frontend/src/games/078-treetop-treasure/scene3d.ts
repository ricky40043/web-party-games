import * as THREE from 'three'
import { three } from '@/sdk'
import { ARENA, GROUND_Y, PLATFORMS, type TreasureKind } from './logic'

/** logic 1 px = 3D 0.02 單位；遊戲平面在 z = 0（側視），判定與畫面完全一致 */
export const K = 0.02
export function wx(x: number) {
  return (x - (ARENA.left + ARENA.right) / 2) * K
}
export function wy(y: number) {
  return (GROUND_Y - y) * K
}

const ARENA_W = (ARENA.right - ARENA.left) * K

export interface ChestRig {
  kind: TreasureKind
  group: THREE.Group
  spin: THREE.Group
  lid?: THREE.Group
  beam: THREE.Mesh
  beamMat: THREE.MeshBasicMaterial
}

export interface TreetopSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  makeChest(kind: TreasureKind): ChestRig
  updateAmbient(dt: number, t: number, rush: boolean): void
}

function toonMat(color: number, roughness = 0.65, metalness = 0.05) {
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
 * 建立 078 樹頂尋寶 Low Poly 3D 場景（側視）：巨大低多邊形樹、4 層樹枝平台、森林遠景。
 */
export function buildTreetopScene(random: () => number): TreetopSceneRefs {
  const root = new THREE.Group()

  // ── 1. 草地、遠景山丘與森林 ──
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(260, 200), toonMat(0x6fcf6a, 0.92))
  grass.rotation.x = -Math.PI / 2
  grass.position.y = -0.03
  grass.receiveShadow = true
  root.add(grass)
  const lawn = new THREE.Mesh(new THREE.BoxGeometry(ARENA_W + 1, 0.3, 4), toonMat(0x8fdc6b, 0.9))
  lawn.position.set(0, -0.15, 0)
  lawn.receiveShadow = true
  root.add(lawn)

  const hillMat = toonMat(0x4ade80, 0.9)
  for (const [hx, hz, hr, hh] of [
    [-40, -50, 24, 12],
    [-8, -60, 28, 15],
    [28, -55, 26, 13],
    [52, -42, 20, 10],
  ]) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(hr, 1), hillMat)
    hill.scale.set(1.2, hh / hr, 0.9)
    hill.position.set(hx, -2, hz)
    root.add(hill)
  }
  for (let i = 0; i < 22; i++) {
    const tx = -46 + i * 4.4 + (random() - 0.5) * 2
    root.add(three.createTree(tx, -18 - random() * 14, 1.6 + random() * 1.4))
  }

  // ── 2. 巨樹：粗樹幹 + 分枝 + 大樹冠（都在遊戲平面後方，不遮擋角色） ──
  const barkMat = toonMat(0x8b5a2b, 0.85)
  const barkDark = toonMat(0x6b4423, 0.9)
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.6, 17, 8), barkMat)
  trunk.position.set(0, 8.5, -3.2)
  trunk.castShadow = true
  trunk.userData.skipDetailedPbr = true // 樹皮不要變成木板
  root.add(trunk)
  for (let k = 0; k < 5; k++) {
    const rootM = new THREE.Mesh(new THREE.ConeGeometry(0.8, 3, 5), barkDark)
    const a = (k / 5) * Math.PI * 2
    rootM.position.set(Math.cos(a) * 2.2, 0.6, -3.2 + Math.sin(a) * 1.4)
    rootM.rotation.z = Math.cos(a) * 0.9
    rootM.rotation.x = -Math.sin(a) * 0.9
    root.add(rootM)
  }
  // 斜向大枝
  for (const [sx, y, len, rz] of [
    [-1, 6, 12, 1.15],
    [1, 6.5, 12, -1.15],
    [-1, 10.5, 9, 1.0],
    [1, 11, 9, -1.0],
  ] as [number, number, number, number][]) {
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, len, 6), barkMat)
    limb.userData.skipDetailedPbr = true
    limb.position.set(sx * len * 0.42, y + 1.5, -2.6)
    limb.rotation.z = rz
    root.add(limb)
  }

  const leafMats = [toonMat(0x3b8f4c, 0.75), toonMat(0x4fb35e, 0.72), toonMat(0x78d968, 0.7)]
  const canopy: { mesh: THREE.Mesh; base: THREE.Vector3; phase: number }[] = []
  const clusters: [number, number, number, number, number][] = [
    // x, y, z, r, mat
    [0, 17.5, -5, 6.2, 0],
    [-8.5, 15.5, -5.5, 5.2, 0],
    [8.5, 15.5, -5.5, 5.2, 0],
    [-14, 11.5, -6, 4.6, 0],
    [14, 11.5, -6, 4.6, 0],
    [-4.5, 18.5, -4.2, 4.0, 1],
    [4.5, 18.5, -4.2, 4.0, 1],
    [-11, 14, -4.6, 3.6, 1],
    [11, 14, -4.6, 3.6, 1],
    [0, 20, -3.6, 3.2, 2],
    [-16.5, 8.5, -5, 3.2, 1],
    [16.5, 8.5, -5, 3.2, 1],
    [-7, 9, -6.5, 4.4, 0],
    [7, 9, -6.5, 4.4, 0],
  ]
  for (const [cx, cy, cz, cr, mi] of clusters) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(cr, 1), leafMats[mi])
    m.position.set(cx, cy, cz - 1.5)
    m.scale.set(1.15, 0.85, 0.8)
    m.castShadow = false
    m.receiveShadow = true
    root.add(m)
    canopy.push({ mesh: m, base: m.position.clone(), phase: random() * 6 })
  }

  // ── 3. 樹枝平台（與 logic 的單向平台一一對應） ──
  const branchMat = toonMat(0xa86b3c, 0.8)
  const branchTop = toonMat(0x7cc35a, 0.8)
  const perchMat = toonMat(0xd9a441, 0.6, 0.2)
  const leafTuft = new THREE.DodecahedronGeometry(0.55, 0)
  for (const pl of PLATFORMS) {
    if (pl.isGround) continue
    const w = pl.w * K
    const cx = wx(pl.x + pl.w / 2)
    const topY = wy(pl.y)
    const g = new THREE.Group()
    g.position.set(cx, topY, 0)
    const branch = new THREE.Mesh(new THREE.BoxGeometry(w, 0.38, 1.5), pl.isCrownPerch ? perchMat : branchMat)
    branch.position.y = -0.19
    branch.castShadow = true
    branch.receiveShadow = true
    g.add(branch)
    // 苔蘚頂面（讓「可站的面」一眼看出來）
    const moss = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.08, 1.4), branchTop)
    moss.position.y = 0.02
    moss.receiveShadow = true
    g.add(moss)
    // 末端葉叢
    for (const side of [-1, 1]) {
      const tuft = new THREE.Mesh(leafTuft, leafMats[2])
      tuft.position.set(side * (w / 2 + 0.1), 0.05, 0.3)
      tuft.scale.set(0.9, 0.7, 0.9)
      g.add(tuft)
    }
    // 往後連到巨樹的支撐枝
    const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 2.6, 5), branchMat)
    brace.rotation.x = Math.PI / 2
    brace.position.set(0, -0.3, -1.9)
    g.add(brace)
    if (pl.isCrownPerch) {
      // 王座台：金色鳥巢邊框
      const nest = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.12, 4, 10), perchMat)
      nest.rotation.x = Math.PI / 2
      nest.position.set(0, 0.1, -0.4)
      g.add(nest)
    }
    root.add(g)
  }

  // 地面小花
  const flowerGeo = new THREE.DodecahedronGeometry(0.18, 0)
  const flowerColors = [0xff6b9d, 0xffd93d, 0xffffff, 0x74c0fc]
  for (let i = 0; i < 30; i++) {
    const f = new THREE.Mesh(flowerGeo, toonMat(flowerColors[i % 4], 0.5))
    f.position.set((random() - 0.5) * (ARENA_W + 4), 0.12, -1.2 - random() * 6)
    root.add(f)
  }

  // 白雲
  const clouds: { mesh: THREE.Group; speed: number }[] = []
  const cloudMat = toonMat(0xffffff, 0.9)
  for (let i = 0; i < 8; i++) {
    const cg = new THREE.Group()
    for (let k = 0; k < 3; k++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(k === 1 ? 2 : 1.4, 1), cloudMat)
      puff.position.set((k - 1) * 1.7, k === 1 ? 0.4 : 0, 0)
      puff.scale.set(1.2, 0.7, 0.9)
      cg.add(puff)
    }
    cg.position.set(-55 + i * 14, 22 + (i % 3) * 3, -30 - (i % 2) * 8)
    root.add(cg)
    clouds.push({ mesh: cg, speed: 0.6 + (i % 3) * 0.3 })
  }

  // ── 4. 寶物共用素材 ──
  const glowTex = makeGlowTexture()
  const woodMat = toonMat(0xb07a45, 0.75)
  const woodBand = toonMat(0x5c3b1e, 0.8)
  const goldBox = new THREE.MeshStandardMaterial({ color: 0xffc933, emissive: 0xffa500, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.55, flatShading: true })
  const goldBand = toonMat(0xfff1a8, 0.3, 0.6)
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffd43b, emissive: 0xffa500, emissiveIntensity: 0.5, roughness: 0.25, metalness: 0.6, flatShading: true })
  const gemRed = toonMat(0xe63946, 0.2, 0.2)
  const boxGeo = new THREE.BoxGeometry(0.9, 0.5, 0.65)
  const lidGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.9, 6, 1, false, 0, Math.PI)
  lidGeo.rotateZ(Math.PI / 2)
  const bandGeo = new THREE.BoxGeometry(0.1, 0.52, 0.67)
  const lockGeo = new THREE.BoxGeometry(0.16, 0.18, 0.06)
  const crownBandGeo = new THREE.CylinderGeometry(0.48, 0.42, 0.32, 8, 1, true)
  const spikeGeo = new THREE.ConeGeometry(0.12, 0.34, 4)
  const gemGeo = new THREE.OctahedronGeometry(0.09, 0)
  const beamGeo = new THREE.CylinderGeometry(0.35, 0.6, 4, 8, 1, true)
  beamGeo.translate(0, 2, 0)
  const glowMats: Record<TreasureKind, THREE.SpriteMaterial> = {
    wood: new THREE.SpriteMaterial({ map: glowTex, color: 0xffe8b0, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }),
    gold: new THREE.SpriteMaterial({ map: glowTex, color: 0xffd166, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }),
    crown: new THREE.SpriteMaterial({ map: glowTex, color: 0xffe066, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }),
  }
  const labelMats: Record<TreasureKind, THREE.SpriteMaterial> = {
    wood: makeLabelMaterial('+15', '#8d5524'),
    gold: makeLabelMaterial('+35', '#f77f00'),
    crown: makeLabelMaterial('+60', '#e63946'),
  }

  // ── 5. 頒獎台 ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 95))
  root.add(podium.group)

  // ── 6. 相機：正側面，ARENA 頂端到地面落在倒數條與底部排名條之間 ──
  const fov = 40
  const screenTop = 96
  const screenBot = 972
  const yTop = wy(ARENA.top)
  const yBot = wy(GROUND_Y + 15)
  const visH = ((yTop - yBot) * 1080) / (screenBot - screenTop)
  const dist = visH / 2 / Math.tan(THREE.MathUtils.degToRad(fov / 2))
  // 讓 yTop 對齊 screenTop
  const camY = yTop - ((540 - screenTop) / 1080) * visH
  const camLook = new THREE.Vector3(0, camY, 0)
  const camPos = new THREE.Vector3(0, camY, dist)
  const introCamPos = new THREE.Vector3(6, 2.5, dist * 0.45)
  const introCamLook = new THREE.Vector3(0, 4, 0)

  return {
    root,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    makeChest(kind) {
      const group = new THREE.Group()
      const spin = new THREE.Group()
      group.add(spin)
      let lid: THREE.Group | undefined
      if (kind === 'crown') {
        spin.add(new THREE.Mesh(crownBandGeo, crownMat))
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2
          const sp = new THREE.Mesh(spikeGeo, crownMat)
          sp.position.set(Math.cos(a) * 0.43, 0.32, Math.sin(a) * 0.43)
          spin.add(sp)
          const gm = new THREE.Mesh(gemGeo, gemRed)
          gm.position.set(Math.cos(a + 0.6) * 0.47, 0, Math.sin(a + 0.6) * 0.47)
          spin.add(gm)
        }
        spin.scale.setScalar(1.15)
      } else {
        const bodyMat = kind === 'gold' ? goldBox : woodMat
        const bandMat = kind === 'gold' ? goldBand : woodBand
        const box = new THREE.Mesh(boxGeo, bodyMat)
        box.castShadow = true
        spin.add(box)
        for (const bx of [-0.3, 0.3]) {
          const b = new THREE.Mesh(bandGeo, bandMat)
          b.position.x = bx
          spin.add(b)
        }
        lid = new THREE.Group()
        lid.position.set(0, 0.25, -0.32)
        const lm = new THREE.Mesh(lidGeo, bodyMat)
        lm.position.z = 0.32
        lid.add(lm)
        spin.add(lid)
        const lock = new THREE.Mesh(lockGeo, bandMat)
        lock.position.set(0, 0.2, 0.34)
        spin.add(lock)
        spin.scale.setScalar(kind === 'gold' ? 1.15 : 1.0)
        spin.position.y = -0.27
      }
      const glow = new THREE.Sprite(glowMats[kind])
      glow.scale.setScalar(kind === 'crown' ? 2.6 : kind === 'gold' ? 2.1 : 1.4)
      group.add(glow)
      const label = new THREE.Sprite(labelMats[kind])
      label.scale.set(0.84, 0.42, 1)
      label.position.set(0.6, 0.7, 0.4)
      group.add(label)
      const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd966, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
      const beam = new THREE.Mesh(beamGeo, beamMat)
      beam.visible = false
      group.add(beam)
      return { kind, group, spin, lid, beam, beamMat }
    },
    updateAmbient(dt, t, rush) {
      for (const c of clouds) {
        c.mesh.position.x += c.speed * dt
        if (c.mesh.position.x > 60) c.mesh.position.x = -60
      }
      for (const c of canopy) {
        c.mesh.position.x = c.base.x + Math.sin(t * 0.8 + c.phase) * 0.08
        c.mesh.rotation.z = Math.sin(t * 0.6 + c.phase) * 0.02
      }
      leafMats[2].emissive.setHex(rush ? 0x7a5a00 : 0x000000)
      leafMats[2].emissiveIntensity = rush ? 0.3 + 0.2 * Math.sin(t * 6) : 0
    },
  }
}
