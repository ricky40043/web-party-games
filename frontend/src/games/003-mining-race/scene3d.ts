import * as THREE from 'three'
import type { RosterPlayer } from '@/sdk'
import { three } from '@/sdk'

export const SURFACE_Y = 14
export const BLOCK_H = 1.0
export const VISIBLE_ROWS = 11
export const ANCHOR_ROW = 4.2
export const BOTTOM_Y = SURFACE_Y - VISIBLE_ROWS * BLOCK_H // 3.0

const FLAG_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

/** 依深度回傳地層岩土色，越深越偏玄武岩與深紫晶層 */
function stratumColor(depth: number, odd: boolean): number {
  if (depth < 15) return odd ? 0x9b6639 : 0x8a5830
  if (depth < 35) return odd ? 0x7c5438 : 0x6d482f
  if (depth < 70) return odd ? 0x5c5358 : 0x4f474d
  if (depth < 120) return odd ? 0x43485e : 0x383d52
  return odd ? 0x3c2e59 : 0x31244a
}

interface OreVisual {
  color: number
  emissive: number
  emissiveIntensity: number
  metalness: number
  roughness: number
  scale: number
}

const ORE_VISUALS: Record<number, OreVisual> = {
  10: { color: 0xe07a3b, emissive: 0x6b2c0a, emissiveIntensity: 0.25, metalness: 0.35, roughness: 0.4, scale: 0.24 },
  25: { color: 0xdbe6f2, emissive: 0x64748b, emissiveIntensity: 0.35, metalness: 0.65, roughness: 0.25, scale: 0.26 },
  50: { color: 0xffc82c, emissive: 0xd97706, emissiveIntensity: 0.6, metalness: 0.72, roughness: 0.2, scale: 0.3 },
  100: { color: 0x5ee6ff, emissive: 0x06b6d4, emissiveIntensity: 0.95, metalness: 0.25, roughness: 0.1, scale: 0.36 },
}

function toonMat(color: number, roughness = 0.65, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface ShaftSlot {
  group: THREE.Group
  blockMesh: THREE.Mesh
  blockMat: THREE.MeshStandardMaterial
  oreGroup: THREE.Group
  oreMeshes: THREE.Mesh[]
  oreMat: THREE.MeshStandardMaterial
  diamondMesh: THREE.Mesh
  diamondMat: THREE.MeshStandardMaterial
}

export interface DepthMarker {
  sprite: THREE.Sprite
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D | null
  tex: THREE.CanvasTexture
  lastLabel: number
}

export interface ShaftRig {
  playerId: string
  x: number
  shaftW: number
  pickaxe: THREE.Group
  slots: ShaftSlot[]
  beams: THREE.Group[]
  depthMarkers: DepthMarker[]
  flashRing: THREE.Mesh
  flashMat: THREE.MeshBasicMaterial
  flashAge: number
  hitShake: number
}

export interface MineSceneRefs {
  root: THREE.Group
  shafts: Map<string, ShaftRig>
  totalWidth: number
  shaftSpacing: number
  flags: { mesh: THREE.Mesh; phase: number }[]
  clouds: { mesh: THREE.Group; speed: number }[]
  updateAmbient(dt: number, t: number): void
  updateShaft(
    playerId: string,
    depth: number,
    camDepth: number,
    vein: number[],
    dt: number,
    now: number,
  ): void
  triggerOreFlash(playerId: string, colorHex: number): void
  triggerHitShake(playerId: string): void
}

/** 建立 3D Low Poly 十字鎬 */
function createPickaxe(): THREE.Group {
  const g = new THREE.Group()
  const handleMat = toonMat(0x9a5b2c, 0.75)
  const headMat = toonMat(0x94a3b8, 0.3, 0.65)
  const tipMat = toonMat(0xe2e8f0, 0.2, 0.8)

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.15, 6), handleMat)
  handle.position.y = 0.45
  handle.castShadow = true
  g.add(handle)

  // 弧形鎬頭（中段 + 兩側尖端）
  const center = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.16), headMat)
  center.position.y = 0.96
  center.castShadow = true
  g.add(center)

  for (const side of [-1, 1]) {
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.5, 4), tipMat)
    blade.position.set(side * 0.31, 0.91, 0)
    blade.rotation.z = side * -1.85
    blade.castShadow = true
    g.add(blade)
  }

  return g
}

/** 建立可重複使用的深度標尺牌 */
function createDepthMarker(): DepthMarker {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
  const sprite = new THREE.Sprite(mat)
  sprite.scale.set(1.15, 0.56, 1)
  sprite.visible = false
  return { sprite, canvas, ctx, tex, lastLabel: -1 }
}

