/**
 * 298 舞台搶鏡王：資料檔驅動的真人歌聲目錄。
 * - 換歌或擴充曲目只需編輯此清單，無需修改播放或分派邏輯。
 * - 全部 12 首第一批剪輯檔皆已獲 Ricky 同意公開，並各自沿用原授權條款（CC0-1.0／CC-BY-4.0／CC-BY-SA-4.0／2.5／2.0），嚴禁統一改成別的授權，亦不含 NC／ND。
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
export type VocalLicense =
  | 'CC0-1.0'
  | 'CC-BY-4.0'
  | 'CC-BY-3.0'
  | 'CC-BY-SA-4.0'
  | 'CC-BY-SA-2.5'
  | 'CC-BY-SA-2.0'

export interface VocalTrack {
  id: string
  category: VocalCategory
  mood: VocalMood
  /** HUD 顯示的短曲風標籤 */
  label: string
  title: string
  composer: string
  compositionLicense: string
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
  sourceUrl: string
  license: VocalLicense
  licenseUrl: string
  modifications: string
  rawSha256: string
  clipSha256: string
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
 * 第一批已核准接入之完整 12 首真人歌聲（#01–#12）。
 * 各剪輯檔沿用各自原授權公開（CC BY-SA 檔保留相同授權條款）。
 */
