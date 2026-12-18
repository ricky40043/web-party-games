/**
 * 一般遊戲的背景音樂：站上 30 首真實 MP3（media/music，節奏遊戲同一批曲目），每局隨機一首循環播放。
 * bpm／offset 來自 catalog.json 與 custom-tracks.ts 的實測值；major＝關係大調主音（0＝C），
 * keyConfidence 是 Krumhansl 調性分析的相關係數（2026-12-19 離線分析），低於 0.7 的不拿來配唱歌。
 */
export interface BgmTrack {
  id: string
  file: string
  bpm: number
  offset: number
  duration: number
  major: number
  keyConfidence: number
}

export const BGM_TRACKS: readonly BgmTrack[] = [
  { id: 'A01', file: 'A01.mp3', bpm: 120.028, offset: 0.1197, duration: 40.0, major: 0, keyConfidence: 0.818 },
  { id: 'A02', file: 'A02.mp3', bpm: 119.985, offset: 0.0748, duration: 40.0, major: 9, keyConfidence: 0.892 },
  { id: 'A03', file: 'A03.mp3', bpm: 125.023, offset: 0.0561, duration: 40.0, major: 10, keyConfidence: 0.742 },
  { id: 'A04', file: 'A04.mp3', bpm: 119.979, offset: 0.0798, duration: 40.0, major: 0, keyConfidence: 0.839 },
  { id: 'A05', file: 'A05.mp3', bpm: 119.997, offset: 0.0324, duration: 40.0, major: 9, keyConfidence: 0.673 },
  { id: 'B01', file: 'B01.mp3', bpm: 127.836, offset: 0.0561, duration: 40.0, major: 9, keyConfidence: 0.81 },
  { id: 'B02', file: 'B02.mp3', bpm: 133.901, offset: 0.0549, duration: 40.0, major: 5, keyConfidence: 0.785 },
  { id: 'B03', file: 'B03.mp3', bpm: 120.013, offset: 0.0624, duration: 40.0, major: 1, keyConfidence: 0.694 },
  { id: 'B04', file: 'B04.mp3', bpm: 127.698, offset: 0.1995, duration: 40.0, major: 1, keyConfidence: 0.752 },
  { id: 'B05', file: 'B05.mp3', bpm: 119.945, offset: 0.1546, duration: 40.0, major: 2, keyConfidence: 0.852 },
  { id: 'C01', file: 'C01.mp3', bpm: 109.994, offset: 0.0698, duration: 40.0, major: 2, keyConfidence: 0.717 },
  { id: 'C02', file: 'C02.mp3', bpm: 109.983, offset: 0.3143, duration: 40.0, major: 10, keyConfidence: 0.746 },
  { id: 'C03', file: 'C03.mp3', bpm: 111.057, offset: 0.0661, duration: 40.0, major: 10, keyConfidence: 0.718 },
  { id: 'C04', file: 'C04.mp3', bpm: 109.981, offset: 0.1497, duration: 40.0, major: 5, keyConfidence: 0.827 },
  { id: 'C05', file: 'C05.mp3', bpm: 112.155, offset: 0.126, duration: 40.0, major: 5, keyConfidence: 0.795 },
  { id: 'D01', file: 'D01.mp3', bpm: 103.949, offset: 0.0449, duration: 40.0, major: 0, keyConfidence: 0.899 },
  { id: 'D02', file: 'D02.mp3', bpm: 104.996, offset: 0.0985, duration: 40.0, major: 9, keyConfidence: 0.783 },
  { id: 'D03', file: 'D03.mp3', bpm: 104.987, offset: 0.5039, duration: 40.0, major: 0, keyConfidence: 0.619 },
  { id: 'D04', file: 'D04.mp3', bpm: 105.008, offset: 0.1546, duration: 40.0, major: 5, keyConfidence: 0.774 },
  { id: 'D05', file: 'D05.mp3', bpm: 105.019, offset: 0.4141, duration: 40.0, major: 0, keyConfidence: 0.62 },
  { id: 'N01', file: 'custom/01-neon-party.mp3', bpm: 124.0, offset: 0.083, duration: 40.0, major: 9, keyConfidence: 0.392 },
  { id: 'N02', file: 'custom/02-city-drift.mp3', bpm: 130.0, offset: 0.058, duration: 40.0, major: 1, keyConfidence: 0.46 },
  { id: 'N03', file: 'custom/03-bubble-rush.mp3', bpm: 123.0, offset: 0.085, duration: 40.0, major: 5, keyConfidence: 0.528 },
  { id: 'N04', file: 'custom/04-turbo-sparks.mp3', bpm: 150.0, offset: 0.09, duration: 40.0, major: 5, keyConfidence: 0.395 },
  { id: 'N05', file: 'custom/05-afterglow-circuit.mp3', bpm: 112.0, offset: 0.365, duration: 40.0, major: 11, keyConfidence: 0.65 },
  { id: 'N06', file: 'custom/06-sunset-arcade.mp3', bpm: 100.0, offset: 0.105, duration: 40.0, major: 2, keyConfidence: 0.836 },
  { id: 'N07', file: 'custom/07-peach-soda.mp3', bpm: 93.0, offset: 0.125, duration: 40.0, major: 6, keyConfidence: 0.806 },
  { id: 'N08', file: 'custom/08-city-lights.mp3', bpm: 100.0, offset: 0.12, duration: 40.0, major: 11, keyConfidence: 0.843 },
  { id: 'N09', file: 'custom/09-moonlit-steps.mp3', bpm: 88.0, offset: 0.061, duration: 40.0, major: 10, keyConfidence: 0.943 },
  { id: 'N10', file: 'custom/10-golden-hour.mp3', bpm: 103.0, offset: 0.112, duration: 40.0, major: 5, keyConfidence: 0.941 },
]

/** 每小節 4 拍：循環點對齊整小節，接回開頭不會掉拍 */
export function bgmLoop(t: BgmTrack) {
  const bar = (60 / t.bpm) * 4
  const bars = Math.max(1, Math.floor((t.duration - t.offset - 0.05) / bar))
  return { start: t.offset, end: t.offset + bars * bar }
}

/** 隨機挑一首；needKey 時只挑調性清楚的歌（要跟著唱的遊戲用） */
export function pickBgmTrack(random: () => number, needKey = false): BgmTrack {
  const pool = needKey ? BGM_TRACKS.filter((t) => t.keyConfidence >= 0.7) : BGM_TRACKS
  return pool[Math.floor(random() * pool.length) % pool.length]
}
