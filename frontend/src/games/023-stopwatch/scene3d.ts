import { realSeconds } from '@/sdk/time-scale'
import * as THREE from 'three'
import { draw, three, type RosterPlayer } from '@/sdk'
import { describeDiff, MISS, ROUNDS, VISIBLE, type Phase, type RoundEntry } from './logic'

export type DeskLightState = 'idle' | 'pressed' | 'best' | 'good' | 'miss'

export interface ScreenRenderState {
  phase: Phase
  round: number
  target: number
  timeScale?: number
  elapsed: number
  revealProgress: number // 0..1，用於揭曉時依序拉開名次與秒數
  players: RosterPlayer[]
  pressedIds: Set<string>
  entries: Map<string, RoundEntry[]>
  bestError: number | null
}

interface GearRef {
  group: THREE.Group
  speed: number
}

interface ClockRef {
  secHand: THREE.Group
  minHand: THREE.Group
}

interface HourglassRef {
  topSand: THREE.Mesh
  botSand: THREE.Mesh
  stream: THREE.Mesh
}

function toonMat(color: number, roughness = 0.55, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 建立 Low Poly 立體鐘錶齒輪 */
function createGear(radius: number, thickness: number, teeth: number, color: number): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(color, 0.35, 0.45)

  // 外環與內輪輻
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.78, radius * 0.16, 6, 18), mat)
  ring.castShadow = true
  g.add(ring)

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.28, radius * 0.28, thickness * 1.15, 10), mat)
  hub.rotation.x = Math.PI / 2
  g.add(hub)

  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.45, radius * 0.16, thickness * 0.7), mat)
    spoke.rotation.z = (i * Math.PI) / 4
    g.add(spoke)
  }

  // 外圈立體齒塊
  const toothW = (2 * Math.PI * radius) / (teeth * 2.15)
  const toothH = radius * 0.26
  const toothGeo = new THREE.BoxGeometry(toothW, toothH, thickness)
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2
    const t = new THREE.Mesh(toothGeo, mat)
    t.position.set(Math.cos(a) * (radius + toothH * 0.3), Math.sin(a) * (radius + toothH * 0.3), 0)
    t.rotation.z = a - Math.PI / 2
    t.castShadow = true
    g.add(t)
  }
  return g
}

/** 建立巨型立體金色指針時鐘 */
function createGiantClock(radius = 2.15): { group: THREE.Group; ref: ClockRef } {
  const group = new THREE.Group()

  // 錶殼與金色錶圈
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 1.04, 0.46, 20),
    toonMat(0x1e1b4b, 0.45, 0.2),
  )
  body.rotation.x = Math.PI / 2
  body.castShadow = true
  group.add(body)

  const bezel = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 0.2, 8, 24),
    toonMat(0xfacc15, 0.28, 0.55),
  )
  bezel.position.z = 0.16
  bezel.castShadow = true
  group.add(bezel)

  // 頂部碼錶大按鈕
  const crown = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.36, 0.45, 8),
    toonMat(0xf59e0b, 0.3, 0.5),
  )
  crown.position.set(0, radius + 0.34, 0.05)
  group.add(crown)

  // 錶面
  const face = new THREE.Mesh(
    new THREE.CircleGeometry(radius - 0.16, 24),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.05 }),
  )
  face.position.z = 0.24
  group.add(face)

  // 12 個立體刻度
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const major = i % 3 === 0
    const tick = new THREE.Mesh(
      new THREE.BoxGeometry(major ? 0.14 : 0.08, major ? 0.38 : 0.22, 0.08),
      toonMat(major ? 0x1e293b : 0x64748b, 0.4),
    )
    const dist = radius - 0.44
    tick.position.set(Math.sin(a) * dist, Math.cos(a) * dist, 0.28)
    tick.rotation.z = -a
    group.add(tick)
  }

  // 分針
  const minHand = new THREE.Group()
  minHand.position.z = 0.32
  const minMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, radius * 0.58, 0.06), toonMat(0x1e293b, 0.35))
  minMesh.position.y = radius * 0.24
  minHand.add(minMesh)
  group.add(minHand)

  // 紅色秒針
  const secHand = new THREE.Group()
  secHand.position.z = 0.38
  const secMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, radius * 0.78, 0.06),
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    }),
  )
  secMesh.position.y = radius * 0.32
  secHand.add(secMesh)
  group.add(secHand)

  // 中央金軸蓋
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 10), toonMat(0xfacc15, 0.25, 0.6))
  pin.rotation.x = Math.PI / 2
  pin.position.z = 0.42
  group.add(pin)

  return { group, ref: { secHand, minHand } }
}

