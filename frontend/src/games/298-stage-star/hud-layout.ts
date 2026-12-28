import type { RosterPlayer } from '@/sdk/types'
import * as draw from '@/sdk/draw'
import type { RankItem } from '@/sdk/three/stage'

export interface RespawnCapsuleInput {
  id: string
  x: number
  y: number
}

export interface FloatingLabelInput {
  id: string
  x: number
  y: number
  w: number
  h: number
}

export interface RectBox {
  x: number
  y: number
  w: number
  h: number
}

export interface RespawnCapsulePlaced {
  id: string
  anchorX: number
  anchorY: number
  x: number
  y: number
  w: number
  h: number
}

export interface RespawnLayoutOptions {
  width: number
  height: number
  capsuleW?: number
  capsuleH?: number
  gap?: number
  marginX?: number
  topSafe?: number
  bottomSafe?: number
  obstacles?: readonly RectBox[]
}

export interface FloatingLayoutOptions {
  width: number
  height: number
  gap?: number
  marginX?: number
  topSafe?: number
  bottomSafe?: number
  obstacles?: readonly RectBox[]
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

function rectsOverlap(a: RectBox, b: RectBox, gap = 0): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap - 0.5 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap - 0.5
}

/** 依實測文字寬度安全截斷字串並於尾端加上「…」 */
export function truncateTextToWidth(text: string, maxWidth: number, measureWidth: (s: string) => number): string {
  if (maxWidth <= 0) return ''
  if (measureWidth(text) <= maxWidth) return text
  const chars = [...text]
  while (chars.length > 1) {
    chars.pop()
    const candidate = `${chars.join('')}…`
    if (measureWidth(candidate) <= maxWidth) return candidate
  }
  return '…'
}

/**
 * 將名次條暱稱依可用寬度折成 1 或 2 行，盡量完整保留長名字不截短。
 * 僅在兩行都放不下時，於第二行尾端加上「…」。
 */
export function wrapHudName(name: string, maxWidth: number, measureWidth: (s: string) => number): string[] {
  const clean = name.trim()
  if (!clean) return ['']
  if (maxWidth <= 0) return [clean]
  if (measureWidth(clean) <= maxWidth) return [clean]

  const chars = [...clean]
  let split = 0
  let line1 = ''
  for (let i = 0; i < chars.length; i++) {
    const next = line1 + chars[i]
    if (line1 && measureWidth(next) > maxWidth) break
    line1 = next
    split = i + 1
  }
  const rest = chars.slice(split).join('')
  if (!rest) return [line1]
  if (measureWidth(rest) <= maxWidth) return [line1, rest]
  return [line1, truncateTextToWidth(rest, maxWidth, measureWidth)]
}

