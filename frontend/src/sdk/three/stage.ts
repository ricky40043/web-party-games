import * as THREE from 'three'
import * as draw from '../draw'
import type { RosterPlayer } from '../types'
import { PartyCharacter } from './characters'
import { KEEP_OWN_ANIMATION } from '@/animations/core/animator'
import { pinOn } from '@/animations/core/limb-pin'
import type { ParticleSystem } from './particles'
import {
  buildEnvelopePoints,
  fitAwardCamera,
  layoutAwardPlacements,
  PODIUM_RIG_SAFE_NDC,
  type AwardCameraFraming,
  type AwardEntrySpec,
} from './award-framing'

export interface RankItem {
  id: string
  rank: number
  score: number
  stat: string
}

const _camPos = new THREE.Vector3()
const _chPos = new THREE.Vector3()
const DECOR_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.6, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 依分數計算排名（同分同名次） */
export function rankByScores(
  players: RosterPlayer[],
  scores: Record<string, number>,
  details: Record<string, string> = {},
  lowerIsBetter = false,
): RankItem[] {
  const list = players.map((p) => ({
    id: p.id,
    rank: 1,
    score: scores[p.id] ?? 0,
    stat: details[p.id] ?? `${Math.round(scores[p.id] ?? 0)} 分`,
  }))
  list.sort((a, b) => (lowerIsBetter ? a.score - b.score : b.score - a.score))
  for (let i = 0; i < list.length; i++) {
    list[i].rank = i > 0 && list[i].score === list[i - 1].score ? list[i - 1].rank : i + 1
  }
  return list
}

/**
 * 把 `rankByScores` 的玩家名次換成隊伍名次，和伺服器 `rankTeams` 一致：名次只數隊伍、不數隊員，
 * 第一隊有幾個人，第二隊都是第 2 名；同分的隊伍名次相同，下一隊跳號。沒分到隊的人自成一隊。
 */
export function rankTeams(ranks: RankItem[], teams: Record<string, string>): RankItem[] {
  const seen = new Set<string>()
  let last: number | undefined, place = 0
  return ranks.map((item) => {
    if (item.rank !== last) place = seen.size + 1
    last = item.rank
    seen.add(teams[item.id] ?? item.id)
    return { ...item, rank: place }
  })
}

/** 建立可共用的 Low Poly 氣球柱 */
export function createBalloonPost(x: number, z: number, colorOffset = 0): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 4.2, 6), toonMat(0xffffff, 0.4))
  post.position.y = 2.1
  post.castShadow = true
  g.add(post)
  for (let k = 0; k < 3; k++) {
    const bal = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.52, 1),
      toonMat(DECOR_COLORS[(k + colorOffset) % DECOR_COLORS.length], 0.35),
    )
    bal.position.set((k - 1) * 0.42, 4.5 + (k === 1 ? 0.45 : 0), (k - 1) * 0.25)
    bal.castShadow = true
    g.add(bal)
  }
  return g
}

/** 建立可共用的 Low Poly 圓樹 */
export function createTree(x: number, z: number, scale = 1): THREE.Group {
  const g = new THREE.Group()
  g.userData.isClassicTree = true
  g.userData.classicTreeScale = scale
  g.position.set(x, 0, z)
  g.scale.setScalar(scale)
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.38, 2.0, 6), toonMat(0x92400e, 0.85))
  trunk.position.y = 1.0
  trunk.castShadow = true
  const f1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4, 0), toonMat(0x16a34a, 0.72))
  f1.position.y = 2.7
  f1.castShadow = true
  const f2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), toonMat(0x22c55e, 0.72))
  f2.position.set(0.45, 3.65, 0.2)
  f2.castShadow = true
  g.add(trunk, f1, f2)
  return g
}

/**
 * 共用 3D 頒獎台（可放於任何 3D 遊戲場景的偏遠區域，賽後切換鏡頭至此）。
 */
export class PodiumRig {
  readonly group = new THREE.Group()
  private spots: THREE.Vector3[] = []
  private badges: Badge[] = []
  private origin: THREE.Vector3
  private confettiAcc = 0
  private fireworkAcc = 0
  private beams: THREE.Mesh[] = []
  private crownRing: THREE.Group | null = null
  /** 剛上頒獎台的第一格要直接切鏡頭：從場地慢慢移過來會穿過場景模型 */
  private needCut = true
  /** 台上的角色與各自要看的方向（null＝看鏡頭；笑 0 分玩家的人看那個人） */
  private placed: { ch: PartyCharacter; look: THREE.Vector3 | null }[] = []
  private envelopePoints: THREE.Vector3[] = []
  private placedCount = 0
  private cachedFraming: AwardCameraFraming | null = null
  private cachedAspect = -1
  private cachedFov = -1

