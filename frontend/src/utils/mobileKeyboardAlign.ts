export interface JoinCardScrollParams {
  rootScrollTop: number
  rootTop: number
  cardTop: number
  visualViewportOffsetTop?: number
  marginTop?: number
  tolerance?: number
}

export interface KeyboardViewportParams {
  baselineHeight: number
  currentHeight: number
  keyboardSeen: boolean
  openDelta?: number
  closeDelta?: number
}

export interface KeyboardViewportResult {
  keyboardSeen: boolean
  shouldFinish: boolean
}

export function computeJoinCardScrollTop({
  rootScrollTop,
  rootTop,
  cardTop,
  visualViewportOffsetTop = 0,
  marginTop = 8,
  tolerance = 2,
}: JoinCardScrollParams): number | null {
  const visibleTop = Math.max(rootTop, visualViewportOffsetTop)
  const delta = cardTop - visibleTop - marginTop
  if (Math.abs(delta) <= tolerance) return null
  return Math.max(0, rootScrollTop + delta)
}

export function evaluateKeyboardViewport({
  baselineHeight,
  currentHeight,
  keyboardSeen,
  openDelta = 100,
  closeDelta = 45,
}: KeyboardViewportParams): KeyboardViewportResult {
  const diff = baselineHeight - currentHeight
  const nextSeen = keyboardSeen || diff > openDelta
  return {
    keyboardSeen: nextSeen,
    shouldFinish: nextSeen && diff < closeDelta,
  }
}