/** 建立立體發光沙漏 */
function createHourglass(): { group: THREE.Group; ref: HourglassRef } {
  const group = new THREE.Group()
  const goldMat = toonMat(0xfacc15, 0.28, 0.55)
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.32,
    roughness: 0.15,
    metalness: 0.1,
  })
  const sandMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.55,
    roughness: 0.4,
    flatShading: true,
  })

  // 上下金色底座
  const botCap = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.28, 8), goldMat)
  botCap.position.y = 0.14
  botCap.castShadow = true
  group.add(botCap)

  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.95, 0.28, 8), goldMat)
  topCap.position.y = 3.16
  topCap.castShadow = true
  group.add(topCap)

  // 3 根金色支柱
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.86, 6), goldMat)
    rod.position.set(Math.cos(a) * 0.8, 1.65, Math.sin(a) * 0.8)
    group.add(rod)
  }

  // 雙錐玻璃
  const topGlass = new THREE.Mesh(new THREE.ConeGeometry(0.76, 1.38, 10), glassMat)
  topGlass.rotation.x = Math.PI
  topGlass.position.y = 2.34
  group.add(topGlass)

  const botGlass = new THREE.Mesh(new THREE.ConeGeometry(0.76, 1.38, 10), glassMat)
  botGlass.position.y = 0.96
  group.add(botGlass)

  // 上下發光流沙
  const topSand = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.0, 8), sandMat)
  topSand.rotation.x = Math.PI
  topSand.position.y = 2.18
  group.add(topSand)

  const botSand = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.0, 8), sandMat)
  botSand.position.y = 0.78
  group.add(botSand)

  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.15, 6), sandMat)
  stream.position.y = 1.48
  group.add(stream)

  return { group, ref: { topSand, botSand, stream } }
}

/**
 * 023 盲停碼錶專用 3D「時間大師秀」攝影棚場景管理。
 */
export class StopwatchScene3D {
  readonly stage: three.ShowStageRefs
  readonly podium: three.PodiumRig
  private gears: GearRef[] = []
  private clocks: ClockRef[] = []
  private hourglasses: HourglassRef[] = []
  private playersById: Map<string, RosterPlayer>

  constructor(players: RosterPlayer[]) {
    this.playersById = new Map(players.map((p) => [p.id, p]))
    this.stage = three.buildShowStage(players, { buzzers: true,
      floorColor: 0x1e1b4b,
      wallColor: 0x131135,
      screenW: 13.8,
      screenH: 7.5,
    })

    this.buildTimeMasterProps()

    // 3D 頒獎台放在遠方 z = 80
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  }

