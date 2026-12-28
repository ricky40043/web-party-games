import { serverClock } from './clock'
import { rhythmEventServerTime } from './rhythm-clock'

const SEQUENCE_KEY = 'wpg.inputSequence'
/** 一次向儲存空間預訂這麼多號，連續輸入（每秒 25 筆）就不必每筆都寫 */
const SEQUENCE_BLOCK = 100
/** 瀏覽器禁用儲存空間時的備援：至少同一個分頁內重建發送器不會倒退 */
let memorySequence = ''

function storedSequence(roundId: string) {
  let raw: string | null = memorySequence
  try {
    raw = localStorage.getItem(SEQUENCE_KEY) ?? raw
  } catch {
    // 用記憶體裡的那份
  }
  const at = raw.lastIndexOf(':')
  const seq = Number(raw.slice(at + 1))
  return raw.slice(0, at) === roundId && Number.isSafeInteger(seq) && seq > 0 ? seq : 0
}

function reserveSequence(roundId: string, upTo: number) {
  memorySequence = `${roundId}:${upTo}`
  try {
    localStorage.setItem(SEQUENCE_KEY, memorySequence)
  } catch {
    // 記憶體那份仍有效
  }
}

export type SendFn = (type: string, data: Record<string, unknown>) => void

/**
 * 手機端送出遊戲輸入：
 * - 離散事件（按鍵、揮動）立即送、序號保序
 * - 同一回合的序號只增不減：伺服器會拒收比上次小的序號，手機重新整理或重連後必須接著往上數
 * - 連續狀態（搖桿、傾斜、拖曳）25 Hz 送最新的一筆，新的覆蓋舊的；
 *   狀態沒變就不送，但非零狀態每 250ms 補送一次當心跳（主畫面 500ms 沒更新就視為放開）
 */
export class InputSender {
  private seq = 0
  private reserved = 0
  private latest: { type: string; data: Record<string, unknown> } | null = null
  private lastSentJson = ''
  private lastSentAt = 0
  private timer: ReturnType<typeof setInterval> | null = null
  sent = 0

  constructor(
    private gameId: string,
    private roundId: string,
    private send: SendFn,
    private hz = 25,
    private clock = serverClock,
  ) {}

  private emit(type: string, data: Record<string, unknown>, continuous: boolean, eventTime?: number) {
    if (this.seq >= this.reserved) {
      this.seq = Math.max(this.seq, storedSequence(this.roundId))
      this.reserved = this.seq + SEQUENCE_BLOCK
      reserveSequence(this.roundId, this.reserved)
    }
    this.seq += 1
    this.sent += 1
    this.send('GAME_INPUT', {
      gameId: this.gameId,
      roundId: this.roundId,
      sequenceNumber: this.seq,
      timestamp: rhythmEventServerTime(this.clock.now(), eventTime),
      inputType: type,
      continuous,
      inputData: data,
    })
  }

  discrete(type: string, data: Record<string, unknown> = {}, eventTime?: number) {
    this.emit(type, data, false, eventTime)
  }

  continuous(type: string, data: Record<string, unknown>) {
    this.latest = { type, data }
    if (!this.timer) this.timer = setInterval(() => this.flush(), 1000 / this.hz)
  }

  /** 立即把最新連續狀態送出（例如放開搖桿時歸零要馬上到） */
  flush(force = false) {
    if (!this.latest) return
    const json = JSON.stringify(this.latest)
    const now = Date.now()
    const isZero = Object.values(this.latest.data).every((v) => v === 0)
    if (!force && json === this.lastSentJson && (isZero || now - this.lastSentAt < 250)) return
    this.emit(this.latest.type, this.latest.data, true)
    this.lastSentJson = json
    this.lastSentAt = now
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.latest = null
  }
}
