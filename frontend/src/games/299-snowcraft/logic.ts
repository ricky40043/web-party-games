/**
 * 299 雪球大亂鬥：參考 1998 年 Snowcraft 的闖關玩法（擁有者 2026-12-18 定案）。
 * - 所有真人都是紅隊，每人控制一個小孩；真人不到 3 人時電腦隊友補到 3 人。
 * - 對面是一波波綠衣電腦小孩：第 1 關 3 個，每關多 1 個（最多 14 個）。
 * - 站定才能丟：右手按住蓄力（按越久丟越遠）、往反方向拉決定方向，蓄力時不能走；左手搖桿移動。
 * - 紅衣中 2 次、綠衣中 3 次倒下；被打中會暈一下（暈的時候不會再被打）。
 * - 綠衣全倒就過關，倒下的紅隊在下一關全部復活、血量補滿；紅隊全倒或時間到就結束。
 * - 場上沒有掩體（原版沒有），兩隊各自不能越過中線。
 */
export type Team = 'red' | 'green'
export const HALF_X = 15
export const HALF_Y = 9
export const RED_HP = 2
export const GREEN_HP = 3
export const STUN = 1
/** 按住多久蓄滿（秒） */
export const CHARGE_SEC = 1.2
/** 最少要蓄這麼久（秒）才丟得出去，避免一點就連發 */
export const MIN_CHARGE_SEC = 0.15
export const MIN_ALLIES = 3
export const FIRST_ENEMIES = 3
export const MAX_ENEMIES = 14
/** 過關後到下一關開始的秒數 */
export const CLEAR_SEC = 2.5
export const MOVE_SPEED = 4.6
/** 兩隊不能越過中線，各自留一點距離 */
export const MID_GAP = 1.2
const BODY_R = 0.5

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
/** 蓄力比例 → 射程（場地單位） */
export const range = (p: number) => 3 + 15 * p
/** 按住秒數 → 蓄力比例 */
export const powerOf = (heldSec: number) => clamp(heldSec / CHARGE_SEC, 0, 1)
export const enemiesFor = (level: number) => Math.min(MAX_ENEMIES, FIRST_ENEMIES + level - 1)

export interface Fighter {
  id: string
  team: Team
  bot: boolean
  x: number
  y: number
  hp: number
  stunUntil: number
  vx: number
  vy: number
  lastAxis: number
  face: number
  /** 正在蓄力：開始的時間與瞄準方向（單位向量）；null＝沒在蓄力 */
  chargeAt: number | null
  aimX: number
  aimY: number
  thrownAt: number
  thinkAt: number
  hits: number
}

export interface Shot {
  id: number
  owner: string
  team: Team
  x: number
  y: number
  dx: number
  dy: number
  distance: number
  traveled: number
  speed: number
  height: number
}

export type SnowEvent =
  | { type: 'hit'; id: string; x: number; y: number; out: boolean; by: string }
  | { type: 'land'; x: number; y: number }
  | { type: 'clear'; level: number }
  | { type: 'level'; level: number }
  | { type: 'over'; level: number }

export type Phase = 'play' | 'clear' | 'over'

export class SnowLogic {
  readonly fighters: Fighter[] = []
  shots: Shot[] = []
  now = 0
  level = 1
  /** 已經過了幾關 */
  cleared = 0
  phase: Phase = 'play'
  finished = false
  private clearAt = 0
  private serial = 0
  private botSerial = 0

  constructor(
    ids: readonly string[],
    readonly duration: number,
    private random: () => number,
    startLevel = 1,
  ) {
    this.level = Math.max(1, Math.min(10, Math.round(startLevel) || 1))
    const red = Math.max(MIN_ALLIES, ids.length)
    for (let i = 0; i < red; i++) {
      const human = ids[i]
      this.fighters.push(this.makeFighter(human ?? this.botId('cpu-red'), 'red', !human))
    }
    this.placeRed()
    this.spawnWave()
  }

  private botId(prefix: string) {
    let id = `${prefix}-${++this.botSerial}`
    while (this.fighters.some((f) => f.id === id)) id = `${prefix}-${++this.botSerial}`
    return id
  }

