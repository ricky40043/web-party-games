/**
 * 298 舞台搶鏡王：資料檔驅動的真人歌聲目錄。
 * - 換歌或擴充曲目只需編輯此清單，無需修改播放或分派邏輯。
 * - 本清單僅收錄 CC0-1.0 與 CC-BY-4.0（不含 NC／ND，且在 Ricky 明確同意前不納入 CC BY-SA）。
 */
export type VocalCategory =
  | 'soprano'
  | 'opera_baritone'
  | 'tenor_pop'
  | 'stage_jazz'
  | 'rock'
  | 'soul_rock'
  | 'hiphop_street'
  | 'idol_pop'
  | 'bass_boss'
  | 'cute_quirky'
  | 'jpop'

export type VocalMood = 'opera' | 'jazz' | 'rock' | 'soul' | 'hiphop' | 'pop' | 'cute'
export type VocalGesture = 'conduct' | 'dance' | 'cheer' | 'clap'

export interface VocalTrack {
  id: string
  category: VocalCategory
  mood: VocalMood
  /** HUD 顯示的短曲風標籤 */
  label: string
  title: string
  performer: string
  /** 相對於 BASE_URL 的音檔路徑 */
  file: string
  /** 近似節拍（用於飄音符與舞台律動同步） */
  bpm: number
  /** 聚光燈與波形主題色 */
  spotColor: string
  noteColors: readonly [string, string, string]
  /** 站立持燈唱歌時搭配的 3D 手勢 */
  gesture: VocalGesture
  license: 'CC0-1.0' | 'CC-BY-4.0' | 'CC-BY-3.0'
}

export const VOCAL_CATEGORY_LABELS: Readonly<Record<VocalCategory, string>> = {
  soprano: '歌劇女高音',
  opera_baritone: '歌劇男中音',
  tenor_pop: '抒情流行男聲',
  stage_jazz: '百老匯爵士',
  rock: '熱血搖滾',
  soul_rock: '靈魂酷帥女聲',
  hiphop_street: '嘻哈電音',
  idol_pop: '偶像流行女聲',
  bass_boss: '男低音魔王',
  cute_quirky: '可愛搞怪',
  jpop: '日系流行',
}

/**
 * 第一批已核准接入之純 CC0／CC-BY 真人歌聲（#05–#11）。
 * CC BY-SA 候選（#01–#04 歌劇與 #12 偶像電音）待 Ricky 同意後再補入。
 */
export const VOCAL_TRACKS: readonly VocalTrack[] = [
  {
    id: 'pop-follow-the-road',
    category: 'tenor_pop',
    mood: 'pop',
    label: '抒情流行',
    title: 'Follow the Road',
    performer: 'Josh Woodward',
    file: 'game-assets/stage-star-298/vocals/pop-follow-the-road.mp3',
    bpm: 106,
    spotColor: '#38bdf8',
    noteColors: ['#7dd3fc', '#bae6fd', '#6ee7b7'],
    gesture: 'cheer',
    license: 'CC-BY-4.0',
  },
  {
    id: 'pop-chemicals',
    category: 'tenor_pop',
    mood: 'pop',
    label: '清新民謠',
    title: 'Chemicals',
    performer: 'Anthem of Rain',
    file: 'game-assets/stage-star-298/vocals/pop-chemicals.mp3',
    bpm: 112,
    spotColor: '#2dd4bf',
    noteColors: ['#5eead4', '#93c5fd', '#fef08a'],
    gesture: 'conduct',
    license: 'CC-BY-4.0',
  },
  {
    id: 'jazz-in-the-gods',
    category: 'stage_jazz',
    mood: 'jazz',
    label: '百老匯爵士',
    title: 'In The Gods',
    performer: 'Finn Anderson',
    file: 'game-assets/stage-star-298/vocals/jazz-in-the-gods.mp3',
    bpm: 124,
    spotColor: '#facc15',
    noteColors: ['#fde047', '#fda4af', '#fef3c7'],
    gesture: 'conduct',
    license: 'CC-BY-4.0',
  },
  {
    id: 'rock-the-road',
    category: 'rock',
    mood: 'rock',
    label: '熱血搖滾',
    title: 'The Road',
    performer: 'Punk Rock Opera',
    file: 'game-assets/stage-star-298/vocals/rock-the-road.mp3',
    bpm: 136,
    spotColor: '#f87171',
    noteColors: ['#fca5a5', '#fdba74', '#fef08a'],
    gesture: 'cheer',
    license: 'CC-BY-4.0',
  },
  {
    id: 'rock-pretty-little-lies',
    category: 'rock',
    mood: 'rock',
    label: '獨立搖滾',
    title: 'Pretty Little Lies',
    performer: 'HoliznaCC0',
    file: 'game-assets/stage-star-298/vocals/rock-pretty-little-lies.mp3',
    bpm: 128,
    spotColor: '#34d399',
    noteColors: ['#6ee7b7', '#fde047', '#a7f3d0'],
    gesture: 'dance',
    license: 'CC0-1.0',
  },
  {
    id: 'soul-machine',
    category: 'soul_rock',
    mood: 'soul',
    label: '靈魂酷女聲',
    title: 'I Wanna be a Machine',
    performer: 'Punk Rock Opera',
    file: 'game-assets/stage-star-298/vocals/soul-machine.mp3',
    bpm: 108,
    spotColor: '#fb7185',
    noteColors: ['#fda4af', '#c4b5fd', '#fde68a'],
    gesture: 'conduct',
    license: 'CC-BY-4.0',
  },
  {
    id: 'hiphop-lightning',
    category: 'hiphop_street',
    mood: 'hiphop',
    label: '嘻哈電音',
    title: 'Dancing With Lightning',
    performer: 'Kellee Maize',
    file: 'game-assets/stage-star-298/vocals/hiphop-lightning.mp3',
    bpm: 120,
    spotColor: '#22d3ee',
    noteColors: ['#67e8f9', '#f0abfc', '#fef08a'],
    gesture: 'dance',
    license: 'CC-BY-4.0',
  },
]

/** 尚未填入專屬曲目的類別，依氣質相近順序自動轉接到可用類別；未來補歌即自動接管。 */
export const CATEGORY_FALLBACKS: Readonly<Record<VocalCategory, readonly VocalCategory[]>> = {
  soprano: ['soul_rock', 'tenor_pop', 'stage_jazz', 'idol_pop', 'hiphop_street', 'rock'],
  opera_baritone: ['stage_jazz', 'tenor_pop', 'rock', 'soul_rock', 'hiphop_street'],
  tenor_pop: ['stage_jazz', 'rock', 'soul_rock', 'hiphop_street'],
  stage_jazz: ['tenor_pop', 'soul_rock', 'rock', 'hiphop_street'],
  rock: ['stage_jazz', 'soul_rock', 'hiphop_street', 'tenor_pop'],
  soul_rock: ['hiphop_street', 'stage_jazz', 'tenor_pop', 'rock'],
  hiphop_street: ['soul_rock', 'rock', 'stage_jazz', 'tenor_pop'],
  idol_pop: ['hiphop_street', 'soul_rock', 'tenor_pop', 'stage_jazz', 'rock'],
  bass_boss: ['rock', 'stage_jazz', 'soul_rock', 'hiphop_street', 'tenor_pop'],
  cute_quirky: ['tenor_pop', 'hiphop_street', 'stage_jazz', 'rock', 'soul_rock'],
  jpop: ['idol_pop', 'tenor_pop', 'hiphop_street', 'soul_rock', 'rock', 'stage_jazz'],
}
