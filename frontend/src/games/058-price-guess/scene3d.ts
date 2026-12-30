import * as THREE from 'three'
import { draw, three, type RosterPlayer } from '@/sdk'
import { formatPrice, priceToX, xToPrice, type Answer, type Item, type Phase } from './logic'

const EMOJI_FONT = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji"'

function toonMat(color: number, roughness = 0.48, metalness = 0.12) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface ShoppingDecorRefs {
  group: THREE.Group
  update(dt: number, t: number): void
}

/** 建立 Low Poly 緞帶彩色禮物盒 */
function createGiftBox(sizeX: number, sizeY: number, sizeZ: number, boxColor: number, ribbonColor: number): THREE.Group {
  const g = new THREE.Group()
  const boxMat = toonMat(boxColor, 0.42, 0.08)
  const ribMat = toonMat(ribbonColor, 0.3, 0.25)

  const body = new THREE.Mesh(new THREE.BoxGeometry(sizeX, sizeY, sizeZ), boxMat)
  body.position.y = sizeY / 2
  body.castShadow = true
  body.receiveShadow = true
  g.add(body)

  const lid = new THREE.Mesh(new THREE.BoxGeometry(sizeX + 0.08, 0.16, sizeZ + 0.08), boxMat)
  lid.position.y = sizeY + 0.05
  lid.castShadow = true
  g.add(lid)

  // 十字緞帶
  const rib1 = new THREE.Mesh(new THREE.BoxGeometry(sizeX + 0.12, sizeY + 0.18, 0.16), ribMat)
  rib1.position.y = sizeY / 2 + 0.05
  g.add(rib1)

  const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, sizeY + 0.18, sizeZ + 0.12), ribMat)
  rib2.position.y = sizeY / 2 + 0.05
  g.add(rib2)

  // 頂部蝴蝶結
  for (const side of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.05, 6, 10), ribMat)
    loop.position.set(side * 0.16, sizeY + 0.24, 0)
    loop.rotation.z = side * -0.45
    g.add(loop)
  }

  return g
}

/** 建立發光金幣堆疊柱 */
function createCoinStack(coins: number): { group: THREE.Group; topCoin: THREE.Mesh; ringMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group()
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.25,
    roughness: 0.24,
    metalness: 0.65,
    flatShading: true,
  })
  const coinGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.16, 12)

  for (let i = 0; i < coins; i++) {
    const coin = new THREE.Mesh(coinGeo, goldMat)
    const jitterX = Math.sin(i * 1.9) * 0.06
    const jitterZ = Math.cos(i * 2.3) * 0.06
    coin.position.set(jitterX, 0.08 + i * 0.17, jitterZ)
    coin.castShadow = true
    coin.receiveShadow = true
    group.add(coin)
  }

  // 頂端懸浮旋轉大金幣
  const topCoin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.62, 0.14, 14),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.75,
      flatShading: true,
    }),
  )
  topCoin.rotation.x = Math.PI / 2
  topCoin.position.y = coins * 0.17 + 0.95
  topCoin.castShadow = true
  group.add(topCoin)

  // 底部發光金環
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xfacc15,
    emissiveIntensity: 0.7,
    roughness: 0.3,
  })
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.06, 6, 18), ringMat)
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.06
  group.add(ring)

  return { group, topCoin, ringMat }
}

