import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'

const NEON_PALETTE = [0xff4d6d, 0x3a86ff, 0xffd23f, 0xc084fc, 0x22d3ee, 0x4ade80]

function toonMat(color: number, roughness = 0.52, metalness = 0.1) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

function neonMat(color: number, emissiveIntensity = 0.9) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity,
    roughness: 0.25,
    metalness: 0.1,
    flatShading: true,
  })
}

export interface DrumKitRig {
  group: THREE.Group
  bassGroup: THREE.Group
  snareGroup: THREE.Group
  cymbalPivot: THREE.Group
  leftStickPivot: THREE.Group
  rightStickPivot: THREE.Group
  bassRingMat: THREE.MeshStandardMaterial
  snareRingMat: THREE.MeshStandardMaterial
  floorRingMat: THREE.MeshStandardMaterial
  spotMat: THREE.MeshBasicMaterial
  bassPulse: number
  snarePulse: number
  cymbalShake: number
  missFlash: number
  perfectFlash: number
  leftStickAnim: number
  rightStickAnim: number
  baseColor: THREE.Color
}

export interface FestivalStageRefs {
  root: THREE.Group
  chars: Map<string, three.PartyCharacter>
  drums: Map<string, DrumKitRig>
  screenCanvas: HTMLCanvasElement
  screenCtx: CanvasRenderingContext2D | null
  screenTex: THREE.CanvasTexture
  screenMesh: THREE.Mesh
  span: number
  triggerDrumHit(playerId: string, lane: number, quality: 'perfect' | 'great' | 'good' | 'miss' | 'break'): void
  update(dt: number, timeSec: number, beatPulse: number): void
}

/**
 * 建立 018 節拍鼓手專屬 3D 霓虹搖滾派對音樂節舞台：
 * - 巨型 16:9 3D LED 節拍大螢幕（1280×720 CanvasTexture）
 * - 兩側隨拍點脈動的 3D 巨型音箱塔、彩燈聚光柱、霓虹音符雕塑與氣球柱
 * - 前排 1～8 隻 PartyCharacter 動物選手 + 專屬 3D 可愛爵士鼓組（紅大鼓咚 / 藍小鼓噠 / 金鈸 / 雙鼓棒）
 */