export const VOCAL_TRACKS: readonly VocalTrack[] = [
  {
    id: 'opera-queen-of-night',
    category: 'soprano',
    mood: 'opera',
    label: '歌劇女高音',
    title: 'Der Hölle Rache kocht in meinem Herzen（夜后詠嘆調）',
    composer: 'Wolfgang Amadeus Mozart（1791）',
    compositionLicense: '公有領域（Public Domain）',
    performer: 'Rachel Smith（女高音）',
    file: 'game-assets/stage-star-298/vocals/opera-queen-of-night.mp3',
    bpm: 132,
    spotColor: '#c084fc',
    noteColors: ['#e9d5ff', '#f5d0fe', '#fde68a'],
    gesture: 'conduct',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Der_H%C3%B6lle_Rache.ogg',
    license: 'CC-BY-SA-2.5',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.5/',
    modifications: '已剪輯：截取 0:39.0–0:57.0（18 秒）、響度正規化至 -14 LUFS、頭 80 ms／尾 150 ms 淡入淡出、44100 Hz 雙聲道 112 kbps MP3（沿用原 CC BY-SA 2.5 授權公開）',
    rawSha256: 'e6d3964dfc019f85cc59be54b9a006f65371344847e0e525ed8bdcc1fa04afb2',
    clipSha256: '5ae9243f3d6b51207d98535b294dec945c3c852a678ac9bbf288fad3dbc73c3a',
  },
  {
    id: 'opera-vivaldi-allegro',
    category: 'soprano',
    mood: 'opera',
    label: '巴洛克女高音',
    title: 'Motet for Soprano and Orchestra, RV 630 – 3. Allegro',
    composer: 'Antonio Vivaldi（1735）',
    compositionLicense: '公有領域（Public Domain）',
    performer: 'Cristina Piccardi & Advent Chamber Orchestra',
    file: 'game-assets/stage-star-298/vocals/opera-vivaldi-allegro.mp3',
    bpm: 126,
    spotColor: '#f472b6',
    noteColors: ['#fbcfe8', '#fde68a', '#ddd6fe'],
    gesture: 'conduct',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Vivaldi_-_Motet_for_Soprano_and_Orchestra_-_3._Allegro.ogg',
    license: 'CC-BY-SA-2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/',
    modifications: '已剪輯：截取 0:09.8–0:27.8（18 秒）、響度正規化至 -14 LUFS、頭 80 ms／尾 150 ms 淡入淡出、44100 Hz 雙聲道 112 kbps MP3（沿用原 CC BY-SA 2.0 授權公開）',
    rawSha256: '70eaebd2fae0f05667cdacf71fefe7fe01799c72663163c91758952fe480f412',
    clipSha256: 'f6cb00882f8084db4f20ef9c1bce08879d6022eaaa44ffae8929cde5651257e9',
  },
  {
    id: 'opera-papageno',
    category: 'opera_baritone',
    mood: 'opera',
    label: '歌劇男中音',
    title: 'Ein Mädchen oder Weibchen（帕帕基諾詠嘆調）',
    composer: 'Wolfgang Amadeus Mozart（1791）',
    compositionLicense: '公有領域（Public Domain）',
    performer: 'David Liao & Mira Guo',
    file: 'game-assets/stage-star-298/vocals/opera-papageno.mp3',
    bpm: 116,
    spotColor: '#f59e0b',
    noteColors: ['#fde68a', '#fdba74', '#fef3c7'],
    gesture: 'conduct',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Ein_Madchen_oder_Weibchen.ogg',
    license: 'CC-BY-SA-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    modifications: '已剪輯：截取 0:17.0–0:35.0（18 秒）、響度正規化至 -14 LUFS、頭 80 ms／尾 150 ms 淡入淡出、44100 Hz 雙聲道 112 kbps MP3（沿用原 CC BY-SA 4.0 授權公開）',
    rawSha256: '887e6221027024f1c11aee28d5772cc669603a95702061c6ed2088bd84e3df65',
    clipSha256: 'e7dda44dd46a221f4bf03fd4c569b8628720b560a8409a5bd74362e95c0b5f44',
  },
  {
    id: 'opera-cosi',
    category: 'opera_baritone',
    mood: 'opera',
    label: '戲劇男中音',
    title: 'Così fan tutte, Act II No. 26 – Donne mie, la fate a tanti',
    composer: 'Wolfgang Amadeus Mozart（1790）',
    compositionLicense: '公有領域（Public Domain）',
    performer: 'David Liao & Rachel Ward',
    file: 'game-assets/stage-star-298/vocals/opera-cosi.mp3',
    bpm: 122,
    spotColor: '#fb923c',
    noteColors: ['#fed7aa', '#fde047', '#fda4af'],
    gesture: 'conduct',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Mozart-CosiFanTutte-Act2No26.ogg',
    license: 'CC-BY-SA-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    modifications: '已剪輯：截取 1:23.0–1:41.0（18 秒）、響度正規化至 -14 LUFS、頭 80 ms／尾 150 ms 淡入淡出、44100 Hz 雙聲道 112 kbps MP3（沿用原 CC BY-SA 4.0 授權公開）',
    rawSha256: '28f1fe5894f5d7778be62c4738a2b1241a97603721272969733f77a328061932',
    clipSha256: '0a8ddcbf16a01eaecd6c66b284c707ea3012bc3a29a5b03273fe640e4464bc86',
  },
  {
    id: 'pop-follow-the-road',
    category: 'tenor_pop',
    mood: 'pop',
    label: '抒情流行',
    title: 'Follow the Road',
    composer: 'Josh Woodward',
    compositionLicense: 'CC BY 4.0',
    performer: 'Josh Woodward',
    file: 'game-assets/stage-star-298/vocals/pop-follow-the-road.mp3',
    bpm: 106,
    spotColor: '#38bdf8',
    noteColors: ['#7dd3fc', '#bae6fd', '#6ee7b7'],
    gesture: 'cheer',
    sourceUrl: 'https://freemusicarchive.org/music/Josh_Woodward/The_Beautiful_Machine/JoshWoodward-TBM-10-FollowTheRoad/',
    license: 'CC-BY-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    modifications: '已剪輯：截取 0:59.5–1:17.5（18 秒）、響度正規化至 -14 LUFS、頭 80 ms／尾 150 ms 淡入淡出、44100 Hz 雙聲道 112 kbps MP3',
    rawSha256: '1f71866d38b6b233f0721cc9a3a9c58620cd071b7166d34896f54d1b84681e82',
    clipSha256: '38fa7da4bbcff5405e588c96862d4a74fb9a668feab9c290bdcbc81e3eb1e1cb',
  },
  {
    id: 'pop-chemicals',
    category: 'tenor_pop',
    mood: 'pop',
    label: '清新民謠',
    title: 'Chemicals',
    composer: 'Anthem of Rain',
    compositionLicense: 'CC BY 4.0',
    performer: 'Anthem of Rain',
    file: 'game-assets/stage-star-298/vocals/pop-chemicals.mp3',
    bpm: 112,
    spotColor: '#2dd4bf',
    noteColors: ['#5eead4', '#93c5fd', '#fef08a'],
    gesture: 'conduct',
    sourceUrl: 'https://freemusicarchive.org/music/anthem-of-rain/freedom/chemicals/',
    license: 'CC-BY-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    modifications: '已剪輯：截取 0:51.0–1:09.0（18 秒）、響度正規化至 -14 LUFS、頭 80 ms／尾 150 ms 淡入淡出、44100 Hz 雙聲道 112 kbps MP3',
    rawSha256: '17ae88df3141f34555f26506590d17adebe59e838da3ae0ca7f0c1c37eb62c76',
    clipSha256: 'c8e5c9d814bd0df797a8601186c623b8acc0a982e5e8450b6042c1e3f165e757',
  },
  {
    id: 'jazz-in-the-gods',
    category: 'stage_jazz',
    mood: 'jazz',
    label: '百老匯爵士',
    title: 'In The Gods',
    composer: 'Finn Anderson',
    compositionLicense: 'CC BY 4.0',
    performer: 'Finn Anderson',
    file: 'game-assets/stage-star-298/vocals/jazz-in-the-gods.mp3',
    bpm: 124,
    spotColor: '#facc15',
    noteColors: ['#fde047', '#fda4af', '#fef3c7'],
    gesture: 'conduct',
    sourceUrl: 'https://freemusicarchive.org/music/Finn_Anderson/Uncharted_Lands_EP/Finn_Anderson_-_Uncharted_Lands_EP_-_03_In_The_Gods/',
    license: 'CC-BY-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    modifications: '已剪輯：截取 1:12.0–1:30.0（18 秒）、響度正規化至 -14 LUFS、頭 80 ms／尾 150 ms 淡入淡出、44100 Hz 雙聲道 112 kbps MP3',
    rawSha256: 'ec769ac10c6a5e1ab3251c5362753fb2af627dff8231c6e1c88553d8034bd60b',
    clipSha256: 'd4b3923083ff8c88285bdeb50aee1801a73e453a949d15a7155e79dfc2f08fe7',
  },
  {
    id: 'rock-the-road',
    category: 'rock',
    mood: 'rock',
    label: '熱血搖滾',
    title: 'The Road',
    composer: 'Punk Rock Opera',
    compositionLicense: 'CC BY 4.0',
    performer: 'Punk Rock Opera',
    file: 'game-assets/stage-star-298/vocals/rock-the-road.mp3',
    bpm: 136,
    spotColor: '#f87171',
    noteColors: ['#fca5a5', '#fdba74', '#fef08a'],
    gesture: 'cheer',
    sourceUrl: 'https://freemusicarchive.org/music/Punk_Rock_Opera/Punk_Rock_Opera_Vol_II/Punk_Rock_Opera_-_Punk_Rock_Opera_Vol_II_Album_-_08_The_Road/',
    license: 'CC-BY-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    modifications: '已剪輯：截取 0:41.0–0:59.0（18 秒）、響度正規化至 -14 LUFS、頭 80 ms／尾 150 ms 淡入淡出、44100 Hz 雙聲道 112 kbps MP3',
    rawSha256: '3bda16bce0eb2762d17bc571d9ec12df0bae9084582d6472051beb80b475538a',
    clipSha256: '29c528749736fbde7e275248443dd3f601d65583c8f3626c05c19c027eb632a3',
  },
  {
    id: 'rock-pretty-little-lies',
    category: 'rock',
    mood: 'rock',
    label: '獨立搖滾',
    title: 'Pretty Little Lies',
    composer: 'HoliznaCC0',
    compositionLicense: 'CC0 1.0',
    performer: 'HoliznaCC0',
    file: 'game-assets/stage-star-298/vocals/rock-pretty-little-lies.mp3',
    bpm: 128,
    spotColor: '#34d399',
    noteColors: ['#6ee7b7', '#fde047', '#a7f3d0'],
    gesture: 'dance',
    sourceUrl: 'https://freemusicarchive.org/music/holiznacc0/shooting-ghost-dirty-driving-death-part-2/pretty-little-lies/',
    license: 'CC0-1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    modifications: '已剪輯：截取 1:29.0–1:47.0（18 秒）、響度正規化至 -14 LUFS、頭 80 ms／尾 150 ms 淡入淡出、44100 Hz 雙聲道 112 kbps MP3',
    rawSha256: 'd46bbce4a0de6fea9c94de8b56a5033a44539914c20d7bdf860b8b6c6d787ade',
    clipSha256: '3cdf8822b2d59faf4bdb809ec14ff13c5d48d9a80838dc339a518a5a39dcc984',
  },
  {
    id: 'soul-machine',
    category: 'soul_rock',
    mood: 'soul',
    label: '靈魂酷女聲',
    title: 'I Wanna be a Machine',
    composer: 'Punk Rock Opera',
    compositionLicense: 'CC BY 4.0',
    performer: 'Punk Rock Opera',
    file: 'game-assets/stage-star-298/vocals/soul-machine.mp3',
    bpm: 108,
    spotColor: '#fb7185',
    noteColors: ['#fda4af', '#c4b5fd', '#fde68a'],
    gesture: 'conduct',
    sourceUrl: 'https://freemusicarchive.org/music/Punk_Rock_Opera/Punk_Rock_Opera_Vol_II/Punk_Rock_Opera_-_Punk_Rock_Opera_Vol_II_Album_-_13_I_Wanna_be_a_Machine/',
    license: 'CC-BY-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    modifications: '已剪輯：截取 0:35.0–0:53.0（18 秒）、響度正規化至 -14 LUFS、頭 80 ms／尾 150 ms 淡入淡出、44100 Hz 雙聲道 112 kbps MP3',
    rawSha256: 'b853b7078f42ee57b67b29ea06ee5bee82ac9223362e033c4458859db863bdf5',
    clipSha256: '25829898ac0140f02c78532f6116b0272f6f4d8a38b31af08024e4cae3bfb6b9',
  },
  {
    id: 'hiphop-lightning',
    category: 'hiphop_street',
    mood: 'hiphop',
    label: '嘻哈電音',
    title: 'Dancing With Lightning',
    composer: 'Kellee Maize',
    compositionLicense: 'CC BY 4.0',
    performer: 'Kellee Maize',
    file: 'game-assets/stage-star-298/vocals/hiphop-lightning.mp3',
    bpm: 120,
    spotColor: '#22d3ee',
    noteColors: ['#67e8f9', '#f0abfc', '#fef08a'],
    gesture: 'dance',
    sourceUrl: 'https://freemusicarchive.org/music/Kellee_Maize/The_5th_Element/01_Dancing_With_Lightning/',
    license: 'CC-BY-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    modifications: '已剪輯：截取 0:30.5–0:48.5（18 秒）、響度正規化至 -14 LUFS、頭 80 ms／尾 150 ms 淡入淡出、44100 Hz 雙聲道 112 kbps MP3',
    rawSha256: 'fd5c69ec2a88c8319549ebc49c36203646d365e31f5df857e9f282c5cf4a7cf7',
    clipSha256: '0a7140c54c3297c07c4fcd118dd509cde1ec04188cd2149d6ff173ee2a237dbe',
  },
  {
    id: 'idol-heartbreak-looper',
    category: 'idol_pop',
    mood: 'pop',
    label: '偶像流行',
    title: 'Heartbreak Looper (with Seids)',
    composer: 'Adeline Yeo (HP) × Seids',
    compositionLicense: 'CC BY-SA 4.0',
    performer: 'Adeline Yeo (HP) × Seids',
    file: 'game-assets/stage-star-298/vocals/idol-heartbreak-looper.mp3',
    bpm: 124,
    spotColor: '#f0abfc',
    noteColors: ['#f5d0fe', '#7dd3fc', '#fda4af'],
    gesture: 'dance',
    sourceUrl: 'https://freemusicarchive.org/music/adeline-yeo-hp/amazing-creativity-collaborative-music-productions/with-seids-heartbreak-looper-pop-music-collaboration/',
    license: 'CC-BY-SA-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    modifications: '已剪輯：截取 0:24.0–0:42.0（18 秒）、響度正規化至 -14 LUFS、頭 80 ms／尾 150 ms 淡入淡出、44100 Hz 雙聲道 112 kbps MP3（沿用原 CC BY-SA 4.0 授權公開）',
    rawSha256: '640126426d5b053b7db34408a8c5d3782de7d7e439e8cde0328a3ed4b784fc13',
    clipSha256: '2998b7604719ca73268d65a8a4d98d8be3a46dc1d11a698bcabad9ffee2b6bd1',
  },
]