/** 建立電視購物旋轉展示小轉盤（含旋轉獎品） */
function createShowcaseTurntable(prizeKind: 'gem' | 'trophy'): {
  group: THREE.Group
  spinner: THREE.Group
  glowMat: THREE.MeshStandardMaterial
} {
  const group = new THREE.Group()

  // 兩層舞台圓形底座
  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.5, 0.32, 16), toonMat(0x4c1d95, 0.45, 0.2))
  base1.position.y = 0.16
  base1.castShadow = true
  base1.receiveShadow = true
  group.add(base1)

  const base2 = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.18, 0.28, 16), toonMat(0x7c3aed, 0.4, 0.2))
  base2.position.y = 0.46
  base2.castShadow = true
  base2.receiveShadow = true
  group.add(base2)

  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xfacc15,
    emissiveIntensity: 0.85,
    roughness: 0.25,
  })
  const neonRing = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.065, 6, 24), glowMat)
  neonRing.rotation.x = Math.PI / 2
  neonRing.position.y = 0.61
  group.add(neonRing)

  const spinner = new THREE.Group()
  spinner.position.y = 0.62

  if (prizeKind === 'gem') {
    const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.72, 0.22, 12), toonMat(0xec4899, 0.55))
    cushion.position.y = 0.11
    spinner.add(cushion)

    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.68, 0),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        roughness: 0.15,
        metalness: 0.35,
        flatShading: true,
      }),
    )
    gem.position.y = 1.05
    gem.castShadow = true
    spinner.add(gem)
  } else {
    // 迷你電視購物金獎盃
    const gold = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xb45309,
      emissiveIntensity: 0.3,
      roughness: 0.22,
      metalness: 0.72,
      flatShading: true,
    })
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.34, 0.55, 8), gold)
    stem.position.y = 0.28
    stem.castShadow = true
    spinner.add(stem)

    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.26, 0.8, 10), gold)
    cup.position.y = 0.92
    cup.castShadow = true
    spinner.add(cup)

    for (const s of [-1, 1]) {
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 6, 10), gold)
      handle.position.set(s * 0.48, 0.96, 0)
      spinner.add(handle)
    }

    const star = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xfef08a,
        emissiveIntensity: 0.7,
        roughness: 0.2,
      }),
    )
    star.position.y = 1.62
    spinner.add(star)
  }

  group.add(spinner)
  return { group, spinner, glowMat }
}

/**
 * 在綜藝舞台兩側加入專屬「電視購物 / 猜價秀」Low Poly 3D 場景物件：
 * - 堆疊的緞帶彩色禮物盒
 * - 發光金幣柱
 * - 旋轉展示小轉盤
 * - 彩色氣球柱
 */