  private buildTimeMasterProps() {
    const root = this.stage.root

    // 1. 兩側巨型立體金色指針時鐘
    const leftClock = createGiantClock(2.1)
    leftClock.group.position.set(-9.6, 6.2, -4.4)
    leftClock.group.rotation.y = 0.24
    root.add(leftClock.group)
    this.clocks.push(leftClock.ref)

    const rightClock = createGiantClock(2.1)
    rightClock.group.position.set(9.6, 6.2, -4.4)
    rightClock.group.rotation.y = -0.24
    root.add(rightClock.group)
    this.clocks.push(rightClock.ref)

    // 2. 兩側互相嚙合旋轉的鐘錶齒輪組
    const gearSpecs = [
      { x: -11.4, y: 3.1, z: -4.9, r: 1.45, teeth: 12, color: 0xf59e0b, speed: 0.45 },
      { x: -8.9, y: 2.3, z: -4.8, r: 1.0, teeth: 9, color: 0xd97706, speed: -0.65 },
      { x: -11.6, y: 8.8, z: -5.0, r: 1.1, teeth: 10, color: 0x38bdf8, speed: -0.52 },
      { x: 11.4, y: 3.1, z: -4.9, r: 1.45, teeth: 12, color: 0xf59e0b, speed: -0.45 },
      { x: 8.9, y: 2.3, z: -4.8, r: 1.0, teeth: 9, color: 0xd97706, speed: 0.65 },
      { x: 11.6, y: 8.8, z: -5.0, r: 1.1, teeth: 10, color: 0x38bdf8, speed: 0.52 },
    ]
    for (const s of gearSpecs) {
      const gear = createGear(s.r, 0.26, s.teeth, s.color)
      gear.position.set(s.x, s.y, s.z)
      root.add(gear)
      this.gears.push({ group: gear, speed: s.speed })
    }

    // 3. 左右兩側前緣發光沙漏
    for (const side of [-1, 1]) {
      const hg = createHourglass()
      hg.group.position.set(side * 8.6, 0, -1.2)
      root.add(hg.group)
      this.hourglasses.push(hg.ref)

      // 額外兩組派對氣球柱點綴舞台遠角
      root.add(three.createBalloonPost(side * 11.6, -1.8, side < 0 ? 1 : 4))
    }

    // 4. 攝影棚暖金與青藍氣氛補光
    const warmLight = new THREE.PointLight(0xfde047, 1.35, 32)
    warmLight.position.set(-7, 9, 4)
    root.add(warmLight)

    const cyanLight = new THREE.PointLight(0x38bdf8, 1.25, 32)
    cyanLight.position.set(7, 9, 4)
    root.add(cyanLight)
  }

  /** 更新齒輪、指針、沙漏與彩燈動畫 */
  updateAmbient(dt: number, t: number, phase: Phase, runElapsed: number) {
    this.stage.updateAmbient(dt, t)

    // 盲測期齒輪轉得稍微神祕慢一點，其他階段平順運轉
    const blind = phase === 'run' && runElapsed >= VISIBLE
    const gearMult = blind ? 0.35 : phase === 'reveal' ? 1.5 : 1.0
    for (const g of this.gears) {
      g.group.rotation.z += g.speed * gearMult * dt
    }

    // 兩側巨型時鐘指針：可見計時期間同步秒針（10 秒一圈），盲測期神祕緩慢搖擺
    for (let i = 0; i < this.clocks.length; i++) {
      const c = this.clocks[i]
      if (phase === 'run' && !blind) {
        const ang = -((runElapsed % 10) / 10) * Math.PI * 2
        c.secHand.rotation.z = ang
        c.minHand.rotation.z = ang * 0.15
      } else if (blind) {
        c.secHand.rotation.z = Math.sin(t * 2.2 + i * Math.PI) * 0.35
        c.minHand.rotation.z -= dt * 0.25
      } else {
        c.secHand.rotation.z = -t * 0.6
        c.minHand.rotation.z = -t * 0.1
      }
    }

    // 沙漏流沙循環
    const cycle = (t * 0.18) % 1
    for (const hg of this.hourglasses) {
      const topScale = Math.max(0.15, 1 - cycle)
      const botScale = Math.max(0.15, cycle)
      hg.topSand.scale.set(topScale, topScale, topScale)
      hg.botSand.scale.set(botScale, botScale, botScale)
      hg.stream.visible = !blind || Math.sin(t * 6) > 0
    }
  }

