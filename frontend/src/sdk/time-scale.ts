/** Duration multiplier: 2 means twice as many real seconds for the same logical interval. */
export const MIN_TIME_SCALE = .5
export const MAX_TIME_SCALE = 2
export const DEFAULT_TIME_SCALE = 1

export function normalizeTimeScale(value?: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= MIN_TIME_SCALE && value <= MAX_TIME_SCALE ? value : DEFAULT_TIME_SCALE
}

export function realSeconds(seconds: number, scale?: number): number {
  return seconds * normalizeTimeScale(scale)
}

export function logicalSeconds(seconds: number, scale?: number): number {
  return seconds / normalizeTimeScale(scale)
}

/** Affine mapping preserves ordering and real latency validation before conversion. */
export function scaleTimestamp(ms: number, origin: number, scale?: number): number {
  return origin + logicalSeconds(ms - origin, scale)
}

export function formatSeconds(seconds: number): string {
  return String(Math.round(seconds * 100) / 100)
}