  constructor(origin = new THREE.Vector3(0, 0, 80)) {
    this.origin = origin.clone()
    this.group.name = 'podium-rig'
    this.group.position.copy(origin)

    // 圓形頒獎舞台底座 + 內外雙層發光光環
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(11.2, 11.8, 0.45, 36),
      new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.35, metalness: 0.25 }),
    )
    floor.position.y = -0.22
    floor.receiveShadow = true
    this.group.add(floor)

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(10.9, 0.2, 10, 48),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.65, roughness: 0.25, metalness: 0.6 }),
    )
    outerRing.rotation.x = Math.PI / 2
    outerRing.position.y = 0.05
    this.group.add(outerRing)

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.4, 0.12, 8, 40),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.5 }),
    )
    innerRing.rotation.x = Math.PI / 2
    innerRing.position.y = 0.04
    this.group.add(innerRing)

    // 舞台後方發光弧形榮耀拱門
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(6.8, 0.28, 12, 40, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0.48, roughness: 0.25, metalness: 0.65 }),
    )
    arch.position.set(0, 0.2, -3.4)
    this.group.add(arch)

    // 拱門上的 9 顆星光燈球
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 10, 8),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfffbeb : 0x7dd3fc }),
      )
      bulb.position.set(Math.cos(a) * 6.8, 0.2 + Math.sin(a) * 6.8, -3.2)
      this.group.add(bulb)
    }

    // 4 道半透明動態舞台聚光燈光束
    const beamConfigs = [
      { x: -6.2, z: -2.2, color: 0xfde047, tilt: -0.35 },
      { x: 6.2, z: -2.2, color: 0x38bdf8, tilt: 0.35 },
      { x: -3.8, z: -4.2, color: 0xf472b6, tilt: -0.2 },
      { x: 3.8, z: -4.2, color: 0x4ade80, tilt: 0.2 },
    ]
    for (const bc of beamConfigs) {
      const beamGeo = new THREE.ConeGeometry(2.1, 13, 18, 1, true)
      beamGeo.translate(0, -6.5, 0)
      const beamMat = new THREE.MeshBasicMaterial({
        color: bc.color,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const beam = new THREE.Mesh(beamGeo, beamMat)
      beam.position.set(bc.x, 10.5, bc.z)
      beam.rotation.z = bc.tilt
      beam.userData.baseTilt = bc.tilt
      this.group.add(beam)
      this.beams.push(beam)
    }

    const configs = [
      { x: 0, z: 0, h: 2.3, color: 0xfacc15, emissive: 0xb45309, label: '1' },
      { x: -2.7, z: 0.25, h: 1.55, color: 0xe2e8f0, emissive: 0x475569, label: '2' },
      { x: 2.7, z: 0.25, h: 1.05, color: 0xd97706, emissive: 0x7c2d12, label: '3' },
    ]
    for (const c of configs) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(2.3, c.h, 2.3),
        new THREE.MeshStandardMaterial({ color: c.color, emissive: c.emissive, emissiveIntensity: 0.2, roughness: 0.28, metalness: 0.48 }),
      )
      box.position.set(c.x, c.h / 2, c.z)
      box.castShadow = true
      box.receiveShadow = true
      this.group.add(box)

      // 頒獎台頂部發光邊框
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(2.44, 0.12, 2.44),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: c.color, emissiveIntensity: 0.45, roughness: 0.2, metalness: 0.5 }),
      )
      cap.position.set(c.x, c.h - 0.04, c.z)
      this.group.add(cap)

      const badge = createBadge(c.label)
      badge.position.set(c.x, c.h * 0.52, c.z + 1.18)
      this.group.add(badge)
      this.badges.push(badge)

      this.spots.push(new THREE.Vector3(origin.x + c.x, origin.y + c.h, origin.z + c.z))
    }

    // 冠軍上方浮動發光星環
    const crownGroup = new THREE.Group()
    crownGroup.position.set(0, 5.4, 0)
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.08, 8, 28),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.7 }),
    )
    halo.rotation.x = Math.PI / 2
    crownGroup.add(halo)
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2
      const star = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.18, 0),
        new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfacc15, emissiveIntensity: 0.9 }),
      )
      star.position.set(Math.cos(a) * 0.95, 0.18, Math.sin(a) * 0.95)
      crownGroup.add(star)
    }
    this.group.add(crownGroup)
    this.crownRing = crownGroup

    // 氣球與樹木裝飾
    this.group.add(createBalloonPost(-5.4, -2.2, 0))
    this.group.add(createBalloonPost(5.4, -2.2, 3))
    this.group.add(createTree(-7.6, -4.6, 1.1))
    this.group.add(createTree(7.6, -4.6, 1.15))

    this.group.visible = false
  }

  /** 把全部角色安排上頒獎台（前三名勝利動畫、其餘失敗動畫，同分並列前 3 維持慶祝） */
  placeCharacters(ranks: RankItem[], chars: Map<string, PartyCharacter>, particles?: ParticleSystem) {
    this.group.visible = true
    this.needCut = true
    this.placed = []
    this.fireworkAcc = 0
    const podiumSpots = this.spots.map((s) => ({
      x: s.x - this.origin.x,
      y: s.y - this.origin.y,
      z: s.z - this.origin.z,
    }))
    const entrySpecs: AwardEntrySpec[] = ranks.map((entry) => {
      const ch = chars.get(entry.id) as (PartyCharacter & { player?: { character?: string } }) | undefined
      return {
        rank: entry.rank,
        character: ch?.player?.character,
        labelVisible: false,
      }
    })
    const placements = layoutAwardPlacements(entrySpecs, podiumSpots, this.origin)
    const activePlacements = [] as typeof placements
    const activeSpecs: AwardEntrySpec[] = []

    ranks.forEach((entry, idx) => {
      const ch = chars.get(entry.id)
      const placement = placements[idx]
      if (!ch) {
        // 有些遊戲（如 247）只有一位玩家有場上角色；頒獎台仍要留在畫面裡
        if (placement.onPodium) {
          activePlacements.push(placement)
          activeSpecs.push({ ...entrySpecs[idx], labelVisible: true })
        }
        return
      }
      const onPodium = placement.onPodium
      // 面向 +Z（頒獎台相機在 +Z 方向）；之後每一格由 faceAudience() 鎖成正對鏡頭
      ch.setFacing(placement.facingYaw)
      this.placed.push({ ch, look: null })
      ch.cutMotion(); ch.setRole(null)
      ch.stow()
      ch.setLabelNumber(entry.rank)
      // 台階號碼寫站上來的人的名次：並列或同隊時不會出現「第 1 名站在 2 號台」
      if (onPodium) drawBadge(this.badges[idx], String(entry.rank))
      ch.root.position.copy(placement.position)
      if (onPodium) {
        ch.setLabelVisible(true)
        ch.setAnimation('victory', 1.05 + (2 - idx) * 0.1)
      } else {
        ch.setLabelVisible(false)
        // 前面不到三個人才算前三；隊伍名次的第 2 名前面可能已有四個人
        ch.setAnimation(ranks.findIndex((r) => r.rank === entry.rank) < 3 ? 'victory' : 'lose', 1)
      }
      activePlacements.push(placement)
      activeSpecs.push({ ...entrySpecs[idx], labelVisible: onPodium })
    })
    this.laughAtZero(ranks, chars)
    this.envelopePoints = buildEnvelopePoints(activePlacements, activeSpecs)
    this.placedCount = activeSpecs.length
    this.cachedFraming = null
    particles?.spawnConfetti(this.origin.x, this.origin.y + 5.2, this.origin.z, 110)
    particles?.spawnSparks(this.origin.x - 4.2, this.origin.y + 5.6, this.origin.z - 2.0, 0xfacc15, 28)
    particles?.spawnSparks(this.origin.x + 4.2, this.origin.y + 5.6, this.origin.z - 2.0, 0x38bdf8, 28)
  }

  /**
   * When someone finished on 0 points (and not everyone did), the other players turn towards the nearest
   * zero-score player and laugh (owner's pick #34); the zero-score players play the losing motion.
   * The winner keeps celebrating unless nobody else is there to laugh.
   */
  private laughAtZero(ranks: RankItem[], chars: Map<string, PartyCharacter>) {
    const zero = ranks.filter(r => r.score === 0)
    if (!zero.length || zero.length === ranks.length) return
    for (const r of zero) chars.get(r.id)?.setAnimation('lose', 1)
    let laughers = ranks.slice(1).filter(r => r.score !== 0)
    if (!laughers.length) laughers = ranks.slice(0, 1)
    const p = new THREE.Vector3(), q = new THREE.Vector3()
    for (const r of laughers) {
      const ch = chars.get(r.id)
      if (!ch) continue
      ch.root.getWorldPosition(p)
      let best: THREE.Vector3 | null = null, bestD = Infinity
      for (const z of zero) {
        const zc = chars.get(z.id); if (!zc) continue
        zc.root.getWorldPosition(q); const d = p.distanceToSquared(q)
        if (d < bestD) { bestD = d; best = q.clone() }
      }
      if (!best) continue
      ch.setFacing(Math.atan2(best.x - p.x, best.z - p.z))
      ch.setAnimation('laugh', 1)
      const slot = this.placed.find((s) => s.ch === ch)
      if (slot) slot.look = best
    }
  }

  /**
   * 每一格把台上的人轉成正對鏡頭（觀眾）：有些遊戲頒獎時還會繼續設定角色面向或轉動 root，
   * 原本只在上台那一刻轉一次，角色會被轉成側身或背對。
   */
  private faceAudience(camera: THREE.Camera) {
    camera.getWorldPosition(_camPos)
    for (const s of this.placed) {
      const ch = s.ch as PartyCharacter & { facePodium?: (yaw: number | null) => void }
      if (!ch.facePodium) continue
      ch.root.rotation.x = 0
      ch.root.rotation.z = 0
      ch.root.getWorldPosition(_chPos)
      const to = s.look ?? _camPos
      ch.facePodium(Math.atan2(to.x - _chPos.x, to.z - _chPos.z))
    }
  }

  /** 離開頒獎台（例如同一批角色要回到遊戲場上）時解除面向鎖定 */
  releaseCharacters() {
    for (const s of this.placed) (s.ch as PartyCharacter & { facePodium?: (yaw: number | null) => void }).facePodium?.(null)
    this.placed = []
  }

  updateCamera(camera: THREE.PerspectiveCamera, dt: number, elapsed: number, particles?: ParticleSystem) {
    if (
      this.cachedFraming === null ||
      Math.abs(camera.aspect - this.cachedAspect) > 1e-4 ||
      Math.abs(camera.fov - this.cachedFov) > 1e-4
    ) {
      this.cachedAspect = camera.aspect
      this.cachedFov = camera.fov
      this.cachedFraming = fitAwardCamera({
        points: this.envelopePoints,
        count: Math.max(1, this.placedCount),
        aspect: camera.aspect,
        fovDeg: camera.fov,
        safeNdc: PODIUM_RIG_SAFE_NDC,
        origin: this.origin,
        defaultDist: 10.6,
        defaultDistBreath: 0,
        defaultOrbitMax: 0.28,
        defaultLookAt: new THREE.Vector3(this.origin.x, this.origin.y + 2.4, this.origin.z),
        defaultCamY: 4.35,
        camBreathY: 0,
      })
    }
    const framing = this.cachedFraming
    const orbit = Math.sin(elapsed * 0.75) * framing.orbitMax
    const dist = framing.baseDist
    const targetPos = new THREE.Vector3(
      this.origin.x + Math.sin(orbit) * dist,
      this.origin.y + framing.elevationY,
      this.origin.z + Math.cos(orbit) * dist,
    )
    const look = framing.lookAt
    if (this.needCut) {
      this.needCut = false
      camera.position.copy(targetPos)
    } else {
      camera.position.lerp(targetPos, Math.min(1, dt * 6))
    }
    camera.lookAt(look)
    this.faceAudience(camera)

    // 聚光燈左右掃射 + 冠軍光環旋轉漂浮
    this.beams.forEach((beam, i) => {
      const base = (beam.userData.baseTilt as number) ?? 0
      beam.rotation.z = base + Math.sin(elapsed * (1.8 + i * 0.35) + i * 1.4) * 0.24
    })
    if (this.crownRing) {
      this.crownRing.rotation.y = elapsed * 1.8
      this.crownRing.position.y = 5.25 + Math.sin(elapsed * 3.2) * 0.16
    }

    if (particles) {
      this.confettiAcc += dt
      if (this.confettiAcc >= 0.42) {
        this.confettiAcc = 0
        particles.spawnConfetti(this.origin.x + (Math.random() - 0.5) * 3.5, this.origin.y + 5.6, this.origin.z, 26)
      }
      this.fireworkAcc += dt
      if (this.fireworkAcc >= 0.85) {
        this.fireworkAcc = 0
        const side = Math.random() > 0.5 ? 1 : -1
        const color = DECOR_COLORS[Math.floor(Math.random() * DECOR_COLORS.length)]
        particles.spawnSparks(
          this.origin.x + side * (3.2 + Math.random() * 2.8),
          this.origin.y + 4.8 + Math.random() * 2.4,
          this.origin.z - 2.2,
          color,
          24,
        )
      }
    }
  }
}