  /** 切換玩家搶答台發光燈號 */
  setDeskState(playerId: string, state: DeskLightState) {
    const mat = this.stage.deskLights.get(playerId)
    if (!mat) return
    const p = this.playersById.get(playerId)
    if (state === 'idle') {
      mat.color.setHex(0xffffff)
      mat.emissive.set(p?.hex ?? '#38bdf8')
      mat.emissiveIntensity = 0.45
    } else if (state === 'pressed') {
      mat.color.setHex(0xe0f2fe)
      mat.emissive.setHex(0x38bdf8)
      mat.emissiveIntensity = 1.65
    } else if (state === 'best') {
      mat.color.setHex(0xfef08a)
      mat.emissive.setHex(0x4ade80)
      mat.emissiveIntensity = 2.0
    } else if (state === 'good') {
      mat.color.setHex(0xdcfce7)
      mat.emissive.setHex(0x22c55e)
      mat.emissiveIntensity = 1.2
    } else {
      mat.color.setHex(0xfecaca)
      mat.emissive.setHex(0xef4444)
      mat.emissiveIntensity = 1.15
    }
  }

  /** 繪製 1280×720 巨型 3D LED 大螢幕內容 */
  renderScreen(st: ScreenRenderState) {
    const g = this.stage.screenCtx
    if (!g) return
    const W = 1280
    const H = 720

    // 1. 深邃時間大師攝影棚漸層背景
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#10143a')
    bg.addColorStop(0.55, '#1b164d')
    bg.addColorStop(1, '#0c102e')
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)

    // 背景精密同心圓刻度紋理
    g.save()
    g.strokeStyle = 'rgba(250, 204, 21, 0.08)'
    g.lineWidth = 3
    g.beginPath()
    g.arc(W / 2, 330, 290, 0, Math.PI * 2)
    g.stroke()
    g.beginPath()
    g.arc(W / 2, 330, 340, 0, Math.PI * 2)
    g.stroke()
    g.restore()

    // 外框發光裝飾線
    draw.roundRect(g, 18, 18, W - 36, H - 36, 28, undefined, 'rgba(250, 204, 21, 0.45)', 5)

    // 2. 頂部標題欄（輪次 + 目標秒數）
    const roundLabel = st.phase === 'done' ? '🏁 全部 3 輪結束！' : `⏱️ 第 ${st.round + 1} / ${ROUNDS} 輪`
    draw.roundRect(g, 44, 36, 370, 74, 22, 'rgba(15, 23, 42, 0.85)', '#38bdf8', 3.5)
    draw.text(g, roundLabel, 229, 74, 36, '#e0f2fe')

    draw.roundRect(g, W - 454, 36, 410, 74, 22, 'rgba(15, 23, 42, 0.88)', '#facc15', 4)
    draw.text(g, '🎯 目標', W - 372, 74, 32, '#fde047')
    draw.text(g, `${realSeconds(st.target ?? 0, st.timeScale).toFixed(1)} 秒`, W - 180, 74, 46, '#ffffff')

    // 3. 中央主要區域：依階段呈現
    if (st.phase === 'reveal' || st.phase === 'done') {
      this.drawRevealBoard(g, st, W, H)
    } else {
      this.drawStopwatchDisplay(g, st, W, H)
    }