/** 尚未填入專屬曲目的類別，依氣質相近順序自動轉接到可用類別；未來補歌即自動接管。 */
export const CATEGORY_FALLBACKS: Readonly<Record<VocalCategory, readonly VocalCategory[]>> = {
  soprano: ['idol_pop', 'soul_rock', 'tenor_pop', 'stage_jazz', 'hiphop_street', 'rock', 'opera_baritone'],
  opera_baritone: ['soprano', 'stage_jazz', 'tenor_pop', 'rock', 'soul_rock', 'hiphop_street', 'idol_pop'],
  tenor_pop: ['stage_jazz', 'opera_baritone', 'rock', 'idol_pop', 'soul_rock', 'hiphop_street', 'soprano'],
  stage_jazz: ['opera_baritone', 'tenor_pop', 'soul_rock', 'rock', 'hiphop_street', 'idol_pop', 'soprano'],
  rock: ['soul_rock', 'opera_baritone', 'stage_jazz', 'hiphop_street', 'tenor_pop', 'soprano', 'idol_pop'],
  soul_rock: ['hiphop_street', 'idol_pop', 'soprano', 'stage_jazz', 'tenor_pop', 'rock', 'opera_baritone'],
  hiphop_street: ['soul_rock', 'idol_pop', 'rock', 'stage_jazz', 'tenor_pop', 'opera_baritone', 'soprano'],
  idol_pop: ['soprano', 'hiphop_street', 'soul_rock', 'tenor_pop', 'stage_jazz', 'rock', 'opera_baritone'],
  bass_boss: ['opera_baritone', 'rock', 'stage_jazz', 'soul_rock', 'hiphop_street', 'tenor_pop', 'soprano', 'idol_pop'],
  cute_quirky: ['opera_baritone', 'idol_pop', 'tenor_pop', 'hiphop_street', 'stage_jazz', 'rock', 'soul_rock', 'soprano'],
  jpop: ['idol_pop', 'soprano', 'tenor_pop', 'hiphop_street', 'soul_rock', 'rock', 'stage_jazz', 'opera_baritone'],
}
