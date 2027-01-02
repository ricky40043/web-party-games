import * as THREE from 'three'
import { draw, three, type RosterPlayer } from '@/sdk'
import { COLORS, type Color, type Status } from './logic'

export interface ColorStyle {
  name: string
  hex: string
  num: number
  offNum: number
  freq: number
  pos: [number, number, number]
}

/** 四色燈塔配色與 2×2 空間佈局（與手機 2 欄按鈕位置一致：上排紅綠、下排藍黃） */
export const TOWER_COLORS: Record<Color, ColorStyle> = {
  r: { name: '紅', hex: '#ff4d6d', num: 0xff4d6d, offNum: 0x5c1424, freq: 330, pos: [-1.85, 5.25, -1.6] },
  g: { name: '綠', hex: '#2ec27e', num: 0x2ec27e, offNum: 0x0f472d, freq: 392, pos: [1.85, 5.25, -1.6] },
  b: { name: '藍', hex: '#3a86ff', num: 0x3a86ff, offNum: 0x132b5e, freq: 523, pos: [-1.85, 2.75, -1.6] },
  y: { name: '黃', hex: '#ffd23f', num: 0xffd23f, offNum: 0x5c470b, freq: 659, pos: [1.85, 2.75, -1.6] },
}

interface LampNode {
  color: Color
  group: THREE.Group
  glassMesh: THREE.Mesh
  glassMat: THREE.MeshStandardMaterial
  ringMesh: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
  pointLight: THREE.PointLight
  shockMesh: THREE.Mesh
  shockMat: THREE.MeshBasicMaterial
  pulse: number
  shockAge: number
}

interface PlayerDesk {
  root: THREE.Group
  basePos: THREE.Vector3
  lampMat: THREE.MeshStandardMaterial
  barMat: THREE.MeshStandardMaterial
  flashColor: THREE.Color
  flashAge: number
}

export interface ScreenState {
  phase: 'wait' | 'intro' | 'show' | 'input' | 'result' | 'podium' | 'done'
  round: number
  seqLength: number
  litIndex: number
  aliveCount: number
  totalCount: number
  inputRemain: number
  inputTotal: number
  players: RosterPlayer[]
  status: Map<string, Status>
  progress: Map<string, number>
  bestLength: Map<string, number>
}

