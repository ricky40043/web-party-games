import type { ControllerConfig } from './types'

export const RHYTHM_CALIBRATION_MS = 10_000
export const RHYTHM_CALIBRATION_TAPS = 5
export const RHYTHM_OFFSET_STORAGE_KEY = 'party-rhythm-offset-ms'
export const RHYTHM_OFFSET_MIN_MS = -350
export const RHYTHM_OFFSET_MAX_MS = 350

export type CalibrationInputMode = 'tap' | 'swing' | 'thrust' | 'swipe' | 'action'

export interface RhythmCalibrationState {
  gameId?: string
  round: string
  originServerMs: number
  beatMs: number
  bpm: number
  endsServerMs: number
  mode?: CalibrationInputMode
  actionLabel?: string
}

export function resolveCalibrationMode(config?: ControllerConfig): { mode: CalibrationInputMode; actionLabel: string } {
  if (!config) return { mode: 'tap', actionLabel: '點擊對拍' }
  if (config.type === 'swing') {
    if (config.swingDirection === 'forward') return { mode: 'thrust', actionLabel: '把手機往前短推' }
    return { mode: 'swing', actionLabel: '揮動手機' }
  }
  if (config.swipeRepeatMs !== undefined) return { mode: 'swipe', actionLabel: '由上往下滑動' }
  if (config.type === 'joystick') {
    return { mode: 'action', actionLabel: `推對方向再按「${config.actionButton || '動作'}」鍵` }
  }
  return { mode: 'tap', actionLabel: '依提示按下節奏鍵' }
}

export function storageKeyForMode(mode: CalibrationInputMode = 'tap'): string {
  return mode === 'tap' ? RHYTHM_OFFSET_STORAGE_KEY : `${RHYTHM_OFFSET_STORAGE_KEY}:${mode}`
}

export function clampRhythmOffset(ms: number): number {
  if (!Number.isFinite(ms)) return 0
  return Math.max(RHYTHM_OFFSET_MIN_MS, Math.min(RHYTHM_OFFSET_MAX_MS, Math.round(ms / 5) * 5))
}

/**
 * 計算點擊時間與最近拍點的有號誤差（ms）：
 * 正數代表按得偏晚（聲音／畫面延遲），負數代表按得偏早。
 */
export function nearestBeatDeltaMs(tapServerMs: number, originServerMs: number, beatMs: number): number {
  if (!Number.isFinite(beatMs) || beatMs <= 0) return 0
  const elapsed = tapServerMs - originServerMs
  const nearestBeat = Math.max(1, Math.round(elapsed / beatMs))
  const targetMs = originServerMs + nearestBeat * beatMs
  return tapServerMs - targetMs
}

/**
 * 從 5 次點擊誤差計算穩健補償值（剔除極端離群值後取中位數並四捨五入至 5ms）。
 */
export function computeCalibrationOffset(deltas: readonly number[]): number {
  const valid = deltas.filter((d) => Number.isFinite(d) && Math.abs(d) <= 420).sort((a, b) => a - b)
  if (!valid.length) return 0
  const trimmed = valid.length >= 5 ? valid.slice(1, -1) : valid
  const mid = Math.floor(trimmed.length / 2)
  const median = trimmed.length % 2 === 1 ? trimmed[mid] : (trimmed[mid - 1] + trimmed[mid]) / 2
  return clampRhythmOffset(median)
}

export function loadSavedRhythmOffset(mode: CalibrationInputMode = 'tap'): number | null {
  try {
    const raw = window.localStorage.getItem(storageKeyForMode(mode))
    if (raw === null) return null
    const parsed = Number(raw)
    if (!Number.isFinite(parsed)) return null
    return clampRhythmOffset(parsed)
  } catch {
    return null
  }
}

export function saveRhythmOffset(offsetMs: number, mode: CalibrationInputMode = 'tap'): number {
  const clamped = clampRhythmOffset(offsetMs)
  try {
    window.localStorage.setItem(storageKeyForMode(mode), String(clamped))
  } catch {}
  return clamped
}

/** 校正卡暱稱自動縮字與安全截斷，確保長名字左右留白不貼邊破框 */
export function fitCalibrationCardName(
  text: string,
  maxWidth: number,
  measureWidth: (s: string, size: number) => number,
): { text: string; size: number } {
  if (maxWidth <= 0) return { text, size: 18 }
  for (const size of [22, 18] as const) {
    if (measureWidth(text, size) <= maxWidth) return { text, size }
  }
  const chars = [...text]
  while (chars.length > 1) {
    chars.pop()
    const candidate = `${chars.join('')}…`
    if (measureWidth(candidate, 18) <= maxWidth) return { text: candidate, size: 18 }
  }
  return { text: '…', size: 18 }
}
