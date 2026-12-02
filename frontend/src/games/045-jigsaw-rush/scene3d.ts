import * as THREE from 'three'
import { draw, type RosterPlayer } from '@/sdk'
import { cellLabel, COLS, N, type JigsawLogic } from './logic'

const BLOCK_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.5, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 建立一塊 Low Poly 3D 拼圖方塊（主體 + 兩側圓形榫頭） */
function createPuzzlePieceMesh(color: number, scale = 1): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(color, 0.42, 0.1)
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 0.32), mat)
  body.castShadow = true
  body.receiveShadow = true
  g.add(body)

  const tabGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.32, 10)
  tabGeo.rotateX(Math.PI / 2)

  const topTab = new THREE.Mesh(tabGeo, mat)
  topTab.position.set(0, 0.65, 0)
  topTab.castShadow = true
  g.add(topTab)

  const rightTab = new THREE.Mesh(tabGeo, mat)
  rightTab.position.set(0.65, 0, 0)
  rightTab.castShadow = true
  g.add(rightTab)

  g.scale.setScalar(scale)
  return g
}

/** 建立一堆彩色工坊積木塔 */
function createBlockStack(x: number, z: number, colorOffset: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  const layers = [
    { w: 1.45, h: 0.72, d: 1.45, y: 0.36, ry: 0.12 },
    { w: 1.15, h: 0.68, d: 1.15, y: 1.06, ry: -0.28 },
    { w: 0.85, h: 0.62, d: 0.85, y: 1.71, ry: 0.42 },
  ]
  layers.forEach((l, idx) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(l.w, l.h, l.d),
      toonMat(BLOCK_COLORS[(colorOffset + idx) % BLOCK_COLORS.length], 0.48),
    )
    mesh.position.y = l.y
    mesh.rotation.y = l.ry
    mesh.castShadow = true
    mesh.receiveShadow = true
    g.add(mesh)
  })
  return g
}

export interface WorkshopDecor {
  group: THREE.Group
  update(dt: number, t: number): void
}

/**
 * 拼圖工坊 3D 裝飾：舞台兩側彩色積木堆疊 + 空中緩慢漂浮旋轉的立體 3D 拼圖塊
 */
export function buildWorkshopDecor(): WorkshopDecor {
  const group = new THREE.Group()

  // 舞台兩側彩色積木堆
  group.add(createBlockStack(-9.2, -1.2, 0))
  group.add(createBlockStack(9.2, -1.2, 3))
  group.add(createBlockStack(-7.8, 3.6, 2))
  group.add(createBlockStack(7.8, 3.6, 5))

  // 散落於地面的小彩色拼圖積木
  const scatter = [
    { x: -10.5, z: 1.6, ry: 0.5, color: 0xffd23f },
    { x: 10.5, z: 1.4, ry: -0.4, color: 0x38bdf8 },
    { x: -6.4, z: -3.2, ry: 0.9, color: 0x4ade80 },
    { x: 6.4, z: -3.2, ry: -0.8, color: 0xff4d6d },
  ]
  for (const s of scatter) {
    const cube = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.75), toonMat(s.color, 0.45))
    cube.position.set(s.x, 0.28, s.z)
    cube.rotation.y = s.ry
    cube.castShadow = true
    cube.receiveShadow = true
    group.add(cube)
  }

  // 兩側空中漂浮的巨型 3D 拼圖塊
  const floaters: { mesh: THREE.Group; baseY: number; phase: number; speed: number }[] = []
  const floaterConfigs = [
    { x: -9.6, y: 7.4, z: -2.6, color: 0xff4d6d, scale: 0.92, phase: 0.0, speed: 0.75 },
    { x: -8.9, y: 4.5, z: -1.8, color: 0xffd23f, scale: 0.72, phase: 1.6, speed: 0.95 },
    { x: 9.6, y: 7.4, z: -2.6, color: 0x38bdf8, scale: 0.92, phase: 0.9, speed: 0.8 },
    { x: 8.9, y: 4.5, z: -1.8, color: 0x4ade80, scale: 0.72, phase: 2.5, speed: 0.9 },
  ]
  for (const c of floaterConfigs) {
    const piece = createPuzzlePieceMesh(c.color, c.scale)
    piece.position.set(c.x, c.y, c.z)
    group.add(piece)
    floaters.push({ mesh: piece, baseY: c.y, phase: c.phase, speed: c.speed })
  }

  return {
    group,
    update(dt: number, t: number) {
      for (const f of floaters) {
        f.mesh.position.y = f.baseY + Math.sin(t * 2.1 + f.phase) * 0.34
        f.mesh.rotation.y += dt * f.speed
        f.mesh.rotation.z = Math.sin(t * 1.4 + f.phase) * 0.18
      }
    },
  }
}

