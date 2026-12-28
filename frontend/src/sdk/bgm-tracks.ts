/**
 * 一般遊戲的背景音樂：站上 30 首真實 MP3（media/music，節奏遊戲同一批曲目），每局隨機一首循環播放。
 * bpm／offset 來自 catalog.json 與 custom-tracks.ts 的實測值；major＝關係大調主音（0＝C），
 * keyConfidence 是 Krumhansl 調性分析的相關係數（2026-12-19 離線分析），低於 0.7 的不拿來配唱歌。
 * mood 為實聽後的情緒分池；gain 為 EBU R128 響度對齊至 -13.5 LUFS 的補償係數；bright 標記高頻最明亮之曲目。
 */
export type BgmMood = 'chill' | 'party' | 'groove' | 'intense'

export interface BgmTrack {
  id: string
  file: string
  bpm: number
  offset: number
  duration: number
  major: number
  keyConfidence: number
  mood: BgmMood
  gain: number
  bright?: boolean
}

export const BGM_TRACKS: readonly BgmTrack[] = [
  { id: 'A01', file: 'A01.mp3', bpm: 120.028, offset: 0.1197, duration: 40.0, major: 0, keyConfidence: 0.818, mood: 'party', gain: 0.93 },
  { id: 'A02', file: 'A02.mp3', bpm: 119.985, offset: 0.064, duration: 40.0, major: 9, keyConfidence: 0.892, mood: 'party', gain: 0.89 },
  { id: 'A03', file: 'A03.mp3', bpm: 125.023, offset: 0.0561, duration: 40.0, major: 10, keyConfidence: 0.742, mood: 'groove', gain: 0.88 },
  { id: 'A04', file: 'A04.mp3', bpm: 119.979, offset: 0.0798, duration: 40.0, major: 0, keyConfidence: 0.839, mood: 'party', gain: 0.86 },
  { id: 'A05', file: 'A05.mp3', bpm: 119.997, offset: 0.0324, duration: 40.0, major: 9, keyConfidence: 0.673, mood: 'party', gain: 0.94 },
  { id: 'B01', file: 'B01.mp3', bpm: 127.836, offset: 0.0561, duration: 40.0, major: 9, keyConfidence: 0.81, mood: 'intense', gain: 0.93, bright: true },
  { id: 'B02', file: 'B02.mp3', bpm: 133.901, offset: 0.0549, duration: 40.0, major: 5, keyConfidence: 0.785, mood: 'intense', gain: 0.98, bright: true },
  { id: 'B03', file: 'B03.mp3', bpm: 120.013, offset: 0.0624, duration: 40.0, major: 1, keyConfidence: 0.694, mood: 'groove', gain: 0.81, bright: true },
  { id: 'B04', file: 'B04.mp3', bpm: 127.698, offset: 0.1627, duration: 40.0, major: 1, keyConfidence: 0.752, mood: 'intense', gain: 0.86 },
  { id: 'B05', file: 'B05.mp3', bpm: 119.945, offset: 0.1546, duration: 40.0, major: 2, keyConfidence: 0.852, mood: 'groove', gain: 0.93, bright: true },
  { id: 'C01', file: 'C01.mp3', bpm: 109.994, offset: 0.0698, duration: 40.0, major: 2, keyConfidence: 0.717, mood: 'party', gain: 0.77 },
  { id: 'C02', file: 'C02.mp3', bpm: 109.983, offset: 0.3143, duration: 40.0, major: 10, keyConfidence: 0.746, mood: 'party', gain: 0.94 },
  { id: 'C03', file: 'C03.mp3', bpm: 111.057, offset: 0.0661, duration: 40.0, major: 10, keyConfidence: 0.718, mood: 'party', gain: 0.91 },
  { id: 'C04', file: 'C04.mp3', bpm: 109.981, offset: 0.1497, duration: 40.0, major: 5, keyConfidence: 0.827, mood: 'party', gain: 0.81 },
  { id: 'C05', file: 'C05.mp3', bpm: 112.155, offset: 0.126, duration: 40.0, major: 5, keyConfidence: 0.795, mood: 'party', gain: 0.82 },
  { id: 'D01', file: 'D01.mp3', bpm: 103.949, offset: 0.0449, duration: 40.0, major: 0, keyConfidence: 0.899, mood: 'chill', gain: 1.01 },
  { id: 'D02', file: 'D02.mp3', bpm: 104.996, offset: 0.0985, duration: 40.0, major: 9, keyConfidence: 0.783, mood: 'chill', gain: 0.89 },
  { id: 'D03', file: 'D03.mp3', bpm: 104.987, offset: 0.5039, duration: 40.0, major: 0, keyConfidence: 0.619, mood: 'chill', gain: 0.94 },
  { id: 'D04', file: 'D04.mp3', bpm: 105.008, offset: 0.1546, duration: 40.0, major: 5, keyConfidence: 0.774, mood: 'chill', gain: 0.95 },
  { id: 'D05', file: 'D05.mp3', bpm: 105.019, offset: 0.4141, duration: 40.0, major: 0, keyConfidence: 0.62, mood: 'chill', gain: 0.93 },
  { id: 'N01', file: 'custom/01-neon-party.mp3', bpm: 124.0, offset: 0.067, duration: 40.0, major: 9, keyConfidence: 0.392, mood: 'intense', gain: 0.98 },
  { id: 'N02', file: 'custom/02-city-drift.mp3', bpm: 130.0, offset: 0.06, duration: 40.0, major: 1, keyConfidence: 0.46, mood: 'intense', gain: 0.97, bright: true },
  { id: 'N03', file: 'custom/03-bubble-rush.mp3', bpm: 123.0, offset: 0.073, duration: 40.0, major: 5, keyConfidence: 0.528, mood: 'groove', gain: 1.04 },
  { id: 'N04', file: 'custom/04-turbo-sparks.mp3', bpm: 150.0, offset: 0.077, duration: 40.0, major: 5, keyConfidence: 0.395, mood: 'intense', gain: 1.05, bright: true },
  { id: 'N05', file: 'custom/05-afterglow-circuit.mp3', bpm: 112.0, offset: 0.359, duration: 40.0, major: 11, keyConfidence: 0.65, mood: 'groove', gain: 1.06 },
  { id: 'N06', file: 'custom/06-sunset-arcade.mp3', bpm: 100.0, offset: 0.097, duration: 40.0, major: 2, keyConfidence: 0.836, mood: 'chill', gain: 1.19 },
  { id: 'N07', file: 'custom/07-peach-soda.mp3', bpm: 93.0, offset: 0.118, duration: 40.0, major: 6, keyConfidence: 0.806, mood: 'chill', gain: 0.91 },
  { id: 'N08', file: 'custom/08-city-lights.mp3', bpm: 100.0, offset: 0.109, duration: 40.0, major: 11, keyConfidence: 0.843, mood: 'party', gain: 0.83 },
  { id: 'N09', file: 'custom/09-moonlit-steps.mp3', bpm: 88.0, offset: 0.052, duration: 40.0, major: 10, keyConfidence: 0.943, mood: 'chill', gain: 0.9 },
  { id: 'N10', file: 'custom/10-golden-hour.mp3', bpm: 103.0, offset: 0.118, duration: 40.0, major: 5, keyConfidence: 0.941, mood: 'chill', gain: 1.16 },
]

