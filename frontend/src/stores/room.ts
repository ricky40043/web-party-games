import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { characterEmoji, colorHex } from '@/players'
import type { ControllerState, RosterPlayer } from '@/sdk/types'

export interface PlayerView {
  id: string
  name: string
  avatar: string
  color: string
  character: string
  ready: boolean
  connected: boolean
  total: number
}

export interface RoundView {
  roundId: string
  gameId: string
  index: number
  total: number
  practice: boolean
  phase: 'instructions' | 'countdown' | 'playing' | 'paused' | 'settled' | 'aborted'
  roster: string[] | null
  duration: number
  timeScale?: number
  startsAt?: number
  endsAt?: number
  pausedAt?: number
  pauseReason?: string
  abortReason?: string
  practiceRun: number
}

export interface ResultEntry {
  playerId: string
  raw: number
  hasScore: boolean
  rank: number
  points: number
  teamId?: string
  contribution?: number
}

export interface RoundResultView {
  roundId: string
  gameId: string
  index: number
  practice: boolean
  lowerIsBetter: boolean
  entries: ResultEntry[]
  details?: Record<string, string>
}

export interface MatchView {
  matchId: string
  playlist: string[]
  index: number
  round: RoundView | null
  standings: { playerId: string; total: number; rank: number }[]
  history: RoundResultView[]
  finished: boolean
}

export interface Settings {
  selectionMode: 'custom' | 'random'
  playlist: string[]
  rounds: number
  practice: boolean
  intro: boolean
  requireNickname: boolean
}

export interface Snapshot {
  roomId: string
  hostName: string
  hostConnected: boolean
  status: 'lobby' | 'playing' | 'finished'
  settings: Settings
  players: PlayerView[]
  match: MatchView | null
  joinUrl: string
  serverTime: number
}

export const useRoomStore = defineStore('room', () => {
  const roomId = ref('')
  const role = ref<'host' | 'player' | null>(null)
  const playerId = ref('')
  const snapshot = ref<Snapshot | null>(null)
  const lastResult = ref<RoundResultView | null>(null)
  const controllerState = ref<ControllerState>({})
  const controllerRoundId = ref('')

  const players = computed(() => snapshot.value?.players ?? [])
  const status = computed(() => snapshot.value?.status ?? 'lobby')
  const settings = computed(() => snapshot.value?.settings)
  const match = computed(() => snapshot.value?.match ?? null)
  const round = computed(() => match.value?.round ?? null)
  const me = computed(() => players.value.find((p) => p.id === playerId.value) ?? null)
  const isHost = computed(() => role.value === 'host')

  function applySnapshot(s: Snapshot | undefined) {
    if (!s) return
    // Go 的空 slice 會序列化成 null，在入口統一補成陣列
    s.players = s.players ?? []
    if (s.settings) s.settings.playlist = s.settings.playlist ?? []
    if (s.match) {
      s.match.history = s.match.history ?? []
      s.match.standings = s.match.standings ?? []
      s.match.playlist = s.match.playlist ?? []
    }
    snapshot.value = s
    roomId.value = s.roomId
    // 回合換了，手機控制器的狀態要清掉，免得上一款的按鈕殘留
    const rid = s.match?.round?.roundId ?? ''
    if (rid !== controllerRoundId.value) {
      controllerState.value = {}
      controllerRoundId.value = rid
    }
  }

  function applyControllerState(rid: string, state: ControllerState) {
    if (rid !== (round.value?.roundId ?? '')) return
    controllerState.value = { ...controllerState.value, ...state }
  }

  /** 本回合名單轉成遊戲用的玩家資料 */
  function roster(): RosterPlayer[] {
    const ids = round.value?.roster ?? []
    return ids
      .map((id) => playerById(id))
      .filter((p): p is PlayerView => Boolean(p))
      .map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        color: p.color,
        hex: colorHex(p.color),
        character: p.character,
        emoji: characterEmoji(p.character),
      }))
  }

  function playerById(id: string): PlayerView | undefined {
    // 此 ID 只由伺服器補入回合名單，不是房間中的真人或可連線帳號。
    if (id === 'idle-opponent') {
      const color = players.value.some((p) => p.connected && p.color === 'blue') ? 'red' : 'blue'
      return { id, name: '靜止對手', avatar: '🐻', color, character: 'bear', ready: true, connected: false, total: 0 }
    }
    return players.value.find((p) => p.id === id)
  }

  function reset() {
    roomId.value = ''
    role.value = null
    playerId.value = ''
    snapshot.value = null
    lastResult.value = null
    controllerState.value = {}
    controllerRoundId.value = ''
  }

  return {
    roomId,
    role,
    playerId,
    snapshot,
    lastResult,
    controllerState,
    players,
    status,
    settings,
    match,
    round,
    me,
    isHost,
    applySnapshot,
    applyControllerState,
    roster,
    playerById,
    reset,
  }
})
