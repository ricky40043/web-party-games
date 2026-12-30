import type { RhythmMusic } from './rhythm-music'
import type { RhythmClockSample, RhythmFeedback, RhythmTone } from './rhythm-clock'
import type { RhythmCalibrationState } from './rhythm-calibration'
import type { CatalogEntry, ControllerType } from '@/catalog'
import type { PhoneVisual } from './phone-visual'

/** 本回合的一位玩家（順序固定，可當車道編號） */
export interface RosterPlayer {
  id: string
  name: string
  avatar: string
  color: string // 顏色 id，例如 red
  hex: string // 對應的色碼
  character: string
  emoji: string // 角色 emoji
}

/** 主畫面收到的一則玩家輸入（已通過伺服器驗證） */
export interface PlayerInput<T = any> {
  playerId: string
  gameId: string
  roundId: string
  sequenceNumber: number
  timestamp: number // 玩家端換算成伺服器時鐘的毫秒
  serverTs: number // 伺服器收到的時間
  inputType: string
  continuous: boolean
  inputData: T
}

export interface GameResult {
  /** 每位名單內玩家的原始分數；缺的人視為最差 */
  scores: Record<string, number>
  lowerIsBetter?: boolean
  /** 團隊遊戲：playerId → teamId */
  teams?: Record<string, string>
  /** 結果畫面顯示用，例如「12.3 m」 */
  details?: Record<string, string>
}

export interface MiniGame {
  initialize(): void | Promise<void>
  loadAssets?(): Promise<void>
  /** 選填：倒數結束後、音樂開始前要等的條件（例如所有人把手機打橫）。等待期間 onPlayerInput 仍會收到輸入。 */
  beforeStart?(): Promise<void>
  start(): void
  onPlayerInput(input: PlayerInput): void
  /** dt：秒；now：遊戲時間（秒，暫停時不前進） */
  update(dt: number, now: number): void
  pause(): void
  resume(): void
  onPlayerDisconnected(playerId: string): void
  onPlayerReconnected?(playerId: string): void
  getResult(): GameResult | null
  destroy(): void
}

/** 手機控制器設定。主畫面可在遊戲中用 ctx.sendToPlayers 覆寫部分欄位 */
export interface ControllerButton {
  id: string
  label: string
  color?: string
  /** 選填：小字說明 */
  hint?: string
}

export interface ControllerConfig {
  type: ControllerType
  /** single-button / hold-release 的按鈕文字 */
  label?: string
  /** multi-button 的按鈕 */
  buttons?: ControllerButton[]
  /** 指定時改用四方向滑動面板，按此間隔持續送出既有 press 事件（毫秒） */
  swipeRepeatMs?: number
  /** multi-button 的欄數 */
  columns?: number
  /** touchpad 模式 */
  mode?: 'crank' | 'grid' | 'free'
  rows?: number
  cols?: number
  /** Dedicated circular laundry rhythm controller. */
  laundryRing?: boolean
  /** Dedicated rotation-control space rhythm cockpit. */
  voyageRoll?: boolean
  /** SnowCraft dual-touch movement and slingshot. */
  snowSling?: boolean
  /** 3D Kart third-person chase camera controller. */
  kartChase?: boolean
  /** 303 2種人連線版專屬控制器 */
  twoTypesPad?: boolean
  /** 304 誰是臥底專屬私密底牌控制器 */
  spyPad?: boolean
  /** 305 你畫我猜專屬畫布與描述者控制器 */
  drawGuessPad?: boolean
  /** 306 今日我最美專屬拍照上傳控制器 */
  beautyCam?: boolean
  /** 307 1A2B 猜數字競技場 */
  arena1a2bPad?: boolean
  /** 308 多人賓果大作戰 */
  partyBingoPad?: boolean
  /** 309 限時記憶大挑戰 */
  memoryFlashPad?: boolean
  /** 310 冷知識大挑戰 */
  triviaKingPad?: boolean
  /** 311 終極密碼 */
  ultimateCodePad?: boolean
  /** 312 多人 2048 競速 */
  battle2048Pad?: boolean
  /** 313 你問我答對決 */
  qaDuelPad?: boolean
  /** 314 定時炸彈（口頭／打字雙模式） */
  timeBombPad?: boolean
  /** 315 節奏接龍（口頭／打字雙模式） */
  rhythmChainPad?: boolean
  /** 316 注音挑戰（口頭／打字雙模式） */
  bopomofoPad?: boolean
  /** 317 詞語接龍（口頭／打字雙模式） */
  wordChainPad?: boolean
  /** rhythm 的軌道數 */
  lanes?: number
  /** swing：要偵測的方向（預設 down） */
  swingDirection?: 'down' | 'up' | 'forward' | 'any'
  /** Rhythm swing games use an immediate tap for the touch fallback. */
  rhythmTap?: boolean
  /** joystick：是否顯示主要動作鍵（送出 press id:'a'） */
  actionButton?: string
  /** joystick：是否顯示次要獨立動作鍵（送出 press id:'b'，例如獨立防禦盾牌鍵） */
  secondaryActionButton?: string
  /** 揮動類遊戲顯示安全提示 */
  safetyNotice?: boolean
}

