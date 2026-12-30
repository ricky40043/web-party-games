import { DOWNLOADED_VROID } from './downloaded-vroid'
import { ANIME_CHARACTERS } from './anime-characters'
import { DRIVE_VRM_CHARACTERS } from './drive-vrm-characters'
import { PLAYABLE_CHARACTER_MODELS } from './sdk/three/playable-character-models'
import { bodyTypeOf } from './animations/body-type'

// 玩家顏色與原創角色（與後端 room.Colors / room.Characters 對應）
export const COLORS: Record<string, { hex: string; label: string }> = {
  red: { hex: '#ff4d6d', label: '紅' },
  blue: { hex: '#3a86ff', label: '藍' },
  green: { hex: '#2ec27e', label: '綠' },
  yellow: { hex: '#ffd23f', label: '黃' },
  purple: { hex: '#9b5de5', label: '紫' },
  orange: { hex: '#ff8c1a', label: '橘' },
  pink: { hex: '#ff70c6', label: '粉' },
  cyan: { hex: '#22d3ee', label: '青' },
}

export const CHARACTERS: Record<string, { emoji: string; label: string; series?: string; swatch?: string }> = {
  bunny: { emoji: '🐰', label: '跳跳兔' },
  bear: { emoji: '🐻', label: '大熊' },
  cat: { emoji: '🐱', label: '喵喵' },
  frog: { emoji: '🐸', label: '呱呱' },
  fox: { emoji: '🦊', label: '小狐' },
  penguin: { emoji: '🐧', label: '企鵝' },
  panda: { emoji: '🐼', label: '圓仔' },
  chick: { emoji: '🐤', label: '小雞' },
  otter: { emoji: '🦦', label: '水獺' },
  dino: { emoji: '🦖', label: '小恐龍' },
  owl: { emoji: '🦉', label: '貓頭鷹' },
  pig: { emoji: '🐷', label: '小豬' },
}

for (const c of ANIME_CHARACTERS) {
  CHARACTERS[c.id] = { emoji: c.emoji, label: c.label, series: c.series, swatch: c.hair }
}
for (const c of DOWNLOADED_VROID) CHARACTERS[c.id] = { emoji: c.emoji, label: c.label, series: c.series }
for (const c of DRIVE_VRM_CHARACTERS) CHARACTERS[c.id] = { emoji: c.emoji, label: c.label, series: c.series }
export const CHARACTER_GROUPS = [...new Set(DOWNLOADED_VROID.map(c=>c.series)), '原創動物', ...new Set(ANIME_CHARACTERS.map(c => c.series)), ...new Set(DRIVE_VRM_CHARACTERS.map(c => c.series))]
/** Original download series (credits / search). The picker groups by characterGroup below. */
export const characterSeries = (id: string) => CHARACTERS[id]?.series ?? '原創動物'

