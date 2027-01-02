import { defineStore } from 'pinia'
import { ref } from 'vue'
import router from '@/router'
import { serverClock } from '@/sdk/clock'
import { DirectHost, DirectPhone, InputGate } from '@/sdk/direct-link'
import type { PlayerInput } from '@/sdk/types'
import { emit } from '@/utils/bus'
import { useRoomStore } from './room'
import { useUIStore } from './ui'

const highfiveOutcomes = ['success', 'out_of_range', 'cooldown', 'busy', 'unavailable'] as const
type HighfiveOutcome = typeof highfiveOutcomes[number]

const SESSION_KEY = 'party_games_session'
const MAX_RECONNECT = 8

export interface StoredSession {
  roomId: string
  role: 'host' | 'player'
  playerId?: string
  playerToken?: string
  hostToken?: string
}

function resolveWsUrl() {
  const fromEnv = import.meta.env.VITE_WS_URL?.toString().trim()
  if (fromEnv) return fromEnv
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
  return `${protocol}://${window.location.host}/ws`
}

/*
 * 身分存兩份（沿用 beauty-game）：sessionStorage 每個分頁各一份，讓同一台電腦能同時開主畫面與玩家分頁；
 * localStorage 讓關掉分頁、重掃 QR code 的新分頁接回原本的人。讀的時候先看分頁自己的。
 */
const stores = (): Storage[] => {
  const out: Storage[] = []
  try {
    out.push(sessionStorage)
  } catch {
    /* 隱私模式 */
  }
  try {
    out.push(localStorage)
  } catch {
    /* 同上 */
  }
  return out
}

export function loadSession(): StoredSession | null {
  for (const s of stores()) {
    const raw = s.getItem(SESSION_KEY)
    if (!raw) continue
    try {
      return JSON.parse(raw) as StoredSession
    } catch {
      s.removeItem(SESSION_KEY)
    }
  }
  return null
}

function saveSession(session: StoredSession) {
  const raw = JSON.stringify(session)
  for (const s of stores()) s.setItem(SESSION_KEY, raw)
}

export function clearSession() {
  for (const s of stores()) s.removeItem(SESSION_KEY)
}

const loadedEntry = () =>
  document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.getAttribute('src') ?? ''

