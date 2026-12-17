import { catchDistance } from './logic'

export const VOYAGE_CALIBRATION_MS = 10_000
export const CALIBRATION_TAPS = 5
export const TURN_TARGETS = [-20, 20, 0] as const

export function calibrationSchedule(now: number, bpm: number) {
  const endsServerMs = now + VOYAGE_CALIBRATION_MS
  const startServerMs = now + 900
  const intervalMs = Math.round(60_000 / (bpm || 120))
  const count = Math.floor((endsServerMs - startServerMs - 100) / intervalMs) + 1
  return { startServerMs, endsServerMs, intervalMs, count }
}

export type Metronome = ReturnType<typeof calibrationSchedule> & { audible: boolean }

export function calibrationPulse(m: ReturnType<typeof calibrationSchedule>, tap: number, previous: number) {
  const index = Math.round((tap - m.startServerMs) / m.intervalMs)
  const delta = Math.round(tap - (m.startServerMs + index * m.intervalMs))
  if (index <= previous || index < 0 || index >= m.count || tap >= m.endsServerMs || Math.abs(delta) > 250) return null
  return { index, delta }
}

export function nextTurn(step: number, roll: number) {
  if (step >= TURN_TARGETS.length) return step
  return catchDistance(TURN_TARGETS[step], roll) <= 8 ? step + 1 : step
}

export function rehearsalNotes(m: ReturnType<typeof calibrationSchedule>) {
  return Array.from({ length: m.count }, (_, id) => ({
    id, kind: 'tap' as const, t: id * m.intervalMs, angle: [0,180,10,170][id%4],
  }))
}
