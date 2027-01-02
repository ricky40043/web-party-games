/**
 * 008 觀察力測驗：純規則，不碰畫面。
 * - 共 QUESTION_COUNT 題。每題：觀看場景 VIEW_SEC 秒 → 作答 ANSWER_SEC 秒 → 公布 REVEAL_SEC 秒
 * - 場景用注入的亂數產生：12～25 個物件，4～6 種，散佈在 GRID_COLS×GRID_ROWS 的彩色格子裡
 * - 每人每題只能答一次；答對得 max(MIN_POINTS, round(100 − 作答秒數×10))，答錯 0 分
 * - 所有在線玩家都答完就提早公布；5 題結束或時間到就結束
 * - 原始分數 = 總分；details =「答對 N 題」
 */
export const QUESTION_COUNT = 5
export const VIEW_SEC = 4
export const ANSWER_SEC = 8
export const REVEAL_SEC = 3
export const MIN_POINTS = 30
export const MAX_POINTS = 100
export const GRID_COLS = 8
export const GRID_ROWS = 4
export const MIN_ITEMS = 12
export const MAX_ITEMS = 25
/** 全部走完的最長時間（秒），給 ctx.duration 用 */
export const TOTAL_SEC = QUESTION_COUNT * (VIEW_SEC + ANSWER_SEC + REVEAL_SEC)

export const ITEMS = ['🍎', '🐟', '⭐', '🎈', '🚗', '🌸', '🐱', '🍩']
export const ITEM_NAMES: Record<string, string> = {
  '🍎': '蘋果',
  '🐟': '魚',
  '⭐': '星星',
  '🎈': '氣球',
  '🚗': '汽車',
  '🌸': '花',
  '🐱': '貓',
  '🍩': '甜甜圈',
}
export const CELL_COLORS = ['#ffd6e0', '#c8f7c5', '#cde7ff', '#fff3b0', '#e4d4ff', '#ffe0c2']

export type Rand = () => number

export interface SceneItem {
  emoji: string
  cell: number // 0..GRID_COLS*GRID_ROWS-1
  /** 格子內的位移（-1..1），讓畫面不要太整齊 */
  jx: number
  jy: number
  rot: number
}

export interface Scene {
  items: SceneItem[]
  cellColors: string[] // 每格的背景色
}

export type QuestionKind = 'count' | 'most' | 'absent' | 'present' | 'total'

export interface Question {
  kind: QuestionKind
  prompt: string
  options: string[]
  answer: number // options 的 index
  scene: Scene
  /** count / present 問的那一種；most 為正解（公布時圈起來） */
  target?: string
}

export type Phase = 'idle' | 'view' | 'answer' | 'reveal' | 'done'

export interface PlayerState {
  total: number
  correct: number
  active: boolean
  /** 本題作答：選項 index、得分 */
  answered: { choice: number; points: number } | null
}

const randInt = (r: Rand, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1))

function shuffle<T>(arr: T[], r: Rand): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function countOf(scene: Scene, emoji: string) {
  return scene.items.filter((it) => it.emoji === emoji).length
}

export function kindsIn(scene: Scene) {
  return ITEMS.filter((e) => countOf(scene, e) > 0)
}

/** 產生場景：保證最多的那一種只有一個（「哪一種最多」才有唯一正解），且至少 4 種、至少 2 種沒出現 */
export function generateScene(r: Rand): Scene {
  const kindCount = randInt(r, 4, 6)
  const kinds = shuffle(ITEMS, r).slice(0, kindCount)
  const total = randInt(r, MIN_ITEMS, MAX_ITEMS)
  const counts = kinds.map(() => 1)
  for (let i = kindCount; i < total; i++) counts[Math.floor(r() * kindCount)]++
  const max = Math.max(...counts)
  const tied = counts.map((c, i) => (c === max ? i : -1)).filter((i) => i >= 0)
  if (tied.length > 1) {
    // 從另一個並列者搬一個過來：max+1 與 max-1，變成唯一最大（max ≥ 2，減一後仍 ≥ 1）
    counts[tied[0]]++
    counts[tied[1]]--
  }
  const cells = shuffle(
    Array.from({ length: GRID_COLS * GRID_ROWS }, (_, i) => i),
    r,
  ).slice(0, total)
  const items: SceneItem[] = []
  let k = 0
  kinds.forEach((emoji, ki) => {
    for (let n = 0; n < counts[ki]; n++) {
      items.push({ emoji, cell: cells[k++], jx: r() * 2 - 1, jy: r() * 2 - 1, rot: (r() * 2 - 1) * 0.35 })
    }
  })
  const cellColors = Array.from({ length: GRID_COLS * GRID_ROWS }, () => CELL_COLORS[Math.floor(r() * CELL_COLORS.length)])
  return { items, cellColors }
}

/** 數字題的 4 個選項：正解 + 3 個相近、不重複、非負的數 */
function numberOptions(correct: number, r: Rand): { options: string[]; answer: number } {
  const set = new Set<number>([correct])
  const deltas = shuffle([-3, -2, -1, 1, 2, 3], r)
  for (const d of deltas) {
    if (set.size >= 4) break
    if (correct + d >= 0) set.add(correct + d)
  }
  for (let v = correct + 4; set.size < 4; v++) set.add(v)
  const nums = shuffle([...set], r)
  return { options: nums.map(String), answer: nums.indexOf(correct) }
}