export interface ScreenRenderParams {
  g: CanvasRenderingContext2D | null
  pic: HTMLCanvasElement
  picSize: number
  players: RosterPlayer[]
  logic: JigsawLogic
  flash: Map<string, { at: number; a: number; b: number }>
  now: number
}

/**
 * 將參考原圖與 1～8 位玩家的 3×3 拼圖盤清晰繪製到 1280×720 的 3D LED 大螢幕上
 */
export function renderJigsawScreen({ g, pic, picSize, players, logic, flash, now }: ScreenRenderParams) {
  if (!g) return
  const W = 1280
  const H = 720

  // 1. 攝影棚 LED 背景（深藍紫漸層 + 微弱工坊方格紋）
  const bg = g.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#1e1650')
  bg.addColorStop(1, '#2d1f6e')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)

  g.strokeStyle = 'rgba(255,255,255,0.04)'
  g.lineWidth = 1
  for (let x = 0; x < W; x += 40) {
    g.beginPath()
    g.moveTo(x, 0)
    g.lineTo(x, H)
    g.stroke()
  }
  for (let y = 0; y < H; y += 40) {
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(W, y)
    g.stroke()
  }

  // 2. 左側固定參考原圖面板（寬 244px，不壓縮右側拼圖盤高度）
  const refX = 16
  const refY = 16
  const refW = 244
  const refH = H - 32
  draw.roundRect(g, refX, refY, refW, refH, 20, 'rgba(15, 23, 42, 0.74)', '#facc15', 3.5)

  draw.text(g, '🧩 拼圖快手', refX + refW / 2, refY + 42, 30, '#fde047')
  draw.roundRect(g, refX + 24, refY + 72, refW - 48, 34, 17, 'rgba(250, 204, 21, 0.16)', 'rgba(250, 204, 21, 0.5)', 2)
  draw.text(g, '目標完成圖', refX + refW / 2, refY + 89, 18, '#fef08a')

  // 目標原圖（帶微淡 3×3 參考格線）
  const imgSize = 208
  const imgX = refX + (refW - imgSize) / 2
  const imgY = refY + 124
  draw.roundRect(g, imgX - 5, imgY - 5, imgSize + 10, imgSize + 10, 12, '#ffffff', '#facc15', 4)
  g.drawImage(pic, imgX, imgY, imgSize, imgSize)

  g.strokeStyle = 'rgba(255,255,255,0.45)'
  g.lineWidth = 1.5
  const refCs = imgSize / COLS
  for (let k = 1; k < COLS; k++) {
    g.beginPath()
    g.moveTo(imgX + k * refCs, imgY)
    g.lineTo(imgX + k * refCs, imgY + imgSize)
    g.moveTo(imgX, imgY + k * refCs)
    g.lineTo(imgX + imgSize, imgY + k * refCs)
    g.stroke()
  }

  // 完成進度統計與操作說明
  const finished = logic.finishedCount()
  draw.roundRect(g, refX + 16, imgY + imgSize + 24, refW - 32, 72, 14, 'rgba(255,255,255,0.08)', 'rgba(255,255,255,0.2)', 2)
  draw.text(g, '已完成人數', refX + refW / 2, imgY + imgSize + 44, 17, '#cbd5e1')
  draw.text(g, `${finished} / ${players.length}`, refX + refW / 2, imgY + imgSize + 74, 30, '#4ade80')

  const tipY = imgY + imgSize + 116
  draw.roundRect(g, refX + 16, tipY, refW - 32, refY + refH - tipY - 16, 14, 'rgba(56, 189, 248, 0.12)', 'rgba(56, 189, 248, 0.35)', 2)
  draw.text(g, '操作方式', refX + refW / 2, tipY + 28, 19, '#7dd3fc')
  draw.text(g, '手機點選第一格', refX + refW / 2, tipY + 62, 17, '#f8fafc')
  draw.text(g, '再點另一格交換', refX + refW / 2, tipY + 90, 17, '#f8fafc')
  draw.text(g, '綠框 = 已歸位！', refX + refW / 2, tipY + 126, 17, '#86efac')

  // 3. 右側 1～8 人拼圖盤區域（寬 992px × 高 688px）
  const areaLeft = refX + refW + 14
  const areaTop = 16
  const areaRight = W - 16
  const areaBottom = H - 16
  const n = players.length
  const cols = n <= 1 ? 1 : n <= 2 ? 2 : n <= 4 ? 2 : n <= 6 ? 3 : 4
  const rows = Math.ceil(Math.max(1, n) / cols)
  const cellW = (areaRight - areaLeft) / cols
  const cellH = (areaBottom - areaTop) / rows

  players.forEach((p, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    const rx = areaLeft + col * cellW
    const ry = areaTop + row * cellH
    const pad = 6
    const cx = rx + cellW / 2
    const cardX = rx + pad
    const cardY = ry + pad
    const cardW = cellW - pad * 2
    const cardH = cellH - pad * 2

    const s = logic.solvers.get(p.id)
    if (!s) return
    const rank = logic.rank(p.id)
    const correct = logic.correct(p.id)

    // 玩家卡片底框
    draw.roundRect(
      g,
      cardX,
      cardY,
      cardW,
      cardH,
      16,
      rank !== null ? 'rgba(20, 83, 45, 0.72)' : 'rgba(15, 23, 42, 0.76)',
      rank !== null ? '#facc15' : p.hex,
      rank !== null ? 4.5 : 3,
    )

    // 卡片頂部資訊列（頭像、名字、歸位數或名次）
    const headH = Math.min(46, Math.max(36, cardH * 0.14))
    const headMidY = cardY + headH / 2 + 2
    const ar = Math.min(15, headH * 0.34)

    g.beginPath()
    g.arc(cardX + 16 + ar, headMidY, ar, 0, Math.PI * 2)
    g.fillStyle = p.hex
    g.fill()
    g.strokeStyle = '#ffffff'
    g.lineWidth = 2.5
    g.stroke()
    draw.text(g, `${i + 1}`, cardX + 16 + ar, headMidY + 1, Math.round(ar * 1.05), '#0f172a')

    const fontSize = Math.min(22, Math.max(15, Math.floor(cardW * 0.078)))
    const maxName = cardW < 250 ? 4 : 6
    draw.text(g, p.name.slice(0, maxName), cardX + 24 + ar * 2, headMidY, fontSize, '#ffffff', 'left')

    const statText = rank !== null ? `🏆#${rank}` : `${correct}/${N}`
    draw.text(g, statText, cardX + cardW - 14, headMidY, fontSize, rank !== null ? '#fde047' : '#7dd3fc', 'right')

    // 歸位進度條
    const barY = cardY + headH + 2
    const barX = cardX + 12
    const barW = cardW - 24
    const barH = 7
    draw.roundRect(g, barX, barY, barW, barH, 3.5, 'rgba(255,255,255,0.14)')
    if (correct > 0) {
      draw.roundRect(g, barX, barY, Math.max(8, (barW * correct) / N), barH, 3.5, rank !== null ? '#4ade80' : p.hex)
    }

    // 3×3 拼圖盤
    const topUsed = headH + 16
    const boardSize = Math.min(cardW - 20, cardH - topUsed - 10)
    const bx = cx - boardSize / 2
    const by = cardY + topUsed + (cardH - topUsed - 10 - boardSize) / 2
    const cs = boardSize / COLS
    const src = picSize / COLS
    const fl = flash.get(p.id)
    const flashT = fl ? now - fl.at : 9

    for (let pos = 0; pos < N; pos++) {
      const piece = s.board[pos]
      const px = bx + (pos % COLS) * cs
      const py = by + Math.floor(pos / COLS) * cs

      let scale = 1
      if (fl && flashT < 0.25 && (pos === fl.a || pos === fl.b)) {
        scale = 1 + Math.sin((flashT / 0.25) * Math.PI) * 0.12
      }

      g.save()
      g.translate(px + cs / 2, py + cs / 2)
      g.scale(scale, scale)
      g.drawImage(
        pic,
        (piece % COLS) * src,
        Math.floor(piece / COLS) * src,
        src,
        src,
        -cs / 2 + 1.5,
        -cs / 2 + 1.5,
        cs - 3,
        cs - 3,
      )
      g.restore()

      // 已歸位微綠邊框提示（未完成前）
      if (rank === null && piece === pos) {
        g.strokeStyle = 'rgba(74, 222, 128, 0.85)'
        g.lineWidth = 3
        g.strokeRect(px + 2.5, py + 2.5, cs - 5, cs - 5)
      }

      // 座標標籤 A1~C3
      if (rank === null) {
        const bw = Math.max(22, cs * 0.28)
        const bh = Math.max(16, cs * 0.2)
        draw.roundRect(g, px + 3, py + 3, bw, bh, 5, 'rgba(15, 23, 42, 0.78)')
        draw.text(g, cellLabel(pos), px + 3 + bw / 2, py + 3 + bh / 2 + 0.5, Math.max(11, cs * 0.14), '#ffffff')
      }
    }

    // 拼圖盤外框與格線
    g.strokeStyle = rank !== null ? '#facc15' : 'rgba(255,255,255,0.55)'
    g.lineWidth = rank !== null ? 5 : 2
    g.strokeRect(bx, by, boardSize, boardSize)
    if (rank === null) {
      g.strokeStyle = 'rgba(15,23,42,0.55)'
      g.lineWidth = 2
      for (let k = 1; k < COLS; k++) {
        g.beginPath()
        g.moveTo(bx + k * cs, by)
        g.lineTo(bx + k * cs, by + boardSize)
        g.moveTo(bx, by + k * cs)
        g.lineTo(bx + boardSize, by + k * cs)
        g.stroke()
      }
    }

    // 選取高亮框（脈動發光）
    if (s.selected !== null && rank === null) {
      const sx = bx + (s.selected % COLS) * cs
      const sy = by + Math.floor(s.selected / COLS) * cs
      const pulse = 2 + Math.sin(now * 12) * 2
      draw.roundRect(g, sx + 2, sy + 2, cs - 4, cs - 4, 6, 'rgba(250, 204, 21, 0.24)', '#fde047', 4 + pulse)
    }

    // 拼完徽章
    if (rank !== null) {
      const badgeW = Math.min(boardSize - 12, 210)
      const badgeH = Math.min(56, boardSize * 0.28)
      draw.roundRect(g, cx - badgeW / 2, by + boardSize / 2 - badgeH / 2, badgeW, badgeH, badgeH / 2, 'rgba(15, 23, 42, 0.88)', '#facc15', 3.5)
      draw.text(
        g,
        `完成！${s.finishedAt!.toFixed(1)}s`,
        cx,
        by + boardSize / 2 + 1,
        Math.min(24, Math.max(15, Math.floor(badgeW * 0.13))),
        '#fde047',
      )
    }
  })
}
