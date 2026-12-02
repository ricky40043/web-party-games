import * as THREE from 'three'
import * as draw from '../draw'
import type { RosterPlayer } from '../types'
import { PartyCharacter } from './characters'
import type { ParticleSystem } from './particles'

export interface RankItem {
  id: string
  rank: number
  score: number
  stat: string
}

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
  private origin: THREE.Vector3
  private confettiAcc = 0
  /** 剛上頒獎台的第一格要直接切鏡頭：從場地慢慢移過來會穿過場景模型 */
  private needCut = true

  constructor(origin = new THREE.Vector3(0, 0, 80)) {
    this.origin = origin.clone()
    this.group.position.copy(origin)

    // 圓形頒獎舞台底座
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(11, 11.5, 0.4, 24), toonMat(0x312e81, 0.65))
    floor.position.y = -0.2
    floor.receiveShadow = true
    this.group.add(floor)

    const ring = new THREE.Mesh(new THREE.TorusGeometry(10.8, 0.18, 8, 32), toonMat(0xfacc15, 0.35, 0.2))
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.04
    this.group.add(ring)

    const configs = [
      { x: 0, z: 0, h: 2.2, color: 0xfacc15, label: '1' },
      { x: -2.6, z: 0.2, h: 1.5, color: 0xe2e8f0, label: '2' },
      { x: 2.6, z: 0.2, h: 1.0, color: 0xd97706, label: '3' },
    ]
    for (const c of configs) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.2, c.h, 2.2), toonMat(c.color, 0.35, 0.2))
      box.position.set(c.x, c.h / 2, c.z)
      box.castShadow = true
      box.receiveShadow = true
      this.group.add(box)

      const badge = createBadge(c.label)
      badge.position.set(c.x, c.h * 0.55, c.z + 1.13)
      this.group.add(badge)

      this.spots.push(new THREE.Vector3(origin.x + c.x, origin.y + c.h, origin.z + c.z))
    }

    // 氣球與樹木裝飾
    this.group.add(createBalloonPost(-5.2, -2.5, 0))
    this.group.add(createBalloonPost(5.2, -2.5, 3))
    this.group.add(createTree(-7.2, -4.5, 1.1))
    this.group.add(createTree(7.2, -4.5, 1.15))

    this.group.visible = false
  }

  /** 把全部動物角色安排上頒獎台（前三名勝利動畫、其餘失敗動畫） */
  placeCharacters(ranks: RankItem[], chars: Map<string, PartyCharacter>, particles?: ParticleSystem) {
    this.group.visible = true
    this.needCut = true
    ranks.forEach((entry, idx) => {
      const ch = chars.get(entry.id)
      if (!ch) return
      // 面向 +Z（頒獎台相機在 +Z 方向）
      ch.setFacing(0)
      if (idx < 3) {
        ch.root.position.copy(this.spots[idx])
        ch.setLabelVisible(true)
        ch.setAnimation('victory', 1.05 + (2 - idx) * 0.1)
      } else {
        const side = idx % 2 === 0 ? 1 : -1
        const slot = Math.floor((idx - 3) / 2)
        ch.root.position.set(this.origin.x + side * (4.8 + slot * 1.6), this.origin.y, this.origin.z + 1.2 + slot * 1.0)
        ch.setLabelVisible(false)
        ch.setAnimation('lose', 1)
      }
    })
    particles?.spawnConfetti(this.origin.x, this.origin.y + 4.8, this.origin.z, 80)
  }

  updateCamera(camera: THREE.PerspectiveCamera, dt: number, elapsed: number, particles?: ParticleSystem) {
    const orbit = Math.sin(elapsed * 0.75) * 0.26
    const dist = 10.8
    const targetPos = new THREE.Vector3(
      this.origin.x + Math.sin(orbit) * dist,
      this.origin.y + 4.4,
      this.origin.z + Math.cos(orbit) * dist,
    )
    const look = new THREE.Vector3(this.origin.x, this.origin.y + 2.3, this.origin.z)
    if (this.needCut) {
      this.needCut = false
      camera.position.copy(targetPos)
    } else {
      camera.position.lerp(targetPos, Math.min(1, dt * 6))
    }
    camera.lookAt(look)

    if (particles) {
      this.confettiAcc += dt
      if (this.confettiAcc >= 0.55) {
        this.confettiAcc = 0
        particles.spawnConfetti(this.origin.x, this.origin.y + 5.0, this.origin.z, 22)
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
  opts: { floorColor?: number; wallColor?: number; screenW?: number; screenH?: number } = {},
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
    desk.position.set(x, 0.48, arcZ + 0.95)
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
    lamp.position.set(x, 1.0, arcZ + 0.95)
    root.add(lamp)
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
    updateAmbient(_dt, t) {
      for (const b of bulbs) {
        const m = b.mesh.material as THREE.MeshStandardMaterial
        m.emissiveIntensity = 0.45 + 0.45 * Math.sin(t * 4.5 + b.phase)
      }
    },
  }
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

    draw.text(g, p.name.slice(0, compact ? 3 : 5), x + 58, y + 34, compact ? 18 : 22, '#ffffff', 'left')
    draw.text(g, entry.stat, x + cardW - 12, y + 34, compact ? 18 : 21, '#fde047', 'right')
  })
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

  const panelW = 430
  const rowH = 52
  const panelH = 54 + ranks.length * rowH + 14
  const px = width - panelW - 36
  const py = height - panelH - 32
  draw.roundRect(g, px, py, panelW, panelH, 24, 'rgba(15, 23, 42, 0.84)', 'rgba(255,255,255,0.28)', 3)
  draw.text(g, '完整排名', px + panelW / 2, py + 29, 25, '#fde047')
  ranks.forEach((entry, i) => {
    const p = byId.get(entry.id)
    if (!p) return
    const ry = py + 56 + i * rowH
    draw.roundRect(g, px + 14, ry, panelW - 28, rowH - 8, 14, 'rgba(255,255,255,0.08)', p.hex, 2)
    const medal = entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `#${entry.rank}`
    draw.text(g, medal, px + 44, ry + 22, 23, '#ffffff')
    draw.text(g, p.name.slice(0, 6), px + 80, ry + 22, 23, '#ffffff', 'left')
    draw.text(g, entry.stat, px + panelW - 24, ry + 22, 20, '#fde047', 'right')
  })
}

function createBadge(label: string) {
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
