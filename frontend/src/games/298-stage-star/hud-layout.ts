export interface RespawnCapsuleInput {
  id: string
  x: number
  y: number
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

/**
 * 將 298 舞台搶鏡王同時顯示的「復活 X.X」倒數膠囊排列於安全區內：
 * - 先夾入安全邊界（避開頂部計時條與底部 drawHudRankBar）
 * - 再多輪分離推開彼此與在場角色名牌障礙區，保證多人同時掉落零重疊
 */
export function layoutRespawnCapsules(
  items: readonly RespawnCapsuleInput[],
  opts: RespawnLayoutOptions,
): RespawnCapsulePlaced[] {
  const w = opts.capsuleW ?? 180
  const h = opts.capsuleH ?? 46
  const gap = opts.gap ?? 10
  const minX = (opts.marginX ?? 24) + w / 2
  const maxX = Math.max(minX, opts.width - (opts.marginX ?? 24) - w / 2)
  const minY = (opts.topSafe ?? 195) + h / 2
  const maxY = Math.max(minY, opts.height - (opts.bottomSafe ?? 128) - h / 2)
  const obstacles = opts.obstacles ?? []

  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
  const placed: RespawnCapsulePlaced[] = items.map((it) => ({
    id: it.id,
    anchorX: it.x,
    anchorY: it.y,
    x: clamp(it.x, minX, maxX),
    y: clamp(it.y, minY, maxY),
    w,
    h,
  }))

  // 輔助推離函式：若兩矩形（含 gap）重疊，沿較短分離軸推開
  const pushFromRect = (a: RespawnCapsulePlaced, bx: number, by: number, bw: number, bh: number, moveBoth: RespawnCapsulePlaced | null) => {
    const reqX = (a.w + bw) / 2 + gap
    const reqY = (a.h + bh) / 2 + gap
    const dx = a.x - bx
    const dy = a.y - by
    const ox = reqX - Math.abs(dx)
    const oy = reqY - Math.abs(dy)
    if (ox <= 0 || oy <= 0) return false
    // 當兩者完全同點時，依垂直方向錯開較容易閱讀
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

  // 先讓完全同點的膠囊產生確定性初始微錯位
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      if (Math.hypot(placed[i].x - placed[j].x, placed[i].y - placed[j].y) < 1) {
        placed[j].y += (j - i) * (h + gap)
      }
    }
  }

  for (let iter = 0; iter < 18; iter++) {
    let moved = false
    // 1. 輕量避開在場角色名牌障礙區
    for (const a of placed) {
      for (const ob of obstacles) {
        if (pushFromRect(a, ob.x, ob.y, ob.w, ob.h, null)) moved = true
      }
    }
    // 2. 膠囊之間強制分離
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        if (pushFromRect(placed[i], placed[j].x, placed[j].y, placed[j].w, placed[j].h, placed[j])) moved = true
      }
    }
    // 3. 夾回安全區，避免推開後超出頂部/底部 HUD
    for (const a of placed) {
      const nx = clamp(a.x, minX, maxX)
      const ny = clamp(a.y, minY, maxY)
      if (nx !== a.x || ny !== a.y) {
        a.x = nx
        a.y = ny
        moved = true
      }
    }
    if (!moved) break
  }

  // 保底掃描：若極端擠壓下仍靠邊重疊，依網格重新散開（8 人在 1920x1080 安全區絕對放得下）
  const overlaps = (a: RespawnCapsulePlaced, b: RespawnCapsulePlaced) =>
    Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap - 0.5 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap - 0.5

  let stillOverlap = false
  for (let i = 0; i < placed.length && !stillOverlap; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      if (overlaps(placed[i], placed[j])) {
        stillOverlap = true
        break
      }
    }
  }
  if (stillOverlap && placed.length > 0) {
    const sorted = [...placed].sort((a, b) => a.anchorY - b.anchorY || a.anchorX - b.anchorX)
    const stepY = h + gap + 4
    const perCol = Math.max(1, Math.floor((maxY - minY) / stepY) + 1)
    sorted.forEach((p, idx) => {
      const col = Math.floor(idx / perCol)
      const row = idx % perCol
      const colOffset = (col % 2 === 0 ? 1 : -1) * Math.ceil(col / 2) * (w + gap + 12)
      p.x = clamp(p.anchorX + colOffset, minX, maxX)
      p.y = clamp(minY + row * stepY, minY, maxY)
    })
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        if (overlaps(sorted[i], sorted[j])) {
          const sign = sorted[i].x <= opts.width / 2 ? 1 : -1
          sorted[j].x = clamp(sorted[i].x + sign * (w + gap + 4), minX, maxX)
        }
      }
    }
  }

  return placed
}