export interface ShowStageRefs {
  root: THREE.Group
  chars: Map<string, PartyCharacter>
  deskLights: Map<string, THREE.MeshStandardMaterial>
  screenCanvas: HTMLCanvasElement
  screenCtx: CanvasRenderingContext2D | null
  screenTex: THREE.CanvasTexture
  screenMesh: THREE.Mesh
  updateAmbient(dt: number, t: number): void
}

/**
 * 共用 3D 綜藝答題／互動大螢幕舞台（適用於益智、搶答、觀察、棋盤、猜價等遊戲）。
 * - 1～8 隻 Low Poly 3D 動物站立於舞台前排專屬發光搶答台（答對亮綠跳躍、答錯亮紅垂頭）
 * - 背景為 16:9 巨型 3D LED 發光大螢幕（高解析 1280×720 CanvasTexture），保證題目與圖案極致清晰
 * - 兩側氣球柱、彩旗、聚光燈與發光地板，100% 維持 Low Poly 派對電視節目質感
 */
export function buildShowStage(
  players: RosterPlayer[],
  opts: { floorColor?: number; wallColor?: number; screenW?: number; screenH?: number; /** Contestants keep a hand on their buzzer and press it when they answer. */ buzzers?: boolean } = {},
): ShowStageRefs {
  const root = new THREE.Group()
  const floorColor = opts.floorColor ?? 0x2e236c
  const wallColor = opts.wallColor ?? 0x1e1650
  const screenW = opts.screenW ?? 13.6
  const screenH = opts.screenH ?? 7.4

  // 舞台地板 + 發光邊框
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(16, 17, 0.8, 32), toonMat(floorColor, 0.6))
  floor.position.set(0, -0.4, 2.5)
  floor.receiveShadow = true
  root.add(floor)

  const floorRing = new THREE.Mesh(new THREE.TorusGeometry(15.6, 0.22, 8, 40), toonMat(0xfacc15, 0.35, 0.2))
  floorRing.rotation.x = Math.PI / 2
  floorRing.position.set(0, 0.04, 2.5)
  root.add(floorRing)

  // 背景圓弧舞台牆
  const wall = new THREE.Mesh(new THREE.BoxGeometry(28, 12, 0.8), toonMat(wallColor, 0.7))
  wall.position.set(0, 5.5, -5.6)
  wall.receiveShadow = true
  root.add(wall)

  // 巨型 3D LED 螢幕外框 + CanvasTexture 畫面
  const frame = new THREE.Mesh(new THREE.BoxGeometry(screenW + 0.8, screenH + 0.8, 0.55), toonMat(0x0f172a, 0.35, 0.3))
  frame.position.set(0, 5.6, -4.9)
  frame.castShadow = true
  root.add(frame)

  const trim = new THREE.Mesh(new THREE.BoxGeometry(screenW + 1.0, 0.22, 0.62), toonMat(0xfacc15, 0.3, 0.3))
  trim.position.set(0, 5.6 + screenH / 2 + 0.42, -4.85)
  root.add(trim)

  const screenCanvas = document.createElement('canvas')
  screenCanvas.width = 1280
  screenCanvas.height = 720
  const screenCtx = screenCanvas.getContext('2d')
  const screenTex = new THREE.CanvasTexture(screenCanvas)
  screenTex.colorSpace = THREE.SRGBColorSpace

  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(screenW, screenH),
    new THREE.MeshBasicMaterial({ map: screenTex }),
  )
  screenMesh.position.set(0, 5.6, -4.6)
  root.add(screenMesh)

  // 兩側氣球柱與發光彩燈
  root.add(createBalloonPost(-screenW / 2 - 2.0, -3.5, 0))
  root.add(createBalloonPost(screenW / 2 + 2.0, -3.5, 3))

  const bulbs: { mesh: THREE.Mesh; phase: number }[] = []
  for (let i = 0; i < 12; i++) {
    const x = -screenW / 2 + (i / 11) * screenW
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 6),
      new THREE.MeshStandardMaterial({
        color: DECOR_COLORS[i % DECOR_COLORS.length],
        emissive: DECOR_COLORS[i % DECOR_COLORS.length],
        emissiveIntensity: 0.7,
      }),
    )
    bulb.position.set(x, 5.6 + screenH / 2 + 0.68, -4.55)
    root.add(bulb)
    bulbs.push({ mesh: bulb, phase: i * 0.6 })
  }

  // 1～8 隻 3D 動物選手 + 專屬彩色搶答台（弧形排開面向鏡頭）
  const chars = new Map<string, PartyCharacter>()
  const deskLights = new Map<string, THREE.MeshStandardMaterial>()
  const buzzers: Buzzer[] = []
  const deskZ = opts.buzzers ? 0.7 : 0.95, lampZ = opts.buzzers ? 0.54 : 0.95
  const n = Math.max(1, players.length)
  const span = Math.min(13.5, Math.max(3.6, (n - 1) * 2.15))

  players.forEach((p, i) => {
    const t = n === 1 ? 0.5 : i / (n - 1)
    const x = (t - 0.5) * span
    const arcZ = 1.6 + Math.abs(t - 0.5) * 1.4

    const ch = new PartyCharacter(p, i)
    ch.root.position.set(x, 0, arcZ)
    ch.setFacing(0) // 面向 +Z 鏡頭
    ch.setAnimation('idle', 1)
    root.add(ch.root)
    chars.set(p.id, ch)

    // 專屬立體搶答台（位於動物正前方）
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.95, 0.72), toonMat(new THREE.Color(p.hex).getHex(), 0.45))
    desk.position.set(x, 0.48, arcZ + deskZ)
    desk.castShadow = true
    desk.receiveShadow = true
    root.add(desk)

    const lightMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(p.hex),
      emissiveIntensity: 0.45,
      roughness: 0.25,
    })
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.14, 10), lightMat)
    lamp.position.set(x, 1.0, arcZ + lampZ)
    root.add(lamp)
    if (opts.buzzers) buzzers.push({ ch, lamp, desk, height: DESK_TOP, action: '', pressed: 0 })
    deskLights.set(p.id, lightMat)
  })

  return {
    root,
    chars,
    deskLights,
    screenCanvas,
    screenCtx,
    screenTex,
    screenMesh,
    updateAmbient(dt, t) {
      for (const b of buzzers) workBuzzer(b, dt)
      for (const b of bulbs) {
        const m = b.mesh.material as THREE.MeshStandardMaterial
        m.emissiveIntensity = 0.45 + 0.45 * Math.sin(t * 4.5 + b.phase)
      }
    },
  }
}

