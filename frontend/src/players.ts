import { DOWNLOADED_VROID } from './downloaded-vroid'
import { ANIME_CHARACTERS } from './anime-characters'
import { DRIVE_VRM_CHARACTERS } from './drive-vrm-characters'
import { PLAYABLE_CHARACTER_MODELS } from './sdk/three/playable-character-models'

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
export const characterGroup = (id: string) => CHARACTERS[id]?.series ?? '原創動物'

export const colorHex = (c: string) => COLORS[c]?.hex ?? '#ffffff'
export const characterEmoji = (c: string) => CHARACTERS[c]?.emoji ?? '🙂'

// Only characters with a real rigged 3D model are offered. The procedural fallback looks and the
// single-image TripoSR meshes (owner: "flat, ugly") stay in the code so old rooms keep working,
// but cannot be picked or randomly assigned. Remove an id from HIDDEN_CHARACTERS to bring it back.
export const HIDDEN_CHARACTERS: ReadonlySet<string> = new Set(['luffy', 'anya', 'conan', 'usagi', 'tanjiro', 'cc-sakura', 'rimuru'])
export const isSelectableCharacter = (id: string) =>
  Object.prototype.hasOwnProperty.call(CHARACTERS, id) &&
  Object.prototype.hasOwnProperty.call(PLAYABLE_CHARACTER_MODELS, id) &&
  !HIDDEN_CHARACTERS.has(id)
export const SELECTABLE_CHARACTERS: readonly string[] = Object.keys(CHARACTERS).filter(isSelectableCharacter)
export const SELECTABLE_GROUPS: readonly string[] = [...new Set(CHARACTER_GROUPS)].filter(g => SELECTABLE_CHARACTERS.some(id => characterGroup(id) === g))
export const randomSelectableCharacter = (rand: () => number = Math.random) =>
  SELECTABLE_CHARACTERS[Math.floor(rand() * SELECTABLE_CHARACTERS.length)] ?? 'bear'
