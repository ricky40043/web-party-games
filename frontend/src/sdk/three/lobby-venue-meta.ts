// 純資料定義（無 Three.js 與模型載入器依賴），供手機大廳與 UI 元件輕量引用
export type LobbyVenueId = 'sky_castle' | 'cyber_rooftop' | 'sakura_shrine' | 'beach_resort'

export interface LobbyVenueInfo {
  id: LobbyVenueId
  name: string
  emoji: string
  bg: number
  fog: number
  hdri: string
}

export const LOBBY_VENUES: readonly LobbyVenueInfo[] = [
  { id: 'sky_castle', name: '星光浮島', emoji: '✨', bg: 0x16123a, fog: 0x201a52, hdri: 'aarfontein_dusk_1k.hdr' },
  { id: 'cyber_rooftop', name: '霓虹天台', emoji: '🌃', bg: 0x0e0b24, fog: 0x151138, hdri: 'bergen_1k.hdr' },
  { id: 'sakura_shrine', name: '古韻庭園', emoji: '🌸', bg: 0xd9a79c, fog: 0xe3b8ac, hdri: 'aarfontein_pan_1k.hdr' },
  { id: 'beach_resort', name: '陽光海島', emoji: '🏖️', bg: 0x67c8f5, fog: 0x89d9fb, hdri: 'blaubeuren_church_square_1k.hdr' },
]

export const LOBBY_PROP_META: Record<string, { label: string; verb: string; emoji: string; color: number; glb: string; height: number }> = {
  bomb: { label: '手榴彈', verb: '投擲', emoji: '💣', color: 0xff4d4f, glb: 'game-assets/weapons/stick_grenade.glb', height: 0.72 },
  shuriken: { label: '苦無', verb: '射出', emoji: '🗡️', color: 0x38bdf8, glb: 'game-assets/weapons/kunai.glb', height: 0.75 },
  hammer: { label: '步槍', verb: '射擊', emoji: '🔫', color: 0xfacc15, glb: 'game-assets/weapons/akmn.glb', height: 0.52 },
  pie: { label: '重型鐵鎚', verb: '重砸', emoji: '🔨', color: 0xd97706, glb: 'game-assets/weapons/sledgehammer_01.glb', height: 1.38 },
  snowball: { label: '軍刀', verb: '揮砍', emoji: '⚔️', color: 0x0284c7, glb: 'game-assets/weapons/wooden_handle_saber.glb', height: 1.48 },
}

export function normalizeLobbyVenue(v?: string): LobbyVenueId {
  if (v === 'sky_castle' || v === 'cyber_rooftop' || v === 'sakura_shrine' || v === 'beach_resort') return v
  return 'sky_castle'
}