interface Buzzer { ch: PartyCharacter; lamp: THREE.Mesh; desk: THREE.Mesh; height: number; action: string; pressed: number }
const PRESS_SEC = 0.32, DESK_TOP = 0.955
/** Hand on the buzzer while waiting, pushed down for a moment on an answer, let go to celebrate or sulk. */
function workBuzzer(b: Buzzer, dt: number) {
  const action = b.ch.currentAction
  if (action !== b.action && (action === 'swing' || action === 'attack')) b.pressed = PRESS_SEC
  b.action = action
  b.pressed = Math.max(0, b.pressed - dt)
  // The desk comes up to the waist of whoever stands behind it, so a chibi's face is not hidden.
  const shoulder = b.ch.shoulderHeight
  // 沒有人形骨架的吉祥物身體很寬：桌子矮一點、離遠一點
  if (KEEP_OWN_ANIMATION.has(b.ch.player.character)) { b.height = 0.5; b.desk.position.z = b.ch.root.position.z + 1.05; b.lamp.position.z = b.desk.position.z - 0.12 }
  if (shoulder) b.height += (THREE.MathUtils.clamp(shoulder * 0.72, 0.42, 1.1) - b.height) * Math.min(1, dt * 6)
  b.desk.scale.y = b.height / DESK_TOP
  b.desk.position.y = b.height / 2
  b.lamp.position.y = b.height + 0.045 - Math.sin((b.pressed / PRESS_SEC) * Math.PI) * 0.06
  const holding = b.pressed > 0 || action === 'idle' || action === 'swing' || action === 'attack'
  b.ch.pin(holding ? { leftHand: pinOn(b.lamp, { x: 0.04, y: 0.1, z: -0.06 }, { fingers: { x: -0.15, y: -0.12, z: 1 }, palm: { x: 0, y: -1, z: 0 }, fist: 0 }) } : null)
}