    this.stage.screenTex.needsUpdate = true
  }

  private drawStopwatchDisplay(g: CanvasRenderingContext2D, st: ScreenRenderState, W: number, H: number) {
    const isRun = st.phase === 'run'
    const isBlind = isRun && st.elapsed >= VISIBLE

    // 中央碼錶發光外盒
    const boxX = 180
    const boxY = 142
    const boxW = W - 360
    const boxH = 338
    const borderCol = isBlind ? '#a855f7' : isRun ? '#38bdf8' : '#facc15'
    draw.roundRect(g, boxX, boxY, boxW, boxH, 34, 'rgba(8, 12, 34, 0.92)', borderCol, 6)

    // 頂部小標記
    const statusText = !isRun
      ? `準備開始！心中默數到 ${realSeconds(st.target, st.timeScale).toFixed(1)} 秒`
      : isBlind
        ? '🫣 碼錶已隱藏・心中默數！'
        : `👀 仔細看節奏！${realSeconds(Math.max(0, VISIBLE - st.elapsed), st.timeScale).toFixed(1)} 秒後蓋上簾幕`
    draw.text(g, statusText, W / 2, boxY + 46, 32, isBlind ? '#e879f9' : '#fde047')

    // 超大七段數字碼錶
    const timeStr = !isRun ? '00.00' : isBlind ? '??.??' : realSeconds(st.elapsed, st.timeScale).toFixed(2).padStart(5, '0')
    drawSevenSegmentTime(g, timeStr, W / 2, boxY + 174, 118, isBlind ? '#64748b' : '#4ade80')

    // 若進入盲測期：繪製神秘密碼簾幕降下動畫
    if (isBlind) {
      const curtainT = Math.min(1, (st.elapsed - VISIBLE) / 0.35)
      const ease = 1 - Math.pow(1 - curtainT, 3)
      const cX = boxX + 26
      const cY = boxY + 84
      const cW = boxW - 52
      const cH = Math.max(12, 198 * ease)

      g.save()
      const grad = g.createLinearGradient(cX, cY, cX, cY + cH)
      grad.addColorStop(0, '#4c1d95')
      grad.addColorStop(0.5, '#312e81')
      grad.addColorStop(1, '#1e1b4b')
      draw.roundRect(g, cX, cY, cW, cH, 22, undefined, '#c084fc', 4)
      g.fillStyle = grad
      g.fill()

      // 斜條紋密碼質感
      g.beginPath()
      g.roundRect(cX, cY, cW, cH, 22)
      g.clip()
      g.strokeStyle = 'rgba(255, 255, 255, 0.08)'
      g.lineWidth = 14
      const offset = (st.elapsed * 45) % 44
      for (let x = cX - 200; x < cX + cW + 200; x += 44) {
        g.beginPath()
        g.moveTo(x + offset, cY)
        g.lineTo(x - 110 + offset, cY + cH)
        g.stroke()
      }

      if (ease > 0.55) {
        const pulse = 1 + Math.sin(st.elapsed * 5.2) * 0.05
        g.save()
        g.translate(W / 2, cY + cH / 2)
        g.scale(pulse, pulse)
        draw.text(g, '🫣 心中默數…', 0, -14, 58, '#fde047')
        draw.text(g, `感覺到了 ${realSeconds(st.target, st.timeScale).toFixed(1)} 秒就立刻按停！`, 0, 44, 30, '#e0e7ff')
        g.restore()
      }
      g.restore()
    } else if (isRun) {
      // 可見期底部進度條（提示何時隱藏）
      const ratio = Math.max(0, Math.min(1, 1 - st.elapsed / VISIBLE))
      const barW = boxW - 140
      const barX = W / 2 - barW / 2
      const barY = boxY + boxH - 42
      draw.roundRect(g, barX, barY, barW, 18, 9, 'rgba(255,255,255,0.14)')
      if (ratio > 0) {
        draw.roundRect(g, barX, barY, Math.max(18, barW * ratio), 18, 9, '#38bdf8')
      }
    } else {
      draw.text(g, '聽到哨聲就開始計時！', W / 2, boxY + boxH - 36, 28, '#cbd5e1')
    }

    // 4. 底部 1～8 位玩家按停狀態卡（不提前洩漏秒數）
    const n = st.players.length
    const padX = 44
    const gap = 12
    const cardW = Math.min(260, (W - padX * 2 - gap * Math.max(0, n - 1)) / Math.max(1, n))
    const totalW = cardW * n + gap * Math.max(0, n - 1)
    const startX = (W - totalW) / 2
    const cardY = H - 190
    const cardH = 146

    st.players.forEach((p, idx) => {
      const x = startX + idx * (cardW + gap)
      const pressed = st.pressedIds.has(p.id)
      const bgCol = pressed ? 'rgba(14, 165, 233, 0.28)' : 'rgba(15, 23, 42, 0.78)'
      const strokeCol = pressed ? '#38bdf8' : p.hex
      draw.roundRect(g, x, cardY, cardW, cardH, 20, bgCol, strokeCol, pressed ? 5 : 3)

      draw.avatar(g, p, x + cardW / 2, cardY + 42, 26)
      draw.text(g, p.name, x + cardW / 2, cardY + 88, cardW < 180 ? 22 : 26, '#ffffff', 'center', 800, cardW - 14)

      const badgeText = !isRun ? '準備中' : pressed ? '✅ 已鎖定' : '🤫 默數中'
      const badgeColor = !isRun ? '#94a3b8' : pressed ? '#7dd3fc' : '#fde047'
      draw.text(g, badgeText, x + cardW / 2, cardY + 124, cardW < 180 ? 20 : 24, badgeColor)
    })
  }

  private drawRevealBoard(g: CanvasRenderingContext2D, st: ScreenRenderState, W: number, H: number) {
    // 揭曉標題列
    const title = st.phase === 'done' ? '🎉 3 輪最終結果揭曉！' : `🎉 第 ${st.round + 1} 輪真實秒數揭曉！`
    draw.text(g, title, W / 2, 154, 44, '#fde047')

    // 依本輪誤差由小到大排序
    const ranked = st.players
      .map((p) => {
        const e = st.entries.get(p.id)?.[st.round]
        return { p, e, err: e?.error ?? MISS }
      })
      .sort((a, b) => a.err - b.err)

    const n = ranked.length
    const cols = n <= 4 ? 1 : 2
    const rows = Math.ceil(n / cols)
    const areaX = 56
    const areaY = 194
    const areaW = W - 112
    const areaH = H - areaY - 38
    const colGap = 24
    const rowGap = 14
    const cellW = (areaW - colGap * (cols - 1)) / cols
    const cellH = Math.min(112, (areaH - rowGap * (rows - 1)) / rows)

    ranked.forEach((item, idx) => {
      // 依序拉開動畫（讓較精準或逐列依序亮出）
      const threshold = n <= 1 ? 0 : (idx / n) * 0.55
      const shown = st.revealProgress >= threshold
      const col = Math.floor(idx / rows)
      const row = idx % rows
      const x = areaX + col * (cellW + colGap)
      const y = areaY + row * (cellH + rowGap)

      const isBest =
        shown &&
        item.e?.diff !== null &&
        item.e !== undefined &&
        st.bestError !== null &&
        Math.abs(item.err - st.bestError) < 0.001
      const isMiss = !item.e || item.e.diff === null

      const fill = !shown
        ? 'rgba(15, 23, 42, 0.6)'
        : isBest
          ? 'rgba(34, 197, 94, 0.25)'
          : isMiss
            ? 'rgba(239, 68, 68, 0.18)'
            : 'rgba(15, 23, 42, 0.85)'
      const stroke = !shown ? '#475569' : isBest ? '#4ade80' : isMiss ? '#ef4444' : item.p.hex
      draw.roundRect(g, x, y, cellW, cellH, 20, fill, stroke, isBest ? 5 : 3)

      const midY = y + cellH / 2
      const rankBadge = idx === 0 && !isMiss ? '👑' : `#${idx + 1}`
      draw.text(g, rankBadge, x + 38, midY, 30, idx === 0 ? '#facc15' : '#cbd5e1')
      draw.avatar(g, item.p, x + 92, midY, Math.min(28, cellH * 0.3))
      draw.text(g, item.p.name, x + 132, midY, cols === 2 ? 26 : 30, '#ffffff', 'left', 800, cellW - 142 - (cols === 2 ? 270 : 460))

      if (!shown) {
        draw.text(g, '揭曉中…', x + cellW - 24, midY, 26, '#94a3b8', 'right')
        return
      }

      if (isMiss) {
        draw.text(g, `沒按 (+${realSeconds(MISS, st.timeScale).toFixed(2)}s)`, x + cellW - 24, midY, cols === 2 ? 24 : 28, '#fca5a5', 'right')
      } else {
        const actualSec = realSeconds(Math.max(0, st.target + item.e!.diff!), st.timeScale)
        const ms = Math.round(realSeconds(Math.abs(item.e!.diff!), st.timeScale) * 1000)
        const sign = item.e!.diff! === 0 ? '±' : item.e!.diff! < 0 ? '-' : '+'
        const errColor = item.err < 0.3 ? '#4ade80' : item.err < 0.8 ? '#fde047' : '#fb923c'
        draw.text(
          g,
          `${actualSec.toFixed(2)}s`,
          x + cellW - (cols === 2 ? 175 : 345), // 右側說明「早 2.40 秒 (-2400ms)」約 300px 寬，留足空間避免疊字
          midY,
          cols === 2 ? 28 : 34,
          '#e0f2fe',
          'right',
        )
        const diffLabel = cols === 2 ? `${sign}${ms}ms` : `${describeDiff(item.e, st.timeScale)} (${sign}${ms}ms)`
        draw.text(g, diffLabel, x + cellW - 22, midY, cols === 2 ? 24 : 26, errColor, 'right')
      }
    })
  }
}