/** 通用矩形避讓排版（供復活膠囊與掉落／事件浮字共用），保證在安全區內且與彼此及障礙區零重疊 */
function layoutBoxes(
  items: readonly FloatingLabelInput[],
  opts: FloatingLayoutOptions,
): RespawnCapsulePlaced[] {
  if (items.length === 0) return []
  const gap = opts.gap ?? 10
  const marginX = opts.marginX ?? 24
  const topSafe = opts.topSafe ?? 200
  const bottomSafe = opts.bottomSafe ?? 142
  const obstacles = opts.obstacles ?? []

  const boundsOf = (b: { w: number; h: number }) => {
    const minX = marginX + b.w / 2
    const maxX = Math.max(minX, opts.width - marginX - b.w / 2)
    const minY = topSafe + b.h / 2
    const maxY = Math.max(minY, opts.height - bottomSafe - b.h / 2)
    return { minX, maxX, minY, maxY }
  }

  const placed: RespawnCapsulePlaced[] = items.map((it) => {
    const bd = boundsOf(it)
    return {
      id: it.id,
      anchorX: it.x,
      anchorY: it.y,
      x: clamp(it.x, bd.minX, bd.maxX),
      y: clamp(it.y, bd.minY, bd.maxY),
      w: it.w,
      h: it.h,
    }
  })

  const pushFromRect = (a: RespawnCapsulePlaced, ob: RectBox, moveBoth: RespawnCapsulePlaced | null) => {
    const reqX = (a.w + ob.w) / 2 + gap
    const reqY = (a.h + ob.h) / 2 + gap
    const dx = a.x - ob.x
    const dy = a.y - ob.y
    const ox = reqX - Math.abs(dx)
    const oy = reqY - Math.abs(dy)
    if (ox <= 0 || oy <= 0) return false
    if (oy <= ox * 1.35 || (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01)) {
      const sign = dy === 0 ? (a.id.localeCompare(moveBoth?.id ?? '') >= 0 ? 1 : -1) : Math.sign(dy)
      if (moveBoth) {
        a.y += sign * (oy / 2)
        moveBoth.y -= sign * (oy / 2)
      } else {
        a.y += sign * oy
      }
    } else {
      const sign = dx === 0 ? 1 : Math.sign(dx)
      if (moveBoth) {
        a.x += sign * (ox / 2)
        moveBoth.x -= sign * (ox / 2)
      } else {
        a.x += sign * ox
      }
    }
    return true
  }

  // 完全同點時先產生確定性垂直微錯位
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      if (Math.hypot(placed[i].x - placed[j].x, placed[i].y - placed[j].y) < 1) {
        placed[j].y += (j - i) * (Math.max(placed[i].h, placed[j].h) + gap)
      }
    }
  }

  for (let iter = 0; iter < 24; iter++) {
    let moved = false
    for (const a of placed) {
      for (const ob of obstacles) {
        if (pushFromRect(a, ob, null)) moved = true
      }
    }
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        if (pushFromRect(placed[i], placed[j], placed[j])) moved = true
      }
    }
    for (const a of placed) {
      const bd = boundsOf(a)
      const nx = clamp(a.x, bd.minX, bd.maxX)
      const ny = clamp(a.y, bd.minY, bd.maxY)
      if (nx !== a.x || ny !== a.y) {
        a.x = nx
        a.y = ny
        moved = true
      }
    }
    if (!moved) break
  }

  // 保底掃描：若有項目仍與彼此或障礙區重疊，由錨點出發做同心環搜尋第一個乾淨空位
  const fixed: RectBox[] = [...obstacles]
  const hasConflict = (cand: RectBox) => fixed.some((ob) => rectsOverlap(cand, ob, gap))
  const needsFallback = placed.some((a, i) => {
    if (obstacles.some((ob) => rectsOverlap(a, ob, gap))) return true
    for (let j = i + 1; j < placed.length; j++) {
      if (rectsOverlap(a, placed[j], gap)) return true
    }
    return false
  })

  if (needsFallback) {
    const sorted = [...placed].sort((a, b) => a.anchorY - b.anchorY || a.anchorX - b.anchorX || a.id.localeCompare(b.id))
    for (const item of sorted) {
      const bd = boundsOf(item)
      const cur: RectBox = { x: clamp(item.x, bd.minX, bd.maxX), y: clamp(item.y, bd.minY, bd.maxY), w: item.w, h: item.h }
      if (!hasConflict(cur)) {
        item.x = cur.x
        item.y = cur.y
        fixed.push(cur)
        continue
      }
      // 搜尋附近乾淨位置（優先保持靠近錨點）
      const stepX = Math.max(48, Math.round(item.w * 0.55))
      const stepY = Math.max(36, Math.round(item.h + gap))
      let best: { x: number; y: number; dist: number } | null = null
      for (let gy = bd.minY; gy <= bd.maxY + 0.5; gy += stepY) {
        const yy = clamp(gy, bd.minY, bd.maxY)
        for (let gx = bd.minX; gx <= bd.maxX + 0.5; gx += stepX) {
          const xx = clamp(gx, bd.minX, bd.maxX)
          const cand: RectBox = { x: xx, y: yy, w: item.w, h: item.h }
          if (hasConflict(cand)) continue
          const dist = Math.hypot(xx - item.anchorX, yy - item.anchorY)
          if (!best || dist < best.dist) best = { x: xx, y: yy, dist }
        }
      }
      if (best) {
        item.x = best.x
        item.y = best.y
      }
      fixed.push({ x: item.x, y: item.y, w: item.w, h: item.h })
    }
  }

  return placed
}

/**
 * 將 298 舞台搶鏡王同時顯示的「復活 X.X」倒數膠囊排列於安全區內：
 * - 先夾入安全邊界（避開左上資訊框、上方公告框與底部名次條）
 * - 再多輪分離推開彼此與障礙區，保證多人同時掉落零重疊
 */