const HUD_FONT = '"PingFang TC","Noto Sans TC",system-ui,sans-serif'
/** 成績太長時先省略中間段（頭尾保留，最後一段通常是比名次的分數），再只留最後一段，最後才截斷。 */
export function shortStat(width: (text: string) => number, stat: string, room: number): string {
  if (width(stat) <= room) return stat
  const parts = stat.split(/\s*[·・｜．]\s*/).filter(Boolean)
  if (parts.length > 1) {
    const last = parts[parts.length - 1]!
    for (const s of [`${parts[0]} · ${last}`, last]) if (width(s) <= room) return s
  }
  const chars = [...stat]
  while (chars.length > 1 && width(`${chars.join('')}…`) > room) chars.pop()
  return `${chars.join('')}…`
}

/**
 * 一張名次卡的排版：優先單行完整顯示名字；放不下時縮字或改為兩行（名字在上、成績在下）；
 * 降到最低字級（14px）仍超出才從尾端安全截斷並加「…」，不硬切、不破壞 emoji。
 */
export function layoutRankCard(measure: (text: string, size: number) => number, fullName: string, stat: string, cardW: number, compact: boolean): { name: string; nameSize: number; statSize: number; twoLines: boolean; stat?: string } {
  const clean = fullName.trim()
  const chars = [...clean]
  const left = 58, right = 12, gap = 8
  const room = Math.max(40, cardW - left - right)
  const nameBase = compact ? 18 : 22, nameMinSingle = 15
  const statMax = compact ? 18 : 21, statMin = 17

  // 第一步：優先單行完整顯示全名（維持原本短名字級）
  for (let nameSize = nameBase; nameSize >= nameMinSingle; nameSize--) {
    const nameW = measure(clean, nameSize)
    for (let statSize = statMax; statSize >= statMin; statSize--) {
      if (nameW + gap + measure(stat, statSize) <= room) {
        return { name: clean, nameSize, statSize, twoLines: false }
      }
    }
  }

  // 第二步：兩行模式，整條寬度給名字並先縮字求完整顯示
  let statSize = 18
  while (statSize > 14 && measure(stat, statSize) > room) statSize--
  const shown = shortStat((s) => measure(s, statSize), stat, room)
  const cut = shown === stat ? undefined : shown
  for (let nameSize = 20; nameSize >= 14; nameSize--) {
    if (measure(clean, nameSize) <= room) {
      return { name: clean, nameSize, statSize, twoLines: true, stat: cut }
    }
  }

  // 第三步：超長自訂名字降到 14px 仍放不下，從尾端安全截斷並加上「…」
  const minNameSize = 14
  const ellipsis = '…'
  for (let len = chars.length - 1; len >= 1; len--) {
    const candidate = `${chars.slice(0, len).join('')}${ellipsis}`
    if (measure(candidate, minNameSize) <= room) {
      return { name: candidate, nameSize: minNameSize, statSize, twoLines: true, stat: cut }
    }
  }
  return { name: ellipsis, nameSize: minNameSize, statSize, twoLines: true, stat: cut }
}

