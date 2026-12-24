import promptsData from './prompts.json'
import type { GameResult, RosterPlayer } from '@/sdk/types'

export interface DrawPrompt {
  name: string
  aliases: string[]
  svg: string
}

export interface InkStroke {
  id: number
  c: string
  w: number
  pts: number[]
}

export interface GuessEntry {
  id: number
  playerId: string
  name: string
  group?: string
  text?: string
  correct: boolean
  byJudge?: boolean
  points?: number
}

export interface DrawGuessOptions {
  teamMode: number // 0 = 個人賽, 1 = 分組賽
  rounds: number
  turnSeconds: number
}

export type DrawGuessPhase = 'drawing' | 'reveal' | 'finished'

export interface DrawGuessPlayerView {
  phase: DrawGuessPhase
  seq: number
  turnNumber: number
  totalRounds: number
  teamMode: boolean
  myGroup?: string
  role: 'describer' | 'drawer'
  describerId: string
  describerName: string
  remainingSec: number
  answer: string | null
  answerSvg: string | null
  correctIds: string[]
  alreadyCorrect: boolean
  score: number
  skips: number
  guesses: GuessEntry[]
  drawers: { id: string; name: string; hex: string; group?: string; correct: boolean }[]
}

export const DRAW_PROMPTS: DrawPrompt[] = promptsData as DrawPrompt[]

/** 將 prompts.json 內層幾何元素包成完整可渲染 SVG */
export function wrapPromptSvg(svg: string): string {
  const trimmed = (svg ?? '').trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('<svg')) return trimmed
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%" fill="none" stroke="#1f2a24" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${trimmed}</svg>`
}

export const INK_PALETTE = [
  '#1f2a24',
  '#e4572e',
  '#2e86de',
  '#2fa24f',
  '#f2b705',
  '#8e44ad',
  '#ffffff',
] as const

const PALETTE_SET = new Set<string>(INK_PALETTE)
export const CANVAS_SIZE = 1000
export const MAX_STROKES = 800
export const MAX_INK_INTS = 60000
export const MAX_FEED = 80
export const MAX_CHUNK_INTS = 120
export const GUESS_COOLDOWN_MS = 600

/** 全形轉半形、小寫、「臺」→「台」、只留字母與數字 */
export function normalizeGuess(input: string): string {
  let out = ''
  for (const ch of input.toLowerCase()) {
    let code = ch.charCodeAt(0)
    if (code >= 0xff01 && code <= 0xff5e) {
      code -= 0xfee0
    }
    const normalized = String.fromCharCode(code).toLowerCase()
    const mapped = normalized === '臺' ? '台' : normalized
    if (/[\p{L}\p{N}]/u.test(mapped)) {
      out += mapped
    }
  }
  return out
}

export function matchesPrompt(prompt: DrawPrompt, guess: string): boolean {
  const g = normalizeGuess(guess)
  if (!g) return false
  if (g === normalizeGuess(prompt.name)) return true
  return (prompt.aliases ?? []).some((a) => g === normalizeGuess(a))
}

export function normalizeDrawOptions(raw?: Partial<DrawGuessOptions>): DrawGuessOptions {
  const teamMode = raw?.teamMode ? 1 : 0
  const rounds = Math.max(1, Math.min(20, Math.round(raw?.rounds ?? 4)))
  const turnSeconds = Math.max(30, Math.min(240, Math.round(raw?.turnSeconds ?? 90)))
  return { teamMode, rounds, turnSeconds }
}

interface PlayerState {
  player: RosterPlayer
  group?: string
  score: number
  described: number
  online: boolean
  strokes: InkStroke[]
  inkInts: number
  inkTick: number
  lastGuessMs: number
}

export class DrawGuessEngine {
  readonly opts: DrawGuessOptions
  readonly rng: () => number
  readonly bank: DrawPrompt[]
  private states = new Map<string, PlayerState>()
  private order: string[] = []
  private deck: number[] = []
  private deckPos = 0

  phase: DrawGuessPhase = 'drawing'
  seq = 0
  turnNumber = 0
  describerId = ''
  currentPrompt: DrawPrompt
  remainingSec = 90
  revealTimer = 0
  skips = 0
  correctIds: string[] = []
  guesses: GuessEntry[] = []
  private guessSeq = 0
  private groupCursor = 0

  constructor(
    players: RosterPlayer[],
    opts?: Partial<DrawGuessOptions>,
    rng: () => number = Math.random,
    bank: DrawPrompt[] = DRAW_PROMPTS,
  ) {
    this.opts = normalizeDrawOptions(opts)
    this.rng = rng
    this.bank = bank.length > 0 ? bank : DRAW_PROMPTS
    players.forEach((player, idx) => {
      this.order.push(player.id)
      this.states.set(player.id, {
        player,
        group: this.opts.teamMode ? (idx % 2 === 0 ? 'A組' : 'B組') : undefined,
        score: 0,
        described: 0,
        online: true,
        strokes: [],
        inkInts: 0,
        inkTick: 0,
        lastGuessMs: -Infinity,
      })
    })
    this.currentPrompt = this.bank[0]
    this.beginTurn(1)
  }