/** 每小節 4 拍：循環點對齊整小節，接回開頭不會掉拍 */
export function bgmLoop(t: BgmTrack) {
  const bar = (60 / t.bpm) * 4
  const bars = Math.max(1, Math.floor((t.duration - t.offset - 0.05) / bar))
  return { start: t.offset, end: t.offset + bars * bar }
}

/** 依遊戲請求的 BPM 映射對應情緒池 */
export function moodForBpm(bpm: number): BgmMood {
  if (bpm <= 122) return 'chill'
  if (bpm <= 134) return 'party'
  if (bpm <= 141) return 'groove'
  return 'intense'
}

const MOOD_FALLBACKS: Record<BgmMood, readonly BgmMood[]> = {
  chill: ['chill'],
  party: ['party', 'chill'],
  groove: ['groove', 'intense'],
  intense: ['intense', 'groove'],
}

/** 隨機挑一首；needKey 時只挑調性清楚的歌；提供 mood/bpm 時優先依情緒與防連播歷史選曲 */
export function pickBgmTrack(
  random: () => number,
  needKey = false,
  opts?: { bpm?: number; mood?: BgmMood; recentIds?: readonly string[] },
): BgmTrack {
  const basePool = needKey ? BGM_TRACKS.filter((t) => t.keyConfidence >= 0.7) : BGM_TRACKS
  const recent = opts?.recentIds?.length ? new Set(opts.recentIds) : null
  const pickFrom = (pool: readonly BgmTrack[]) => pool[Math.floor(random() * pool.length) % pool.length]

  if (!opts || (opts.mood === undefined && opts.bpm === undefined)) {
    if (recent) {
      const fresh = basePool.filter((t) => !recent.has(t.id))
      if (fresh.length) return pickFrom(fresh)
    }
    return pickFrom(basePool)
  }

  const mood = opts.mood ?? moodForBpm(opts.bpm!)
  const moodOrder = MOOD_FALLBACKS[mood]

  for (const m of moodOrder) {
    const byMood = basePool.filter((t) => t.mood === m)
    const fresh = recent ? byMood.filter((t) => !recent.has(t.id)) : byMood
    if (fresh.length) return pickFrom(fresh)
  }

  for (const m of moodOrder) {
    const byMood = basePool.filter((t) => t.mood === m)
    if (byMood.length) return pickFrom(byMood)
  }

  if (recent) {
    const freshAll = basePool.filter((t) => !recent.has(t.id))
    if (freshAll.length) return pickFrom(freshAll)
  }
  return pickFrom(basePool)
}