export function generateQuestion(kind: QuestionKind, scene: Scene, r: Rand): Question {
  const present = kindsIn(scene)
  const absent = ITEMS.filter((e) => !present.includes(e))
  if (kind === 'count') {
    const target = present[Math.floor(r() * present.length)]
    const { options, answer } = numberOptions(countOf(scene, target), r)
    return { kind, prompt: `剛才有幾個${target}？`, options, answer, scene, target }
  }
  if (kind === 'total') {
    const { options, answer } = numberOptions(scene.items.length, r)
    return { kind, prompt: '剛才總共有幾個東西？', options, answer, scene }
  }
  if (kind === 'most') {
    const best = [...present].sort((a, b) => countOf(scene, b) - countOf(scene, a))[0]
    const others = shuffle(
      present.filter((e) => e !== best),
      r,
    ).slice(0, 3)
    const options = shuffle([best, ...others], r)
    return { kind, prompt: '哪一種東西最多？', options, answer: options.indexOf(best), scene, target: best }
  }
  if (kind === 'absent') {
    const missing = absent[Math.floor(r() * absent.length)]
    const options = shuffle([missing, ...shuffle(present, r).slice(0, 3)], r)
    return { kind, prompt: '哪一個剛才「沒有」出現？', options, answer: options.indexOf(missing), scene }
  }
  // present：一半機率問有出現的、一半問沒出現的
  const yes = r() < 0.5
  const pool = yes ? present : absent
  const target = pool[Math.floor(r() * pool.length)]
  return { kind, prompt: `剛才有沒有出現${target}？`, options: ['有', '沒有'], answer: yes ? 0 : 1, scene, target }
}

/** 產生整局題目：題型打散，每題各自一幅場景 */
export function generateQuiz(r: Rand, n = QUESTION_COUNT): Question[] {
  const kinds = shuffle<QuestionKind>(['count', 'count', 'most', 'absent', 'present', 'total'], r)
  return Array.from({ length: n }, (_, i) => generateQuestion(kinds[i % kinds.length], generateScene(r), r))
}

/** 作答得分：答對 max(30, round(100 − 秒數×10))，答錯 0 */
export function pointsFor(correct: boolean, seconds: number) {
  if (!correct) return 0
  return Math.max(MIN_POINTS, Math.round(MAX_POINTS - Math.max(0, seconds) * 10))
}

export type QuizEvent = 'view' | 'answer' | 'reveal' | 'done'

export class ObservationLogic {
  readonly questions: Question[]
  players = new Map<string, PlayerState>()
  phase: Phase = 'idle'
  index = -1
  phaseStart = 0 // 遊戲時間（秒）
  /** 作答開放時的伺服器時鐘（ms），用來算作答秒數 */
  answerOpenedAtMs = 0

  constructor(
    ids: string[],
    r: Rand,
    readonly duration: number,
    questions?: Question[],
  ) {
    this.questions = questions ?? generateQuiz(r)
    ids.forEach((id) => this.players.set(id, { total: 0, correct: 0, active: true, answered: null }))
  }

  get question(): Question | null {
    return this.questions[this.index] ?? null
  }

  /** 推進時間。回傳這次進入的新階段（沒有變化回傳 null）。serverMs：伺服器時鐘，開放作答時記下 */
  tick(now: number, serverMs: number): QuizEvent | null {
    if (this.phase === 'done') return null
    if (now >= this.duration) return this.finish()
    if (this.phase === 'idle') return this.nextQuestion(now)
    const t = now - this.phaseStart
    if (this.phase === 'view' && t >= VIEW_SEC) {
      this.phase = 'answer'
      this.phaseStart = now
      this.answerOpenedAtMs = serverMs
      return 'answer'
    }
    if (this.phase === 'answer' && (t >= ANSWER_SEC || this.allAnswered())) return this.reveal(now)
    if (this.phase === 'reveal' && t >= REVEAL_SEC) return this.nextQuestion(now)
    return null
  }

  private nextQuestion(now: number): QuizEvent {
    if (this.index + 1 >= this.questions.length) return this.finish()
    this.index++
    this.phase = 'view'
    this.phaseStart = now
    this.players.forEach((p) => (p.answered = null))
    return 'view'
  }

  private reveal(now: number): QuizEvent {
    this.phase = 'reveal'
    this.phaseStart = now
    return 'reveal'
  }

  private finish(): QuizEvent {
    this.phase = 'done'
    return 'done'
  }

  /** 在線玩家都答完了（沒有在線玩家時不提早結束，等時限） */
  allAnswered() {
    const active = [...this.players.values()].filter((p) => p.active)
    return active.length > 0 && active.every((p) => p.answered !== null)
  }

  /** 作答。atMs：輸入時間（伺服器時鐘）。回傳得分，不算數回傳 null（非作答期、已答過、選項不存在、不在名單） */
  answer(id: string, choice: number, atMs: number): number | null {
    const p = this.players.get(id)
    const q = this.question
    if (!p || !q || this.phase !== 'answer' || p.answered) return null
    if (!Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return null
    const sec = Math.max(0, (atMs - this.answerOpenedAtMs) / 1000)
    const correct = choice === q.answer
    const points = pointsFor(correct, sec)
    p.answered = { choice, points }
    p.total += points
    if (correct) p.correct++
    return points
  }

  setActive(id: string, active: boolean) {
    const p = this.players.get(id)
    if (p) p.active = active
  }

  isOver() {
    return this.phase === 'done'
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.players.forEach((p, id) => (out[id] = p.total))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.players.forEach((p, id) => (out[id] = `答對 ${p.correct} 題・${p.total} 分`))
    return out
  }
}