  private makeFighter(id: string, team: Team, bot: boolean): Fighter {
    return {
      id,
      team,
      bot,
      x: 0,
      y: 0,
      hp: team === 'red' ? RED_HP : GREEN_HP,
      stunUntil: 0,
      vx: 0,
      vy: 0,
      lastAxis: -99,
      face: team === 'red' ? Math.PI / 2 : -Math.PI / 2,
      chargeAt: null,
      aimX: team === 'red' ? 1 : -1,
      aimY: 0,
      thrownAt: -99,
      thinkAt: this.now + 0.6 + this.random() * 1.2,
      hits: 0,
    }
  }

  /** 紅隊排在左邊，平均分布 */
  private placeRed() {
    const reds = this.reds()
    reds.forEach((f, i) => {
      f.x = -11 + (i % 2) * 1.6
      f.y = reds.length === 1 ? 0 : -HALF_Y + 2 + (i * (HALF_Y * 2 - 4)) / (reds.length - 1)
      f.hp = RED_HP
      f.stunUntil = 0
      f.vx = f.vy = 0
      f.chargeAt = null
      f.face = Math.PI / 2
    })
  }

  /** 生出這一關的綠衣小孩（在右邊後排，會慢慢往前走） */
  private spawnWave() {
    for (const f of this.fighters.filter((g) => g.team === 'green')) this.fighters.splice(this.fighters.indexOf(f), 1)
    const n = enemiesFor(this.level)
    for (let i = 0; i < n; i++) {
      const f = this.makeFighter(this.botId('cpu-green'), 'green', true)
      const cols = Math.ceil(n / 5)
      const col = i % cols
      const row = Math.floor(i / cols)
      const rows = Math.ceil(n / cols)
      f.x = 13 - col * 1.8 + (this.random() - 0.5) * 0.6
      f.y = rows === 1 ? 0 : -HALF_Y + 1.6 + (row * (HALF_Y * 2 - 3.2)) / (rows - 1) + (this.random() - 0.5) * 0.6
      f.thinkAt = this.now + 3 + this.random() * 1.6
      this.fighters.push(f)
    }
  }

  fighter(id: string) {
    return this.fighters.find((f) => f.id === id)
  }

  reds() {
    return this.fighters.filter((f) => f.team === 'red')
  }

  greens() {
    return this.fighters.filter((f) => f.team === 'green')
  }

  counts() {
    return {
      red: this.reds().filter((f) => f.hp > 0).length,
      green: this.greens().filter((f) => f.hp > 0).length,
    }
  }

  private canAct(f: Fighter | undefined): f is Fighter {
    return !!f && !this.finished && this.phase === 'play' && f.hp > 0 && this.now >= f.stunUntil
  }

  clear(id: string) {
    const f = this.fighter(id)
    if (!f) return
    f.vx = f.vy = 0
    f.lastAxis = -99
  }

  /** 搖桿移動；蓄力中不能走 */
  axis(id: string, x: number, y: number) {
    const f = this.fighter(id)
    if (!f || f.bot || !Number.isFinite(x) || !Number.isFinite(y)) return
    if (!this.canAct(f) || f.chargeAt !== null) {
      this.clear(id)
      return
    }
    const n = Math.max(1, Math.hypot(x, y))
    f.vx = x / n
    f.vy = y / n
    f.lastAxis = this.now
    if (Math.hypot(x, y) > 0.1) f.face = Math.atan2(x, y)
  }

  /** 開始或更新蓄力的瞄準方向（站定）；方向是雪球要飛的方向 */
  aim(id: string, x: number, y: number) {
    const f = this.fighter(id)
    const len = Math.hypot(x, y)
    if (!this.canAct(f) || !Number.isFinite(len)) return
    if (f.chargeAt === null) f.chargeAt = this.now
    f.vx = f.vy = 0
    if (len > 0.01) {
      f.aimX = x / len
      f.aimY = y / len
      f.face = Math.atan2(f.aimX, f.aimY)
    }
  }

  cancelAim(id: string) {
    const f = this.fighter(id)
    if (f) f.chargeAt = null
  }

  /** 主畫面看到的蓄力比例（畫瞄準線用；真正射程以手機送來的為準） */
  charge(f: Fighter) {
    return f.chargeAt === null ? 0 : powerOf(this.now - f.chargeAt)
  }

