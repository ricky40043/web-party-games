import type { MusicTrack } from './rhythm-timeline'

export interface CustomMp3Spec {
  id: string
  title: string
  file: string
  bpm: number
  offset: number
  duration: number
}

/** 全站統一的新歌 MP3 起始選項編號（20..29 對應以下 10 首新歌，完全保留舊歌不刪） */
export const CUSTOM_TRACK_OFFSET = 20

/** 10 首新匯入的 40 秒真實 MP3 節奏曲目（精準實測 BPM 與第一拍相位） */
export const CUSTOM_MP3_TRACKS: readonly CustomMp3Spec[] = [
  { id: 'N01', title: '01 Neon Party', file: 'custom/01-neon-party.mp3', bpm: 124, offset: 0.073, duration: 40 },
  { id: 'N02', title: '02 City Drift', file: 'custom/02-city-drift.mp3', bpm: 130, offset: 0.058, duration: 40 },
  { id: 'N03', title: '03 Bubble Rush', file: 'custom/03-bubble-rush.mp3', bpm: 123, offset: 0.085, duration: 40 },
  { id: 'N04', title: '04 Turbo Sparks', file: 'custom/04-turbo-sparks.mp3', bpm: 150, offset: 0.08, duration: 40 },
  { id: 'N05', title: '05 Afterglow Circuit', file: 'custom/05-afterglow-circuit.mp3', bpm: 112, offset: 0.362, duration: 40 },
  { id: 'N06', title: '06 Sunset Arcade', file: 'custom/06-sunset-arcade.mp3', bpm: 100, offset: 0.105, duration: 40 },
  { id: 'N07', title: '07 Peach Soda', file: 'custom/07-peach-soda.mp3', bpm: 93, offset: 0.129, duration: 40 },
  { id: 'N08', title: '08 City Lights', file: 'custom/08-city-lights.mp3', bpm: 100, offset: 0.12, duration: 40 },
  { id: 'N09', title: '09 Moonlit Steps', file: 'custom/09-moonlit-steps.mp3', bpm: 88, offset: 0.051, duration: 40 },
  { id: 'N10', title: '10 Golden Hour', file: 'custom/10-golden-hour.mp3', bpm: 103, offset: 0.102, duration: 40 },
]

export function buildCustomTrackBeats(spec: CustomMp3Spec, duration: number): number[] {
  const period = 60 / spec.bpm
  const beats: number[] = []
  for (let i = 0; ; i++) {
    const t = Math.round((spec.offset + i * period) * 1000) / 1000
    if (t >= duration) break
    beats.push(t)
  }
  return beats
}

export async function loadCustomMp3Track(
  ac: AudioContext,
  index: number,
  duration: number,
): Promise<{ track: MusicTrack; buffer: AudioBuffer } | null> {
  const spec = CUSTOM_MP3_TRACKS[index]
  if (!spec) return null
  try {
    const url = `${import.meta.env.BASE_URL}media/music/${spec.file}`
    const res = await fetch(url)
    if (!res.ok) return null
    const decoded = await ac.decodeAudioData(await res.arrayBuffer())
    const beats = buildCustomTrackBeats(spec, Math.max(duration, decoded.duration))
    const track: MusicTrack = {
      id: spec.title,
      file: spec.file,
      bpm: spec.bpm,
      offset: spec.offset,
      duration: decoded.duration,
      beats,
    }
    return { track, buffer: decoded }
  } catch {
    return null
  }
}