function toonMat(color: number, roughness = 0.55, metalness = 0.1) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export class MemoryLightsScene {
  readonly root = new THREE.Group()
  readonly chars = new Map<string, three.PartyCharacter>()
  readonly podium: three.PodiumRig

  private lamps = new Map<Color, LampNode>()
  private desks = new Map<string, PlayerDesk>()
  private stars: { mesh: THREE.Mesh; phase: number; baseScale: number }[] = []
  private crownRing!: THREE.Mesh
  private stageNeonRings: THREE.MeshStandardMaterial[] = []

  private screenCanvas: HTMLCanvasElement
  private screenCtx: CanvasRenderingContext2D | null
  private screenTex: THREE.CanvasTexture

  constructor(
    players: RosterPlayer[],
    private random: () => number,
  ) {
    this.buildStageEnvironment()
    this.buildStarfield()
    this.buildMemoryTower()

    // 後方 16:9 LED 輔助資訊板
    const { canvas, ctx, tex } = this.buildBackScreen()
    this.screenCanvas = canvas
    this.screenCtx = ctx
    this.screenTex = tex

    // 前排 1～8 隻動物選手與科幻操作台
    this.buildPlayerDesks(players)

    // 3D 頒獎台（置於偏遠區域）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.root.add(this.podium.group)
  }

  private buildStageEnvironment() {
    // 雙層科幻圓形舞台地板
    const outerFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(18.5, 19.8, 0.9, 32),
      toonMat(0x160f38, 0.65, 0.2),
    )
    outerFloor.position.set(0, -0.45, 1.5)
    outerFloor.receiveShadow = true
    this.root.add(outerFloor)

    const innerFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(13.8, 14.3, 0.24, 32),
      toonMat(0x231757, 0.52, 0.18),
    )
    innerFloor.position.set(0, 0.02, 1.2)
    innerFloor.receiveShadow = true
    this.root.add(innerFloor)

    // 發光霓虹舞台邊環
    const ringConfigs = [
      { r: 14.0, y: 0.15, color: 0x38bdf8, tube: 0.12 },
      { r: 17.8, y: 0.04, color: 0xc084fc, tube: 0.16 },
      { r: 5.4, y: 0.16, color: 0xfacc15, tube: 0.09, z: -1.6 },
    ]
    for (const rc of ringConfigs) {
      const mat = new THREE.MeshStandardMaterial({
        color: rc.color,
        emissive: rc.color,
        emissiveIntensity: 0.95,
        roughness: 0.25,
      })
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rc.r, rc.tube, 8, 48), mat)
      ring.rotation.x = Math.PI / 2
      ring.position.set(0, rc.y, rc.z ?? 1.2)
      this.root.add(ring)
      this.stageNeonRings.push(mat)
    }

    // 舞台兩側科幻光柱與派對氣球柱
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.65, 11.5, 8),
        toonMat(0x1e1b4b, 0.4, 0.35),
      )
      pillar.position.set(side * 12.2, 5.75, -5.4)
      pillar.castShadow = true
      this.root.add(pillar)

      const stripMat = new THREE.MeshStandardMaterial({
        color: side < 0 ? 0x38bdf8 : 0xf472b6,
        emissive: side < 0 ? 0x38bdf8 : 0xf472b6,
        emissiveIntensity: 1.1,
      })
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 9.8, 0.18), stripMat)
      strip.position.set(side * 11.75, 5.6, -5.0)
      this.root.add(strip)

      this.root.add(three.createBalloonPost(side * 10.6, -2.8, side < 0 ? 0 : 3))
    }

    // 舞台紫羅蘭聚光補光
    const stageGlow = new THREE.PointLight(0x818cf8, 2.2, 30, 1.5)
    stageGlow.position.set(0, 10.5, 2.5)
    this.root.add(stageGlow)
  }

  private buildStarfield() {
    const starGeo = new THREE.OctahedronGeometry(0.24, 0)
    const palette = [0xffffff, 0xfef08a, 0xbae6fd, 0xf5d0fe]
    for (let i = 0; i < 64; i++) {
      const theta = (this.random() - 0.5) * Math.PI * 1.4
      const phi = 0.16 + this.random() * 0.72
      const dist = 36 + this.random() * 28
      const col = palette[i % palette.length]
      const mat = new THREE.MeshBasicMaterial({ color: col })
      const mesh = new THREE.Mesh(starGeo, mat)
      mesh.position.set(
        Math.sin(theta) * Math.cos(phi) * dist,
        Math.sin(phi) * dist + 4,
        -Math.cos(theta) * Math.cos(phi) * dist,
      )
      const baseScale = 0.55 + this.random() * 0.95
      mesh.scale.setScalar(baseScale)
      this.root.add(mesh)
      this.stars.push({ mesh, phase: this.random() * Math.PI * 2, baseScale })
    }
  }

  /** 打造中央巨型 3D 四色發光記憶燈塔 */
  private buildMemoryTower() {
    const tower = new THREE.Group()
    this.root.add(tower)

    // 燈塔主底座（六角形雙層金屬能量台）
    const base1 = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.3, 0.85, 6), toonMat(0x1e1b4b, 0.38, 0.45))
    base1.position.set(0, 0.42, -1.6)
    base1.castShadow = true
    base1.receiveShadow = true
    tower.add(base1)

    const base2 = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 3.3, 0.55, 6), toonMat(0x312e81, 0.35, 0.4))
    base2.position.set(0, 1.1, -1.6)
    base2.castShadow = true
    tower.add(base2)

    // 中央主脊柱 + 上下支架橫樑
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 7.6, 8), toonMat(0x0f172a, 0.32, 0.55))
    spine.position.set(0, 4.8, -1.9)
    spine.castShadow = true
    tower.add(spine)

    for (const y of [2.75, 5.25]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.28, 0.36), toonMat(0x334155, 0.35, 0.5))
      arm.position.set(0, y, -1.85)
      arm.castShadow = true
      tower.add(arm)
    }

    // 燈塔頂部冠冕與旋轉星環
    const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), toonMat(0xfacc15, 0.25, 0.45))
    crown.position.set(0, 8.2, -1.6)
    tower.add(crown)

    this.crownRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.45, 0.08, 8, 28),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.1 }),
    )
    this.crownRing.position.set(0, 8.0, -1.6)
    this.crownRing.rotation.x = Math.PI * 0.38
    tower.add(this.crownRing)

    // 四顆巨大立體玻璃圓燈柱（紅 / 綠 / 藍 / 黃）
    for (const color of COLORS) {
      const st = TOWER_COLORS[color]
      const g = new THREE.Group()
      g.position.set(st.pos[0], st.pos[1], st.pos[2])
      tower.add(g)

      // 上下金屬燈帽
      const capGeo = new THREE.CylinderGeometry(0.92, 0.92, 0.22, 16)
      const capMat = toonMat(0x1e293b, 0.32, 0.6)
      const topCap = new THREE.Mesh(capGeo, capMat)
      topCap.position.y = 0.88
      const botCap = new THREE.Mesh(capGeo, capMat)
      botCap.position.y = -0.88
      g.add(topCap, botCap)

      // 巨大立體發光玻璃圓燈柱
      const glassMat = new THREE.MeshStandardMaterial({
        color: st.offNum,
        emissive: st.num,
        emissiveIntensity: 0.22,
        roughness: 0.16,
        metalness: 0.08,
      })
      const glassMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 1.56, 18), glassMat)
      glassMesh.castShadow = true
      g.add(glassMesh)

      // 外圍常駐發光環
      const ringMat = new THREE.MeshBasicMaterial({
        color: st.num,
        transparent: true,
        opacity: 0.38,
      })
      const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.075, 8, 28), ringMat)
      ringMesh.position.z = 0.06
      g.add(ringMesh)

      // 亮燈時向外擴散的 3D 光環（Shockwave）
      const shockMat = new THREE.MeshBasicMaterial({
        color: st.num,
        transparent: true,
        opacity: 0,
      })
      const shockMesh = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.11, 8, 32), shockMat)
      shockMesh.position.z = 0.22
      g.add(shockMesh)

      // 燈柱正面清晰色名徽章
      const badge = createColorBadge(st.name, st.hex)
      badge.position.set(0, 0, 0.9)
      g.add(badge)

      // 對應顏色點光源（亮起時照亮整個舞台與動物！）
      const pointLight = new THREE.PointLight(st.num, 0, 22, 1.5)
      pointLight.position.set(0, 0, 1.5)
      g.add(pointLight)

      this.lamps.set(color, {
        color,
        group: g,
        glassMesh,
        glassMat,
        ringMesh,
        ringMat,
        pointLight,
        shockMesh,
        shockMat,
        pulse: 0,
        shockAge: 1,
      })
    }
  }

  private buildBackScreen() {
    const screenW = 19.6
    const screenH = 11.0
    const y = 6.2
    const z = -6.9

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(screenW + 0.8, screenH + 0.8, 0.5),
      toonMat(0x0f172a, 0.35, 0.4),
    )
    frame.position.set(0, y, z - 0.3)
    this.root.add(frame)

    const topTrim = new THREE.Mesh(
      new THREE.BoxGeometry(screenW + 1.0, 0.24, 0.56),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xfacc15, emissiveIntensity: 0.45 }),
    )
    topTrim.position.set(0, y + screenH / 2 + 0.42, z - 0.22)
    this.root.add(topTrim)

    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const ctx = canvas.getContext('2d')
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace

    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(screenW, screenH),
      new THREE.MeshBasicMaterial({ map: tex }),
    )
    mesh.position.set(0, y, z)
    this.root.add(mesh)

    return { canvas, ctx, tex }
  }

  private buildPlayerDesks(players: RosterPlayer[]) {
    const n = Math.max(1, players.length)
    const span = Math.min(14.2, Math.max(3.6, (n - 1) * 2.1))

    players.forEach((p, i) => {
      const t = n === 1 ? 0.5 : i / (n - 1)
      const x = (t - 0.5) * span
      const z = 3.0 + Math.abs(t - 0.5) * 1.45

      const ch = new three.PartyCharacter(p, i)
      ch.root.position.set(x, 0.14, z)
      ch.setFacing(0)
      ch.setAnimation('idle', 1)
      this.root.add(ch.root)
      this.chars.set(p.id, ch)

      // 玩家專屬彩色操作台（位於角色前方）
      const deskGroup = new THREE.Group()
      deskGroup.position.set(x, 0.14, z + 0.92)
      this.root.add(deskGroup)

      const pColor = new THREE.Color(p.hex).getHex()
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.88, 0.68), toonMat(pColor, 0.42, 0.15))
      body.position.y = 0.44
      body.castShadow = true
      body.receiveShadow = true
      deskGroup.add(body)

      const topPlate = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.1, 0.74), toonMat(0x0f172a, 0.35, 0.45))
      topPlate.position.y = 0.9
      deskGroup.add(topPlate)

      // 台面四色迷你按鈕裝飾
      const btnCols = [0xff4d6d, 0x2ec27e, 0x3a86ff, 0xffd23f]
      btnCols.forEach((bc, bi) => {
        const btn = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.11, 0.08, 8),
          new THREE.MeshStandardMaterial({ color: bc, emissive: bc, emissiveIntensity: 0.45 }),
        )
        btn.position.set(-0.36 + bi * 0.24, 0.97, 0.06)
        deskGroup.add(btn)
      })

      // 操作台正面狀態發光燈條
      const lampMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: pColor,
        emissiveIntensity: 0.55,
        roughness: 0.22,
      })
      const frontLamp = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.18, 0.08), lampMat)
      frontLamp.position.set(0, 0.58, 0.35)
      deskGroup.add(frontLamp)

      // 台前底座能量條
      const barMat = new THREE.MeshStandardMaterial({
        color: pColor,
        emissive: pColor,
        emissiveIntensity: 0.45,
      })
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.09, 0.08), barMat)
      bar.position.set(0, 0.16, 0.35)
      deskGroup.add(bar)

      this.desks.set(p.id, {
        root: deskGroup,
        basePos: new THREE.Vector3(x, 0.14, z),
        lampMat,
        barMat,
        flashColor: new THREE.Color(p.hex),
        flashAge: 1,
      })
    })
  }

  /** 觸發指定顏色燈柱大亮 + 3D 擴散光環 + 星光粒子 */
  triggerLamp(color: Color, particles: three.ParticleSystem) {
    const lamp = this.lamps.get(color)
    if (!lamp) return
    lamp.pulse = 1
    lamp.shockAge = 0
    const [x, y, z] = TOWER_COLORS[color].pos
    particles.spawnSparks(x, y, z + 0.85, TOWER_COLORS[color].num, 18)
  }

  /** 觸發玩家操作台瞬間閃光 */
  flashDesk(playerId: string, colorHex: number) {
    const desk = this.desks.get(playerId)
    if (!desk) return
    desk.flashColor.setHex(colorHex)
    desk.flashAge = 0
  }

  getPlayerPosition(playerId: string): THREE.Vector3 | null {
    return this.desks.get(playerId)?.basePos ?? null
  }

  /** 每幀更新燈塔發光、光環擴散、星星閃爍與操作台狀態 */
  update(
    dt: number,
    time: number,
    activeLitColor: Color | null,
    status: Map<string, Status>,
    alive: Set<string>,
  ) {
    // 旋轉冠冕星環
    this.crownRing.rotation.z = time * 1.15
    this.crownRing.rotation.y = Math.sin(time * 0.9) * 0.4

    // 舞台霓虹環呼吸脈動
    this.stageNeonRings.forEach((mat, i) => {
      mat.emissiveIntensity = 0.78 + 0.32 * Math.sin(time * 2.8 + i * 1.4)
    })

    // 閃爍星空
    for (const st of this.stars) {
      const s = st.baseScale * (0.72 + 0.38 * Math.sin(time * 2.6 + st.phase))
      st.mesh.scale.setScalar(s)
    }

    // 四色發光記憶燈柱更新
    for (const [color, lamp] of this.lamps) {
      const style = TOWER_COLORS[color]
      const isLit = activeLitColor === color
      const targetPulse = isLit ? 1 : 0
      lamp.pulse = THREE.MathUtils.lerp(lamp.pulse, targetPulse, Math.min(1, dt * (isLit ? 22 : 9)))

      // 膨脹發亮
      const sc = 1 + lamp.pulse * 0.24
      lamp.glassMesh.scale.set(sc, 1 + lamp.pulse * 0.14, sc)
      lamp.glassMat.color.setHex(lamp.pulse > 0.25 ? style.num : style.offNum)
      lamp.glassMat.emissiveIntensity = 0.22 + lamp.pulse * 2.35
      lamp.ringMesh.scale.setScalar(1 + lamp.pulse * 0.22)
      lamp.ringMat.opacity = 0.32 + lamp.pulse * 0.68
      lamp.pointLight.intensity = lamp.pulse * 12.5

      // 3D 擴散光環動畫
      if (lamp.shockAge < 1) {
        lamp.shockAge = Math.min(1, lamp.shockAge + dt * 2.1)
        const ease = 1 - Math.pow(1 - lamp.shockAge, 3)
        lamp.shockMesh.scale.setScalar(1 + ease * 2.2)
        lamp.shockMat.opacity = Math.max(0, (1 - lamp.shockAge) * 0.9)
      } else {
        lamp.shockMat.opacity = 0
      }
    }

    // 玩家操作台燈光更新
    for (const [id, desk] of this.desks) {
      const isAlive = alive.has(id)
      const st = status.get(id)
      if (desk.flashAge < 1) {
        desk.flashAge = Math.min(1, desk.flashAge + dt * 3.2)
        desk.lampMat.emissive.copy(desk.flashColor)
        desk.lampMat.emissiveIntensity = 0.6 + (1 - desk.flashAge) * 2.0
      } else if (!isAlive || st === 'out') {
        desk.lampMat.emissive.setHex(0xef4444)
        desk.lampMat.emissiveIntensity = 0.16
        desk.barMat.emissiveIntensity = 0.1
      } else if (st === 'passed') {
        desk.lampMat.emissive.setHex(0x4ade80)
        desk.lampMat.emissiveIntensity = 1.15
        desk.barMat.emissiveIntensity = 0.9
      } else {
        const ch = this.chars.get(id)
        desk.lampMat.emissive.set(ch?.player.hex ?? '#ffffff')
        desk.lampMat.emissiveIntensity = 0.55 + 0.15 * Math.sin(time * 4)
        desk.barMat.emissiveIntensity = 0.45
      }
    }
  }

  /** 重繪後方 16:9 LED 輔助資訊板（關卡、序列長度、左右側玩家作答進度） */
  renderBackScreen(state: ScreenState) {
    const g = this.screenCtx
    if (!g) return
    const W = this.screenCanvas.width
    const H = this.screenCanvas.height

    // 深紫星夜科幻底色
    const grad = g.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, '#0f0a2c')
    grad.addColorStop(1, '#1e1354')
    g.fillStyle = grad
    g.fillRect(0, 0, W, H)

    // 背景細格線裝飾
    g.strokeStyle = 'rgba(139, 92, 246, 0.16)'
    g.lineWidth = 2
    for (let x = 0; x <= W; x += 64) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x, H)
      g.stroke()
    }
    for (let y = 0; y <= H; y += 64) {
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(W, y)
      g.stroke()
    }

    // 頂部巨型階段橫幅（高於中央 3D 燈塔頂端，100% 清晰可見）
    const title =
      state.phase === 'intro' || state.phase === 'show'
        ? `第 ${state.round} 輪・記住 ${state.seqLength} 顆燈號 👀`
        : state.phase === 'input'
          ? `換你操作！依序按出 ${state.seqLength} 顆燈`
          : state.phase === 'result'
            ? `第 ${state.round} 輪結算・存活 ${state.aliveCount} / ${state.totalCount} 人`
            : state.phase === 'podium' || state.phase === 'done'
              ? '🏆 記憶燈塔大賽結束！'
              : '✨ 霓虹記憶燈塔 ✨'

    const accent =
      state.phase === 'input'
        ? '#4ade80'
        : state.phase === 'show' || state.phase === 'intro'
          ? '#38bdf8'
          : '#facc15'

    draw.roundRect(g, 80, 26, W - 160, 108, 28, 'rgba(15, 23, 42, 0.85)', accent, 5)
    draw.text(g, title, W / 2, 80, 48, '#ffffff')

    // 頂部下方進度點（示範階段顯示燈號進度，輸入階段顯示剩餘作答時間條）
    if (state.phase === 'show' || state.phase === 'intro') {
      const total = Math.max(1, state.seqLength)
      const gap = Math.min(34, 420 / total)
      const startX = W / 2 - ((total - 1) * gap) / 2
      for (let k = 0; k < total; k++) {
        g.beginPath()
        g.arc(startX + k * gap, 162, 10, 0, Math.PI * 2)
        g.fillStyle = k <= state.litIndex ? '#38bdf8' : 'rgba(255,255,255,0.22)'
        g.fill()
      }
    } else if (state.phase === 'input' && state.inputTotal > 0) {
      const ratio = Math.max(0, Math.min(1, state.inputRemain / state.inputTotal))
      const bw = 560
      const bx = (W - bw) / 2
      draw.roundRect(g, bx, 150, bw, 22, 11, 'rgba(255,255,255,0.16)')
      if (ratio > 0) {
        draw.roundRect(g, bx, 150, Math.max(22, bw * ratio), 22, 11, ratio < 0.3 ? '#ff4d6d' : '#4ade80')
      }
    }

    // 左右兩側玩家作答進度卡片（避開中央 3D 燈塔區域！）
    const half = Math.ceil(state.players.length / 2)
    const leftPlayers = state.players.slice(0, half)
    const rightPlayers = state.players.slice(half)

    const drawColumn = (list: RosterPlayer[], x: number) => {
      const cardW = 335
      const cardH = Math.min(106, Math.floor((H - 220) / Math.max(1, list.length)) - 12)
      list.forEach((p, idx) => {
        const y = 195 + idx * (cardH + 12)
        const st = state.status.get(p.id)
        const out = st === 'out'
        const passed = st === 'passed'
        const prog = state.progress.get(p.id) ?? 0
        const best = state.bestLength.get(p.id) ?? 0

        const bg = passed
          ? 'rgba(46, 194, 126, 0.28)'
          : out
            ? 'rgba(239, 68, 68, 0.14)'
            : 'rgba(15, 23, 42, 0.72)'
        draw.roundRect(g, x, y, cardW, cardH, 18, bg, out ? '#64748b' : p.hex, 3.5)

        draw.text(g, p.name, x + 18, y + cardH * 0.34, 26, out ? '#94a3b8' : '#ffffff', 'left', 800, cardW - 150)
        const icon = out ? '❌ 出局' : passed ? '✅ 過關' : `${best} 顆`
        draw.text(g, icon, x + cardW - 18, y + cardH * 0.34, 24, passed ? '#4ade80' : out ? '#f87171' : '#fde047', 'right')

        // 進度點（不洩漏顏色）
        const total = Math.max(1, state.seqLength)
        const dotR = Math.min(10, (cardW - 44) / total / 2.5)
        const step = dotR * 2.5
        for (let k = 0; k < total; k++) {
          g.beginPath()
          g.arc(x + 22 + dotR + k * step, y + cardH * 0.73, dotR, 0, Math.PI * 2)
          g.fillStyle = k < prog ? '#4ade80' : 'rgba(255,255,255,0.2)'
          g.fill()
        }
      })
    }

    drawColumn(leftPlayers, 28)
    drawColumn(rightPlayers, W - 363)

    this.screenTex.needsUpdate = true
  }
}

function createColorBadge(label: string, hex: string): THREE.Mesh {
  const c = document.createElement('canvas')
  c.width = 160
  c.height = 160
  const g = c.getContext('2d')
  if (g) {
    g.clearRect(0, 0, 160, 160)
    g.fillStyle = 'rgba(15, 23, 42, 0.72)'
    g.strokeStyle = hex
    g.lineWidth = 10
    g.beginPath()
    g.arc(80, 80, 66, 0, Math.PI * 2)
    g.fill()
    g.stroke()

    g.fillStyle = '#ffffff'
    g.font = '900 72px "PingFang TC", "Noto Sans TC", system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(label, 80, 84)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.95),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
  )
}