  /** 丟出雪球：方向 (x,y)、蓄力比例 p（0～1） */
  throw(id: string, x: number, y: number, p: number) {
    const f = this.fighter(id)
    const len = Math.hypot(x, y)
    if (!this.canAct(f) || this.now - f.thrownAt < MIN_CHARGE_SEC - 1e-9 || !Number.isFinite(len) || len < 0.01 || !Number.isFinite(p) || p < MIN_CHARGE_SEC / CHARGE_SEC - 1e-9 || p > 1) {
      if (f) f.chargeAt = null
      return false
    }
    const dx = x / len
    const dy = y / len
    f.face = Math.atan2(dx, dy)
    f.thrownAt = this.now
    f.chargeAt = null
    f.vx = f.vy = 0
    this.shots.push({
      id: ++this.serial,
      owner: id,
      team: f.team,
      x: f.x + dx * 0.6,
      y: f.y + dy * 0.6,
      dx,
      dy,
      distance: range(p),
      traveled: 0,
      speed: 12 + 9 * p,
      height: 1.1,
    })
    return true
  }

  /** 電腦小孩：慢慢靠近、站定蓄力、丟向最近的對手（有誤差）；偶爾閃開飛來的雪球 */
  private ai(f: Fighter) {
    const foes = this.fighters.filter((e) => e.team !== f.team && e.hp > 0)
    const e = foes.sort((a, b) => Math.hypot(a.x - f.x, a.y - f.y) - Math.hypot(b.x - f.x, b.y - f.y))[0]
    if (!e) {
      f.vx = f.vy = 0
      f.chargeAt = null
      return
    }
    const dx = e.x - f.x
    const dy = e.y - f.y
    const d = Math.hypot(dx, dy) || 1
    if (f.chargeAt !== null) {
      // 蓄到需要的距離就丟
      f.vx = f.vy = 0
      const need = clamp((d - 3) / 15 + (this.random() - 0.5) * 0.08, MIN_CHARGE_SEC / CHARGE_SEC, 1)
      if (this.charge(f) >= need) {
        // 誤差（弧度）：綠衣隨關卡越來越準
        const err = (this.random() - 0.5) * (f.team === 'green' ? Math.max(0.05, 0.16 - this.level * 0.01) : 0.1)
        const a = Math.atan2(dy, dx) + err
        this.throw(f.id, Math.cos(a), Math.sin(a), need)
        f.thinkAt = this.now + (f.team === 'green' ? Math.max(0.9, 3.6 - this.level * 0.25) : 1.4) + this.random() * 1.2
      }
      return
    }
    const danger = this.shots.find(
      (s) => s.team !== f.team && Math.hypot(s.x - f.x, s.y - f.y) < 3.2 && (f.x - s.x) * s.dx + (f.y - s.y) * s.dy > 0,
    )
    if (danger && this.random() < 0.6) {
      const side = (f.x - danger.x) * -danger.dy + (f.y - danger.y) * danger.dx >= 0 ? 1 : -1
      f.vx = -danger.dy * side
      f.vy = danger.dx * side
      return
    }
    if (this.now >= f.thinkAt && d < 17.5) {
      f.chargeAt = this.now
      f.vx = f.vy = 0
      return
    }
    // 綠衣往前推進，紅衣電腦隊友在自己半場游移
    // 走到丟得到最近對手的距離（約 13）為止，關卡越高綠衣越敢往前
    const wantX =
      f.team === 'green' ? Math.max(MID_GAP + 1, Math.min(9 - this.level * 0.6, e.x + 13)) : Math.min(-MID_GAP - 1, Math.max(-7, e.x - 13))
    const drift = Math.sin(this.now * 0.9 + f.thinkAt * 3) * 0.6
    f.vx = clamp((wantX - f.x) * 0.25, -0.7, 0.7)
    f.vy = clamp(((e.y - f.y) / d) * 0.35 + drift, -0.8, 0.8)
  }

  advance(until: number): SnowEvent[] {
    const events: SnowEvent[] = []
    if (!Number.isFinite(until)) return events
    const end = Math.min(this.duration, Math.max(this.now, until))
    while (!this.finished && this.now + 1e-7 < end) {
      const dt = Math.min(1 / 60, end - this.now)
      this.now += dt
      if (this.phase === 'clear') {
        if (this.now >= this.clearAt) {
          this.level++
          this.phase = 'play'
          this.shots = []
          this.placeRed()
          this.spawnWave()
          events.push({ type: 'level', level: this.level })
        }
        continue
      }
      this.moveFighters(dt)
      this.moveShots(dt, events)
      const c = this.counts()
      if (!c.red) {
        this.finish(events)
      } else if (!c.green) {
        this.cleared++
        this.phase = 'clear'
        this.clearAt = this.now + CLEAR_SEC
        for (const f of this.fighters) {
          f.chargeAt = null
          f.vx = f.vy = 0
        }
        events.push({ type: 'clear', level: this.level })
      }
    }
    if (!this.finished && this.now >= this.duration - 1e-7) this.finish(events)
    return events
  }

