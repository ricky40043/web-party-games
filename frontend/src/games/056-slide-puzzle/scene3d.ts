import * as THREE from 'three'
import { draw, three, type RosterPlayer } from '@/sdk'
import { cellLabel, COLS, N, type SlideLogic } from './logic'

export const SLIDE_ANIM = 0.12

const BLOCK_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.48, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 建立帶有數字圓徽的 3D 滑塊方塊（用於漂浮旋轉裝飾） */
function createNumberedTileMesh(num: number, colorHex: number, scale = 1): THREE.Group {
  const g = new THREE.Group()

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.18, 0.34), toonMat(colorHex, 0.38, 0.12))
  base.castShadow = true
  base.receiveShadow = true
  g.add(base)

  // 內層高亮邊框
  const inner = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.96, 0.38), toonMat(0xffffff, 0.3, 0.05))
  g.add(inner)

  // 數字貼圖面板（正反面各一張，旋轉時兩面皆清晰）
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const ctx = c.getContext('2d')
  if (ctx) {
    const css = `#${colorHex.toString(16).padStart(6, '0')}`
    ctx.fillStyle = '#0f172a'
    ctx.fillRect(0, 0, 128, 128)
    ctx.fillStyle = css
    ctx.beginPath()
    ctx.arc(64, 64, 48, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = '900 66px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(num), 64, 68)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const faceMat = new THREE.MeshBasicMaterial({ map: tex })

  const front = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.84), faceMat)
  front.position.z = 0.2
  g.add(front)

  const back = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.84), faceMat)
  back.position.z = -0.2
  back.rotation.y = Math.PI
  g.add(back)

  g.scale.setScalar(scale)
  return g
}

/** 建立 3D 滑塊積木塔（漸縮四層斜角堆疊） */
function createSlideTower(x: number, z: number, colorOffset: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)

  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.28, 1.85), toonMat(0x1e1b4b, 0.65))
  pedestal.position.y = 0.14
  pedestal.receiveShadow = true
  g.add(pedestal)

  const layers = [
    { w: 1.5, h: 0.72, d: 1.5, y: 0.64, ry: 0.14 },
    { w: 1.24, h: 0.68, d: 1.24, y: 1.34, ry: -0.25 },
    { w: 0.98, h: 0.64, d: 0.98, y: 2.0, ry: 0.34 },
    { w: 0.72, h: 0.58, d: 0.72, y: 2.61, ry: -0.18 },
  ]
  layers.forEach((l, idx) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(l.w, l.h, l.d),
      toonMat(BLOCK_COLORS[(colorOffset + idx) % BLOCK_COLORS.length], 0.44),
    )
    mesh.position.y = l.y
    mesh.rotation.y = l.ry
    mesh.castShadow = true
    mesh.receiveShadow = true
    g.add(mesh)
  })
  return g
}

/** 建立會自動來回滑動方塊的 3D 迷你 3×3 滑塊盤展示架 */
function createMiniSlideTray(x: number, z: number, rotY: number, colorOffset: number) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = rotY

  const tray = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.24, 2.15), toonMat(0x0f172a, 0.5))
  tray.position.y = 0.12
  tray.castShadow = true
  tray.receiveShadow = true
  g.add(tray)

  const step = 0.64
  let sliderMesh: THREE.Mesh | null = null
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const idx = r * 3 + c
      if (idx === 8) continue // 留一個空格
      const tile = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.28, 0.56),
        toonMat(BLOCK_COLORS[(idx + colorOffset) % BLOCK_COLORS.length], 0.4),
      )
      tile.position.set((c - 1) * step, 0.34, (r - 1) * step)
      tile.castShadow = true
      tile.receiveShadow = true
      g.add(tile)
      if (idx === 7) sliderMesh = tile // 右下方格旁的那塊定期滑進空格
    }
  }
  return { group: g, sliderMesh, baseX: 0, targetX: step }
}

export interface SlideWorkshopDecor {
  group: THREE.Group
  update(dt: number, t: number): void
}

/**
 * 滑塊積木工坊 3D 裝飾：
 * - 舞台兩側 Low Poly 滑塊積木塔與派對氣球柱
 * - 兩側自動滑動展示的 3×3 立體滑塊托盤
 * - 空中緩慢漂浮旋轉的 3D 編號滑塊方塊
 */
