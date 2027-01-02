// 遊戲目錄：唯一來源是 backend/internal/catalog/games.json
import data from '@catalog/games.json'

export type ControllerType =
  | 'single-button'
  | 'multi-button'
  | 'swing'
  | 'shake'
  | 'tilt'
  | 'joystick'
  | 'hold-release'
  | 'rhythm'
  | 'touchpad'

export type ImplementationStatus = 'planned' | 'in-progress' | 'done'

export interface CatalogEntry {
  gameId: string
  integerTeamAverage?: boolean
  number: number
  tier: 'P0' | 'P1' | 'P2' | 'P3'
  name: string
  category: string
  controllerType: ControllerType
  minPlayers: number
  maxPlayers: number
  /** 預估一局的秒數，用於選單顯示 */
  duration: number
  /** 整局強制結算的秒數；可調題數或秒數的遊戲要容得下最大設定，未填時等於 duration */
  timeLimit?: number
  options?: GameOption[]
  supportedModes: string[]
  playStyle: string
  difficulty: 'easy' | 'normal' | 'hard'
  mechanic: string
  scaling: string
  implementationStatus: ImplementationStatus
}

export interface GameOption {
  key: string
  label: string
  values: number[]
  default: number
  /** 人數達到 min 時改用這個預設值；主持人選過就以選的為準 */
  crowdDefault?: { min: number; value: number }
}

/** 主持人沒選時實際採用的值 */
export const optionDefault = (option: GameOption, players = 0): number =>
  option.crowdDefault && players >= option.crowdDefault.min ? option.crowdDefault.value : option.default

export const catalog: CatalogEntry[] = (data as { games: CatalogEntry[] }).games

/** 核心玩法固定排序；新增遊戲時須選擇其中一個主類別。 */
export const coreCategories = [
  "連打、蓄力與力量控制",
  "反應與時機",
  "精準操控與瞄準",
  "節奏與音樂",
  "觀察、記憶與問答",
  "解謎、策略與心理戰",
  "競速與闖關",
  "生存與障礙閃避",
  "玩家攻防、碰撞與追捕",
  "運動與球類",
  "收集、搶奪與搬運",
  "協作分工與任務",
  "魔王合作戰",
  "複合關卡與接力挑戰"
] as const

export const catalogById: Record<string, CatalogEntry> = Object.fromEntries(catalog.map((g) => [g.gameId, g]))

export const controllerLabel: Record<ControllerType, string> = {
  'single-button': '單鍵',
  'multi-button': '多鍵',
  swing: '揮動',
  shake: '搖晃',
  tilt: '傾斜',
  joystick: '搖桿',
  'hold-release': '按住放開',
  rhythm: '節奏',
  touchpad: '觸控板',
}

export const difficultyLabel = { easy: '簡單', normal: '普通', hard: '困難' } as const

/** 測試版已實作，仍待正式驗收；planned 不可遊玩。 */
/** 一場自選最多幾款；伺服器只收前 50 款（backend/internal/ws/handlers_room.go） */
export const MAX_PLAYLIST = 50
export const isBetaGame = (id: string) => catalogById[id]?.implementationStatus === 'in-progress'