// ── 七段數字碼錶繪製器 ──
const SEG_MAP: Record<string, number[]> = {
  '0': [1, 1, 1, 1, 1, 1, 0],
  '1': [0, 1, 1, 0, 0, 0, 0],
  '2': [1, 1, 0, 1, 1, 0, 1],
  '3': [1, 1, 1, 1, 0, 0, 1],
  '4': [0, 1, 1, 0, 0, 1, 1],
  '5': [1, 0, 1, 1, 0, 1, 1],
  '6': [1, 0, 1, 1, 1, 1, 1],
  '7': [1, 1, 1, 0, 0, 0, 0],
  '8': [1, 1, 1, 1, 1, 1, 1],
  '9': [1, 1, 1, 1, 0, 1, 1],
  '?': [1, 1, 0, 0, 1, 0, 1],
}

function drawSevenSegmentTime(
  g: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  digitH: number,
  color: string,
) {
  const digitW = digitH * 0.56
  const thick = Math.max(8, digitH * 0.115)
  const gap = digitW * 0.34
  const dotW = thick * 1.4

  let totalW = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    totalW += ch === '.' ? dotW : digitW
    if (i < text.length - 1) totalW += gap * 0.65
  }

  let curX = cx - totalW / 2
  const topY = cy - digitH / 2

  g.save()
  g.shadowColor = color
  g.shadowBlur = 18

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '.') {
      g.fillStyle = color
      g.beginPath()
      g.arc(curX + dotW / 2, topY + digitH - thick * 0.7, thick * 0.65, 0, Math.PI * 2)
      g.fill()
      curX += dotW + gap * 0.65
      continue
    }

    const segs = SEG_MAP[ch] ?? SEG_MAP['?']
    const halfH = digitH / 2
    const pad = thick * 0.45

    const drawH = (x: number, y: number, w: number, on: boolean) => {
      g.fillStyle = on ? color : 'rgba(148, 163, 184, 0.12)'
      g.beginPath()
      g.roundRect(x, y, w, thick, thick * 0.45)
      g.fill()
    }
    const drawV = (x: number, y: number, h: number, on: boolean) => {
      g.fillStyle = on ? color : 'rgba(148, 163, 184, 0.12)'
      g.beginPath()
      g.roundRect(x, y, thick, h, thick * 0.45)
      g.fill()
    }

    // A: 上, B: 右上, C: 右下, D: 下, E: 左下, F: 左上, G: 中
    drawH(curX + pad, topY, digitW - pad * 2, !!segs[0])
    drawV(curX + digitW - thick, topY + pad, halfH - pad * 1.2, !!segs[1])
    drawV(curX + digitW - thick, topY + halfH + pad * 0.2, halfH - pad * 1.2, !!segs[2])
    drawH(curX + pad, topY + digitH - thick, digitW - pad * 2, !!segs[3])
    drawV(curX, topY + halfH + pad * 0.2, halfH - pad * 1.2, !!segs[4])
    drawV(curX, topY + pad, halfH - pad * 1.2, !!segs[5])
    drawH(curX + pad, topY + halfH - thick / 2, digitW - pad * 2, !!segs[6])

    curX += digitW + gap * 0.65
  }
  g.restore()
}