  private finish(events: SnowEvent[]) {
    this.finished = true
    this.phase = 'over'
    for (const f of this.fighters) f.chargeAt = null
    events.push({ type: 'over', level: this.level })
  }

  private moveFighters(dt: number) {
    for (const f of this.fighters) {
      if (!f.hp) continue
      if (this.now < f.stunUntil) {
        f.chargeAt = null
        continue
      }
      if (f.bot) this.ai(f)
      else if (this.now - f.lastAxis > 0.55) this.clear(f.id)
      if (f.chargeAt !== null) continue
      const n = Math.max(1, Math.hypot(f.vx, f.vy))
      const minX = f.team === 'red' ? -HALF_X + 0.5 : MID_GAP
      const maxX = f.team === 'red' ? -MID_GAP : HALF_X - 0.5
      f.x = clamp(f.x + (f.vx / n) * MOVE_SPEED * dt, minX, maxX)
      f.y = clamp(f.y + (f.vy / n) * MOVE_SPEED * dt, -HALF_Y + 0.5, HALF_Y - 0.5)
      if (f.bot && Math.hypot(f.vx, f.vy) > 0.1) f.face = Math.atan2(f.vx, f.vy)
    }
    // 同隊的人不要疊在一起
    const live = this.fighters.filter((f) => f.hp > 0)
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i]
        const b = live[j]
        if (a.team !== b.team) continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        const d = Math.hypot(dx, dy)
        if (d >= BODY_R * 2 || d < 1e-6) continue
        const push = (BODY_R * 2 - d) / 2
        a.x -= (dx / d) * push
        a.y -= (dy / d) * push
        b.x += (dx / d) * push
        b.y += (dy / d) * push
      }
    }
  }

  private moveShots(dt: number, events: SnowEvent[]) {
    this.shots = this.shots.filter((s) => {
      const travel = Math.min(s.distance - s.traveled, s.speed * dt)
      const ox = s.x
      const oy = s.y
      s.x += s.dx * travel
      s.y += s.dy * travel
      s.traveled += travel
      const progress = s.traveled / s.distance
      // 拋物線：遠的球拋得高，飛過前排、落在後排
      s.height = 1.1 * (1 - progress) + Math.sin(Math.PI * progress) * Math.min(2.6, s.distance * 0.14)
      if (s.height <= 1.7) {
        let victim: Fighter | undefined
        let first = Infinity
        for (const f of this.fighters) {
          if (f.team === s.team || !f.hp) continue
          const t = clamp(((f.x - ox) * s.dx + (f.y - oy) * s.dy) / Math.max(travel, 1e-9), 0, 1)
          if (Math.hypot(f.x - (ox + s.dx * travel * t), f.y - (oy + s.dy * travel * t)) < 0.6 && t < first) {
            victim = f
            first = t
          }
        }
        if (victim) {
          if (this.now >= victim.stunUntil) {
            victim.hp--
            victim.stunUntil = this.now + STUN
            victim.chargeAt = null
            this.clear(victim.id)
            const owner = this.fighter(s.owner)
            if (owner) owner.hits++
            events.push({ type: 'hit', id: victim.id, x: victim.x, y: victim.y, out: victim.hp === 0, by: s.owner })
          }
          return false
        }
      }
      const alive = s.traveled < s.distance - 1e-7 && Math.abs(s.x) <= HALF_X + 1 && Math.abs(s.y) <= HALF_Y + 1
      if (!alive) events.push({ type: 'land', x: s.x, y: s.y })
      return alive
    })
  }

  /** 合作分數：全隊共享「過關數 × 100」，再加自己命中數 × 10 */
  scores() {
    const out: Record<string, number> = {}
    for (const f of this.reds()) if (!f.bot) out[f.id] = this.cleared * 100 + f.hits * 10
    return out
  }
}
