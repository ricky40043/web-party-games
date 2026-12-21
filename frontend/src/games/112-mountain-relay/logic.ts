/**
 * 112 山道接力賽：純邏輯（不碰 DOM）。
 *
 * 2 隊，各自在一模一樣的山路上接力：全程 COURSE 公尺依隊伍人數切成等長的棒次，
 * 只有當棒的人能操作（搖桿往上推前進、左右閃落石），跑到本棒終點自動交棒。
 * 山路依距離分成 6 區，地形輪流是直線坡、彎道（要沿著彎曲的路走，出了路面會變慢）、碎石區（變慢、會打滑）。
 * 落石的位置由距離決定，兩隊遇到的一樣。
 *
 * 結束：任一隊到山頂，或時間到。
 * 隊伍分數：到山頂 = 200 + 剩餘秒數；沒到 = 100 × 進度比例（人少的隊每棒較長，比的是全程進度，所以公平）。
 * 個人分數 = 隊伍分數 × 自己那棒的平均速度 ÷ 全隊平均速度總和（伺服器把隊員分數相加 = 隊伍分數）。
 */
import { makeTeams, teamMap, type Team } from '@/sdk/teams'

export const COURSE = 1350
export const ZONES = 6
export const ZONE_LEN = COURSE / ZONES
export type Terrain = 'slope' | 'curve' | 'gravel'
export const TERRAIN_CYCLE: Terrain[] = ['slope', 'curve', 'gravel']
export const TERRAIN_NAME: Record<Terrain, string> = { slope: '直線坡', curve: '彎道', gravel: '碎石區' }
/** 最高速度（公尺/秒） */
export const VMAX = 20
/** 左右移動速度（路寬單位/秒） */
export const LAT_SPEED = 1.5
/** 路面半寬（以路中心為 0） */
export const PATH_HALF = 0.45
/** 可以走到的左右極限 */
export const LAT_LIMIT = 1.3
export const CURVE_AMP = 0.6
export const GRAVEL_MUL = 0.7
export const OFFROAD_MUL = 0.35
/** 落石在跑者前方多遠出現、滾動速度、碰撞範圍、暈眩時間 */
export const ROCK_AHEAD = 60
export const ROCK_SPEED = 10
export const ROCK_HIT_D = 2.5
export const ROCK_HIT_X = 0.22
export const STUN = 1.0
export const KNOCKBACK = 4

export function terrainAt(d: number): Terrain {
  const z = Math.max(0, Math.min(ZONES - 1, Math.floor(d / ZONE_LEN)))
  return TERRAIN_CYCLE[z % TERRAIN_CYCLE.length]
}

/** 路中心（左右偏移）：只有彎道區會彎，區段頭尾都是 0，所以接得起來 */
export function centerAt(d: number): number {
  if (terrainAt(d) !== 'curve') return 0
  const u = (d % ZONE_LEN) / ZONE_LEN
  return CURVE_AMP * Math.sin(u * Math.PI * 4)
}

export interface RockSpec {
  /** 落石出發點（距離） */
  d: number
  /** 相對路中心的左右偏移 */
  off: number
}

export interface Rock {
  spec: number
  d: number
  x: number
  traveled: number
}

export interface TeamRun {
  team: Team
  legLen: number
  leg: number
  d: number
  x: number
  stunUntil: number
  legStart: number
  finishedAt: number | null
  /** 每位隊員那一棒：跑的距離與用時 */
  legDist: number[]
  contribution: Map<string, number>[]
  legTime: number[]
  rocks: Rock[]
  nextRock: number
}

export type RelayEvent =
  | { type: 'handoff'; team: string; from: string; to: string }
  | { type: 'hit'; team: string; runner: string }
  | { type: 'finish'; team: string; time: number }

export class MountainRelayLogic {
  readonly teams: Team[]
  readonly runs: TeamRun[]
  readonly rockSpecs: RockSpec[] = []
  private sticks = new Map<string, { x: number; y: number }>()
  over = false
  now = 0

