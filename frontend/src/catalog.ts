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
  number: number
  tier: 'P0' | 'P1' | 'P2' | 'P3'
  name: string
  category: string
  controllerType: ControllerType
  minPlayers: number
  maxPlayers: number
  duration: number
  supportedModes: string[]
  playStyle: string
  difficulty: 'easy' | 'normal' | 'hard'
  mechanic: string
  scaling: string
  implementationStatus: ImplementationStatus
}

export const catalog: CatalogEntry[] = (data as { games: CatalogEntry[] }).games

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
export const isBetaGame = (id: string) => catalogById[id]?.implementationStatus === 'in-progress'
