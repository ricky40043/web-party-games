// 選遊戲畫面的封面與動畫預覽。清單由 scripts/gen-game-media.mjs 產生（gameMedia.json）。
import data from './gameMedia.json'

type PreviewFormat = 'mp4' | 'webm'

export interface GameMedia {
  thumbnail: string
  is3D: boolean
  cover: boolean
  preview: boolean
  formats?: PreviewFormat[]
  quality?: { version: number; seconds: number; outputFps: number; sourceRevision: string }
  preview3D?: boolean
}

declare const __BUILD_ID__: string

const media = data as Record<string, GameMedia>

export const gameMedia = (id: string): GameMedia => media[id] ?? { thumbnail: '🎮', is3D: false, cover: false, preview: false }

/** 部署後 Cloudflare 會快取靜態檔，換圖時要換網址：用建置時間當版本 */
const v = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev'
export const coverUrl = (id: string) => (gameMedia(id).cover ? `/media/covers/${id}.jpg?v=${v}` : null)
export function previewSources(id: string) {
  const media = gameMedia(id)
  const formats = media.formats ?? (media.preview ? ['webm'] : [])
  return (['mp4', 'webm'] as const).filter(format => formats.includes(format))
    .map(format => ({ format, url: `/media/previews/${id}.${format}?v=${v}` }))
}

export const previewUrl = (id: string) => previewSources(id)[0]?.url ?? null

const controlCategoryTheme: Record<string, [string, string]> = {
  按鍵: ['#ff9a3c', '#ff4d6d'],
  益智: ['#7b5cff', '#3a86ff'],
  團隊: ['#2ec27e', '#119da4'],
  體感: ['#ff6b9a', '#c13cff'],
  生存: ['#ff4d4d', '#8b1e3f'],
  非對稱: ['#5e60ce', '#1b1340'],
  移動: ['#00b4d8', '#0077b6'],
  觸控: ['#ffd23f', '#ff8c42'],
  節奏: ['#f72585', '#7209b7'],
  傾斜: ['#4cc9f0', '#4361ee'],
  魔王: ['#9d0208', '#370617'],
  碰撞: ['#ff7b00', '#d00000'],
  複合: ['#06d6a0', '#118ab2'],
  競速: ['#ffbe0b', '#fb5607'],
  反應: ['#80ffdb', '#5390d9'],
  收集: ['#f6c453', '#168d78'],
}

/** 沒有實拍封面時用的分類配色（漸層兩端） */
export const categoryTheme: Record<string, [string, string]> = {
  ...controlCategoryTheme,
  '連打、蓄力與力量控制': controlCategoryTheme.按鍵,
  '反應與時機': controlCategoryTheme.反應,
  '精準操控與瞄準': controlCategoryTheme.傾斜,
  '觀察、記憶與問答': controlCategoryTheme.益智,
  '競速與闖關': controlCategoryTheme.競速,
  '節奏與音樂': controlCategoryTheme.節奏,
  '生存與障礙閃避': controlCategoryTheme.生存,
  '運動與球類': controlCategoryTheme.移動,
  '收集、搶奪與搬運': controlCategoryTheme.收集,
  '解謎、策略與心理戰': controlCategoryTheme.非對稱,
  '玩家攻防、碰撞與追捕': controlCategoryTheme.碰撞,
  '協作分工與任務': controlCategoryTheme.團隊,
  '魔王合作戰': controlCategoryTheme.魔王,
  '複合關卡與接力挑戰': controlCategoryTheme.複合,
}

export const themeOf = (category: string): [string, string] => categoryTheme[category] ?? ['#7b5cff', '#1b1340']