  constructor(
    readonly ids: string[],
    readonly duration: number,
    random: () => number,
    readonly maxSpeed = VMAX,
  ) {
    this.teams = makeTeams(ids, 2, random)
    // 兩隊共用同一份落石表
    for (let d = 70; d < COURSE - 20; ) {
      const gravel = terrainAt(d) === 'gravel'
      this.rockSpecs.push({ d, off: (random() * 2 - 1) * (PATH_HALF - 0.05) })
      d += (gravel ? 28 : 40) + random() * 25
    }
    this.runs = this.teams.map((team) => ({
      team,
      legLen: COURSE / Math.max(1, team.members.length),
      leg: 0,
      d: 0,
      x: 0,
      stunUntil: -9,
      legStart: 0,
      finishedAt: null,
      contribution: team.members.map(() => new Map<string, number>()),
      legDist: team.members.map(() => 0),
      legTime: team.members.map(() => 0),
      rocks: [],
      nextRock: 0,
    }))
  }

  private offline = new Set<string>()

  runner(run: TeamRun): string {
    const { members } = run.team
    for (let offset = 0; offset < members.length; offset++) {
      const id = members[(run.leg + offset) % members.length]
      if (!this.offline.has(id)) return id
    }
    return members[run.leg]
  }

  setConnected(id: string, online: boolean) {
    const run = this.runOf(id)
    if (!run) return
    const previous = this.runner(run)
    if (online) this.offline.delete(id)
    else this.offline.add(id)
    if (!online) this.release(id)
    if (previous !== this.runner(run)) this.release(previous)
  }

  runOf(id: string) {
    return this.runs.find((r) => r.team.members.includes(id))
  }

  isRunner(id: string) {
    const r = this.runOf(id)
    return !!r && !this.offline.has(id) && r.finishedAt === null && this.runner(r) === id
  }

  setStick(id: string, x: number, y: number) {
    if (!this.ids.includes(id) || this.offline.has(id)) return
    const nx = Number.isFinite(Number(x)) ? Math.max(-1, Math.min(1, Number(x))) : 0
    const ny = Number.isFinite(Number(y)) ? Math.max(-1, Math.min(1, Number(y))) : 0
    this.sticks.set(id, { x: nx, y: ny })
  }

  release(id: string) {
    this.sticks.delete(id)
  }

  stick(id: string) {
    return this.sticks.get(id) ?? { x: 0, y: 0 }
  }

  /** 目前這位跑者的速度倍率（地形、路面外） */
  speedMul(run: TeamRun) {
    let m = terrainAt(run.d) === 'gravel' ? GRAVEL_MUL : 1
    if (Math.abs(run.x - centerAt(run.d)) > PATH_HALF) m *= OFFROAD_MUL
    return m
  }

  step(dt: number, now: number): RelayEvent[] {
    this.now = now
    const events: RelayEvent[] = []
    if (this.over) return events
    if (now >= this.duration) {
      this.close(now)
      return events
    }
    for (const run of this.runs) {
      if (run.finishedAt !== null) continue
      const id = this.runner(run)
      const startD = run.d
      const s = this.stick(id)
      const stunned = now < run.stunUntil
      if (!stunned) {
        run.d += Math.max(0, s.y) * this.maxSpeed * this.speedMul(run) * dt
        run.x += s.x * LAT_SPEED * dt
        // 碎石區會往一側打滑
        if (terrainAt(run.d) === 'gravel') run.x += Math.sin(run.d * 0.09) * 0.35 * dt
        run.x = Math.max(-LAT_LIMIT, Math.min(LAT_LIMIT, run.x))
      }
      // 落石：跑者接近時從前方滾下來
      while (run.nextRock < this.rockSpecs.length && run.d >= this.rockSpecs[run.nextRock].d - ROCK_AHEAD) {
        const spec = this.rockSpecs[run.nextRock]
        run.rocks.push({ spec: run.nextRock, d: spec.d, x: centerAt(spec.d) + spec.off, traveled: 0 })
        run.nextRock++
      }
      for (const r of run.rocks) {
        r.d -= ROCK_SPEED * dt
        r.traveled += ROCK_SPEED * dt
        if (now >= run.stunUntil && Math.abs(r.d - run.d) < ROCK_HIT_D && Math.abs(r.x - run.x) < ROCK_HIT_X) {
          run.stunUntil = now + STUN
          run.d = Math.max(run.leg * run.legLen, run.d - KNOCKBACK)
          r.traveled = 999 // 撞到就碎掉
          events.push({ type: 'hit', team: run.team.id, runner: id })
        }
      }
      run.rocks = run.rocks.filter((r) => r.traveled < 120 && r.d > run.d - 25)

      // 交棒／抵達山頂
      const legEnd = (run.leg + 1) * run.legLen
      const progress = Math.min(run.d, legEnd) - startD
      if (progress > 0) {
        const credit = run.contribution[run.leg]
        credit.set(id, (credit.get(id) ?? 0) + progress)
      }
      if (run.d >= legEnd - 1e-6) {
        run.legDist[run.leg] = run.legLen
        run.legTime[run.leg] = now - run.legStart
        if (run.leg >= run.team.members.length - 1 || run.d >= COURSE - 1e-6) {
          run.d = COURSE
          run.finishedAt = now
          events.push({ type: 'finish', team: run.team.id, time: now })
        } else {
          run.leg++
          run.legStart = now
          run.x = centerAt(run.d)
          run.stunUntil = -9
          events.push({ type: 'handoff', team: run.team.id, from: id, to: this.runner(run) })
        }
      }
    }
    if (this.runs.some((r) => r.finishedAt !== null)) this.close(now)
    return events
  }