/** 共用底部即時排名膠囊條（2～8 人緊湊防重疊） */
export function drawHudRankBar(
  g: CanvasRenderingContext2D,
  players: RosterPlayer[],
  ranks: RankItem[],
  width = 1920,
  height = 1080,
) {
  const n = ranks.length
  if (!n) return
  const byId = new Map(players.map((p) => [p.id, p]))
  const padX = 48
  const gap = 14
  const cardW = Math.min(280, (width - padX * 2 - gap * (n - 1)) / n)
  const totalW = cardW * n + gap * (n - 1)
  const startX = (width - totalW) / 2
  const y = height - 88
  const compact = cardW < 230

  ranks.forEach((entry, idx) => {
    const p = byId.get(entry.id)
    if (!p) return
    const x = startX + idx * (cardW + gap)
    draw.roundRect(g, x, y, cardW, 66, 18, 'rgba(15, 23, 42, 0.8)', p.hex, 3.5)

    const medalColor = entry.rank === 1 ? '#facc15' : entry.rank === 2 ? '#e2e8f0' : entry.rank === 3 ? '#f59e0b' : '#94a3b8'
    draw.roundRect(g, x + 10, y + 14, 40, 38, 10, medalColor)
    draw.text(g, `#${entry.rank}`, x + 30, y + 34, 20, '#0f172a')

    const card = layoutRankCard((text, size) => { g.font = `800 ${size}px ${HUD_FONT}`; return g.measureText(text).width }, p.name, entry.stat, cardW, compact)
    draw.text(g, card.name, x + 58, y + (card.twoLines ? 21 : 34), card.nameSize, '#ffffff', 'left')
    if (card.twoLines) draw.text(g, card.stat ?? entry.stat, x + 58, y + 47, card.statSize, '#fde047', 'left')
    else draw.text(g, entry.stat, x + cardW - 12, y + 34, card.statSize, '#fde047', 'right')
  })
}

