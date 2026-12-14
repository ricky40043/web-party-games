export const RHYTHM_GAMES = new Set(['018', '019', '020', '033', '034', '035', '036', '250', '251', '265', '296', '297'])

export function isRhythmGame(gameId: string) {
  return RHYTHM_GAMES.has(gameId.slice(0, 3))
}

export interface RhythmClockSample {
  serverMs: number
  songMs: number
  timeScale: number
  paused: boolean
  /** 該玩家在主機端實際套用的拍點補償（ms），確保手機視覺軌道與主機判定 100% 鎖相 */
  offsetMs?: number
}

/** The phone projects the host's transport from its server timestamp, not packet arrival. */
export function rhythmPosition(sample: RhythmClockSample, serverMs: number) {
  return Math.max(0, sample.songMs + (sample.paused ? 0 : (serverMs - sample.serverMs) / sample.timeScale))
}

export interface RhythmFeedback {
  text: string
  color: string
  sub?: string
  kind?: 'perfect' | 'great' | 'good' | 'partial' | 'miss' | 'input'
  lane?: number
  seq: number
}

export interface RhythmTone {
  t: number
  freq: number
  dur: number
  type: OscillatorType
  vol: number
}

/** Mark playable subdivisions and quiet beats inside optional MP3 charts. */
export function rhythmGuide(notes: readonly { t: number; lane: number }[]): RhythmTone[] {
  const cues = new Map<number, RhythmTone>()
  for (const note of notes) {
    if (!cues.has(note.t)) cues.set(note.t, {
      t: note.t, freq: [660, 880, 784, 990][note.lane % 4], dur: .071, type: 'triangle', vol: .11,
    })
  }
  return [...cues.values()]
}

/** Modern pointer events carry a performance-clock timestamp from before dispatch. */
export function rhythmEventServerTime(serverNow: number, eventTime?: number) {
  if (eventTime === undefined) return serverNow
  const age = performance.now() - eventTime
  return age >= 0 && age <= 1000 ? serverNow - age : serverNow
}