export function buildFestivalStage(players: RosterPlayer[]): FestivalStageRefs {
  const root = new THREE.Group()

  const screenW = 15.6
  const screenH = 8.775 // 16:9 精準比例

  // ── 1. 霓虹搖滾舞台底座與發光燈環 ──
  const mainStage = new THREE.Mesh(new THREE.CylinderGeometry(16.8, 18.2, 1.0, 32), toonMat(0x1b103a, 0.55, 0.18))
  mainStage.position.set(0, -0.5, 1.5)
  mainStage.receiveShadow = true
  root.add(mainStage)

  const outerFloor = new THREE.Mesh(new THREE.CylinderGeometry(42, 42, 0.4, 24), toonMat(0x0c0620, 0.85, 0.05))
  outerFloor.position.set(0, -1.2, 0)
  outerFloor.receiveShadow = true
  root.add(outerFloor)

  const stageRingOuter = new THREE.Mesh(
    new THREE.TorusGeometry(16.6, 0.22, 8, 48),
    neonMat(0xff4d6d, 0.85),
  )
  stageRingOuter.rotation.x = Math.PI / 2
  stageRingOuter.position.set(0, 0.04, 1.5)
  root.add(stageRingOuter)

  const stageRingInner = new THREE.Mesh(
    new THREE.TorusGeometry(13.2, 0.12, 8, 40),
    neonMat(0x22d3ee, 0.7),
  )
  stageRingInner.rotation.x = Math.PI / 2
  stageRingInner.position.set(0, 0.03, 1.5)
  root.add(stageRingInner)

  // 舞台背板與金屬桁架
  const backdrop = new THREE.Mesh(new THREE.BoxGeometry(28, 13.5, 0.8), toonMat(0x120a2c, 0.7, 0.15))
  backdrop.position.set(0, 6.4, -5.8)
  backdrop.receiveShadow = true
  root.add(backdrop)

  const trussMat = toonMat(0x334155, 0.4, 0.55)
  for (const sx of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 12.2, 0.7), trussMat)
    pillar.position.set(sx * (screenW / 2 + 1.0), 6.1, -5.1)
    pillar.castShadow = true
    root.add(pillar)
  }
  const topTruss = new THREE.Mesh(new THREE.BoxGeometry(screenW + 3.2, 0.65, 0.7), trussMat)
  topTruss.position.set(0, 11.8, -5.1)
  topTruss.castShadow = true
  root.add(topTruss)

  // ── 2. 巨型 16:9 3D LED 節拍大螢幕 ──
  const screenY = 6.55
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(screenW + 0.85, screenH + 0.85, 0.6),
    toonMat(0x0f172a, 0.35, 0.35),
  )
  frame.position.set(0, screenY, -5.0)
  frame.castShadow = true
  root.add(frame)

  const topTrimMat = neonMat(0xffd23f, 0.9)
  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(screenW + 1.05, 0.22, 0.68), topTrimMat)
  topTrim.position.set(0, screenY + screenH / 2 + 0.46, -4.95)
  root.add(topTrim)

  const bottomTrim = new THREE.Mesh(new THREE.BoxGeometry(screenW + 1.05, 0.2, 0.68), neonMat(0x3a86ff, 0.85))
  bottomTrim.position.set(0, screenY - screenH / 2 - 0.44, -4.95)
  root.add(bottomTrim)

  const screenCanvas = document.createElement('canvas')
  screenCanvas.width = 1280
  screenCanvas.height = 720
  const screenCtx = screenCanvas.getContext('2d')
  const screenTex = new THREE.CanvasTexture(screenCanvas)
  screenTex.colorSpace = THREE.SRGBColorSpace
  screenTex.minFilter = THREE.LinearFilter
  screenTex.magFilter = THREE.LinearFilter

  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(screenW, screenH),
    new THREE.MeshBasicMaterial({ map: screenTex }),
  )
  screenMesh.position.set(0, screenY, -4.66)
  root.add(screenMesh)

  // 頂部 14 顆彩色霓虹燈泡
  const bulbs: { mat: THREE.MeshStandardMaterial; phase: number }[] = []
  for (let i = 0; i < 14; i++) {
    const x = -screenW / 2 + (i / 13) * screenW
    const c = NEON_PALETTE[i % NEON_PALETTE.length]
    const mat = neonMat(c, 0.8)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), mat)
    bulb.position.set(x, 11.42, -4.6)
    root.add(bulb)
    bulbs.push({ mat, phase: i * 0.55 })
  }

  // ── 3. 兩側隨拍點脈動震動的 3D 巨型音箱塔 ──
  const speakers: { group: THREE.Group; woofers: THREE.Mesh[]; rings: THREE.MeshStandardMaterial[] }[] = []
  for (const side of [-1, 1]) {
    const sp = createSpeakerTower(side * (screenW / 2 + 3.15), -3.2, side === -1 ? 0.28 : -0.28)
    root.add(sp.group)
    speakers.push(sp)
  }

  // ── 4. 兩側氣球柱（createBalloonPost）──
  root.add(three.createBalloonPost(-screenW / 2 - 5.4, -1.6, 0))
  root.add(three.createBalloonPost(screenW / 2 + 5.4, -1.6, 3))
  root.add(three.createBalloonPost(-screenW / 2 - 4.2, 3.2, 2))
  root.add(three.createBalloonPost(screenW / 2 + 4.2, 3.2, 5))

  // ── 5. 霓虹音符 3D 雕塑（舞台左右高處浮動）──
  const notes3d: { group: THREE.Group; baseY: number; phase: number }[] = []
  const noteConfigs = [
    { x: -screenW / 2 - 2.6, y: 8.6, z: -2.8, color: 0xff4d6d, scale: 1.15, phase: 0 },
    { x: screenW / 2 + 2.6, y: 8.8, z: -2.8, color: 0x3a86ff, scale: 1.15, phase: 1.8 },
    { x: -screenW / 2 - 5.2, y: 6.4, z: -0.6, color: 0xffd23f, scale: 0.9, phase: 3.1 },
    { x: screenW / 2 + 5.2, y: 6.6, z: -0.6, color: 0xc084fc, scale: 0.9, phase: 4.5 },
  ]
  for (const cfg of noteConfigs) {
    const ng = createNeonNoteSculpture(cfg.color)
    ng.position.set(cfg.x, cfg.y, cfg.z)
    ng.scale.setScalar(cfg.scale)
    root.add(ng)
    notes3d.push({ group: ng, baseY: cfg.y, phase: cfg.phase })
  }

  // ── 6. 彩燈聚光柱（從桁架斜射舞台）──
  const beams: { pivot: THREE.Group; mat: THREE.MeshBasicMaterial; baseRotZ: number; phase: number }[] = []
  const beamXs = [-6.8, -2.5, 2.5, 6.8]
  beamXs.forEach((bx, idx) => {
    const pivot = new THREE.Group()
    pivot.position.set(bx, 11.6, -4.4)
    const color = NEON_PALETTE[idx % NEON_PALETTE.length]
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.4, 15, 12, 1, true), mat)
    cone.position.y = -7.5
    pivot.add(cone)
    const baseRotZ = bx < 0 ? 0.24 : -0.24
    pivot.rotation.z = baseRotZ
    pivot.rotation.x = 0.28
    root.add(pivot)
    beams.push({ pivot, mat, baseRotZ, phase: idx * 1.4 })
  })

  // 舞台彩色補光（霓虹搖滾氛圍）
  const leftNeonLight = new THREE.PointLight(0xff4d6d, 1.8, 28)
  leftNeonLight.position.set(-9, 6, 2)
  root.add(leftNeonLight)

  const rightNeonLight = new THREE.PointLight(0x3a86ff, 1.8, 28)
  rightNeonLight.position.set(9, 6, 2)
  root.add(rightNeonLight)

  // ── 7. 前排 1～8 隻 3D 動物選手 + 專屬 3D 可愛爵士鼓組 ──
  const chars = new Map<string, three.PartyCharacter>()
  const drums = new Map<string, DrumKitRig>()
  const n = Math.max(1, players.length)
  const span = Math.min(14.2, Math.max(3.8, (n - 1) * 2.15))

  players.forEach((p, i) => {
    const t = n === 1 ? 0.5 : i / (n - 1)
    const x = (t - 0.5) * span
    const arcZ = 1.65 + Math.abs(t - 0.5) * 1.25

    const ch = new three.PartyCharacter(p, i)
    ch.root.position.set(x, 0, arcZ)
    ch.setFacing(0) // 面向 +Z 鏡頭
    ch.setAnimation('idle', 1)
    root.add(ch.root)
    chars.set(p.id, ch)

    const kit = createDrumKit(p.hex, x, arcZ + 1.02)
    root.add(kit.group)
    drums.set(p.id, kit)
    ch.hold(kit.leftStickPivot, { hand: 'left' })
    ch.hold(kit.rightStickPivot)
  })

  // 全場 Perfect 閃耀加成
  let globalBeamFlash = 0

  return {
    root,
    chars,
    drums,
    screenCanvas,
    screenCtx,
    screenTex,
    screenMesh,
    span,
    triggerDrumHit(playerId, lane, quality) {
      const kit = drums.get(playerId)
      if (!kit) return
      // 漏拍（miss）沒有真的敲鼓，只閃紅燈提示，不讓鼓面或鼓棒自己亂動
      if (quality === 'miss') {
        kit.missFlash = 1.0
        return
      }
      if (lane === 0) {
        kit.bassPulse = 1.0
        kit.leftStickAnim = 1.0
      } else {
        kit.snarePulse = 1.0
        kit.rightStickAnim = 1.0
        kit.cymbalShake = 1.0
      }
      if (quality === 'perfect') {
        kit.perfectFlash = 1.0
        kit.cymbalShake = 1.0
        globalBeamFlash = 1.0
      } else if (quality === 'break') {
        kit.missFlash = 1.0
      }
    },
    update(dt, timeSec, beatPulse) {
      // 1. 頂部燈泡與邊條隨拍點閃爍
      topTrimMat.emissiveIntensity = 0.65 + beatPulse * 0.75
      for (const b of bulbs) {
        b.mat.emissiveIntensity = 0.45 + 0.35 * Math.sin(timeSec * 4.5 + b.phase) + beatPulse * 0.5
      }

      // 2. 兩側音箱塔隨拍點震動
      for (const sp of speakers) {
        const boxScale = 1 + beatPulse * 0.05
        sp.group.scale.set(boxScale, 1 + beatPulse * 0.035, boxScale)
        const wooferScale = 1 + beatPulse * 0.16
        for (const w of sp.woofers) {
          w.scale.set(wooferScale, wooferScale, 1 + beatPulse * 0.22)
        }
        for (const rm of sp.rings) {
          rm.emissiveIntensity = 0.55 + beatPulse * 1.15
        }
      }

      // 3. 霓虹音符浮動
      for (const nf of notes3d) {
        nf.group.position.y = nf.baseY + Math.sin(timeSec * 2.6 + nf.phase) * 0.38 + beatPulse * 0.16
        nf.group.rotation.y = Math.sin(timeSec * 1.4 + nf.phase) * 0.35
      }

      // 4. 彩燈聚光柱搖擺與 Perfect 閃耀
      globalBeamFlash = Math.max(0, globalBeamFlash - dt * 2.8)
      for (const bm of beams) {
        bm.pivot.rotation.z = bm.baseRotZ + Math.sin(timeSec * 1.6 + bm.phase) * 0.22
        bm.mat.opacity = 0.12 + beatPulse * 0.08 + globalBeamFlash * 0.22
      }

      // 5. 各組 3D 爵士鼓與雙鼓棒回彈動畫
      drums.forEach((kit) => {
        kit.bassPulse = Math.max(0, kit.bassPulse - dt * 5.2)
        kit.snarePulse = Math.max(0, kit.snarePulse - dt * 5.6)
        kit.cymbalShake = Math.max(0, kit.cymbalShake - dt * 3.8)
        kit.missFlash = Math.max(0, kit.missFlash - dt * 3.2)
        kit.perfectFlash = Math.max(0, kit.perfectFlash - dt * 2.6)
        kit.leftStickAnim = Math.max(0, kit.leftStickAnim - dt * 6.5)
        kit.rightStickAnim = Math.max(0, kit.rightStickAnim - dt * 6.5)

        // 大鼓彈性震動
        const bs = 1 + Math.sin(kit.bassPulse * Math.PI) * 0.24
        kit.bassGroup.scale.set(bs, 1 - Math.sin(kit.bassPulse * Math.PI) * 0.12, bs)
        kit.bassRingMat.emissiveIntensity = 0.4 + kit.bassPulse * 1.6 + beatPulse * 0.25

        // 小鼓彈性震動
        const ss = 1 + Math.sin(kit.snarePulse * Math.PI) * 0.26
        kit.snareGroup.scale.set(ss, 1 - Math.sin(kit.snarePulse * Math.PI) * 0.14, ss)
        kit.snareRingMat.emissiveIntensity = 0.4 + kit.snarePulse * 1.6 + beatPulse * 0.25

        // 金鈸微晃
        kit.cymbalPivot.rotation.z = Math.sin(timeSec * 36) * kit.cymbalShake * 0.24
        kit.cymbalPivot.rotation.x = Math.cos(timeSec * 30) * kit.cymbalShake * 0.14

        // 雙鼓棒揮動（平時隨節奏輕點，敲擊時向下猛擊）
        const idleBob = Math.sin(timeSec * 6.5) * 0.12
        kit.leftStickPivot.rotation.x = -0.35 + idleBob + Math.sin(kit.leftStickAnim * Math.PI) * 0.95
        kit.rightStickPivot.rotation.x = -0.35 - idleBob + Math.sin(kit.rightStickAnim * Math.PI) * 0.95

        // 地板光環與聚光束：Perfect 金黃、Miss 紅、平時玩家色
        if (kit.perfectFlash > 0.05) {
          kit.floorRingMat.emissive.setHex(0xffd23f)
          kit.floorRingMat.emissiveIntensity = 0.7 + kit.perfectFlash * 1.6
          kit.spotMat.color.setHex(0xffd23f)
          kit.spotMat.opacity = 0.06 + kit.perfectFlash * 0.28
        } else if (kit.missFlash > 0.05) {
          kit.floorRingMat.emissive.setHex(0xff3b30)
          kit.floorRingMat.emissiveIntensity = 0.6 + kit.missFlash * 1.4
          kit.spotMat.color.setHex(0xff3b30)
          kit.spotMat.opacity = 0.04 + kit.missFlash * 0.16
        } else {
          kit.floorRingMat.emissive.copy(kit.baseColor)
          kit.floorRingMat.emissiveIntensity = 0.45 + beatPulse * 0.35
          kit.spotMat.color.copy(kit.baseColor)
          kit.spotMat.opacity = 0.03 + beatPulse * 0.04
        }
      })
    },
  }
}