/** 部署了新版就重新載入（同一版本只重載一次，避免 CDN 快取造成無限重整） */
async function isStaleBuild(): Promise<boolean> {
  const mine = loadedEntry()
  if (!mine) return false
  try {
    const html = await (await fetch('/', { cache: 'no-store' })).text()
    const latest = html.match(/\/assets\/index-[^"']+\.js/)?.[0]
    if (!latest || latest === mine) return false
    const KEY = 'party_reloaded_for'
    if (sessionStorage.getItem(KEY) === latest) return false
    sessionStorage.setItem(KEY, latest)
    return true
  } catch {
    return false
  }
}

const ROUND_EVENTS = new Set([
  'MATCH_STARTED',
  'ROUND_COUNTDOWN',
  'ROUND_PLAYING',
  'ROUND_PAUSED',
  'ROUND_RESUMED',
  'ROUND_SETTLED',
  'ROUND_ABORTED',
  'ROUND_NEXT',
  'MATCH_FINISHED',
  'RETURNED_TO_LOBBY',
  'ROOM_UPDATED',
])

export const useSocketStore = defineStore('socket', () => {
  const isConnected = ref(false)
  const rtt = ref(0)
  const lobbyHighfiveResult = ref<{ outcome: HighfiveOutcome } | null>(null)
  const blockingDialog = ref<{ title: string; message: string } | null>(null)
  const room = useRoomStore()
  const ui = useUIStore()

  let socket: WebSocket | null = null
  let reconnectAttempts = 0
  let shouldReconnect = true
  let hadConnection = false
  let pingTimer: ReturnType<typeof setInterval> | null = null
  let pendingJoin: { roomId: string; playerName: string; character: string } | null = null

  /** 主畫面：玩家輸入直接交給遊戲執行器，不經過響應式 store（每秒可能上百則） */
  let inputHandler: ((input: PlayerInput) => void) | null = null
  /** 主畫面：重連時回報手上還活著的回合，伺服器據此決定繼續或重來 */
  let liveRoundProvider: (() => string) | null = null

  const setInputHandler = (fn: ((input: PlayerInput) => void) | null) => {
    inputHandler = fn
  }
  const setLiveRoundProvider = (fn: (() => string) | null) => {
    liveRoundProvider = fn
  }

  /** 直連只是加速用，伺服器路線永遠照送（見 sdk/direct-link.ts） */
  const directOff = (() => {
    try {
      return localStorage.getItem('wpg.direct') === 'off'
    } catch {
      return false
    }
  })()
  const gate = new InputGate()
  const phoneLink = new DirectPhone((signal) => send('RTC_SIGNAL', { signal }))
  const hostLink = new DirectHost(
    (playerId, signal) => send('RTC_SIGNAL', { playerId, signal }),
    (playerId, raw) => {
      const connected = isConnected.value && room.players.some((p) => p.id === playerId && p.connected)
      const input = gate.fromDirect(playerId, raw, room.round, connected, serverClock.now())
      if (input) inputHandler?.(input)
    },
  )
  const startPhoneLink = () => {
    if (!directOff) phoneLink.start()
  }
  const closeLinks = () => {
    phoneLink.stop()
    hostLink.closeAll()
  }
  const directCount = () => hostLink.openCount

  const navigate = (path: string) => {
    if (router.currentRoute.value.path === path) return
    router.push(path).catch(() => {})
  }

  const openBlockingDialog = (title: string, message: string) => {
    if (blockingDialog.value) return
    shouldReconnect = false
    blockingDialog.value = { title, message }
  }

  const acknowledgeDialog = () => {
    blockingDialog.value = null
    clearSession()
    room.reset()
    disconnect()
    shouldReconnect = true
    navigate('/')
    connect()
  }

  const send = (type: string, data: Record<string, unknown> = {}) => {
    if (socket?.readyState === WebSocket.OPEN) {
      if (type === 'GAME_INPUT') phoneLink.sendInput(data)
      socket.send(JSON.stringify({ type, data }))
      return true
    }
    return false
  }

  const sendOrWarn = (type: string, data: Record<string, unknown> = {}) => {
    const ok = send(type, data)
    if (!ok) ui.showError('連線還沒建立，請稍等一下再試')
    return ok
  }

  const ping = () => send('PING', { t: Date.now() })

  function connect() {
    shouldReconnect = true
    if (socket && socket.readyState <= WebSocket.OPEN) return
    const ws = new WebSocket(resolveWsUrl())
    socket = ws

    ws.onopen = async () => {
      if(socket!==ws||!shouldReconnect)return
      const wasReconnect = hadConnection
      hadConnection = true
      isConnected.value = true
      reconnectAttempts = 0
      ping()
      if (pingTimer) clearInterval(pingTimer)
      pingTimer = setInterval(ping, 2000)

      if (wasReconnect && (await isStaleBuild())) {
        window.location.reload()
        return
      }
      await router.isReady()
      if(socket!==ws||!shouldReconnect)return
      const session = loadSession()
      const route = router.currentRoute.value
      if(route.name==='practice'||route.name==='solo-party')return
      const routeRoomId = String(route.params.roomId ?? '').toUpperCase()

      // 打開房間頁卻沒有這間房的身分：帶去加入頁
      if (/^\/(host|play)\//.test(route.path) && routeRoomId && session?.roomId !== routeRoomId) {
        router.replace(`/join/${routeRoomId}`).catch(() => {})
        return
      }
      // 在加入頁時不自動接回房主身分（同一台電腦想開玩家分頁）
      if (route.name === 'join' && session?.role === 'host') return
      if (session?.roomId && !(route.name === 'join' && routeRoomId && session.roomId !== routeRoomId)) {
        send('CHECK_ROOM', { roomId: session.roomId, playerId: session.playerId ?? '' })
      }
    }

    ws.onclose = () => {
      if(socket!==ws)return
      isConnected.value = false
      if (pingTimer) clearInterval(pingTimer)
      pingTimer = null
      if (socket !== ws || !shouldReconnect) return
      if (reconnectAttempts >= MAX_RECONNECT) {
        openBlockingDialog('連線已中斷', '和伺服器的連線中斷且無法自動恢復，點「確認」回到首頁。')
        return
      }
      reconnectAttempts += 1
      const delay = Math.min(800 * 1.6 ** (reconnectAttempts - 1), 8000)
      ui.showWarning(`連線中斷，${Math.round(delay / 100) / 10} 秒後重試…`)
      setTimeout(() => {
        if (!isConnected.value && shouldReconnect) connect()
      }, delay)
    }

    ws.onmessage = (event) => {
      if(socket!==ws||router.currentRoute.value.name==='practice')return
      let msg: { type: string; data: any }
      try {
        msg = JSON.parse(event.data)
      } catch {
        return
      }
      handleMessage(msg.type, msg.data ?? {})
    }
  }

  function disconnect() {
    shouldReconnect = false
    closeLinks()
    if(pingTimer)clearInterval(pingTimer)
    pingTimer=null
    socket?.close()
    socket = null
    isConnected.value = false
  }

  function handleMessage(type: string, data: any) {
    if (type === 'PLAYER_INPUT') {
      if (gate.fromServer(data as PlayerInput)) inputHandler?.(data as PlayerInput)
      return
    }
    if (type === 'RTC_SIGNAL') {
      if (directOff || !data.signal) return
      if (room.isHost) void hostLink.onSignal(String(data.playerId), data.signal)
      else void phoneLink.onSignal(data.signal)
      return
    }
    if (type === 'PONG') {
      serverClock.addSample(data.t, data.serverTime, Date.now())
      rtt.value = Math.round(serverClock.rtt)
      return
    }
    if (type === 'LOBBY_HIGHFIVE_RESULT') {
      if (room.status === 'lobby' && data.roomId === room.roomId && highfiveOutcomes.includes(data.outcome)) {
        lobbyHighfiveResult.value = { outcome: data.outcome }
      }
      return
    }
    if (type === 'LOBBY_STATE') {
      if (room.status === 'lobby' && data.lobby) room.applyLobby(data.roomId, data.lobby)
      return
    }
    if (data.snapshot) {
      room.applySnapshot(data.snapshot)
      if (room.isHost) hostLink.retain(room.players.map((p) => p.id))
    }

    switch (type) {
      case 'ROOM_CREATED':
        room.role = 'host'
        room.playerId = ''
        saveSession({ roomId: data.roomId, role: 'host', hostToken: data.hostToken })
        navigate(`/host/${data.roomId}`)
        break
      case 'JOIN_SUCCESS':
        room.role = 'player'
        room.playerId = data.playerId
        room.resumedPlayer = ''
        saveSession({ roomId: data.roomId, role: 'player', playerId: data.playerId, playerToken: data.playerToken })
        startPhoneLink()
        navigate(`/play/${data.roomId}`)
        break
      case 'ROOM_STATUS':
        handleRoomStatus(data)
        break
      case 'REJOIN_SUCCESS': {
        const session = loadSession()
        if (!session || session.roomId !== data.snapshot?.roomId) break
        room.role = data.role
        room.playerId = data.playerId ?? ''
        room.resumedPlayer = room.playerId
        if (data.role === 'host') room.suppressLobbyReplay()
        else startPhoneLink()
        navigate(data.role === 'host' ? `/host/${session.roomId}` : `/play/${session.roomId}`)
        if (data.role === 'host') emit('hostRejoined')
        break
      }
      case 'ROUND_SETTLED':
        room.lastResult = data.result
        break
      case 'CONTROLLER_STATE':
        room.applyControllerState(data.roundId, data.state ?? {})
        break
      case 'PLAYER_CONNECTION':
        emit('playerConnection', data)
        break
      case 'HOST_CONNECTION':
        if (!room.isHost && data.connected) startPhoneLink()
        if (!room.isHost) data.connected ? ui.showSuccess('主畫面已恢復連線') : ui.showWarning('主畫面斷線了，等它回來…')
        break
      case 'SESSION_REPLACED':
        closeLinks()
        openBlockingDialog('已在其他地方接回', '你的身分已經在另一個分頁或裝置上繼續遊戲，這個分頁停止連線。')
        break
      case 'KICKED':
        closeLinks()
        clearSession()
        openBlockingDialog('你已離開房間', '房主把你請出了這個房間。')
        break
      case 'ROOM_CLOSED':
        closeLinks()
        clearSession()
        openBlockingDialog('房間已關閉', data.reason || '這個房間已經結束了。')
        break
      case 'ERROR':
        handleError(data)
        break
    }
    if (ROUND_EVENTS.has(type)) emit('room', { type, data })
  }

  function handleRoomStatus(data: any) {
    const fallback = pendingJoin
    pendingJoin = null
    const session = loadSession()
    if (!session) return
    if (fallback && (!data.exists || !data.playerExists)) {
      clearSession()
      room.reset()
      send('JOIN_ROOM', fallback)
      return
    }
    if (!data.exists) {
      // 房間不存在（例如伺服器重啟或部署清掉了房間）：不再停在對話框，直接回首頁。
      clearSession()
      room.reset()
      if (/^\/(host|play|join)\//.test(router.currentRoute.value.path)) {
        ui.showWarning('房間已經不存在，已回到首頁')
        navigate('/')
      }
      return
    }
    if (session.role === 'player' && (!data.playerExists || data.kicked)) {
      clearSession()
      room.reset()
      if (/^\/play\//.test(router.currentRoute.value.path)) {
        if (data.kicked) openBlockingDialog('已離開房間', '你已經不在這個房間裡了，請重新加入。')
        // 房間還在、只是自己的身分沒了：走正常加入流程。
        else router.replace(`/join/${session.roomId}`).catch(() => {})
      }
      return
    }
    send('REJOIN_ROOM', {
      roomId: session.roomId,
      playerId: session.playerId ?? '',
      playerToken: session.playerToken ?? '',
      hostToken: session.hostToken ?? '',
      liveRoundId: session.role === 'host' ? liveRoundProvider?.() ?? '' : '',
    })
  }

  function handleError(data: any) {
    const quiet = ['STALE_ROUND'] // 結算重送時的過期回應不必打擾使用者
    if (!quiet.includes(data.code)) ui.showError(data.message || '發生錯誤')
    if (['BAD_TOKEN', 'KICKED', 'ROOM_NOT_FOUND'].includes(data.code) && !room.snapshot) {
      clearSession()
      room.reset()
    }
    emit('error', data)
  }

  // ── 對外動作 ─────────────────────────────────────────
  const createRoom = (hostName: string) => {
    closeLinks()
    clearSession()
    room.reset()
    sendOrWarn('CREATE_ROOM', { hostName })
  }

  /** 這台裝置之前就在這間房時，先走接回流程，接不回來才以新玩家加入（沿用 beauty-game） */
  const joinRoom = (roomId: string, playerName = '', character = '') => {
    const id = roomId.toUpperCase()
    const session = loadSession()
    if (session?.role === 'player' && session.roomId === id && session.playerId) {
      pendingJoin = { roomId: id, playerName, character }
      sendOrWarn('CHECK_ROOM', { roomId: id, playerId: session.playerId })
      return
    }
    clearSession()
    room.reset()
    sendOrWarn('JOIN_ROOM', { roomId: id, playerName, character })
  }

  const leaveRoom = () => {
    send('LEAVE_ROOM')
    closeLinks()
    clearSession()
    room.reset()
    navigate('/')
  }

  return {
    isConnected,
    rtt,
    lobbyHighfiveResult,
    blockingDialog,
    connect,
    disconnect,
    acknowledgeDialog,
    send,
    sendOrWarn,
    createRoom,
    joinRoom,
    leaveRoom,
    setInputHandler,
    setLiveRoundProvider,
    directCount,
  }
})