export function buildSlideWorkshopDecor(): SlideWorkshopDecor {
  const group = new THREE.Group()

  // 兩側滑塊積木塔
  group.add(createSlideTower(-9.4, -1.6, 0))
  group.add(createSlideTower(9.4, -1.6, 3))
  group.add(createSlideTower(-8.2, 3.4, 2))
  group.add(createSlideTower(8.2, 3.4, 5))

  // 前排左右兩側額外氣球柱
  group.add(three.createBalloonPost(-10.8, 1.8, 1))
  group.add(three.createBalloonPost(10.8, 1.8, 4))

  // 兩側 3D 迷你滑塊展示盤
  const trays = [
    createMiniSlideTray(-6.6, -2.5, 0.35, 0),
    createMiniSlideTray(6.6, -2.5, -0.35, 3),
  ]
  for (const tr of trays) group.add(tr.group)

  // 兩側空中漂浮旋轉的 3D 編號方塊
  const floaters: { mesh: THREE.Group; baseY: number; phase: number; speed: number }[] = []
  const floaterConfigs = [
    { num: 1, x: -9.8, y: 7.4, z: -2.4, color: 0xff4d6d, scale: 0.92, phase: 0.0, speed: 0.85 },
    { num: 2, x: -9.0, y: 4.7, z: -1.6, color: 0xffd23f, scale: 0.74, phase: 1.5, speed: 1.05 },
    { num: 3, x: 9.8, y: 7.4, z: -2.4, color: 0x38bdf8, scale: 0.92, phase: 0.8, speed: -0.85 },
    { num: 8, x: 9.0, y: 4.7, z: -1.6, color: 0x4ade80, scale: 0.74, phase: 2.3, speed: -1.0 },
  ]
  for (const c of floaterConfigs) {
    const tile = createNumberedTileMesh(c.num, c.color, c.scale)
    tile.position.set(c.x, c.y, c.z)
    group.add(tile)
    floaters.push({ mesh: tile, baseY: c.y, phase: c.phase, speed: c.speed })
  }

  return {
    group,
    update(dt: number, t: number) {
      for (const f of floaters) {
        f.mesh.position.y = f.baseY + Math.sin(t * 2.2 + f.phase) * 0.36
        f.mesh.rotation.y += dt * f.speed
        f.mesh.rotation.z = Math.sin(t * 1.5 + f.phase) * 0.16
      }
      trays.forEach((tr, i) => {
        if (!tr.sliderMesh) return
        // 平滑往復滑動一格
        const s = 0.5 - 0.5 * Math.cos(t * 1.8 + i * Math.PI)
        const ease = s * s * (3 - 2 * s)
        tr.sliderMesh.position.x = tr.baseX + (tr.targetX - tr.baseX) * ease
      })
    },
  }
}

export interface SlideAnimState {
  tile: number
  from: number
  to: number
  at: number
}

export interface MissAnimState {
  cell: number
  at: number
}

export interface SlideScreenParams {
  g: CanvasRenderingContext2D | null
  pic: HTMLCanvasElement
  picSize: number
  players: RosterPlayer[]
  logic: SlideLogic
  slide: Map<string, SlideAnimState>
  miss: Map<string, MissAnimState>
  now: number
}

/**
 * 將本題參考目標圖與 1～8 位玩家的 3×3 滑塊拼盤清晰繪製到 1280×720 的 3D LED 大螢幕上
 */
