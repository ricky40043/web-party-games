import type { PlayerInput } from './types'

/**
 * 手機 ↔ 主畫面直連（WebRTC DataChannel）。
 *
 * 只是「比較快的第二條路」：手機每則輸入照樣走伺服器，另外再從直連送一份，主畫面以序號去重、先到先用。
 * 直連建不起來或中途斷掉，伺服器那份會補上，玩家不會漏按。
 * 對方是誰由伺服器轉送信令時蓋上（playerId），不採信直連訊息裡的任何身分欄位。
 */
export interface DirectSignal {
  /** 一次連線嘗試的代號，用來丟掉上一次嘗試晚到的回覆 */
  sid: string
  kind: 'offer' | 'answer'
  sdp: string
}

/** 同一個 Wi-Fi 用不到 STUN；手機走行動網路時才靠它找到對外位址 */
const RTC_CONFIG: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] }
const GATHER_MS = 1500
const OPEN_MS = 10_000
const HEARTBEAT_MS = 2000
const DEAD_MS = 7000
const RETRY_MS = [2000, 5000, 15_000, 60_000]
const MAX_MESSAGE = 4096
const MAX_INPUT_DATA = 1024

export const directSupported = () => typeof RTCPeerConnection !== 'undefined'

/** 等候選位址收集完再一次送出，信令只要一來一回，不會撞到伺服器限速 */
function gathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      pc.removeEventListener('icegatheringstatechange', check)
      resolve()
    }
    const check = () => pc.iceGatheringState === 'complete' && done()
    const timer = setTimeout(done, GATHER_MS)
    pc.addEventListener('icegatheringstatechange', check)
  })
}

function parse(raw: unknown): any {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/** 手機端：主動連主畫面，斷了自動重試 */
export class DirectPhone {
  private pc: RTCPeerConnection | null = null
  private channel: RTCDataChannel | null = null
  private sid = ''
  private attempts = 0
  private wanted = false
  private heard = 0
  private retry: ReturnType<typeof setTimeout> | undefined
  private beat: ReturnType<typeof setInterval> | undefined
  private roundId = ''
  private roundDirect = false

  constructor(private signal: (s: DirectSignal) => void) {}

  get open() {
    return this.channel?.readyState === 'open'
  }

  start() {
    if (!directSupported()) return
    this.wanted = true
    this.attempts = 0
    if (!this.open) void this.dial()
  }

  stop() {
    this.wanted = false
    this.teardown()
  }

  /**
   * 整個回合固定用同一種送法：第一則輸入時直連沒開，這回合就只走伺服器。
   * 否則中途切換時，直連的新輸入會超車還在路上的舊輸入，舊的那幾下會被當成過期而遺失。
   */
  sendInput(data: Record<string, unknown>) {
    if (data.roundId !== this.roundId) {
      this.roundId = String(data.roundId)
      this.roundDirect = this.open
    }
    if (!this.roundDirect || !this.open) {
      this.roundDirect = false
      return
    }
    try {
      this.channel!.send(JSON.stringify({ input: data }))
    } catch {
      this.roundDirect = false
    }
  }

  async onSignal(s: DirectSignal) {
    if (s.kind !== 'answer' || s.sid !== this.sid || this.pc?.signalingState !== 'have-local-offer') return
    await this.pc.setRemoteDescription({ type: 'answer', sdp: s.sdp }).catch(() => this.fail())
  }

  private async dial() {
    this.teardown()
    const sid = (this.sid = Math.random().toString(36).slice(2))
    try {
      const pc = (this.pc = new RTCPeerConnection(RTC_CONFIG))
      const ch = (this.channel = pc.createDataChannel('input'))
      this.retry = setTimeout(() => this.fail(sid), OPEN_MS)
      ch.onopen = () => {
        if (this.sid !== sid) return
        clearTimeout(this.retry)
        this.attempts = 0
        this.heard = performance.now()
        this.beat = setInterval(() => {
          if (performance.now() - this.heard > DEAD_MS) this.fail(sid)
          else if (this.open) ch.send('{"ping":1}')
        }, HEARTBEAT_MS)
      }
      ch.onmessage = () => (this.heard = performance.now())
      ch.onclose = () => this.fail(sid)
      pc.onconnectionstatechange = () => pc.connectionState === 'failed' && this.fail(sid)
      await pc.setLocalDescription(await pc.createOffer())
      await gathered(pc)
      if (this.sid === sid) this.signal({ sid, kind: 'offer', sdp: pc.localDescription!.sdp })
    } catch {
      this.fail(sid)
    }
  }

  private fail(sid = this.sid) {
    if (sid !== this.sid) return
    this.teardown()
    if (!this.wanted) return
    this.retry = setTimeout(() => void this.dial(), RETRY_MS[Math.min(this.attempts++, RETRY_MS.length - 1)])
  }

  private teardown() {
    this.sid = ''
    clearTimeout(this.retry)
    clearInterval(this.beat)
    this.channel?.close()
    this.pc?.close()
    this.channel = this.pc = null
  }
}

/** 主畫面端：接受每位玩家的連線 */
export class DirectHost {
  private peers = new Map<string, { sid: string; pc: RTCPeerConnection; channel?: RTCDataChannel }>()

  constructor(
    private signal: (playerId: string, s: DirectSignal) => void,
    private onInput: (playerId: string, data: unknown) => void,
  ) {}

  get openCount() {
    return [...this.peers.values()].filter((p) => p.channel?.readyState === 'open').length
  }

  async onSignal(playerId: string, s: DirectSignal) {
    if (s.kind !== 'offer' || !directSupported()) return
    this.close(playerId)
    const pc = new RTCPeerConnection(RTC_CONFIG)
    const peer: { sid: string; pc: RTCPeerConnection; channel?: RTCDataChannel } = { sid: s.sid, pc }
    this.peers.set(playerId, peer)
    const current = () => this.peers.get(playerId) === peer
    pc.onconnectionstatechange = () => pc.connectionState === 'failed' && current() && this.close(playerId)
    pc.ondatachannel = ({ channel }) => {
      peer.channel = channel
      channel.onmessage = (e) => {
        if (!current()) return
        const msg = parse(e.data)
        if (msg?.ping) channel.send('{"pong":1}')
        else if (msg?.input) this.onInput(playerId, msg.input)
      }
      channel.onclose = () => current() && this.close(playerId)
    }
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: s.sdp })
      await pc.setLocalDescription(await pc.createAnswer())
      await gathered(pc)
      if (current()) this.signal(playerId, { sid: s.sid, kind: 'answer', sdp: pc.localDescription!.sdp })
    } catch {
      if (current()) this.close(playerId)
    }
  }

  /** 被踢或離開的玩家，直連要跟著關 */
  retain(playerIds: string[]) {
    for (const id of [...this.peers.keys()]) if (!playerIds.includes(id)) this.close(id)
  }

  closeAll() {
    this.retain([])
  }

  private close(playerId: string) {
    const peer = this.peers.get(playerId)
    this.peers.delete(playerId)
    peer?.channel?.close()
    peer?.pc.close()
  }
}