  /** 結束時把還在跑的那一棒記下來 */
  private close(now: number) {
    if (this.over) return
    this.over = true
    for (const run of this.runs) {
      if (run.finishedAt !== null) continue
      run.legDist[run.leg] = Math.max(0, run.d - run.leg * run.legLen)
      run.legTime[run.leg] = Math.max(0, now - run.legStart)
    }
  }

  isOver(now: number) {
    if (!this.over && now >= this.duration) this.close(now)
    return this.over
  }

  progress(run: TeamRun) {
    return Math.max(0, Math.min(1, run.d / COURSE))
  }

  teamScore(run: TeamRun) {
    if (run.finishedAt !== null) return 200 + Math.max(0, this.duration - run.finishedAt)
    return 100 * this.progress(run)
  }

  /** 每位隊員那一棒的平均速度（公尺/秒）；沒輪到或幾乎沒跑的人是 0 */
  legSpeed(run: TeamRun, i: number) {
    const t = run.legTime[i]
    return t >= 0.5 ? run.legDist[i] / t : 0
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const run of this.runs) {
      const total = this.teamScore(run)
      // 代跑時依實際推進距離分享該棒的速度分。
      const w = run.team.members.map(() => 0)
      run.contribution.forEach((credit, i) => {
        const distance = [...credit.values()].reduce((a, b) => a + b, 0)
        const speed = this.legSpeed(run, i)
        if (!distance) w[i] += speed
        else credit.forEach((d, id) => { w[run.team.members.indexOf(id)] += speed * d / distance })
      })
      const sum = w.reduce((a, b) => a + b, 0)
      run.team.members.forEach((id, i) => {
        const share = sum > 0 ? w[i] / sum : 1 / run.team.members.length
        out[id] = Math.round(total * share * 100) / 100
      })
    }
    return out
  }

  teamMap() {
    return teamMap(this.teams)
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const run of this.runs) {
      run.team.members.forEach((id, i) => {
        const sp = this.legSpeed(run, i)
        const helped = run.contribution.filter((credit, j) => j !== i && credit.has(id))
        const leg = `第 ${i + 1} 棒`
        if (helped.length || [...run.contribution[i].keys()].some(who => who !== id)) {
          const d = run.contribution.reduce((sum, credit) => sum + (credit.get(id) ?? 0), 0)
          out[id] = `${run.team.name}．${helped.length ? '含代跑' : '本人'}推進 ${Math.round(d)} m`
          return
        }
        if (run.legTime[i] <= 0 && run.legDist[i] <= 0) out[id] = `${run.team.name}．${leg}沒輪到`
        else if (run.legDist[i] >= run.legLen - 1e-6) out[id] = `${run.team.name}．${leg} ${run.legTime[i].toFixed(1)} 秒`
        else out[id] = `${run.team.name}．${leg}跑了 ${Math.round(run.legDist[i])} m（${sp.toFixed(1)} m/s）`
      })
    }
    return out
  }
}