function updateDepthMarker(m: DepthMarker, depthNum: number) {
  if (m.lastLabel === depthNum) return
  m.lastLabel = depthNum
  const g = m.ctx
  if (!g) return
  g.clearRect(0, 0, 128, 64)
  g.fillStyle = 'rgba(15, 23, 42, 0.82)'
  g.strokeStyle = '#facc15'
  g.lineWidth = 4
  g.beginPath()
  g.roundRect(6, 6, 116, 52, 16)
  g.fill()
  g.stroke()
  g.fillStyle = '#fde047'
  g.font = '900 28px system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(`${depthNum}m`, 64, 33)
  m.tex.needsUpdate = true
}

/** 建立單一橫切面礦坑場景（依 1～8 人動態寬度） */
export function buildMineScene(players: RosterPlayer[], random: () => number): MineSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const shaftSpacing = n <= 4 ? 3.4 : n <= 6 ? 3.1 : 2.85
  const shaftW = shaftSpacing * 0.72
  const totalWidth = Math.max(10, n * shaftSpacing + 2.8)

  // 共用幾何體（節省記憶體與 Draw Calls 準備）
  const blockGeo = new THREE.BoxGeometry(shaftW - 0.14, BLOCK_H - 0.08, 1.55)
  const oreChipGeo = new THREE.DodecahedronGeometry(1, 0)
  const diamondGeo = new THREE.OctahedronGeometry(1, 0)
  const woodMat = toonMat(0x8b5a2b, 0.82)
  const darkWoodMat = toonMat(0x5c3a1e, 0.85)
  const grassMat = toonMat(0x22c55e, 0.72)
  const grassLightMat = toonMat(0x4ade80, 0.7)
  const dirtWallMat = toonMat(0x573722, 0.88)
  const backWallMat = toonMat(0x231610, 0.92)
  const rimFrameMat = toonMat(0x3b2416, 0.85)

  // ── 1. 地表草地與背景山丘、樹木、白雲 ──
  const surfaceW = totalWidth + 28
  const grassStrip = new THREE.Mesh(new THREE.BoxGeometry(surfaceW, 0.55, 14), grassMat)
  grassStrip.position.set(0, SURFACE_Y + 0.275, -5.6)
  grassStrip.receiveShadow = true
  root.add(grassStrip)

  // 前緣草皮邊條（橫切面草皮厚度）
  const grassEdge = new THREE.Mesh(new THREE.BoxGeometry(surfaceW, 0.42, 2.2), grassLightMat)
  grassEdge.position.set(0, SURFACE_Y + 0.21, 0.2)
  grassEdge.receiveShadow = true
  root.add(grassEdge)

  // 遠方 Low Poly 山丘
  for (let i = 0; i < 7; i++) {
    const hx = -totalWidth * 0.75 + i * (totalWidth * 0.28)
    const hr = 4.2 + random() * 3.2
    const hill = new THREE.Mesh(
      new THREE.ConeGeometry(hr, hr * 1.15, 6),
      toonMat(i % 2 ? 0x16a34a : 0x15803d, 0.8),
    )
    hill.position.set(hx, SURFACE_Y + hr * 0.5, -10.5 - random() * 4)
    root.add(hill)
  }

  // 地表兩側樹木與派對氣球柱
  for (const side of [-1, 1]) {
    const bx = side * (totalWidth / 2 + 2.4)
    const tree1 = three.createTree(bx, -2.5, 1.15)
    tree1.position.y = SURFACE_Y + 0.4
    root.add(tree1)

    const tree2 = three.createTree(bx + side * 3.2, -5.0, 1.35)
    tree2.position.y = SURFACE_Y + 0.4
    root.add(tree2)

    const balloon = three.createBalloonPost(side * (totalWidth / 2 + 0.9), -0.6, side === -1 ? 0 : 3)
    balloon.position.y = SURFACE_Y + 0.4
    root.add(balloon)
  }

  // 天空漂浮白雲
  const clouds: { mesh: THREE.Group; speed: number }[] = []
  const cloudMat = toonMat(0xffffff, 0.85)
  for (let i = 0; i < 6; i++) {
    const cg = new THREE.Group()
    for (let k = 0; k < 3; k++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1 + (k === 1 ? 0.45 : 0), 0), cloudMat)
      puff.position.set((k - 1) * 1.15, k === 1 ? 0.35 : 0, (random() - 0.5) * 0.4)
      cg.add(puff)
    }
    cg.position.set(-22 + i * 9, SURFACE_Y + 6.5 + random() * 3.2, -10 - random() * 6)
    root.add(cg)
    clouds.push({ mesh: cg, speed: 0.45 + random() * 0.45 })
  }

  // ── 2. 橫切面地底大岩體外框 ──
  const mineHeight = SURFACE_Y - BOTTOM_Y + 1.2
  const mineCenterY = (SURFACE_Y + BOTTOM_Y - 1.2) / 2

  // 背後整片深色礦坑背景牆
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(totalWidth + 16, mineHeight + 4, 1.4), backWallMat)
  backWall.position.set(0, mineCenterY - 1, -1.65)
  backWall.receiveShadow = true
  root.add(backWall)

  // 左右兩側厚實土層邊牆（遮住橫切面兩端）
  for (const side of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(10, mineHeight + 4, 2.6), dirtWallMat)
    sideWall.position.set(side * (totalWidth / 2 + 5), mineCenterY - 1, -0.25)
    sideWall.receiveShadow = true
    root.add(sideWall)
  }

  // 底部厚實基岩托台（遮住捲動最下方）
  const bedrockBase = new THREE.Mesh(new THREE.BoxGeometry(totalWidth + 24, 3.6, 4.2), toonMat(0x1e1b2e, 0.9))
  bedrockBase.position.set(0, BOTTOM_Y - 1.85, 0.2)
  bedrockBase.receiveShadow = true
  root.add(bedrockBase)

  // ── 3. 地表上方木頭礦坑主支架與派對彩旗 ──
  const topBeamY = SURFACE_Y + 3.4
  const mainBeam = new THREE.Mesh(new THREE.BoxGeometry(totalWidth + 1.2, 0.38, 0.42), woodMat)
  mainBeam.position.set(0, topBeamY, -0.5)
  mainBeam.castShadow = true
  root.add(mainBeam)

  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.6, 0.42), darkWoodMat)
    post.position.set(side * (totalWidth / 2 + 0.35), SURFACE_Y + 1.8, -0.5)
    post.castShadow = true
    root.add(post)
  }

  // 派對三角彩旗掛在頂樑下
  const flags: { mesh: THREE.Mesh; phase: number }[] = []
  const flagCount = Math.max(8, Math.floor(totalWidth * 1.15))
  const flagGeo = new THREE.ConeGeometry(0.28, 0.55, 3)
  for (let i = 0; i < flagCount; i++) {
    const t = i / (flagCount - 1)
    const fx = -totalWidth / 2 + t * totalWidth
    const flag = new THREE.Mesh(flagGeo, toonMat(FLAG_COLORS[i % FLAG_COLORS.length], 0.45))
    flag.rotation.x = Math.PI
    flag.position.set(fx, topBeamY - 0.46, -0.45)
    root.add(flag)
    flags.push({ mesh: flag, phase: i * 0.55 })
  }

  // ── 4. 依玩家人數建立 1～8 條立體垂直礦井通道 ──
  const shafts = new Map<string, ShaftRig>()
  const startX = -((n - 1) * shaftSpacing) / 2
  const dividerW = shaftSpacing - shaftW

  // 礦道之間的直立岩土分隔柱
  for (let i = 0; i <= n; i++) {
    const divX = startX - shaftSpacing / 2 + i * shaftSpacing
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(dividerW, mineHeight, 2.3), dirtWallMat)
    pillar.position.set(divX, mineCenterY, -0.1)
    pillar.castShadow = true
    pillar.receiveShadow = true
    root.add(pillar)

    // 木頭支架前柱
    const woodPost = new THREE.Mesh(new THREE.BoxGeometry(0.18, mineHeight, 0.22), rimFrameMat)
    woodPost.position.set(divX, mineCenterY, 1.02)
    root.add(woodPost)
  }

  players.forEach((p, idx) => {
    const sx = startX + idx * shaftSpacing
    const playerColor = new THREE.Color(p.hex).getHex()

    // 礦口專屬彩色門楣（在地表上方辨識度極高）
    const collar = new THREE.Mesh(new THREE.BoxGeometry(shaftW + 0.16, 0.34, 0.45), toonMat(playerColor, 0.4))
    collar.position.set(sx, SURFACE_Y + 0.36, 0.92)
    collar.castShadow = true
    root.add(collar)

    // 礦道內部：池化礦層方塊（VISIBLE_ROWS + 3 格）
    const slots: ShaftSlot[] = []
    for (let s = 0; s < VISIBLE_ROWS + 3; s++) {
      const sg = new THREE.Group()
      sg.position.set(sx, SURFACE_Y - 1, -0.15)
      sg.visible = false

      const blockMat = toonMat(0x8a5830, 0.85)
      const blockMesh = new THREE.Mesh(blockGeo, blockMat)
      blockMesh.castShadow = true
      blockMesh.receiveShadow = true
      sg.add(blockMesh)

      // 鑲嵌在方塊正面與頂面的立體礦石
      const oreGroup = new THREE.Group()
      const oreMat = new THREE.MeshStandardMaterial({
        color: 0xd9773b,
        emissive: 0x000000,
        emissiveIntensity: 0.3,
        metalness: 0.4,
        roughness: 0.35,
        flatShading: true,
      })
      const oreMeshes: THREE.Mesh[] = []
      const chipOffsets = [
        { x: -shaftW * 0.22, y: 0.12, z: 0.72, s: 1.0 },
        { x: shaftW * 0.2, y: -0.1, z: 0.74, s: 0.85 },
        { x: 0.02, y: 0.04, z: 0.77, s: 1.15 },
      ]
      for (const off of chipOffsets) {
        const chip = new THREE.Mesh(oreChipGeo, oreMat)
        chip.position.set(off.x, off.y, off.z)
        chip.rotation.set(off.x * 2, off.y * 3, 0.6)
        oreGroup.add(chip)
        oreMeshes.push(chip)
      }

      // 鑽石專用中央發光八面體
      const diamondMat = new THREE.MeshStandardMaterial({
        color: 0x5ee6ff,
        emissive: 0x22d3ee,
        emissiveIntensity: 0.95,
        metalness: 0.2,
        roughness: 0.08,
        flatShading: true,
      })
      const diamondMesh = new THREE.Mesh(diamondGeo, diamondMat)
      diamondMesh.position.set(0, 0.02, 0.78)
      diamondMesh.scale.set(0.32, 0.42, 0.28)
      diamondMesh.visible = false
      oreGroup.add(diamondMesh)

      oreGroup.visible = false
      sg.add(oreGroup)
      root.add(sg)

      slots.push({
        group: sg,
        blockMesh,
        blockMat,
        oreGroup,
        oreMeshes,
        oreMat,
        diamondMesh,
        diamondMat,
      })
    }

    // 隧道內隨深度捲動的橫木框與暖黃礦燈（每 4 層一組，池化 4 組）
    const beams: THREE.Group[] = []
    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    })
    for (let b = 0; b < 4; b++) {
      const bg = new THREE.Group()
      bg.position.set(sx, SURFACE_Y - 2, -0.78)
      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(shaftW + 0.05, 0.16, 0.22), darkWoodMat)
      bg.add(crossbar)

      // 掛在橫樑上的發光礦燈
      const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), lampBulbMat)
      lantern.position.set((b % 2 === 0 ? -1 : 1) * (shaftW * 0.36), -0.18, 0.14)
      bg.add(lantern)

      bg.visible = false
      root.add(bg)
      beams.push(bg)
    }

    // 深度標尺牌（每 10 層顯示一個，池化 2 個）
    const depthMarkers: DepthMarker[] = [createDepthMarker(), createDepthMarker()]
    for (const dm of depthMarkers) {
      dm.sprite.position.set(sx - shaftW * 0.44, SURFACE_Y - 5, 1.15)
      root.add(dm.sprite)
    }

    // 3D 十字鎬
    const pickaxe = createPickaxe()
    pickaxe.position.set(sx + 0.55, SURFACE_Y + 0.8, 0.55)
    root.add(pickaxe)

    // 挖到高價寶石時的 3D 發光衝擊環
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0x5ee6ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    })
    const flashRing = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.68, 16), flashMat)
    flashRing.position.set(sx, SURFACE_Y - 2, 0.95)
    flashRing.visible = false
    root.add(flashRing)

    shafts.set(p.id, {
      playerId: p.id,
      x: sx,
      shaftW,
      pickaxe,
      slots,
      beams,
      depthMarkers,
      flashRing,
      flashMat,
      flashAge: 99,
      hitShake: 0,
    })
  })

  return {
    root,
    shafts,
    totalWidth,
    shaftSpacing,
    flags,
    clouds,
    updateAmbient(dt, t) {
      for (const f of flags) {
        f.mesh.rotation.z = Math.sin(t * 4.2 + f.phase) * 0.24
      }
      const bound = totalWidth * 0.8 + 20
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt
        if (cl.mesh.position.x > bound) cl.mesh.position.x = -bound
      }
    },
    updateShaft(playerId, depth, camDepth, vein, dt, now) {
      const rig = shafts.get(playerId)
      if (!rig) return

      // 敲擊震動衰減
      if (rig.hitShake > 0) {
        rig.hitShake = Math.max(0, rig.hitShake - dt * 8)
      }
      const shakeX = rig.hitShake > 0 ? Math.sin(now * 90) * rig.hitShake * 0.09 : 0

      // 計算可視礦層範圍 [firstRow, firstRow + slots.length)
      const firstRow = Math.max(0, Math.floor(camDepth) - 1)
      rig.slots.forEach((slot, idx) => {
        const k = firstRow + idx
        if (k >= vein.length || k < depth) {
          slot.group.visible = false
          return
        }
        const y = SURFACE_Y - (k - camDepth + 0.5) * BLOCK_H
        if (y > SURFACE_Y - 0.1 || y < BOTTOM_Y - 0.35) {
          slot.group.visible = false
          return
        }
        slot.group.visible = true
        // 最上層即將被敲碎的方塊會跟著敲擊震動！
        const isTopBlock = k === depth
        slot.group.position.set(rig.x + (isTopBlock ? shakeX : 0), y, -0.15)
        slot.blockMat.color.setHex(stratumColor(k, k % 2 === 1))

        const v = vein[k]
        if (v > 0) {
          const vis = ORE_VISUALS[v] ?? ORE_VISUALS[10]
          slot.oreGroup.visible = true
          if (v === 100) {
            slot.diamondMesh.visible = true
            slot.diamondMesh.rotation.y = now * 2.2 + k
            slot.diamondMat.emissiveIntensity = 0.8 + 0.35 * Math.sin(now * 6 + k)
            slot.oreMeshes.forEach((m) => (m.visible = false))
          } else {
            slot.diamondMesh.visible = false
            slot.oreMat.color.setHex(vis.color)
            slot.oreMat.emissive.setHex(vis.emissive)
            slot.oreMat.emissiveIntensity = vis.emissiveIntensity
            slot.oreMat.metalness = vis.metalness
            slot.oreMat.roughness = vis.roughness
            slot.oreMeshes.forEach((m, mi) => {
              m.visible = true
              const sc = vis.scale * (mi === 2 ? 1.1 : 0.82)
              m.scale.setScalar(sc)
            })
          }
        } else {
          slot.oreGroup.visible = false
        }
      })

      // 隧道內橫木框與礦燈（每 4 層顯示在已挖開區域）
      const beamStep = 4
      const firstBeamIdx = Math.max(1, Math.floor(camDepth / beamStep))
      rig.beams.forEach((beam, bi) => {
        const row = (firstBeamIdx + bi) * beamStep
        const y = SURFACE_Y - (row - camDepth) * BLOCK_H
        if (row <= depth + 1 && y < SURFACE_Y - 0.5 && y > BOTTOM_Y + 0.3) {
          beam.visible = true
          beam.position.set(rig.x, y, -0.82)
        } else {
          beam.visible = false
        }
      })

      // 深度刻度牌（每 10 層）
      const firstTen = Math.max(10, Math.ceil(camDepth / 10) * 10)
      rig.depthMarkers.forEach((dm, di) => {
        const dNum = firstTen + di * 10
        const y = SURFACE_Y - (dNum - camDepth) * BLOCK_H
        if (y < SURFACE_Y - 0.6 && y > BOTTOM_Y + 0.4) {
          dm.sprite.visible = true
          dm.sprite.position.set(rig.x - rig.shaftW * 0.42, y, 1.15)
          updateDepthMarker(dm, dNum)
        } else {
          dm.sprite.visible = false
        }
      })

      // 寶石衝擊發光環動畫
      if (rig.flashAge < 0.45) {
        rig.flashAge += dt
        const p = Math.min(1, rig.flashAge / 0.45)
        rig.flashRing.visible = true
        const sc = 0.6 + p * 2.2
        rig.flashRing.scale.setScalar(sc)
        rig.flashMat.opacity = (1 - p) * 0.85
      } else {
        rig.flashRing.visible = false
      }
    },
    triggerOreFlash(playerId, colorHex) {
      const rig = shafts.get(playerId)
      if (!rig) return
      rig.flashMat.color.setHex(colorHex)
      rig.flashAge = 0
      rig.flashRing.visible = true
    },
    triggerHitShake(playerId) {
      const rig = shafts.get(playerId)
      if (!rig) return
      rig.hitShake = 1
    },
  }
}