export interface DirectRound {
  roundId: string
  gameId: string
  phase: string
  roster: string[] | null
}

/**
 * 主畫面收輸入的唯一入口：兩條路的同一則輸入只放行一次。
 * 直連不經過伺服器，所以伺服器 AcceptInput 的檢查與限速在這裡要再做一次；
 * 沒通過的不記序號，之後伺服器認可的那一份仍然收得到。
 */
export class InputGate {
  private roundId = ''
  private last = new Map<string, number>()
  private buckets = new Map<string, { tokens: number; at: number }>()

  /** 伺服器轉來的：已驗證，只需去重 */
  fromServer(input: PlayerInput): boolean {
    return this.claim(input)
  }

  fromDirect(playerId: string, raw: unknown, round: DirectRound | null, connected: boolean, serverNow: number): PlayerInput | null {
    const d = raw as Partial<PlayerInput> | null
    if (!d || typeof d !== 'object' || !round || !connected) return null
    if (round.phase !== 'playing' || d.roundId !== round.roundId || d.gameId !== round.gameId || !round.roster?.includes(playerId)) return null
    if (!Number.isSafeInteger(d.sequenceNumber) || typeof d.inputType !== 'string' || !d.inputType) return null
    if (JSON.stringify(d.inputData ?? null).length > MAX_INPUT_DATA) return null
    const continuous = d.continuous === true
    const input: PlayerInput = {
      playerId,
      gameId: round.gameId,
      roundId: round.roundId,
      sequenceNumber: d.sequenceNumber!,
      timestamp: Number(d.timestamp),
      serverTs: serverNow,
      inputType: d.inputType,
      continuous,
      inputData: d.inputData,
    }
    if (this.stale(input) || !this.allow(playerId, continuous, serverNow)) return null
    this.claim(input)
    return input
  }

  private stale(input: PlayerInput) {
    return input.roundId === this.roundId && input.sequenceNumber <= (this.last.get(input.playerId) ?? 0)
  }

  private claim(input: PlayerInput) {
    if (this.stale(input)) return false
    if (input.roundId !== this.roundId) {
      this.roundId = input.roundId
      this.last.clear()
    }
    this.last.set(input.playerId, input.sequenceNumber)
    return true
  }

  /** 與 backend/internal/ws/client.go 的 limDiscrete / limContinuous 相同 */
  private allow(playerId: string, continuous: boolean, now: number) {
    const [rate, burst] = continuous ? [40, 60] : [30, 40]
    const key = `${continuous}:${playerId}`
    const b = this.buckets.get(key) ?? { tokens: burst, at: now }
    b.tokens = Math.min(burst, b.tokens + (Math.max(0, now - b.at) / 1000) * rate)
    b.at = now
    this.buckets.set(key, b)
    if (b.tokens < 1) return false
    b.tokens -= 1
    return true
  }
}
