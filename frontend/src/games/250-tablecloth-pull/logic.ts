import { PartyRound } from '@/sdk/round-216-base'

export type PullDir = 'left' | 'right' | 'down'
export type PullKind = 'normal' | 'gold' | 'trap'
export type PullOutcome = 'idle' | 'perfect' | 'good' | 'wrong-dir' | 'trap' | 'miss'

export interface PullCue {
  at: number
  dir: PullDir
  kind: PullKind
}

const DIRS: readonly PullDir[] = ['left', 'down', 'right']

function detectPlayerDir(dx: number, dz: number): PullDir | null {
  if (!Number.isFinite(dx) || !Number.isFinite(dz)) return null
  if (Math.hypot(dx, dz) < 0.3) return null
  if (Math.abs(dx) >= Math.abs(dz)) return dx < 0 ? 'left' : 'right'
  return dz > 0 ? 'down' : 'down'
}

export class Logic extends PartyRound {
  readonly cues: PullCue[] = []
  /** 舊版相容狀態碼：3 完美 / 1 晃動 / 0 倒下 / -1 等待 */
  result: Record<string, number> = {}
  outcome: Record<string, PullOutcome> = {}
  combo: Record<string, number> = {}
  used: Record<string, Set<number>> = {}
  round = 0

  constructor(
    ids: string[],
    random: () => number,
    duration: number,
    private readonly atBeat?: (t: number) => number,
    readonly timingMs = 0.21,
    beats?: readonly number[],
  ) {
    super(ids, random, duration)
    this.buildCues(duration, random, beats)
    for (const id of ids) {
      this.result[id] = -1
      this.outcome[id] = 'idle'
      this.combo[id] = 0
      this.used[id] = new Set()
    }
  }

  private buildCues(duration: number, random: () => number, beats?: readonly number[]) {
    // 優先直接以歌曲真實拍點建立三階段漸進式節奏譜面；無外部拍點時以 120 BPM (0.5s/beat) 建立
    const grid =
      beats && beats.length >= 16
        ? beats.filter((t) => t >= 1.3 && t <= duration - 0.6)
        : Array.from({ length: Math.floor((duration - 1.5) / 0.5) }, (_, i) => Math.round((1.5 + i * 0.5) * 1000) / 1000)

    let idx = 0
    let cueNum = 0
    let prevDir: PullDir = 'down'
    while (idx < grid.length) {
      const rawAt = grid[idx]
      const at = this.atBeat ? this.atBeat(rawAt) : rawAt
      if (at >= duration - 0.5) break
      const progress = at / Math.max(1, duration)

      // 決定方向（避免連續三次同方向，增加操作變化）
      let dir = DIRS[Math.floor(random() * DIRS.length)]
      if (dir === prevDir && random() < 0.65) {
        dir = DIRS[(DIRS.indexOf(dir) + 1 + Math.floor(random() * 2)) % DIRS.length]
      }
      prevDir = dir

      // 決定桌布種類：前段純練習，中段加陷阱紅布，後段加金色香檳塔＋高密集雙連抽
      let kind: PullKind = 'normal'
      if (progress >= 0.3 && cueNum >= 4) {
        const roll = random()
        if (roll < (progress >= 0.65 ? 0.22 : 0.16)) kind = 'trap'
        else if (progress >= 0.55 && roll < 0.48) kind = 'gold'
      }

      this.cues.push({ at, dir, kind })
      cueNum++

      // 節奏密度三階段漸快：前段 2 拍一抽，中段加入 1 拍雙連抽，後段 1~2 拍高能連抽
      let stepBeats = 2
      if (progress < 0.3) {
        stepBeats = 2
      } else if (progress < 0.65) {
        stepBeats = kind === 'trap' ? 2 : cueNum % 3 === 0 ? 1 : 2
      } else {
        stepBeats = kind === 'trap' ? 2 : cueNum % 2 === 0 ? 1 : 2
      }
      idx += stepBeats
    }
  }

  target(round: number): number {
    return this.cues[Math.max(0, Math.min(this.cues.length - 1, round))]?.at ?? round * 1.5 + 1.5
  }

  currentCue(): PullCue | undefined {
    return this.cues[this.round]
  }

  nearest(now = this.now): number {
    if (!this.cues.length) return 0
    let best = 0
    let bestDist = Math.abs(now - this.cues[0].at)
    for (let i = 1; i < this.cues.length; i++) {
      const d = Math.abs(now - this.cues[i].at)
      if (d < bestDist) {
        best = i
        bestDist = d
      }
    }
    return best
  }

  press(id: string, now: number): boolean {
    if (!this.can(id, now, 0.16)) return false
    const p = this.players[id]
    if (!p || !this.cues.length) return false

    const idx = this.nearest(now)
    const cue = this.cues[idx]
    if (this.used[id].has(idx)) return false

    const err = Math.abs(now - cue.at)
    const maxWin = cue.kind === 'gold' ? Math.max(0.14, this.timingMs * 0.88) : this.timingMs
    if (err > maxWin) {
      // 亂按空抽：斷連擊、杯具搖晃
      this.combo[id] = 0
      this.result[id] = 0
      this.outcome[id] = 'miss'
      p.last = now
      return false
    }

    this.used[id].add(idx)
    p.answered = idx
    p.last = now

    // 抽到陷阱紅布：直接翻桌扣分！
    if (cue.kind === 'trap') {
      this.combo[id] = 0
      p.score = Math.max(0, p.score - 2)
      this.result[id] = 0
      this.outcome[id] = 'trap'
      return true
    }

    const pushedDir = detectPlayerDir(p.dx, p.dz)
    if (pushedDir !== null && pushedDir !== cue.dir) {
      // 推錯方向把杯子全掃倒
      this.combo[id] = 0
      this.result[id] = 0
      this.outcome[id] = 'wrong-dir'
      return true
    }

    const matchedDir = pushedDir === cue.dir
    const perfectWin = cue.kind === 'gold' ? 0.08 : 0.095
    const isPerfect = err <= perfectWin

    this.combo[id] = (this.combo[id] ?? 0) + 1
    const comboBonus = Math.min(3, Math.floor(this.combo[id] / 3))

    let base = 0
    if (cue.kind === 'gold') {
      base = isPerfect ? (matchedDir ? 7 : 4) : matchedDir ? 3 : 2
    } else {
      base = isPerfect ? (matchedDir ? 4 : 3) : matchedDir ? 2 : 1
    }

    p.score += base + comboBonus
    this.result[id] = isPerfect ? 3 : 1
    this.outcome[id] = isPerfect ? 'perfect' : 'good'
    return true
  }

  step(dt: number, now: number) {
    super.step(dt, now)
    if (!this.cues.length) return
    // 找到目前正在進行或即將到來的拍點索引
    let active = 0
    for (let i = 0; i < this.cues.length; i++) {
      if (now >= this.cues[i].at - 0.35) active = i
      else break
    }
    this.round = active
    for (const id of this.ids) {
      const p = this.players[id]
      if (p.answered !== this.round) {
        this.result[id] = -1
        this.outcome[id] = 'idle'
      }
    }
  }
}