export function layoutRespawnCapsules(
  items: readonly RespawnCapsuleInput[],
  opts: RespawnLayoutOptions,
): RespawnCapsulePlaced[] {
  const w = opts.capsuleW ?? 180
  const h = opts.capsuleH ?? 46
  return layoutBoxes(
    items.map((it) => ({ id: it.id, x: it.x, y: it.y, w, h })),
    {
      width: opts.width,
      height: opts.height,
      gap: opts.gap ?? 10,
      marginX: opts.marginX ?? 24,
      topSafe: opts.topSafe ?? 200,
      bottomSafe: opts.bottomSafe ?? 142,
      obstacles: opts.obstacles,
    },
  )
}

/** 將 298 掉落與事件文字浮字排列於安全區內，避開資訊框、公告框、在場名牌與復活膠囊 */
export function layoutFloatingLabels(
  items: readonly FloatingLabelInput[],
  opts: FloatingLayoutOptions,
): RespawnCapsulePlaced[] {
  return layoutBoxes(items, {
    width: opts.width,
    height: opts.height,
    gap: opts.gap ?? 10,
    marginX: opts.marginX ?? 24,
    topSafe: opts.topSafe ?? 200,
    bottomSafe: opts.bottomSafe ?? 142,
    obstacles: opts.obstacles,
  })
}

/**
 * 298 舞台搶鏡王專屬底部名次條（不修改共用 stage.ts）：
 * 動態量測右側分數寬度，長名字自動以單行或雙行完整呈現，避免 4 人/8 人名次條名字截短。
 */
export function drawStageStarRankBar(
  g: CanvasRenderingContext2D,
  players: RosterPlayer[],
  ranks: RankItem[],
  width = 1920,
  height = 1080,
) {
  const n = ranks.length
  if (!n) return
  const byId = new Map(players.map((p) => [p.id, p]))
  const padX = n >= 7 ? 20 : 28
  const gap = n >= 7 ? 8 : 12
  const cardW = Math.min(440, (width - padX * 2 - gap * (n - 1)) / n)
  const cardH = 72
  const totalW = cardW * n + gap * (n - 1)
  const startX = (width - totalW) / 2
  const y = height - 88
  const compact = cardW < 260
  const badgeW = compact ? 34 : 42
  const badgeXPad = compact ? 8 : 10
  const statFont = compact ? 15 : 19

  ranks.forEach((entry, idx) => {
    const p = byId.get(entry.id)
    if (!p) return
    const x = startX + idx * (cardW + gap)
    draw.roundRect(g, x, y, cardW, cardH, 18, 'rgba(15, 23, 42, 0.84)', p.hex, 3.5)

    const medalColor = entry.rank === 1 ? '#facc15' : entry.rank === 2 ? '#e2e8f0' : entry.rank === 3 ? '#f59e0b' : '#94a3b8'
    draw.roundRect(g, x + badgeXPad, y + 17, badgeW, 38, 10, medalColor)
    draw.text(g, `#${entry.rank}`, x + badgeXPad + badgeW / 2, y + 36, compact ? 16 : 20, '#0f172a', 'center', 900)

    g.save()
    g.font = `800 ${statFont}px system-ui, "Noto Sans TC", "PingFang TC", sans-serif`
    const statW = g.measureText(entry.stat).width
    g.restore()
    const rightPad = compact ? 10 : 14
    draw.text(g, entry.stat, x + cardW - rightPad, y + 36, statFont, '#fde047', 'right', 800)

    const nameLeft = x + badgeXPad + badgeW + (compact ? 7 : 10)
    const nameMaxW = Math.max(54, x + cardW - rightPad - statW - (compact ? 7 : 12) - nameLeft)

    const singleFont = compact ? 16 : 20
    const wrapFont = compact ? 14 : 16
    g.save()
    g.font = `800 ${singleFont}px system-ui, "Noto Sans TC", "PingFang TC", sans-serif`
    const fitsSingle = g.measureText(p.name).width <= nameMaxW
    g.restore()

    if (fitsSingle) {
      draw.text(g, p.name, nameLeft, y + 36, singleFont, '#ffffff', 'left', 800)
    } else {
      g.save()
      g.font = `800 ${wrapFont}px system-ui, "Noto Sans TC", "PingFang TC", sans-serif`
      const lines = wrapHudName(p.name, nameMaxW, (s) => g.measureText(s).width)
      g.restore()
      if (lines.length === 1) {
        draw.text(g, lines[0], nameLeft, y + 36, wrapFont, '#ffffff', 'left', 800)
      } else {
        draw.text(g, lines[0], nameLeft, y + 25, wrapFont, '#ffffff', 'left', 800)
        draw.text(g, lines[1], nameLeft, y + 48, wrapFont, '#ffffff', 'left', 800)
      }
    }
  })
}
