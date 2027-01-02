import * as THREE from 'three'
import { draw, three, type RosterPlayer } from '@/sdk'
import { isNinja, loadWeapon } from '@/sdk/three/weapons'
import { DARTS, RINGS, type Dart } from './logic'

/** 高對比同心環顏色（由內到外：紅心50 / 綠內環25 / 白20 / 黑15 / 白10 / 黑5） */
const RING_HEX = [0xff3b3b, 0x22c55e, 0xf8fafc, 0x1e293b, 0xf8fafc, 0x1e293b]
const PARTY_BULB_COLORS = [0xff4d6d, 0xfacc15, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.58, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 建立一支玩家專屬色的 3D 立體尾翼飛鏢（沿 -Z 方向飛行，針尖朝 -Z） */
export function createDartMesh(playerHex: string): THREE.Group {
  const g = new THREE.Group()
  const accentColor = new THREE.Color(playerHex)

  const tipMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.85 })
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.65 })
  const shaftMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.35,
    metalness: 0.15,
    flatShading: true,
  })
  const flightMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.22,
    roughness: 0.35,
    side: THREE.DoubleSide,
  })
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, side: THREE.DoubleSide })

  // 針尖（朝 -Z）
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.28, 6), tipMat)
  tip.rotation.x = -Math.PI / 2
  tip.position.z = -0.34
  g.add(tip)

  // 黃銅握柄
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.044, 0.34, 8), barrelMat)
  barrel.rotation.x = Math.PI / 2
  barrel.position.z = -0.05
  g.add(barrel)

  // 玩家色飾環
  const gripRing = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.08, 8), shaftMat)
  gripRing.rotation.x = Math.PI / 2
  gripRing.position.z = -0.04
  g.add(gripRing)

  // 尾桿
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.038, 0.36, 6), shaftMat)
  shaft.rotation.x = Math.PI / 2
  shaft.position.z = 0.28
  g.add(shaft)

  // 十字立體尾翼（4 片清晰醒目）
  const finGeo = new THREE.BoxGeometry(0.28, 0.022, 0.28)
  const finH = new THREE.Mesh(finGeo, flightMat)
  finH.position.z = 0.44
  g.add(finH)

  const finV = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.28, 0.28), flightMat)
  finV.position.z = 0.44
  g.add(finV)

  // 尾翼白色亮條
  const stripeH = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.026, 0.06), stripeMat)
  stripeH.position.z = 0.45
  g.add(stripeH)
  const stripeV = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.29, 0.06), stripeMat)
  stripeV.position.z = 0.45
  g.add(stripeV)

  g.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true
    }
  })
  return g
}

/** 忍者射的是苦無，其他人射飛鏢；兩者尖端都朝 -Z。 */
function createThrowable(player: RosterPlayer): THREE.Group {
  const g = createDartMesh(player.hex)
  if (!isNinja(player.character)) return g
  void loadWeapon('kunai').then((kunai) => {
    if (!kunai) return
    for (const c of g.children) c.visible = false
    kunai.scale.setScalar(2.1)
    kunai.position.z = 0.42
    kunai.rotation.y = Math.PI
    g.add(kunai)
  })
  return g
}

export interface DartStation {
  player: RosterPlayer
  index: number
  row: number
  boardCenter: THREE.Vector3
  boardRadius: number
  charPos: THREE.Vector3
  charScale: number
  handPos: THREE.Vector3
  boardGroup: THREE.Group
  bullseyeMat: THREE.MeshStandardMaterial
  haloMat: THREE.MeshStandardMaterial
  reticleGroup: THREE.Group
  reticleMat: THREE.MeshStandardMaterial
  aimBeam: THREE.Mesh
  aimBeamMat: THREE.MeshBasicMaterial
  holdDart: THREE.Group
  boardShake: number
  bullseyeFlash: number
  signCanvas: HTMLCanvasElement
  signTex: THREE.CanvasTexture
  lastScore: number
  lastLeft: number
  updateSign(score: number, left: number): void
}

interface FlyingDart {
  mesh: THREE.Group
  station: DartStation
  dart: Dart
  startPos: THREE.Vector3
  targetWorld: THREE.Vector3
  targetLocal: THREE.Vector3
  elapsed: number
  duration: number
  phase: 'fly' | 'wobble' | 'bounce' | 'done'
  vx: number
  vy: number
  vz: number
  rx: number
  ry: number
  rz: number
  floorY: number
  onImpact?: (worldPos: THREE.Vector3) => void
}

