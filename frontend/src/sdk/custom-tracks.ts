import { measuredBeats } from './beat-evidence'
import type { MusicTrack } from './rhythm-timeline'

export interface CustomMp3Spec {
  id: string
  title: string
  file: string
  bpm: number
  offset: number
  duration: number
}

/** 預設隨機輪播 10 首新歌 MP3 */
export const CUSTOM_TRACK_RANDOM = -1
/** 切回遊戲原本預設舊合成曲 */
export const LEGACY_TRACK_DEFAULT = -2
/** 全站統一的新歌 MP3 起始選項編號（20..29 對應以下 10 首新歌，完全保留舊歌不刪） */
export const CUSTOM_TRACK_OFFSET = 20

/** 10 首新匯入的 40 秒真實 MP3 節奏曲目（精準實測 BPM 與第一拍相位） */
export const CUSTOM_MP3_TRACKS: readonly CustomMp3Spec[] = [
  { id: 'N01', title: '01 Neon Party', file: 'custom/01-neon-party.mp3', bpm: 124, offset: 0.067, duration: 40 },
  { id: 'N02', title: '02 City Drift', file: 'custom/02-city-drift.mp3', bpm: 130, offset: 0.06, duration: 40 },
  { id: 'N03', title: '03 Bubble Rush', file: 'custom/03-bubble-rush.mp3', bpm: 123, offset: 0.073, duration: 40 },
  { id: 'N04', title: '04 Turbo Sparks', file: 'custom/04-turbo-sparks.mp3', bpm: 150, offset: 0.077, duration: 40 },
  { id: 'N05', title: '05 Afterglow Circuit', file: 'custom/05-afterglow-circuit.mp3', bpm: 112, offset: 0.359, duration: 40 },
  { id: 'N06', title: '06 Sunset Arcade', file: 'custom/06-sunset-arcade.mp3', bpm: 100, offset: 0.097, duration: 40 },
  { id: 'N07', title: '07 Peach Soda', file: 'custom/07-peach-soda.mp3', bpm: 93, offset: 0.118, duration: 40 },
  { id: 'N08', title: '08 City Lights', file: 'custom/08-city-lights.mp3', bpm: 100, offset: 0.109, duration: 40 },
  { id: 'N09', title: '09 Moonlit Steps', file: 'custom/09-moonlit-steps.mp3', bpm: 88, offset: 0.052, duration: 40 },
  { id: 'N10', title: '10 Golden Hour', file: 'custom/10-golden-hour.mp3', bpm: 103, offset: 0.118, duration: 40 },
]

const CONDUCTOR_CLASSIC_NAMES = [
  '貝多芬《歡樂頌》',
  '史特勞斯《藍色多瑙河》',
  '莫札特《土耳其進行曲》',
  '奧芬巴赫《康康舞曲》',
  '葛利格《山魔王的大廳》',
]

const HOTDOG_ORIGINAL_NAMES = [
  '陽光美式野餐',
  '墨西哥辣醬森巴',
  '復古迪斯可餐車',
  '夜市快炒爵士',
  '極速熱狗大胃王',
]

/** 依 roundId 雜湊從 10 首新歌 MP3 中穩定隨機挑出一首（同回合所有玩家與主機一致） */
export function pickCustomTrackIndex(roundId: string): number {
  let hash = 2166136261
  for (const ch of roundId || 'default') hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619)
  return (hash >>> 0) % CUSTOM_MP3_TRACKS.length
}

/** 下拉選單顯示順序：先顯示隨機新歌、再顯示 10 首新歌 MP3，最後列出舊歌 */
export function sortMusicTrackValues(values: readonly number[]): number[] {
  const rank = (v: number): number => {
    if (v === CUSTOM_TRACK_RANDOM) return 0
    if (v >= CUSTOM_TRACK_OFFSET && v < CUSTOM_TRACK_OFFSET + CUSTOM_MP3_TRACKS.length) return 1 + (v - CUSTOM_TRACK_OFFSET)
    return 100 + v
  }
  return [...values].sort((a, b) => rank(a) - rank(b))
}

/** 將 musicTrack 數值轉成好讀的中文／英文歌名顯示於房間設定與單人試玩下拉選單 */
export function musicTrackLabel(gameId: string, value: number): string {
  if (value === CUSTOM_TRACK_RANDOM) return '🎲 隨機新歌（10 首 MP3 輪播）'
  if (value === LEGACY_TRACK_DEFAULT) return '🎹 舊版預設合成曲'
  if (value >= CUSTOM_TRACK_OFFSET && value < CUSTOM_TRACK_OFFSET + CUSTOM_MP3_TRACKS.length) {
    const t = CUSTOM_MP3_TRACKS[value - CUSTOM_TRACK_OFFSET]
    return `🎵 ${t.title} (${t.bpm} BPM)`
  }
  const prefix = gameId.slice(0, 3)
  if (prefix === '034') {
    if (value === 0) return '🎼 隨機古典交響（5 首）'
    if (value >= 1 && value <= CONDUCTOR_CLASSIC_NAMES.length) return `🎼 ${CONDUCTOR_CLASSIC_NAMES[value - 1]}`
  }
  if (prefix === '035') {
    if (value === 0) return '🌭 隨機熱狗原創（5 首）'
    if (value >= 1 && value <= HOTDOG_ORIGINAL_NAMES.length) return `🌭 ${HOTDOG_ORIGINAL_NAMES[value - 1]}`
  }
  if (value >= 0 && value < 20) {
    const family = String.fromCharCode(65 + Math.floor(value / 5))
    const num = String((value % 5) + 1).padStart(2, '0')
    return `🎹 舊曲 ${family}${num}`
  }
  return String(value)
}

export function buildCustomTrackBeats(spec: CustomMp3Spec, duration: number): number[] {
  const measured = measuredBeats(spec.file, duration)
  if (measured) return measured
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
    const beats = buildCustomTrackBeats(spec, Math.min(duration, decoded.duration))
    const track: MusicTrack = {
      id: spec.title,
      file: spec.file,
      bpm: spec.bpm,
      offset: beats[0] ?? spec.offset,
      duration: decoded.duration,
      beats,
    }
    return { track, buffer: decoded }
  } catch {
    return null
  }
}

// Only the host loads the song. Persist the draw across reloads in this tab.
type Rotation = { round: string; index: number; remaining: number[] }
let lastDraw: Rotation | undefined
export function drawVoyageTrack(round: string) {
  const key = 'wpg.297.shuffle.v1'
  const valid = (n: number) => Number.isInteger(n) && n >= 0 && n < CUSTOM_MP3_TRACKS.length
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (valid(saved?.index) && Array.isArray(saved.remaining) && saved.remaining.every(valid)) lastDraw = saved
  } catch { /* memory fallback */ }
  if (lastDraw?.round === round) return lastDraw.index
  const remaining = lastDraw?.remaining.length ? lastDraw.remaining : CUSTOM_MP3_TRACKS.map((_,i) => i)
  const candidates = remaining.filter(i => i !== lastDraw?.index)
  const index = candidates[Math.floor(Math.random() * candidates.length)]
  lastDraw = {round, index, remaining: remaining.filter(i => i !== index)}
  try { sessionStorage.setItem(key, JSON.stringify(lastDraw)) } catch { /* memory fallback */ }
  return index
}