// Picker categories: original characters by gender first, then by look; fan-made models of existing
// anime / game characters are grouped by their series (owner keeps them).
const FAN_SERIES_OF: Record<string, string> = {
  naruto: '火影忍者', 'drive-masked': '火影忍者', 'drive-vrm-1240506149768638779': '火影忍者', 'drive-vrm-2861061835363829081': '火影忍者',
  'drive-vrm-8006885179281925448': '火影忍者', 'drive-vrm-5705387240128128727': '火影忍者', 'drive-vrm-7518183779043534036': '火影忍者',
  'drive-vrm-8940454959860112738': '火影忍者',
  zoro: '航海王', sanji: '航海王', law: '航海王', 'drive-vrm-4748169743500498410': '航海王', luffy: '航海王',
  tanjiro: '鬼滅之刃', anya: 'SPY×FAMILY', conan: '名偵探柯南', usagi: '美少女戰士', 'cc-sakura': '庫洛魔法使', rimuru: '轉生史萊姆',
  goku: '七龍珠', pikachu: '寶可夢', 'drive-vrm-179792471686646844': '寶可夢', genos: '一拳超人', 'hl-scientist': 'Half-Life',
  'drive-vrm-6932322303204853225': '死亡筆記本', 'drive-vrm-3815958207988631437': '我獨自升級',
}
/** Readable names for imported models whose file names were placeholders or English. */
const LABEL_FIX: Record<string, string> = {
  'drive-masked': '白', 'drive-vrm-1240506149768638779': '四代火影', 'drive-vrm-2861061835363829081': '佐助',
  'drive-vrm-8006885179281925448': '鼬', 'drive-vrm-5705387240128128727': '培因', 'drive-vrm-7518183779043534036': '蠍',
  'drive-vrm-8940454959860112738': '二代火影 扉間', 'drive-vrm-4748169743500498410': '魯夫', 'drive-vrm-179792471686646844': '皮卡丘（VRoid 版）',
  'drive-vrm-6932322303204853225': '路克', 'drive-vrm-3815958207988631437': '程肖宇',
}
for (const [id, label] of Object.entries(LABEL_FIX)) if (CHARACTERS[id]) CHARACTERS[id].label = label
for (const c of DRIVE_VRM_CHARACTERS) {
  if (!FAN_SERIES_OF[c.id]) FAN_SERIES_OF[c.id] = c.series
}
const FAN_ORDER = [
  '火影忍者', '航海王', '七龍珠', '我推的孩子', '鬼滅之刃', '獵人',
  '鏈鋸人', '咒術迴戰', '葬送的芙莉蓮', 'BLEACH 死神', '進擊的巨人', '電馭叛客：邊緣行者',
  '音速小子', 'VOCALOID', '寶可夢', '一拳超人', '死亡筆記本', '我獨自升級', 'SPY×FAMILY', '名偵探柯南', '美少女戰士', '庫洛魔法使', '轉生史萊姆', 'Half-Life', '原創角色',
]
export const PICKER_CATEGORIES = ['女生・學院制服', '女生・百變造型', '男生角色', '街頭潮人', ...FAN_ORDER, '原創動物'] as const
export function characterGroup(id: string): string {
  const series = CHARACTERS[id]?.series
  if (!series) return '原創動物'
  if (FAN_SERIES_OF[id]) return FAN_SERIES_OF[id]
  if (series.startsWith('Broadside')) return '街頭潮人'
  const body = bodyTypeOf(id)
  if (body === 'female') return id.startsWith('vroid-cis-') ? '女生・學院制服' : '女生・百變造型'
  return '男生角色'
}

export const colorHex = (c: string) => COLORS[c]?.hex ?? '#ffffff'
export const characterEmoji = (c: string) => CHARACTERS[c]?.emoji ?? '🙂'

// Only characters with a real rigged 3D model are offered. Procedural fallback looks stay in the
// code so old rooms keep working, but cannot be picked or randomly assigned. This release opens
// conan and rimuru while keeping luffy, tanjiro, usagi, cc-sakura and anya hidden for now.
// Keep in sync with HiddenCharacters in backend/internal/room/room.go.
export const HIDDEN_CHARACTERS: ReadonlySet<string> = new Set(['luffy', 'tanjiro', 'usagi', 'cc-sakura', 'anya'])
export const isSelectableCharacter = (id: string) =>
  Object.prototype.hasOwnProperty.call(CHARACTERS, id) &&
  Object.prototype.hasOwnProperty.call(PLAYABLE_CHARACTER_MODELS, id) &&
  !HIDDEN_CHARACTERS.has(id)
export const SELECTABLE_CHARACTERS: readonly string[] = Object.keys(CHARACTERS).filter(isSelectableCharacter)
export const SELECTABLE_GROUPS: readonly string[] = [...PICKER_CATEGORIES].filter(g => SELECTABLE_CHARACTERS.some(id => characterGroup(id) === g))
export type RandomGender = 'any' | 'female' | 'male'
/** Random selectable character, optionally only women or only men (see animations/body-type). */
export function randomSelectableCharacter(rand: () => number = Math.random, gender: RandomGender = 'any') {
  const pool = gender === 'any' ? SELECTABLE_CHARACTERS : SELECTABLE_CHARACTERS.filter(id => bodyTypeOf(id) === gender)
  const list = pool.length ? pool : SELECTABLE_CHARACTERS
  return list[Math.floor(rand() * list.length)] ?? 'bear'
}