/** 建立 3D 巨型音箱塔（含可脈動震膜） */
function createSpeakerTower(x: number, z: number, rotY: number) {
  const group = new THREE.Group()
  group.position.set(x, 0, z)
  group.rotation.y = rotY

  const woofers: THREE.Mesh[] = []
  const rings: THREE.MeshStandardMaterial[] = []
  const bodyMat = toonMat(0x1e293b, 0.55, 0.25)
  const coneMat = toonMat(0x0f172a, 0.4, 0.2)

  const tiers = [
    { y: 1.35, w: 2.8, h: 2.7, d: 2.1, r: 0.92, color: 0xff4d6d },
    { y: 3.9, w: 2.5, h: 2.2, d: 1.9, r: 0.76, color: 0x3a86ff },
    { y: 6.0, w: 2.2, h: 1.8, d: 1.7, r: 0.6, color: 0xffd23f },
  ]

  for (const t of tiers) {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.d), bodyMat)
    cab.position.y = t.y
    cab.castShadow = true
    cab.receiveShadow = true
    group.add(cab)

    const ringMat = neonMat(t.color, 0.7)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(t.r, 0.1, 8, 20), ringMat)
    ring.position.set(0, t.y, t.d / 2 + 0.04)
    group.add(ring)
    rings.push(ringMat)

    const woofer = new THREE.Mesh(new THREE.CylinderGeometry(t.r * 0.85, t.r * 0.32, 0.26, 12), coneMat)
    woofer.rotation.x = Math.PI / 2
    woofer.position.set(0, t.y, t.d / 2 + 0.02)
    group.add(woofer)
    woofers.push(woofer)

    const cap = new THREE.Mesh(new THREE.SphereGeometry(t.r * 0.24, 8, 6), toonMat(0xe2e8f0, 0.3, 0.4))
    cap.position.set(0, t.y, t.d / 2 + 0.14)
    group.add(cap)
  }

  return { group, woofers, rings }
}