export function renderSlideScreen({ g, pic, picSize, players, logic, slide, miss, now }: SlideScreenParams) {
  if (!g) return
  const W = 1280
  const H = 720

  // 1. LED 大螢幕深藍紫背景 + 工坊格線
  const bg = g.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#1b1447')
  bg.addColorStop(1, '#2b1e68')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)

  g.strokeStyle = 'rgba(255,255,255,0.045)'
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

  // 2. 左側參考目標圖面板（寬 244px）
  const refX = 16
  const refY = 16
  const refW = 244
  const refH = H - 32
  draw.roundRect(g, refX, refY, refW, refH, 20, 'rgba(15, 23, 42, 0.76)', '#facc15', 3.5)

  draw.text(g, '🧊 滑塊快拼', refX + refW / 2, refY + 42, 30, '#fde047')
  draw.roundRect(g, refX + 24, refY + 72, refW - 48, 34, 17, 'rgba(250, 204, 21, 0.16)', 'rgba(250, 204, 21, 0.5)', 2)
  draw.text(g, '目標完成圖', refX + refW / 2, refY + 89, 18, '#fef08a')

  const imgSize = 208
  const imgX = refX + (refW - imgSize) / 2
  const imgY = refY + 124
  draw.roundRect(g, imgX - 5, imgY - 5, imgSize + 10, imgSize + 10, 12, '#ffffff', '#facc15', 4)
  g.drawImage(pic, imgX, imgY, imgSize, imgSize)

  // 目標圖上的微淡 3×3 參考格線與 1～8 編號
  const refCs = imgSize / COLS
  g.strokeStyle = 'rgba(255,255,255,0.45)'
  g.lineWidth = 1.5
  for (let k = 1; k < COLS; k++) {
    g.beginPath()
    g.moveTo(imgX + k * refCs, imgY)
    g.lineTo(imgX + k * refCs, imgY + imgSize)
    g.moveTo(imgX, imgY + k * refCs)
    g.lineTo(imgX + imgSize, imgY + k * refCs)
    g.stroke()
  }
  for (let pos = 0; pos < N - 1; pos++) {
    const tx = imgX + (pos % COLS) * refCs + 14
    const ty = imgY + Math.floor(pos / COLS) * refCs + 14
    g.beginPath()
    g.arc(tx, ty, 10, 0, Math.PI * 2)
    g.fillStyle = 'rgba(15, 23, 42, 0.72)'
    g.fill()
    draw.text(g, `${pos + 1}`, tx, ty + 0.5, 13, '#fde047')
  }

  // 完成人數計數
  const finished = logic.ids.filter((id) => logic.rank(id) !== null).length
  draw.roundRect(g, refX + 16, imgY + imgSize + 24, refW - 32, 72, 14, 'rgba(255,255,255,0.08)', 'rgba(255,255,255,0.2)', 2)
  draw.text(g, '已完成人數', refX + refW / 2, imgY + imgSize + 44, 17, '#cbd5e1')
  draw.text(g, `${finished} / ${players.length}`, refX + refW / 2, imgY + imgSize + 74, 30, '#4ade80')

  // 操作提示卡
  const tipY = imgY + imgSize + 116
  draw.roundRect(g, refX + 16, tipY, refW - 32, refY + refH - tipY - 16, 14, 'rgba(56, 189, 248, 0.12)', 'rgba(56, 189, 248, 0.35)', 2)
  draw.text(g, '操作方式', refX + refW / 2, tipY + 28, 19, '#7dd3fc')
  draw.text(g, '點貼著空格的格', refX + refW / 2, tipY + 62, 17, '#f8fafc')
  draw.text(g, '方塊就滑進空格', refX + refW / 2, tipY + 90, 17, '#f8fafc')
  draw.text(g, '綠圓 = 已歸位！', refX + refW / 2, tipY + 126, 17, '#86efac')

  // 3. 右側 1～8 人滑塊拼盤區域（2～4 人大格、5～8 人雙排清楚不擁擠）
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
    const goalCount = N - 1

    // 卡片底框（完成亮金框）
    draw.roundRect(
      g,
      cardX,
      cardY,
      cardW,
      cardH,
      16,
      rank !== null ? 'rgba(20, 83, 45, 0.76)' : 'rgba(15, 23, 42, 0.78)',
      rank !== null ? '#facc15' : p.hex,
      rank !== null ? 4.5 : 3,
    )

    // 頂部資訊列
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

    const fontSize = Math.min(21, Math.max(14, Math.floor(cardW * 0.074)))
    const maxName = cardW < 250 ? 4 : 6
    draw.text(g, p.name.slice(0, maxName), cardX + 24 + ar * 2, headMidY, fontSize, '#ffffff', 'left')

    const statText = rank !== null ? `🏆#${rank}` : `${correct}/${goalCount}・${s.moves}步`
    draw.text(g, statText, cardX + cardW - 12, headMidY, Math.max(13, fontSize - 1), rank !== null ? '#fde047' : '#7dd3fc', 'right')

    // 完成度進度條
    const barY = cardY + headH + 2
    const barX = cardX + 12
    const barW = cardW - 24
    const barH = 7
    draw.roundRect(g, barX, barY, barW, barH, 3.5, 'rgba(255,255,255,0.14)')
    if (correct > 0) {
      draw.roundRect(g, barX, barY, Math.max(8, (barW * correct) / goalCount), barH, 3.5, rank !== null ? '#4ade80' : p.hex)
    }

    // 3×3 滑塊拼盤
    const topUsed = headH + 16
    const boardSize = Math.min(cardW - 20, cardH - topUsed - 10)
    const bx = cx - boardSize / 2
    const by = cardY + topUsed + (cardH - topUsed - 10 - boardSize) / 2
    const cs = boardSize / COLS
    const src = picSize / COLS

    // 空格深色底槽
    draw.roundRect(g, bx, by, boardSize, boardSize, 8, '#1e1b4b')

    const sl = slide.get(p.id)
    const slideT = sl ? (now - sl.at) / SLIDE_ANIM : 1
    const highlightAlpha = sl ? Math.max(0, 1 - (now - sl.at) / 0.28) : 0

    for (let pos = 0; pos < N; pos++) {
      const tile = s.board[pos]
      if (tile === 0 && rank === null) continue
      // 完成後空格補上最後一塊圖（編號 9 的位置）
      const pieceIndex = tile === 0 ? N - 1 : tile - 1
      let x = bx + (pos % COLS) * cs
      let y = by + Math.floor(pos / COLS) * cs
      const isMoving = Boolean(sl && slideT < 1 && tile === sl.tile && pos === sl.to)
      if (isMoving && sl) {
        const fx = bx + (sl.from % COLS) * cs
        const fy = by + Math.floor(sl.from / COLS) * cs
        const ease = 1 - Math.pow(1 - Math.max(0, slideT), 2)
        x = fx + (x - fx) * ease
        y = fy + (y - fy) * ease
      }

      g.drawImage(
        pic,
        (pieceIndex % COLS) * src,
        Math.floor(pieceIndex / COLS) * src,
        src,
        src,
        x + 2,
        y + 2,
        cs - 4,
        cs - 4,
      )

      if (rank === null) {
        g.strokeStyle = tile === pos + 1 ? 'rgba(74, 222, 128, 0.9)' : 'rgba(255,255,255,0.82)'
        g.lineWidth = tile === pos + 1 ? 3 : 2
        g.strokeRect(x + 2, y + 2, cs - 4, cs - 4)

        // 剛滑動的方塊亮光高亮反饋
        if (sl && highlightAlpha > 0 && tile === sl.tile && pos === sl.to) {
          g.save()
          g.globalAlpha = highlightAlpha
          draw.roundRect(g, x + 2, y + 2, cs - 4, cs - 4, 5, 'rgba(250, 204, 21, 0.28)', '#fde047', 4)
          g.restore()
        }

        // 左上編號徽章（歸位時變綠）
        const br = Math.max(10, cs * 0.145)
        g.beginPath()
        g.arc(x + 5 + br, y + 5 + br, br, 0, Math.PI * 2)
        g.fillStyle = tile === pos + 1 ? '#22c55e' : 'rgba(15, 23, 42, 0.85)'
        g.fill()
        draw.text(g, `${tile}`, x + 5 + br, y + 5 + br + 0.5, Math.max(11, br * 1.25), '#ffffff')
      }
    }

    // 右下角格子座標標籤（A1~C3，讓手機九宮格容易對照）
    if (rank === null) {
      for (let pos = 0; pos < N; pos++) {
        const x = bx + (pos % COLS) * cs
        const y = by + Math.floor(pos / COLS) * cs
        const bw = Math.max(20, cs * 0.27)
        const bh = Math.max(14, cs * 0.19)
        draw.roundRect(
          g,
          x + cs - bw - 3,
          y + cs - bh - 3,
          bw,
          bh,
          4,
          s.board[pos] === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(15, 23, 42, 0.72)',
        )
        draw.text(
          g,
          cellLabel(pos),
          x + cs - bw / 2 - 3,
          y + cs - bh / 2 - 2.5,
          Math.max(10, cs * 0.125),
          s.board[pos] === 0 ? '#94a3b8' : '#ffffff',
        )
      }
    }

    // 無效點擊紅框反饋
    const ms = miss.get(p.id)
    if (ms && now - ms.at < 0.35 && rank === null) {
      const mx = bx + (ms.cell % COLS) * cs
      const my = by + Math.floor(ms.cell / COLS) * cs
      draw.roundRect(g, mx + 2, my + 2, cs - 4, cs - 4, 5, 'rgba(239, 68, 68, 0.36)', '#ef4444', 4.5)
    }

    // 拼盤外框
    g.strokeStyle = rank !== null ? '#facc15' : 'rgba(255,255,255,0.55)'
    g.lineWidth = rank !== null ? 5 : 2.5
    g.strokeRect(bx, by, boardSize, boardSize)

    // 完成勳章
    if (rank !== null) {
      const badgeW = Math.min(boardSize - 10, 215)
      const badgeH = Math.min(56, boardSize * 0.28)
      draw.roundRect(
        g,
        cx - badgeW / 2,
        by + boardSize / 2 - badgeH / 2,
        badgeW,
        badgeH,
        badgeH / 2,
        'rgba(15, 23, 42, 0.88)',
        '#facc15',
        3.5,
      )
      draw.text(
        g,
        `完成！${s.finishedAt!.toFixed(1)}s`,
        cx,
        by + boardSize / 2 + 1,
        Math.min(24, Math.max(14, Math.floor(badgeW * 0.13))),
        '#fde047',
      )
    }
  })
}