  private drawPrompt(): DrawPrompt {
    if (this.deckPos >= this.deck.length) {
      const fresh = this.bank.map((_, i) => i)
      for (let i = fresh.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1))
        ;[fresh[i], fresh[j]] = [fresh[j], fresh[i]]
      }
      this.deck = fresh
      this.deckPos = 0
    }
    return this.bank[this.deck[this.deckPos++]]
  }

  private pickDescriber(): string {
    const active = this.order
      .map((id) => this.states.get(id)!)
      .filter((s) => s.online)
    let pool = active.length > 0 ? active : this.order.map((id) => this.states.get(id)!)
    if (this.opts.teamMode && pool.length > 1) {
      const targetGroup = this.groupCursor % 2 === 0 ? 'A組' : 'B組'
      const teamPool = pool.filter((s) => s.group === targetGroup)
      if (teamPool.length > 0) pool = teamPool
      this.groupCursor++
    }
    let minDescribed = Infinity
    for (const s of pool) if (s.described < minDescribed) minDescribed = s.described
    const candidates = pool.filter((s) => s.described === minDescribed)
    return candidates[Math.floor(this.rng() * candidates.length)]?.player.id ?? this.order[0]
  }

  clearAllInk() {
    for (const s of this.states.values()) {
      s.strokes = []
      s.inkInts = 0
      s.inkTick++
    }
  }

  beginTurn(number: number) {
    this.seq++
    this.turnNumber = number
    this.phase = 'drawing'
    this.describerId = this.pickDescriber()
    const d = this.states.get(this.describerId)
    if (d) d.described++
    this.currentPrompt = this.drawPrompt()
    this.remainingSec = this.opts.turnSeconds
    this.revealTimer = 0
    this.skips = 0
    this.correctIds = []
    this.guesses = []
    this.clearAllInk()
  }

  skipPrompt(): boolean {
    if (this.phase !== 'drawing' || this.correctIds.length > 0) return false
    this.seq++
    this.clearAllInk()
    this.currentPrompt = this.drawPrompt()
    this.skips++
    this.guesses = []
    this.remainingSec = this.opts.turnSeconds
    return true
  }

  setOnline(playerId: string, online: boolean) {
    const s = this.states.get(playerId)
    if (!s) return
    s.online = online
    if (!online && this.phase === 'drawing' && this.everyoneCorrect()) {
      this.reveal()
    }
  }

  strokesOf(playerId: string): InkStroke[] {
    return this.states.get(playerId)?.strokes ?? []
  }

  inkTickOf(playerId: string): number {
    return this.states.get(playerId)?.inkTick ?? 0
  }

  scoreOf(playerId: string): number {
    return this.states.get(playerId)?.score ?? 0
  }

  groupOf(playerId: string): string | undefined {
    return this.states.get(playerId)?.group
  }

  addInk(playerId: string, seq: number, strokeId: number, color: string, width: number, pts: number[]): boolean {
    if (this.phase !== 'drawing' || seq !== this.seq) return false
    if (playerId === this.describerId) return false
    const st = this.states.get(playerId)
    if (!st) return false
    if (!Array.isArray(pts) || pts.length === 0 || pts.length % 2 !== 0 || pts.length > MAX_CHUNK_INTS * 2) return false
    const cleanPts: number[] = []
    for (const raw of pts) {
      const v = Math.round(Number(raw))
      if (!Number.isFinite(v) || v < 0 || v > CANVAS_SIZE) return false
      cleanPts.push(v)
    }
    if (st.inkInts + cleanPts.length > MAX_INK_INTS) return false

    let last = st.strokes[st.strokes.length - 1]
    if (!last || last.id !== strokeId) {
      if (last && strokeId < last.id) return false
      if (st.strokes.length >= MAX_STROKES) return false
      if (!PALETTE_SET.has(color) || !Number.isFinite(width) || width < 4 || width > 80) return false
      last = { id: strokeId, c: color, w: Math.round(width), pts: [] }
      st.strokes.push(last)
    }
    last.pts.push(...cleanPts)
    st.inkInts += cleanPts.length
    st.inkTick++
    return true
  }

  editInk(playerId: string, seq: number, op: 'undo' | 'clear'): boolean {
    if (this.phase !== 'drawing' || seq !== this.seq) return false
    if (playerId === this.describerId) return false
    const st = this.states.get(playerId)
    if (!st) return false
    if (op === 'clear') {
      st.strokes = []
      st.inkInts = 0
      st.inkTick++
      return true
    }
    if (op === 'undo' && st.strokes.length > 0) {
      const popped = st.strokes.pop()!
      st.inkInts = Math.max(0, st.inkInts - popped.pts.length)
      st.inkTick++
      return true
    }
    return false
  }

  private addFeed(entry: Omit<GuessEntry, 'id'>) {
    this.guessSeq++
    this.guesses.push({ ...entry, id: this.guessSeq })
    if (this.guesses.length > MAX_FEED) {
      this.guesses = this.guesses.slice(this.guesses.length - MAX_FEED)
    }
  }

  private markCorrect(playerId: string, byJudge: boolean) {
    const st = this.states.get(playerId)!
    this.correctIds.push(playerId)
    const describer = this.states.get(this.describerId)
    let points = 3
    let bonus = 2
    if (!this.opts.teamMode) {
      points = Math.max(1, 4 - this.correctIds.length)
      bonus = this.correctIds.length === 1 ? 1 : 0
    }
    st.score += points
    if (describer) describer.score += bonus
    this.addFeed({
      playerId,
      name: st.player.name,
      group: st.group,
      correct: true,
      byJudge,
      points,
    })
    if (this.opts.teamMode || this.everyoneCorrect()) {
      this.reveal()
    }
  }

  private everyoneCorrect(): boolean {
    const drawers = [...this.states.values()].filter((s) => s.player.id !== this.describerId && s.online)
    if (drawers.length === 0) return false
    return drawers.every((s) => this.correctIds.includes(s.player.id))
  }

  submitGuess(playerId: string, rawText: string, nowMs: number): { accepted: boolean; correct: boolean } {
    if (this.phase !== 'drawing') return { accepted: false, correct: false }
    if (playerId === this.describerId) return { accepted: false, correct: false }
    const st = this.states.get(playerId)
    if (!st || this.correctIds.includes(playerId)) return { accepted: false, correct: false }
    const text = rawText.trim().slice(0, 30)
    if (!text) return { accepted: false, correct: false }
    if (nowMs - st.lastGuessMs < GUESS_COOLDOWN_MS) return { accepted: false, correct: false }
    st.lastGuessMs = nowMs
    if (matchesPrompt(this.currentPrompt, text)) {
      this.markCorrect(playerId, false)
      return { accepted: true, correct: true }
    }
    this.addFeed({
      playerId,
      name: st.player.name,
      group: st.group,
      text,
      correct: false,
    })
    return { accepted: true, correct: false }
  }

  awardCorrect(targetPlayerId: string): boolean {
    if (this.phase !== 'drawing') return false
    if (targetPlayerId === this.describerId) return false
    if (!this.states.has(targetPlayerId) || this.correctIds.includes(targetPlayerId)) return false
    this.markCorrect(targetPlayerId, true)
    return true
  }

  reveal() {
    if (this.phase === 'reveal') return
    this.phase = 'reveal'
    this.revealTimer = 8
  }

  advance(): boolean {
    if (this.phase === 'drawing') {
      this.reveal()
      return false
    }
    if (this.turnNumber >= this.opts.rounds) {
      this.phase = 'finished'
      return true
    }
    this.beginTurn(this.turnNumber + 1)
    return false
  }

  finish() {
    if (this.phase === 'drawing') this.reveal()
    this.phase = 'finished'
  }

  tick(dtSec: number): boolean {
    if (this.phase === 'drawing') {
      this.remainingSec = Math.max(0, this.remainingSec - dtSec)
      if (this.remainingSec <= 0) {
        this.reveal()
        return true
      }
      return false
    }
    if (this.phase === 'reveal') {
      this.revealTimer = Math.max(0, this.revealTimer - dtSec)
      if (this.revealTimer <= 0) {
        return this.advance() || true
      }
    }
    return false
  }

  playerView(playerId: string): DrawGuessPlayerView {
    const me = this.states.get(playerId)
    const isDescriber = playerId === this.describerId
    const canSeeAnswer = isDescriber || this.phase !== 'drawing'
    const drawers = this.order
      .filter((id) => id !== this.describerId)
      .map((id) => {
        const s = this.states.get(id)!
        return {
          id,
          name: s.player.name,
          hex: s.player.hex,
          group: s.group,
          correct: this.correctIds.includes(id),
        }
      })
    return {
      phase: this.phase,
      seq: this.seq,
      turnNumber: this.turnNumber,
      totalRounds: this.opts.rounds,
      teamMode: Boolean(this.opts.teamMode),
      myGroup: me?.group,
      role: isDescriber ? 'describer' : 'drawer',
      describerId: this.describerId,
      describerName: this.states.get(this.describerId)?.player.name ?? '',
      remainingSec: Math.ceil(this.remainingSec),
      // 嚴格防作弊：drawing 階段只有描述者看得到題目與 SVG 原圖
      answer: canSeeAnswer ? this.currentPrompt.name : null,
      answerSvg: canSeeAnswer ? wrapPromptSvg(this.currentPrompt.svg) : null,
      correctIds: [...this.correctIds],
      alreadyCorrect: this.correctIds.includes(playerId),
      score: me?.score ?? 0,
      skips: this.skips,
      guesses: this.guesses.slice(-12),
      drawers,
    }
  }

  getResult(): GameResult {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    const teams: Record<string, string> = {}
    for (const id of this.order) {
      const s = this.states.get(id)!
      scores[id] = s.score
      details[id] = `${s.group ? `${s.group}・` : ''}描述 ${s.described} 次・${s.score} 分`
      if (s.group) teams[id] = s.group
    }
    return this.opts.teamMode ? { scores, details, teams } : { scores, details }
  }
}