export function layoutPodiumRow(
  measure: (text: string, size: number) => number,
  name: string,
  stat: string,
  innerW = 460,
): { name: string; nameSize: number; statSize: number; twoLines?: boolean; stat?: string } {
  const chars = [...name]
  const gap = 16
  const medalLeft = 66
  const rightPad = 8
  const usable = Math.max(80, innerW - medalLeft - rightPad)

  // 名字會被截短時改兩行：名字在上、成績在下，兩者都完整
  if (measure(chars.slice(0, 8).join(''), 18) + gap + measure(stat, 16) > usable) {
    let nameSize = 18, statSize = 16
    while (nameSize > 14 && measure(name, nameSize) > usable) nameSize--
    while (statSize > 14 && measure(stat, statSize) > usable) statSize--
    const shown = shortStat((s) => measure(s, statSize), stat, usable)
    let cut = chars.length
    while (cut > 1 && measure(`${chars.slice(0, cut).join('')}…`, nameSize) > usable) cut--
    return { name: measure(name, nameSize) <= usable ? name : `${chars.slice(0, cut).join('')}…`, nameSize, statSize, twoLines: true, stat: shown === stat ? undefined : shown }
  }

  // 先嘗試維持 20px 成績與 22px 名字；放不下時依序縮成績字級（20→16）再縮名字字級（22→18）並安全截斷
  for (let statSize = 20; statSize >= 16; statSize--) {
    const statW = measure(stat, statSize)
    const nameMaxW = usable - gap - statW
    if (nameMaxW <= 0) continue
    const fullChars = Math.min(8, chars.length)
    for (let nameSize = 22; nameSize >= 18; nameSize--) {
      const fullText = chars.slice(0, fullChars).join('')
      if (measure(fullText, nameSize) <= nameMaxW) {
        return { name: fullText, nameSize, statSize }
      }
    }
    const nameSize = 18
    if (measure(chars.slice(0, Math.min(4, chars.length)).join(''), nameSize) <= nameMaxW || statSize === 16) {
      let cut = Math.min(8, chars.length)
      while (cut > 1 && measure(`${chars.slice(0, cut).join('')}…`, nameSize) > nameMaxW) cut--
      const candidate = cut === chars.length ? chars.join('') : `${chars.slice(0, cut).join('')}…`
      return { name: candidate, nameSize, statSize }
    }
  }
  return { name: chars.slice(0, 4).join(''), nameSize: 18, statSize: 16 }
}

