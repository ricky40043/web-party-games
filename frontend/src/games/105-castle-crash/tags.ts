/** 名牌位置：由下往上擺，會疊到的就往上推，兩塊名牌永遠不重疊。 */
export interface Tag { id: string; x: number; y: number; w: number }
export function stackTags(tags: readonly Tag[], h = 32, top = 160): Map<string, { x: number; y: number }> {
  const placed: { x: number; y: number; w: number }[] = []
  const out = new Map<string, { x: number; y: number }>()
  for (const tag of [...tags].sort((a, b) => b.y - a.y || a.id.localeCompare(b.id))) {
    let y = tag.y
    const hits = (at: number) => placed.find((o) => Math.abs(o.x - tag.x) < (o.w + tag.w) / 2 + 4 && Math.abs(o.y - at) < h)
    for (let o = hits(y); o; o = hits(y)) y = o.y - h
    // 推到畫面頂端的 HUD 就改往下找空位
    if (y < top) { y = Math.max(top, tag.y); for (let o = hits(y); o; o = hits(y)) y = o.y + h }
    placed.push({ x: tag.x, y, w: tag.w })
    out.set(tag.id, { x: tag.x, y })
  }
  return out
}