export function buildShoppingShowDecor(): ShoppingDecorRefs {
  const group = new THREE.Group()

  const turntables: { spinner: THREE.Group; glowMat: THREE.MeshStandardMaterial; speed: number; phase: number }[] = []
  const floatingCoins: { mesh: THREE.Mesh; baseY: number; phase: number; ringMat: THREE.MeshStandardMaterial }[] = []

  // 1. 左右旋轉展示小轉盤
  const leftTable = createShowcaseTurntable('gem')
  leftTable.group.position.set(-9.4, 0, -1.2)
  group.add(leftTable.group)
  turntables.push({ spinner: leftTable.spinner, glowMat: leftTable.glowMat, speed: 1.1, phase: 0 })

  const rightTable = createShowcaseTurntable('trophy')
  rightTable.group.position.set(9.4, 0, -1.2)
  group.add(rightTable.group)
  turntables.push({ spinner: rightTable.spinner, glowMat: rightTable.glowMat, speed: -1.1, phase: Math.PI })

  // 2. 左側堆疊的緞帶彩色禮物盒
  const giftL1 = createGiftBox(1.5, 1.15, 1.35, 0xf43f5e, 0xfacc15)
  giftL1.position.set(-10.4, 0, 1.2)
  giftL1.rotation.y = 0.35
  group.add(giftL1)

  const giftL2 = createGiftBox(1.05, 0.88, 1.05, 0x38bdf8, 0xffffff)
  giftL2.position.set(-10.35, 1.2, 1.18)
  giftL2.rotation.y = -0.25
  group.add(giftL2)

  const giftL3 = createGiftBox(1.15, 0.9, 1.15, 0xa855f7, 0xfde047)
  giftL3.position.set(-8.8, 0, 2.3)
  giftL3.rotation.y = 0.65
  group.add(giftL3)

  // 右側堆疊的緞帶彩色禮物盒
  const giftR1 = createGiftBox(1.5, 1.2, 1.35, 0x10b981, 0xfacc15)
  giftR1.position.set(10.4, 0, 1.2)
  giftR1.rotation.y = -0.3
  group.add(giftR1)

  const giftR2 = createGiftBox(1.0, 0.86, 1.0, 0xfb923c, 0xffffff)
  giftR2.position.set(10.35, 1.25, 1.18)
  giftR2.rotation.y = 0.4
  group.add(giftR2)

  const giftR3 = createGiftBox(1.15, 0.85, 1.15, 0xec4899, 0xfef08a)
  giftR3.position.set(8.8, 0, 2.3)
  giftR3.rotation.y = -0.55
  group.add(giftR3)

  // 3. 兩側發光金幣柱
  const coinConfigs = [
    { x: -8.2, z: -3.2, count: 9, phase: 0 },
    { x: -10.8, z: -2.8, count: 6, phase: 1.4 },
    { x: 8.2, z: -3.2, count: 9, phase: 2.2 },
    { x: 10.8, z: -2.8, count: 6, phase: 3.5 },
  ]
  for (const cfg of coinConfigs) {
    const stack = createCoinStack(cfg.count)
    stack.group.position.set(cfg.x, 0, cfg.z)
    group.add(stack.group)
    floatingCoins.push({
      mesh: stack.topCoin,
      baseY: stack.topCoin.position.y,
      phase: cfg.phase,
      ringMat: stack.ringMat,
    })
  }

  // 4. 外圍額外彩色氣球柱（強化電視派對感）
  group.add(three.createBalloonPost(-11.4, -0.4, 1))
  group.add(three.createBalloonPost(11.4, -0.4, 4))

  // 5. 舞台前方暖金補光，讓禮物盒與選手更加立體
  const warmSpot = new THREE.PointLight(0xfef08a, 1.5, 32)
  warmSpot.position.set(0, 9.6, 6.2)
  group.add(warmSpot)

  return {
    group,
    update(dt, t) {
      for (const tt of turntables) {
        tt.spinner.rotation.y += dt * tt.speed
        tt.glowMat.emissiveIntensity = 0.65 + 0.35 * Math.sin(t * 4.2 + tt.phase)
      }
      for (const fc of floatingCoins) {
        fc.mesh.rotation.z += dt * 2.1
        fc.mesh.position.y = fc.baseY + Math.sin(t * 3.1 + fc.phase) * 0.16
        fc.ringMat.emissiveIntensity = 0.55 + 0.35 * Math.sin(t * 3.8 + fc.phase)
      }
    },
  }
}

export interface PriceLedState {
  started: boolean
  phase: Phase
  round: number
  totalRounds: number
  item: Item
  maxPrice: number
  timeLeft: number
  questionTime: number
  sincePhase: number
  ambientTime: number
  players: RosterPlayer[]
  answers: Map<string, Answer>
  isLocked: (id: string) => boolean
  currentPrice: (id: string) => number | null
  totals: Map<string, number>
}

const SCREEN_W = 1280
const SCREEN_H = 720
const AXIS_L = 110
const AXIS_R = 1170
const AXIS_Y = 448