/** CONTROLLER_STATE：主畫面送給手機的即時狀態（由遊戲自訂，以下是控制器認得的欄位） */
export interface ControllerState {
  prompt?: string
  buttons?: ControllerButton[]
  locked?: boolean
  /** 僅當前玩家可見的 2D 狀態；不得包含隱藏答案 */
  phoneVisual?: PhoneVisual | null
  rhythmClock?: RhythmClockSample
  rhythmCalibrate?: RhythmCalibrationState | null
  feedback?: RhythmFeedback | null
  /** 個人即時分數或狀態文字 */
  score?: string
  /** 只讓某些按鈕可按 */
  enabled?: string[]
  /** touchpad grid 的格子數 */
  rows?: number
  cols?: number
  /** 302 泡泡卡丁車手機端 3D 追尾視角即時狀態 */
  kartView?: {
    selfId: string
    palette: { id: string; hex: string; roster?: RosterPlayer }[]
    snap: unknown
  }
  /** 303 2種人連線版手機視圖 */
  twoTypesView?: unknown
  /** 304 誰是臥底私密手機視圖 */
  spyView?: unknown
  /** 305 你畫我猜手機視圖 */
  drawGuessView?: unknown
  /** 306 今日我最美手機視圖 */
  beautyView?: unknown
  /** 307 1A2B 猜數字競技場手機視圖 */
  arena1a2bView?: unknown
  /** 308 多人賓果大作戰手機視圖 */
  partyBingoView?: unknown
  /** 309 限時記憶大挑戰手機視圖 */
  memoryFlashView?: unknown
  /** 310 冷知識大挑戰手機視圖 */
  triviaKingView?: unknown
  /** 311 終極密碼手機視圖 */
  ultimateCodeView?: unknown
  /** 312 多人 2048 競速手機視圖 */
  battle2048View?: unknown
  /** 313 你問我答對決手機視圖 */
  qaDuelView?: unknown
  /** 314 定時炸彈手機視圖 */
  timeBombView?: unknown
  /** 315 節奏接龍手機視圖 */
  rhythmChainView?: unknown
  /** 316 注音挑戰手機視圖 */
  bopomofoView?: unknown
  /** 317 詞語接龍手機視圖 */
  wordChainView?: unknown
  [key: string]: unknown
}

export interface GameDefinition {
  gameId: string
  instructions: string[]
  thumbnail: string
  controller: ControllerConfig
  scoring: { lowerIsBetter?: boolean; unit?: string }
  create: (ctx: GameContext) => MiniGame
}

/** 未收到設定時以空物件產生通用說明，請勿在這時假設已選了預設值。 */
export type RoundInstructions = (options: Readonly<Partial<Record<string, number>>>) => string[]
export type ResolvedGame = GameDefinition & {
  meta: CatalogEntry
  instructionsForOptions?: RoundInstructions
}

export interface Canvas2D {
  canvas: HTMLCanvasElement
  g: CanvasRenderingContext2D
  width: number // 1920
  height: number // 1080
}

export interface GameAudio {
  beep(freq: number, duration?: number, type?: OscillatorType, volume?: number): void
  hit(): void
  success(): void
  fail(): void
  tick(): void
  whoosh(): void
  countdown(step?: number): void
  go(): void
  score(): void
  finish(): void
  victory(): void
  /**
   * 背景音樂：每局依情緒或 BPM 挑選站上真實歌曲並對齊響度循環播放（載不到才用合成曲）。
   * needKey：只挑調性清楚的歌（遊戲要跟著音樂唱歌時用）。
   * mood：強制指定情緒池；volume：額外音量倍率（如社交聊天遊戲傳 0.44）。
   */
  startBgm(bpm?: number, opts?: { needKey?: boolean; mood?: 'chill' | 'party' | 'groove' | 'intense'; volume?: number }): void
  /** 背景音樂目前播到第幾拍（從歌曲第一拍算、含小數）、速度與關係大調主音（0＝C）；沒在播時回傳 null */
  bgmBeat?(): { bpm: number; beat: number; major: number } | null
  /** 平滑閃避背景音樂音量倍率（0～1），避免角色真人歌聲與背景音樂打架 */
  setBgmDuck?(factor: number, rampSec?: number): void
  /** 取得共用 Web Audio 輸出節點（沿用全域音量／靜音與 close() 釋放） */
  getOutputNode?(): { ac: AudioContext; destination: GainNode } | null
  stopBgm(): void
  pauseBgm(): void
  resumeBgm(): void
  setRhythmTrack?(tones: readonly RhythmTone[]): void
  /** 合成歌聲（母音 a／o／e、含顫音），角色唱歌用 */
  sing?(freq: number, duration: number, volume?: number, vowel?: 'a' | 'o' | 'e'): void
}

export interface GameContext {
  readonly gameId: string
  readonly roundId: string
  readonly practice: boolean
  readonly practiceCalibrated?: Set<string>
  /** Real seconds per logical gameplay second; defaults to 1. */
  readonly timeScale?: number
  readonly options?: Readonly<Record<string, number>>
  readonly players: RosterPlayer[]
  readonly stage: HTMLElement
  duration: number
  readonly random: () => number
  /** 依 id 取玩家 */
  player(id: string): RosterPlayer | undefined
  /** 輸入發生的時間（遊戲倍率校正的 ms）；原始時間不可信時退回 serverTs 再轉換 */
  inputTime(input: PlayerInput): number
  /** 倍率校正的時鐘（ms）；暫停仍走時，供遊戲既有補償邏輯使用 */
  now(): number
  /** 遊戲時間（秒，暫停不前進） */
  gameTime(): number
  createCanvas(): Canvas2D
  sendToPlayers(state: ControllerState, targets?: string[]): void
  /** 遊戲時間 sec 秒後執行（暫停時也暫停），destroy 時自動取消 */
  after(sec: number, fn: () => void): () => void
  setTimeout(fn: () => void, ms: number): number
  setInterval(fn: () => void, ms: number): number
  addListener<K extends keyof WindowEventMap>(target: EventTarget, type: K | string, fn: (e: any) => void): void
  requestFrame(fn: (t: number) => void): number
  music?: RhythmMusic
  readonly audio: GameAudio
  /** 遊戲提早結束（之後 getResult 會被讀取） */
  end(): void
}