/** 建立 3D 霓虹音符雕塑 */
function createNeonNoteSculpture(color: number): THREE.Group {
  const g = new THREE.Group()
  const mat = neonMat(color, 0.9)

  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), mat)
  head.scale.set(1.2, 0.85, 0.7)
  head.rotation.z = 0.3
  g.add(head)

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.8, 6), mat)
  stem.position.set(0.38, 0.9, 0)
  g.add(stem)

  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.32, 0.16), mat)
  flag.position.set(0.72, 1.55, 0)
  flag.rotation.z = -0.35
  g.add(flag)

  return g
}

/** 建立每位玩家正前方的 3D 可愛爵士鼓組（左紅大鼓「咚」+ 右藍小鼓「噠」+ 金鈸 + 雙鼓棒） */
function createDrumKit(playerHex: string, x: number, z: number): DrumKitRig {
  const group = new THREE.Group()
  group.position.set(x, 0, z)

  const baseColor = new THREE.Color(playerHex)
  const standMat = toonMat(0xcbd5e1, 0.35, 0.65)
  const drumHeadMat = toonMat(0xf8fafc, 0.45, 0.05)

  // 地板發光圓環
  const floorRingMat = neonMat(baseColor.getHex(), 0.5)
  const floorRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.06, 6, 24), floorRingMat)
  floorRing.rotation.x = Math.PI / 2
  floorRing.position.set(0, 0.04, -0.35)
  group.add(floorRing)

  // 玩家專屬微光柱（Perfect 閃金黃）
  const spotMat = new THREE.MeshBasicMaterial({
    color: baseColor.getHex(),
    transparent: true,
    opacity: 0.04,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
  const spot = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.95, 4.2, 12, 1, true), spotMat)
  spot.position.set(0, 2.1, -0.35)
  group.add(spot)

  // ── 左側：大鼓「咚」（紅色 #ff4d6d）──
  const bassGroup = new THREE.Group()
  bassGroup.position.set(-0.42, 0.66, 0.04)
  bassGroup.rotation.x = 0.22

  const bassBody = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.52, 12), toonMat(0xff4d6d, 0.4, 0.15))
  bassBody.castShadow = true
  bassGroup.add(bassBody)

  const bassHead = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.05, 12), drumHeadMat)
  bassHead.position.y = 0.26
  bassGroup.add(bassHead)

  const bassRingMat = neonMat(0xff4d6d, 0.5)
  const bassRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 6, 18), bassRingMat)
  bassRing.rotation.x = Math.PI / 2
  bassRing.position.y = 0.27
  bassGroup.add(bassRing)

  group.add(bassGroup)

  const bassLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.62, 6), standMat)
  bassLeg.position.set(-0.42, 0.31, 0.04)
  group.add(bassLeg)

  // ── 右側：小鼓「噠」（藍色 #3a86ff）──
  const snareGroup = new THREE.Group()
  snareGroup.position.set(0.42, 0.72, 0.02)
  snareGroup.rotation.x = 0.26

  const snareBody = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.3, 12), toonMat(0x3a86ff, 0.4, 0.15))
  snareBody.castShadow = true
  snareGroup.add(snareBody)

  const snareHead = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.04, 12), drumHeadMat)
  snareHead.position.y = 0.15
  snareGroup.add(snareHead)

  const snareRingMat = neonMat(0x3a86ff, 0.5)
  const snareRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 6, 18), snareRingMat)
  snareRing.rotation.x = Math.PI / 2
  snareRing.position.y = 0.16
  snareGroup.add(snareRing)

  group.add(snareGroup)

  const snareLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.68, 6), standMat)
  snareLeg.position.set(0.42, 0.34, 0.02)
  group.add(snareLeg)

  // ── 迷你金色鈸（Cymbal）──
  const cymbalStand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.28, 6), standMat)
  cymbalStand.position.set(0.84, 0.64, -0.15)
  group.add(cymbalStand)

  const cymbalPivot = new THREE.Group()
  cymbalPivot.position.set(0.84, 1.28, -0.15)
  const cymbalDisc = new THREE.Mesh(
    new THREE.ConeGeometry(0.34, 0.08, 14),
    toonMat(0xfacc15, 0.25, 0.65),
  )
  cymbalDisc.castShadow = true
  cymbalPivot.add(cymbalDisc)
  group.add(cymbalPivot)

  // ── 雙鼓棒（懸於左右鼓面上方，敲擊時揮下打鼓）──
  const stickWood = toonMat(0xfde68a, 0.45, 0.05)

  const leftStickPivot = new THREE.Group()
  leftStickPivot.position.set(-0.42, 1.22, -0.45)
  const lStick = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.68, 6), stickWood)
  lStick.rotation.x = Math.PI / 2
  lStick.position.set(0, 0, 0.3)
  const lTip = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), neonMat(0xff4d6d, 0.7))
  lTip.position.set(0, 0, 0.64)
  leftStickPivot.add(lStick, lTip)
  group.add(leftStickPivot)

  const rightStickPivot = new THREE.Group()
  rightStickPivot.position.set(0.42, 1.22, -0.45)
  const rStick = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.68, 6), stickWood)
  rStick.rotation.x = Math.PI / 2
  rStick.position.set(0, 0, 0.3)
  const rTip = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), neonMat(0x3a86ff, 0.7))
  rTip.position.set(0, 0, 0.64)
  rightStickPivot.add(rStick, rTip)
  group.add(rightStickPivot)

  return {
    group,
    bassGroup,
    snareGroup,
    cymbalPivot,
    leftStickPivot,
    rightStickPivot,
    bassRingMat,
    snareRingMat,
    floorRingMat,
    spotMat,
    bassPulse: 0,
    snarePulse: 0,
    cymbalShake: 0,
    missFlash: 0,
    perfectFlash: 0,
    leftStickAnim: 0,
    rightStickAnim: 0,
    baseColor,
  }
}