export class DartHallScene {
  readonly root = new THREE.Group()
  readonly stations = new Map<string, DartStation>()
  readonly chars = new Map<string, three.PartyCharacter>()
  readonly camReadyPos = new THREE.Vector3()
  readonly camReadyLook = new THREE.Vector3()
  readonly camIntroStartPos = new THREE.Vector3()
  readonly camIntroStartLook = new THREE.Vector3()

  private bulbs: { mat: THREE.MeshStandardMaterial; phase: number }[] = []
  private neonMats: THREE.MeshStandardMaterial[] = []
  private flyingDarts: FlyingDart[] = []
  private random: () => number

  constructor(players: RosterPlayer[], random: () => number = Math.random, private readonly dartCount = DARTS) {
    this.random = random
    const n = Math.max(1, players.length)
    const twoRows = n >= 5

    // 1. 派對飛鏢館建築背景與燈光
    this.buildVenue(n, twoRows)

    // 2. 依人數配置 1～4 單排或 5～8 雙排階梯式飛鏢靶與動物選手
    this.buildStations(players, twoRows)

    // 3. 計算 1～8 人最佳動態運鏡與主視角
    this.computeCameraRig(n, twoRows)
  }

  private buildVenue(n: number, twoRows: boolean) {
    const hallW = twoRows ? 30 : Math.max(22, n * 5.2 + 8)

    // 暖木拋光地板
    const floor = new THREE.Mesh(new THREE.BoxGeometry(hallW + 8, 0.8, 26), toonMat(0x7c4a26, 0.72))
    floor.position.set(0, -0.4, 2.5)
    floor.receiveShadow = true
    this.root.add(floor)

    // 木紋地板飾條
    for (let i = -8; i <= 8; i++) {
      const plank = new THREE.Mesh(
        new THREE.BoxGeometry(hallW + 6, 0.04, 0.82),
        toonMat(i % 2 === 0 ? 0x8d5830 : 0x6f4020, 0.78),
      )
      plank.position.set(0, 0.01, -6 + i * 1.1)
      plank.receiveShadow = true
      this.root.add(plank)
    }

    // 投擲線（金色派對舞台發光線）
    const ocheMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    })
    const oche = new THREE.Mesh(new THREE.BoxGeometry(hallW - 2, 0.05, 0.22), ocheMat)
    oche.position.set(0, 0.03, 1.8)
    this.root.add(oche)

    // 後方暖木主牆
    const wallZ = twoRows ? -6.2 : -3.4
    const wallH = twoRows ? 13.5 : 10.5
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(hallW + 6, wallH, 0.8), toonMat(0x5c341d, 0.78))
    backWall.position.set(0, wallH / 2 - 0.2, wallZ)
    backWall.receiveShadow = true
    this.root.add(backWall)

    // 暖木直條壁板（復古派對酒館質感）
    const slatCount = Math.floor((hallW + 4) / 1.2)
    for (let i = 0; i < slatCount; i++) {
      const sx = -((slatCount - 1) * 1.2) / 2 + i * 1.2
      const slat = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, wallH - 0.4, 0.14),
        toonMat(i % 2 === 0 ? 0x7c4a26 : 0x6d3f20, 0.76),
      )
      slat.position.set(sx, wallH / 2 - 0.2, wallZ + 0.42)
      slat.receiveShadow = true
      this.root.add(slat)
    }

    // 兩側木質斜翼牆
    for (const side of [-1, 1]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, wallH, 18), toonMat(0x522e19, 0.8))
      sideWall.position.set(side * (hallW / 2 + 2.6), wallH / 2 - 0.2, wallZ + 8.6)
      sideWall.receiveShadow = true
      this.root.add(sideWall)
    }

    // 雙排階梯式上排木質舞台看台
    if (twoRows) {
      const riserW = hallW - 2
      const riser = new THREE.Mesh(new THREE.BoxGeometry(riserW, 3.0, 4.4), toonMat(0x6b3e22, 0.7))
      riser.position.set(0, 1.5, -4.1)
      riser.castShadow = true
      riser.receiveShadow = true
      this.root.add(riser)

      // 階梯前緣金色發光燈條
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(riserW + 0.1, 0.14, 0.16),
        new THREE.MeshStandardMaterial({
          color: 0xfde047,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.7,
          roughness: 0.25,
        }),
      )
      trim.position.set(0, 3.0, -1.88)
      this.root.add(trim)
    }

    // 復古霓虹燈帶（牆頂粉金藍霓虹管）
    const neonColors = [0xff4d8d, 0xfacc15, 0x38bdf8]
    const neonTopY = twoRows ? 9.4 : 6.7
    neonColors.forEach((hex, idx) => {
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      })
      this.neonMats.push(mat)
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, hallW + 2, 8), mat)
      tube.rotation.z = Math.PI / 2
      tube.position.set(0, neonTopY + idx * 0.28, wallZ + 0.56)
      this.root.add(tube)
    })

    // 牆面頂部復古霓虹招牌「PARTY dartCount」
    const bannerMesh = createBannerMesh()
    bannerMesh.position.set(0, twoRows ? 8.45 : 6.05, wallZ + 0.58)
    this.root.add(bannerMesh)

    // 懸掛派對彩燈串（橫跨飛鏢館上方）
    const stringCount = 2
    for (let s = 0; s < stringCount; s++) {
      const zStr = wallZ + 2.2 + s * 3.4
      const yTop = (twoRows ? 9.6 : 7.0) - s * 0.35
      const bulbCount = 15
      const span = hallW + 1
      for (let i = 0; i < bulbCount; i++) {
        const u = i / (bulbCount - 1)
        const x = (u - 0.5) * span
        const sag = Math.sin(u * Math.PI) * 0.95
        const color = PARTY_BULB_COLORS[(i + s * 2) % PARTY_BULB_COLORS.length]
        const mat = new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.8,
          roughness: 0.25,
        })
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), mat)
        bulb.position.set(x, yTop - sag, zStr)
        this.root.add(bulb)
        this.bulbs.push({ mat, phase: i * 0.55 + s * 1.4 })
      }
    }

    // 兩側派對氣球柱（createBalloonPost）
    const postX = hallW / 2 - 1.2
    this.root.add(three.createBalloonPost(-postX, wallZ + 2.2, 0))
    this.root.add(three.createBalloonPost(postX, wallZ + 2.2, 3))
    this.root.add(three.createBalloonPost(-postX - 1.0, 2.2, 1))
    this.root.add(three.createBalloonPost(postX + 1.0, 2.2, 4))

    // 派對館暖色室內照明（確保靶面與動物明亮鮮豔）
    const warmLight1 = new THREE.PointLight(0xffe4b5, 2.2, 36, 1.2)
    warmLight1.position.set(-hallW * 0.28, twoRows ? 8.5 : 6.5, 4.5)
    this.root.add(warmLight1)

    const warmLight2 = new THREE.PointLight(0xffedd5, 2.2, 36, 1.2)
    warmLight2.position.set(hallW * 0.28, twoRows ? 8.5 : 6.5, 4.5)
    this.root.add(warmLight2)
  }

  private buildStations(players: RosterPlayer[], twoRows: boolean) {
    const n = players.length
    const topCount = twoRows ? Math.ceil(n / 2) : n
    const botCount = twoRows ? n - topCount : 0

    const boardRadius = twoRows ? 1.24 : n <= 2 ? 1.72 : n === 3 ? 1.54 : 1.38
    const charScale = twoRows ? 0.72 : n <= 2 ? 0.92 : 0.84

    players.forEach((player, i) => {
      let row = 0
      let col = i
      let colsInRow = topCount
      if (twoRows && i >= topCount) {
        row = 1
        col = i - topCount
        colsInRow = botCount
      }

      const spacingX = twoRows ? 4.5 : n === 1 ? 0 : n === 2 ? 5.8 : n === 3 ? 4.9 : 4.35
      const x = (col - (colsInRow - 1) / 2) * spacingX

      const boardY = twoRows ? (row === 0 ? 5.6 : 2.15) : 3.25
      const boardZ = twoRows ? (row === 0 ? -5.35 : -1.75) : -2.55
      const floorY = twoRows ? (row === 0 ? 3.0 : 0) : 0

      const boardCenter = new THREE.Vector3(x, boardY, boardZ)
      const charX = x + boardRadius * 0.98
      const charZ = boardZ + (twoRows ? 1.35 : 1.75)
      const charPos = new THREE.Vector3(charX, floorY, charZ)
      const handPos = new THREE.Vector3(charX - 0.35 * charScale, floorY + 1.25 * charScale, charZ - 0.2)

      // ── 飛鏢靶群組 ──
      const boardGroup = new THREE.Group()
      boardGroup.position.copy(boardCenter)
      this.root.add(boardGroup)

      // 深木色背板 + 防脫靶外圈
      const backPlate = new THREE.Mesh(
        new THREE.CylinderGeometry(boardRadius * 1.18, boardRadius * 1.22, 0.2, 28),
        toonMat(0x3f2314, 0.65),
      )
      backPlate.rotation.x = Math.PI / 2
      backPlate.position.z = -0.1
      backPlate.castShadow = true
      backPlate.receiveShadow = true
      boardGroup.add(backPlate)

      // 玩家專屬色發光外框環
      const playerColor = new THREE.Color(player.hex)
      const haloMat = new THREE.MeshStandardMaterial({
        color: playerColor,
        emissive: playerColor,
        emissiveIntensity: 0.45,
        roughness: 0.25,
      })
      const halo = new THREE.Mesh(new THREE.TorusGeometry(boardRadius * 1.12, 0.085, 8, 32), haloMat)
      halo.position.z = 0.02
      boardGroup.add(halo)

      // 6 層高對比同心計分環（由外向內疊加，略錯開 Z 避免 z-fighting）
      let bullseyeMat!: THREE.MeshStandardMaterial
      for (let k = RINGS.length - 1; k >= 0; k--) {
        const ring = RINGS[k]
        const isBull = k === 0
        const mat = new THREE.MeshStandardMaterial({
          color: RING_HEX[k],
          emissive: isBull ? 0xff2222 : 0x000000,
          emissiveIntensity: isBull ? 0.35 : 0,
          roughness: isBull ? 0.25 : 0.55,
          metalness: 0.05,
        })
        if (isBull) bullseyeMat = mat

        const disc = new THREE.Mesh(
          new THREE.CylinderGeometry(boardRadius * ring.r, boardRadius * ring.r, 0.05, 32),
          mat,
        )
        disc.rotation.x = Math.PI / 2
        disc.position.z = (RINGS.length - 1 - k) * 0.012
        disc.receiveShadow = true
        boardGroup.add(disc)

        // 立體金屬絲環分隔線
        if (k > 0) {
          const wire = new THREE.Mesh(
            new THREE.TorusGeometry(boardRadius * ring.r, 0.014, 6, 32),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.2 }),
          )
          wire.position.z = (RINGS.length - 1 - k) * 0.012 + 0.03
          boardGroup.add(wire)
        }
      }

      // ── 靶位上方玩家燈牌（CanvasTexture） ──
      const signCanvas = document.createElement('canvas')
      signCanvas.width = 320
      signCanvas.height = 96
      const signTex = new THREE.CanvasTexture(signCanvas)
      signTex.colorSpace = THREE.SRGBColorSpace
      const signW = boardRadius * 1.95
      const signH = signW * (96 / 320)
      const signMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(signW, signH),
        new THREE.MeshBasicMaterial({ map: signTex, transparent: true }),
      )
      signMesh.position.set(0, boardRadius * 1.18 + signH * 0.52, 0.08)
      boardGroup.add(signMesh)

      const updateSign = (score: number, left: number) => {
        const g = signCanvas.getContext('2d')
        if (!g) return
        g.clearRect(0, 0, 320, 96)
        g.fillStyle = 'rgba(15, 23, 42, 0.86)'
        g.strokeStyle = player.hex
        g.lineWidth = 6
        g.beginPath()
        g.roundRect(6, 6, 308, 84, 24)
        g.fill()
        g.stroke()

        // 玩家名字
        g.fillStyle = '#ffffff'
        g.font = '800 28px "PingFang TC", "Noto Sans TC", system-ui, sans-serif'
        g.textAlign = 'left'
        g.textBaseline = 'middle'
        const label = draw.fitLabel(draw.canvasMeasure(g, 800), player.name, 185, 28, 16)
        g.font = `800 ${label.size}px "PingFang TC", "Noto Sans TC", system-ui, sans-serif`
        g.fillText(label.text, 22, 34)

        // 分數
        g.fillStyle = '#fde047'
        g.font = '900 30px system-ui, sans-serif'
        g.textAlign = 'right'
        g.fillText(`${score}分`, 298, 34)

        // 剩餘鏢點點
        for (let d = 0; d < this.dartCount; d++) {
          const active = d < left
          g.beginPath()
          g.arc(34 + d * 30, 68, 9, 0, Math.PI * 2)
          g.fillStyle = active ? player.hex : 'rgba(255,255,255,0.18)'
          g.fill()
          if (active) {
            g.lineWidth = 2
            g.strokeStyle = '#ffffff'
            g.stroke()
          }
        }
        if (left === 0) {
          g.fillStyle = '#4ade80'
          g.font = '800 22px system-ui, sans-serif'
          g.textAlign = 'right'
          g.fillText('完成 ✓', 298, 68)
        }
        signTex.needsUpdate = true
      }
      updateSign(0, this.dartCount)

      // ── 發光 3D 瞄準準心環（Reticle） ──
      const reticleGroup = new THREE.Group()
      reticleGroup.position.set(boardCenter.x, boardCenter.y, boardCenter.z + 0.26)
      reticleGroup.visible = false
      this.root.add(reticleGroup)

      const reticleMat = new THREE.MeshStandardMaterial({
        color: 0xffe600,
        emissive: 0xffe600,
        emissiveIntensity: 0.95,
        roughness: 0.2,
      })
      const rRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.038, 8, 24), reticleMat)
      reticleGroup.add(rRing)

      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.045, 0.045), reticleMat)
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.66, 0.045), reticleMat)
      reticleGroup.add(crossH, crossV)

      const centerDot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), reticleMat)
      reticleGroup.add(centerDot)

      // ── 瞄準光束（從動物手部連到準心） ──
      const aimBeamMat = new THREE.MeshBasicMaterial({
        color: playerColor,
        transparent: true,
        opacity: 0.45,
      })
      const aimBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), aimBeamMat)
      aimBeam.visible = false
      this.root.add(aimBeam)

      // ── 選手手上的預備飛鏢（瞄準時顯示） ──
      const holdDart = createThrowable(player)
      holdDart.scale.setScalar(0.85)
      holdDart.position.copy(handPos)
      holdDart.visible = false
      this.root.add(holdDart)

      // ── 3D 動物選手 ──
      const ch = new three.PartyCharacter(player, i)
      ch.root.position.copy(charPos)
      ch.root.scale.setScalar(charScale)
      ch.setFacing(0) // 預設面向鏡頭
      ch.setLabelVisible(false) // 靶上已有大型專屬燈牌，避免重複遮擋
      ch.setAnimation('idle', 1)
      ch.hold(holdDart, { aimed: true })
      this.root.add(ch.root)
      this.chars.set(player.id, ch)

      this.stations.set(player.id, {
        player,
        index: i,
        row,
        boardCenter,
        boardRadius,
        charPos,
        charScale,
        handPos,
        boardGroup,
        bullseyeMat,
        haloMat,
        reticleGroup,
        reticleMat,
        aimBeam,
        aimBeamMat,
        holdDart,
        boardShake: 0,
        bullseyeFlash: 0,
        signCanvas,
        signTex,
        lastScore: 0,
        lastLeft: this.dartCount,
        updateSign,
      })
    })
  }

  private computeCameraRig(n: number, twoRows: boolean) {
    if (!twoRows) {
      const zDist = n === 1 ? 7.8 : n === 2 ? 9.6 : n === 3 ? 12.2 : 14.8
      this.camReadyPos.set(0, 3.65, zDist)
      this.camReadyLook.set(0, 2.95, -2.5)
      this.camIntroStartPos.set(-4.5, 6.2, zDist + 3.8)
      this.camIntroStartLook.set(0, 3.1, -2.5)
    } else {
      const zDist = n <= 6 ? 13.0 : 15.6
      this.camReadyPos.set(0, 4.55, zDist)
      this.camReadyLook.set(0, 3.75, -3.5)
      this.camIntroStartPos.set(-5.2, 7.6, zDist + 4.2)
      this.camIntroStartLook.set(0, 3.9, -3.5)
    }
  }

  /** 更新瞄準準心、瞄準光束與手上預備飛鏢 */
  setAim(playerId: string, active: boolean, aimX = 0, aimY = 0, shaky = false, steadyProgress = 0) {
    const st = this.stations.get(playerId)
    if (!st) return
    st.reticleGroup.visible = active
    st.aimBeam.visible = active
    st.holdDart.visible = active
    // 光束與出手點跟著真正的手
    this.chars.get(playerId)?.grips?.right.position(st.handPos)

    if (!active) {
      st.haloMat.emissiveIntensity = 0.42
      return
    }

    const wx = st.boardCenter.x + aimX * st.boardRadius
    const wy = st.boardCenter.y - aimY * st.boardRadius
    const wz = st.boardCenter.z + 0.24
    st.reticleGroup.position.set(wx, wy, wz)

    // 越穩越聚焦縮小，手抖時變紅閃爍放大
    const scale = shaky ? 1.12 + Math.sin(performance.now() * 0.04) * 0.14 : 1.15 - steadyProgress * 0.35
    st.reticleGroup.scale.setScalar(scale)
    const colorHex = shaky ? 0xff3b3b : 0xffe600
    st.reticleMat.color.setHex(colorHex)
    st.reticleMat.emissive.setHex(colorHex)
    st.haloMat.emissiveIntensity = shaky ? 1.0 : 0.78

    // 更新瞄準光束（從手部連向準心）
    const target = new THREE.Vector3(wx, wy, wz)
    const dir = target.clone().sub(st.handPos)
    const dist = Math.max(0.01, dir.length())
    st.aimBeam.position.copy(st.handPos).addScaledVector(dir, 0.5)
    st.aimBeam.scale.set(1, dist, 1)
    st.aimBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
    st.aimBeamMat.opacity = shaky ? 0.65 : 0.38

    // 手上預備飛鏢對準目標
    st.holdDart.position.copy(st.handPos)
    st.holdDart.lookAt(target)
    // createDartMesh 針尖朝 -Z，lookAt 會讓 +Z 指向 target，所以再繞 Y 轉 180 度
    st.holdDart.rotateY(Math.PI)
  }

  /** 發射一支 3D 飛鏢飛向靶面落點 */
  launchDart(playerId: string, dart: Dart, onImpact?: (worldPos: THREE.Vector3) => void) {
    const st = this.stations.get(playerId)
    if (!st) return

    const mesh = createThrowable(st.player)
    const scale = st.boardRadius * 0.56
    mesh.scale.setScalar(scale)
    mesh.position.copy(st.handPos)
    this.root.add(mesh)

    const localX = dart.x * st.boardRadius
    const localY = -dart.y * st.boardRadius
    const targetLocal = new THREE.Vector3(localX, localY, 0.22)
    const targetWorld = st.boardCenter.clone().add(targetLocal)

    this.flyingDarts.push({
      mesh,
      station: st,
      dart,
      startPos: st.handPos.clone(),
      targetWorld,
      targetLocal,
      elapsed: 0,
      duration: 0.21,
      phase: 'fly',
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      floorY: st.charPos.y + 0.1,
      onImpact,
    })
  }

  /** 每幀更新派對燈效、靶面震動、紅心閃光與飛行/彈落飛鏢 */
  update(dt: number, t: number) {
    // 彩燈閃爍
    for (const b of this.bulbs) {
      b.mat.emissiveIntensity = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 4.2 + b.phase))
    }
    for (let i = 0; i < this.neonMats.length; i++) {
      this.neonMats[i].emissiveIntensity = 0.72 + 0.22 * Math.sin(t * 3.0 + i * 1.2)
    }

    // 靶面震動與紅心金光衰減
    this.stations.forEach((st) => {
      if (st.boardShake > 0) {
        st.boardShake = Math.max(0, st.boardShake - dt * 5.2)
        const s = Math.sin(st.boardShake * 28) * st.boardShake * 0.06
        st.boardGroup.position.set(st.boardCenter.x + s * 0.4, st.boardCenter.y + s * 0.4, st.boardCenter.z - st.boardShake * 0.08)
      } else {
        st.boardGroup.position.copy(st.boardCenter)
      }

      if (st.bullseyeFlash > 0) {
        st.bullseyeFlash = Math.max(0, st.bullseyeFlash - dt * 1.9)
        const f = st.bullseyeFlash
        st.bullseyeMat.emissive.setRGB(1.0, 0.15 + f * 0.78, 0.1 + f * 0.15)
        st.bullseyeMat.emissiveIntensity = 0.35 + f * 1.9
      } else {
        st.bullseyeMat.emissive.setHex(0xff2222)
        st.bullseyeMat.emissiveIntensity = 0.35
      }
    })

    // 飛行與彈落飛鏢更新
    for (let i = this.flyingDarts.length - 1; i >= 0; i--) {
      const fd = this.flyingDarts[i]
      fd.elapsed += dt

      if (fd.phase === 'fly') {
        const p = Math.min(1, fd.elapsed / fd.duration)
        const pos = new THREE.Vector3().lerpVectors(fd.startPos, fd.targetWorld, p)
        // 微拋物線弧高
        pos.y += Math.sin(p * Math.PI) * 0.55
        fd.mesh.position.copy(pos)

        // 朝向飛行前方 + 高速繞軸自轉
        const nextP = Math.min(1, p + 0.08)
        const nextPos = new THREE.Vector3().lerpVectors(fd.startPos, fd.targetWorld, nextP)
        nextPos.y += Math.sin(nextP * Math.PI) * 0.55
        fd.mesh.lookAt(nextPos)
        fd.mesh.rotateY(Math.PI)
        fd.mesh.rotateZ(fd.elapsed * 26)

        if (p >= 1) {
          fd.onImpact?.(fd.targetWorld)
          if (fd.dart.points > 0) {
            // 命中！永久插進靶面並震動
            fd.phase = 'wobble'
            fd.elapsed = 0
            fd.station.boardShake = fd.dart.points >= 25 ? 1.0 : 0.65
            if (fd.dart.points >= 25) fd.station.bullseyeFlash = 1.0
            this.root.remove(fd.mesh)
            fd.mesh.position.copy(fd.targetLocal)
            fd.mesh.rotation.set(0, 0, fd.elapsed * 26)
            fd.station.boardGroup.add(fd.mesh)
          } else {
            // 脫靶！反彈翻滾掉落地面
            fd.phase = 'bounce'
            fd.elapsed = 0
            fd.vx = (this.random() - 0.5) * 2.8
            fd.vy = 1.8 + this.random() * 1.4
            fd.vz = 2.0 + this.random() * 1.6
            fd.rx = (this.random() - 0.5) * 14
            fd.ry = (this.random() - 0.5) * 14
            fd.rz = (this.random() - 0.5) * 14
          }
        }
      } else if (fd.phase === 'wobble') {
        // 插靶後的真實尾翼震動回彈
        const k = Math.max(0, 1 - fd.elapsed / 0.22)
        const w = Math.sin(fd.elapsed * 55) * 0.16 * k
        fd.mesh.rotation.x = w
        fd.mesh.rotation.y = w * 0.6
        if (k <= 0) {
          fd.mesh.rotation.x = 0
          fd.mesh.rotation.y = 0
          fd.phase = 'done'
          this.flyingDarts.splice(i, 1)
        }
      } else if (fd.phase === 'bounce') {
        fd.vy -= 14 * dt
        fd.mesh.position.x += fd.vx * dt
        fd.mesh.position.y += fd.vy * dt
        fd.mesh.position.z += fd.vz * dt
        fd.mesh.rotation.x += fd.rx * dt
        fd.mesh.rotation.y += fd.ry * dt
        fd.mesh.rotation.z += fd.rz * dt
        if (fd.mesh.position.y <= fd.floorY) {
          fd.mesh.position.y = fd.floorY
          fd.vy *= -0.3
          fd.vx *= 0.6
          fd.vz *= 0.6
          fd.rx *= 0.5
          fd.ry *= 0.5
          fd.rz *= 0.5
          if (Math.abs(fd.vy) < 0.35 && fd.elapsed > 0.5) {
            fd.phase = 'done'
            this.flyingDarts.splice(i, 1)
          }
        }
      }
    }
  }
}

function createBannerMesh(): THREE.Mesh {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 144
  const g = canvas.getContext('2d')
  if (g) {
    g.clearRect(0, 0, 768, 144)
    g.fillStyle = 'rgba(24, 15, 42, 0.88)'
    g.strokeStyle = '#facc15'
    g.lineWidth = 8
    g.beginPath()
    g.roundRect(12, 12, 744, 120, 32)
    g.fill()
    g.stroke()

    g.shadowColor = '#ff4d8d'
    g.shadowBlur = 18
    g.fillStyle = '#fef08a'
    g.font = '900 58px "PingFang TC", "Noto Sans TC", system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('🎯 派對飛鏢大賽 🎯', 384, 74)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 1.35),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
  )
}
