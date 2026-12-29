import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { characterEmoji, colorHex } from '@/players'
import type { ControllerState, RosterPlayer } from '@/sdk/types'

export interface LobbyPose {
  x: number; z: number; facing: number; slot: number
  entryAt: number; entryEnd: number; moveUntil: number; appearanceVersion?: number
  action: string; actionUntil: number; hitUntil: number
  heldProp?: string
  heldAmmo?: number
}
export interface LobbyProp {
  id: string; kind: string; x: number; z: number; respawnAt?: number
}
export interface LobbyProjectile {
  id: string; kind: string; fromId: string
  startX: number; startZ: number; endX: number; endZ: number
  launchedAt: number; landAt: number; hitPlayerId?: string
}
export interface LobbyState {
  revision: number
  poses: Record<string, LobbyPose>
  props?: LobbyProp[]
  projectiles?: LobbyProjectile[]
}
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
  options?: Record<string, number>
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
  lobbyVenue?: string
}

export interface Snapshot {
  /** 伺服器每組一份快照就 +1；較舊的晚到時丟掉 */
  rev?: number
  maxPlayers?: number
  roomId: string
  hostName: string
  hostConnected: boolean
  status: 'lobby' | 'playing' | 'finished'
  settings: Settings
  players: PlayerView[]
  match: MatchView | null
  joinUrl: string
  serverTime: number
  lobby?: LobbyState
}

export const useRoomStore = defineStore('room', () => {
  const roomId = ref('')
  const role = ref<'host' | 'player' | null>(null)
  const playerId = ref('')
  const snapshot = ref<Snapshot | null>(null)
  const lastResult = ref<RoundResultView | null>(null)
  const lobby = ref<LobbyState>({ revision: -1, poses: {} })
  const resumedPlayer = ref('')
  const lobbyReplayEpoch = ref(0)
  const seenLobbyEntries = new Map<string, number>()
  function claimLobbyEntry(id: string, at: number) {
    if (!at || at <= (seenLobbyEntries.get(id) ?? 0)) return false
    seenLobbyEntries.set(id, at)
    return true
  }
  function suppressLobbyReplay() {
    for (const [id, q] of Object.entries(lobby.value.poses)) {
      seenLobbyEntries.set(id, Math.max(q.entryAt, seenLobbyEntries.get(id) ?? 0))
    }
    lobbyReplayEpoch.value++
  }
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
    // 廣播在伺服器解鎖後送出，順序可能對調：別讓晚到的舊快照把遊戲倒退回上一個階段
    if (roomId.value === s.roomId && s.rev !== undefined && s.rev < (snapshot.value?.rev ?? 0)) return
    // Go 的空 slice 會序列化成 null，在入口統一補成陣列
    s.players = s.players ?? []
    if (s.settings) s.settings.playlist = s.settings.playlist ?? []
    if (s.match) {
      s.match.history = s.match.history ?? []
      s.match.standings = s.match.standings ?? []
      s.match.playlist = s.match.playlist ?? []
    }
    if (roomId.value === s.roomId && s.status === 'lobby' && status.value === 'lobby' && s.lobby && s.lobby.revision < lobby.value.revision) return
    if (roomId.value !== s.roomId) { lobby.value = { revision: -1, poses: {} }; resumedPlayer.value = ''; seenLobbyEntries.clear(); lobbyReplayEpoch.value++ }
    snapshot.value = s
    roomId.value = s.roomId
    if (s.lobby) applyLobby(s.roomId, s.lobby)
    // 結算畫面靠 lastResult；主畫面在結算時重整就從歷史補回來，否則會卡在沒有「下一款」的空畫面
    if (s.match?.round?.phase === 'settled' && lastResult.value?.roundId !== s.match.round.roundId) {
      lastResult.value = s.match.history.find((r) => r.roundId === s.match!.round!.roundId) ?? null
    }
    // 回合換了，手機控制器的狀態要清掉，免得上一款的按鈕殘留
    const rid = s.match?.round?.roundId ?? ''
    if (rid !== controllerRoundId.value) {
      controllerState.value = {}
      controllerRoundId.value = rid
    }
  }

  function applyLobby(id: string, state: LobbyState) {
    if (id === roomId.value && state.revision >= lobby.value.revision) lobby.value = state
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
      const color = players.value.some((p) => p.color === 'blue' && round.value?.roster?.includes(p.id)) ? 'red' : 'blue'
      return { id, name: '靜止對手', avatar: '🐻', color, character: 'bear', ready: true, connected: false, total: 0 }
    }
    return players.value.find((p) => p.id === id)
  }

  function reset() {
    roomId.value = ''
    role.value = null
    playerId.value = ''
    snapshot.value = null
    lobby.value = { revision: -1, poses: {} }
    resumedPlayer.value = ''
    seenLobbyEntries.clear()
    lobbyReplayEpoch.value++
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
    lobby,
    resumedPlayer,
    lobbyReplayEpoch,
    claimLobbyEntry,
    suppressLobbyReplay,
    applyLobby,
    applyControllerState,
    roster,
    playerById,
    reset,
  }
})