/** 共用頒獎典禮 HUD（頂部標題 + 右下完整排名卡，不遮中央 3D 頒獎台） */
export function drawPodiumHud(
  g: CanvasRenderingContext2D,
  title: string,
  players: RosterPlayer[],
  ranks: RankItem[],
  width = 1920,
  height = 1080,
) {
  const byId = new Map(players.map((p) => [p.id, p]))
  draw.roundRect(g, 580, 24, 760, 78, 39, 'rgba(15, 23, 42, 0.84)', '#facc15', 5)
  draw.text(g, `🏆 ${title} 🏆`, 960, 64, 42, '#facc15')

  const panelW = 488
  const rowH = 52
  const panelH = 54 + ranks.length * rowH + 14
  const px = width - panelW - 36
  const py = height - panelH - 32
  draw.roundRect(g, px, py, panelW, panelH, 24, 'rgba(15, 23, 42, 0.84)', 'rgba(255,255,255,0.28)', 3)
  draw.text(g, '完整排名', px + panelW / 2, py + 29, 25, '#fde047')
  const measure = (text: string, size: number) => {
    g.font = `800 ${size}px ${HUD_FONT}`
    return g.measureText(text).width
  }
  ranks.forEach((entry, i) => {
    const p = byId.get(entry.id)
    if (!p) return
    const ry = py + 56 + i * rowH
    draw.roundRect(g, px + 14, ry, panelW - 28, rowH - 8, 14, 'rgba(255,255,255,0.08)', p.hex, 2)
    const medal = entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `#${entry.rank}`
    draw.text(g, medal, px + 44, ry + 22, 23, '#ffffff')
    const row = layoutPodiumRow(measure, p.name, entry.stat, panelW - 28)
    draw.text(g, row.name, px + 80, ry + (row.twoLines ? 13 : 22), row.nameSize, '#ffffff', 'left')
    if (row.twoLines) { draw.text(g, row.stat ?? entry.stat, px + 80, ry + 32, row.statSize, '#fde047', 'left'); return }
    draw.text(g, entry.stat, px + panelW - 22, ry + 22, row.statSize, '#fde047', 'right')
  })
}

type Badge = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>

function drawBadge(badge: Badge, label: string) {
  if (badge.userData.label === label) return
  badge.userData.label = label
  const tex = badge.material.map as THREE.CanvasTexture
  const g = (tex.image as HTMLCanvasElement).getContext('2d')
  if (g) {
    g.clearRect(0, 0, 128, 128)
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
  tex.needsUpdate = true
}

function createBadge(label: string): Badge {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), new THREE.MeshBasicMaterial({ map: tex, transparent: true }))
  drawBadge(badge, label)
  return badge
}
