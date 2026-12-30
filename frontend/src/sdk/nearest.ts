/** 不合格者回傳 undefined。只有最近距離完全相同才消耗一次本局亂數。 */
export function nearest<T extends string | {id:string}>(
  candidates: readonly T[],
  distance: (candidate:T) => number | undefined,
  random: () => number,
): T | undefined {
  let best = Infinity
  const tied: T[] = []
  for (const candidate of candidates) {
    const d = distance(candidate)
    if (d === undefined || !Number.isFinite(d) || d > best) continue
    if (d < best) {
      best = d
      tied.length = 0
    }
    tied.push(candidate)
  }
  if (tied.length < 2) return tied[0]
  // 用固定順序對應籤號，同一種子重播時不受名單排列影響。
  const id = (v:T) => typeof v === 'string' ? v : v.id
  tied.sort((a,b) => id(a) < id(b) ? -1 : id(a) > id(b) ? 1 : 0)
  return tied[Math.floor(random() * tied.length)]
}