/** 繪製高對比 3D LED 大螢幕（1280×720） */
export function renderPriceLedScreen(g: CanvasRenderingContext2D | null, st: PriceLedState) {
  if (!g) return
  const W = SCREEN_W
  const H = SCREEN_H

  // 1. 華麗電視購物綜藝背景（深紫紅→暖暗金漸層 + 放射光網）
  const bg = g.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#1e1042')
  bg.addColorStop(0.5, '#3b0764')
  bg.addColorStop(1, '#1e1b4b')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)

  // 背景舞台光束與格線
  g.save()
  const spot = g.createRadialGradient(W / 2, 160, 40, W / 2, 260, 620)
  spot.addColorStop(0, 'rgba(250, 204, 21, 0.22)')
  spot.addColorStop(0.6, 'rgba(236, 72, 153, 0.08)')
  spot.addColorStop(1, 'rgba(0, 0, 0, 0)')
  g.fillStyle = spot
  g.fillRect(0, 0, W, H)

  g.strokeStyle = 'rgba(255, 255, 255, 0.05)'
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
  g.restore()

  const isReveal = st.phase !== 'playing'
  const roundNum = Math.min(st.round + 1, st.totalRounds)

  // 2. 頂部電視購物標題條 + 倒數進度條
  draw.roundRect(g, 36, 20, 230, 48, 24, '#4c1d95', '#facc15', 3)
  draw.text(
    g,
    !st.started ? '準備開播！' : `第 ${roundNum} / ${st.totalRounds} 題`,
    151,
    45,
    26,
    '#fde047',
    'center',
    900,
  )

  draw.text(g, '🏷️ 超級價格猜猜秀', W / 2, 44, 34, '#ffffff', 'center', 900)

  const badgeFill = !st.started
    ? '#0284c7'
    : isReveal
      ? '#dc2626'
      : st.timeLeft < 3
        ? '#ef4444'
        : '#16a34a'
  const badgeText = !st.started
    ? '倒數開場'
    : isReveal
      ? '✨ 答案揭曉！'
      : `⏱ 剩 ${Math.max(0, Math.ceil(st.timeLeft))} 秒`
  draw.roundRect(g, W - 266, 20, 230, 48, 24, badgeFill, '#ffffff', 3)
  draw.text(g, badgeText, W - 151, 45, 26, '#ffffff', 'center', 900)

  // 本題倒數細長條
  const barX = 44
  const barW = W - 88
  draw.roundRect(g, barX, 78, barW, 12, 6, 'rgba(255,255,255,0.16)')
  if (st.started && !isReveal) {
    const ratio = Math.max(0, Math.min(1, st.timeLeft / st.questionTime))
    const barColor = st.timeLeft < 3 ? '#f43f5e' : '#facc15'
    draw.roundRect(g, barX, 78, Math.max(12, barW * ratio), 12, 6, barColor)
  } else if (isReveal) {
    draw.roundRect(g, barX, 78, barW, 12, 6, '#4ade80')
  }

  // 3. 商品精緻插畫卡
  const cardX = 86
  const cardY = 104
  const cardW = W - 172
  const cardH = 260
  const cardStroke = isReveal ? '#facc15' : '#fb923c'
  draw.roundRect(g, cardX, cardY, cardW, cardH, 32, '#fffdf7', cardStroke, 6)

  // 左側聚光商品展示圓座
  const iconCx = cardX + 188
  const iconCy = cardY + cardH / 2
  g.save()
  const glow = g.createRadialGradient(iconCx, iconCy, 18, iconCx, iconCy, 112)
  glow.addColorStop(0, '#4f6fb5')
  glow.addColorStop(0.92, '#2b3f78') // 深色圓座：白碗、雞蛋、衛生紙放在淺色卡片上才看得見
  glow.addColorStop(1, 'rgba(43, 63, 120, 0)')
  g.fillStyle = glow
  g.beginPath()
  g.arc(iconCx, iconCy, 112, 0, Math.PI * 2)
  g.fill()

  const bob = Math.sin(st.ambientTime * 3.2) * 7
  g.font = `144px ${EMOJI_FONT}`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(st.item.emoji, iconCx, iconCy + bob)
  g.restore()

  // 右側商品名稱、描述與價格牌
  const infoCx = cardX + 670
  draw.text(g, st.item.name, infoCx, cardY + 62, 54, '#2e1065', 'center', 900)
  draw.text(g, st.item.desc, infoCx, cardY + 118, 28, '#6b4f3a', 'center', 700)

  if (!isReveal) {
    draw.roundRect(g, infoCx - 255, cardY + 150, 510, 82, 22, '#fef3c7', '#f59e0b', 4)
    draw.text(g, '參考價  NT$ ？？？', infoCx, cardY + 192, 40, '#c2410c', 'center', 900)
  } else {
    const pop = 1 + Math.max(0, 0.35 - st.sincePhase) * 0.9
    draw.roundRect(g, infoCx - 275, cardY + 146, 550, 90, 24, '#fef08a', '#dc2626', 5)
    draw.text(g, `參考價  ${formatPrice(st.item.price)}`, infoCx, cardY + 192, Math.round(44 * pop), '#b91c1c', 'center', 900)
  }

  // 4. 價格區間標尺（對數刻度）
  draw.roundRect(g, AXIS_L - 18, AXIS_Y - 13, AXIS_R - AXIS_L + 36, 26, 13, '#ffffff', '#facc15', 4)
  for (let k = 0; k <= 4; k++) {
    const x = AXIS_L + ((AXIS_R - AXIS_L) * k) / 4
    g.fillStyle = '#fde047'
    g.fillRect(x - 2, AXIS_Y + 13, 4, 14)
    draw.text(g, formatPrice(xToPrice(k / 4, st.maxPrice)), x, AXIS_Y + 46, 22, '#fef08a', 'center', 800)
  }
  draw.text(g, '← 便宜', AXIS_L - 10, AXIS_Y - 36, 24, '#fed7aa', 'left', 800)
  draw.text(g, '貴 →', AXIS_R + 10, AXIS_Y - 36, 24, '#fed7aa', 'right', 800)

  // 中央提示或揭曉金線
  if (!isReveal) {
    const lockedCount = st.players.filter((p) => st.isLocked(p.id)).length
    draw.text(
      g,
      st.started
        ? `👆 手機左右拖曳選價，放開即鎖定！（已鎖定 ${lockedCount} / ${st.players.length} 人）`
        : '📱 手機觸控板就是滑桿：左右拖曳猜猜台灣參考價！',
      W / 2,
      AXIS_Y - 36,
      24,
      '#fde047',
      'center',
      800,
    )
  } else {
    // 揭曉動畫：拉出真實價格金線標尺
    const revealProg = Math.min(1, st.sincePhase / 0.42)
    const ease = 1 - Math.pow(1 - revealProg, 3)
    const ax = AXIS_L + (AXIS_R - AXIS_L) * priceToX(st.item.price, st.maxPrice)
    const lineHalf = 54 * ease

    g.save()
    // 外層金光暈
    g.strokeStyle = 'rgba(250, 204, 21, 0.55)'
    g.lineWidth = 16
    g.beginPath()
    g.moveTo(ax, AXIS_Y - lineHalf)
    g.lineTo(ax, AXIS_Y + lineHalf)
    g.stroke()

    // 內層亮金紅標線
    g.strokeStyle = '#facc15'
    g.lineWidth = 6
    g.beginPath()
    g.moveTo(ax, AXIS_Y - lineHalf)
    g.lineTo(ax, AXIS_Y + lineHalf)
    g.stroke()
    g.restore()

    draw.roundRect(g, ax - 84, AXIS_Y - 90, 168, 36, 18, '#dc2626', '#fde047', 3)
    draw.text(g, `🏷️ ${formatPrice(st.item.price)}`, ax, AXIS_Y - 72, 20, '#ffffff', 'center', 900)

    // 每位玩家的猜價標記插在標尺上
    st.players.forEach((p, i) => {
      const a = st.answers.get(p.id)
      if (!a) return
      const px = AXIS_L + (AXIS_R - AXIS_L) * priceToX(a.guess, st.maxPrice)
      const pinY = AXIS_Y + 74 + (i % 2) * 34
      g.save()
      g.strokeStyle = a.bonus > 0 ? '#facc15' : p.hex
      g.lineWidth = a.bonus > 0 ? 5 : 3
      g.beginPath()
      g.moveTo(px, AXIS_Y + 13)
      g.lineTo(px, pinY - 14)
      g.stroke()
      g.restore()
      draw.avatar(g, p, px, pinY, 15)
    })
  }

  // 5. 底部玩家猜價與狀態卡片區（1～8 人動態排列，絕不重疊）
  const n = Math.max(1, st.players.length)
  const gap = n >= 7 ? 8 : 12
  const padX = 24
  const cardW2 = Math.min(220, (W - padX * 2 - gap * (n - 1)) / n)
  const totalW = cardW2 * n + gap * (n - 1)
  const startX = (W - totalW) / 2
  const topY = 564
  const cardH2 = 136
  const compact = cardW2 < 168

  st.players.forEach((p, i) => {
    const x = startX + i * (cardW2 + gap)
    const cx = x + cardW2 / 2
    const a = st.answers.get(p.id)
    const locked = st.isLocked(p.id)
    const cur = st.currentPrice(p.id)
    const isBest = Boolean(isReveal && a && a.bonus > 0)

    const fill = isBest ? 'rgba(250, 204, 21, 0.28)' : 'rgba(15, 23, 42, 0.78)'
    const stroke = isBest ? '#facc15' : locked ? '#38bdf8' : p.hex
    draw.roundRect(g, x, topY, cardW2, cardH2, 18, fill, stroke, isBest ? 5 : 3)

    // 玩家頭像與名稱（先縮字再換兩行，最後才補省略號）
    const avR = compact ? 13 : 17
    draw.avatar(g, p, x + avR + 7, topY + 26, avR)
    const nameX = x + avR * 2 + 12
    const nameW = Math.max(40, cardW2 - (nameX - x) - 8)
    const measure = (txt: string, px: number) => {
      g.font = `800 ${px}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      const w = g.measureText?.(txt)?.width
      return typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : draw.measureApprox(txt, px)
    }
    const fitted = draw.fitTwoLineLabel(measure, p.name, nameW, compact ? 17 : 21, 11)
    if (fitted.lines.length === 1) {
      draw.text(g, fitted.lines[0], nameX, topY + 26, fitted.size, '#ffffff', 'left', 800)
    } else {
      fitted.lines.forEach((line, li) => {
        draw.text(g, line, nameX, topY + 18 + li * (fitted.size + 2), fitted.size, '#ffffff', 'left', 800)
      })
    }

    if (!isReveal) {
      const statusText = locked ? '🔒 已鎖定' : cur !== null ? '👆 拖曳中' : '🤔 思考中'
      const statusColor = locked ? '#4ade80' : cur !== null ? '#fde047' : '#cbd5e1'
      draw.text(g, statusText, cx, topY + 76, compact ? 20 : 24, statusColor, 'center', 900)
      draw.text(g, `總分 ${st.totals.get(p.id) ?? 0}`, cx, topY + 112, 18, '#94a3b8', 'center', 700)
    } else if (a) {
      draw.text(g, formatPrice(a.guess), cx, topY + 68, compact ? 19 : 23, '#ffffff', 'center', 900)
      draw.text(g, `誤差 ${(a.err * 100).toFixed(0)}%`, cx, topY + 96, compact ? 16 : 18, '#cbd5e1', 'center', 700)
      const scoreText = `+${a.points + a.bonus}${a.bonus ? ' 👑' : ''}`
      draw.text(
        g,
        scoreText,
        cx,
        topY + 120,
        compact ? 18 : 21,
        isBest ? '#fde047' : a.points >= 60 ? '#4ade80' : '#fca5a5',
        'center',
        900,
      )
    } else {
      draw.text(g, '未作答', cx, topY + 80, compact ? 20 : 23, '#f87171', 'center', 800)
      draw.text(g, '+0', cx, topY + 112, 18, '#94a3b8', 'center', 700)
    }
  })
}
