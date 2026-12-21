import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  COURSE,
  GRAVEL_MUL,
  MountainRelayLogic,
  OFFROAD_MUL,
  PATH_HALF,
  STUN,
  VMAX,
  ZONE_LEN,
  centerAt,
  terrainAt,
  type TeamRun,
} from './logic'

const DT = 1 / 60

/** 完美駕駛：一直往上推、沿著路中心走、看到同一條線上的落石就閃 */
function autopilot(g: MountainRelayLogic, run: TeamRun, push = 1) {
  const id = g.runner(run)
  const c = centerAt(run.d + 3)
  let x = (c - run.x) * 4
  const danger = run.rocks.find((r) => r.d > run.d && r.d - run.d < 25 && Math.abs(r.x - run.x) < 0.3)
  if (danger) x = danger.x > run.x ? -1 : 1
  g.setStick(id, Math.max(-1, Math.min(1, x)), push)
}

function run(g: MountainRelayLogic, from: number, to: number, pushes: number[] = [1, 1]) {
  const ev = []
  for (let t = from; t < to && !g.over; t += DT) {
    g.runs.forEach((r, i) => autopilot(g, r, pushes[i]))
    ev.push(...g.step(DT, t))
  }
  return ev
}

describe('112 山道接力賽', () => {
  it('代跑能推進與得分，重連後清除舊搖桿而不重設進度', () => {
    const g = new MountainRelayLogic(['a', 'b', 'c', 'd'], 120, seededRandom(3))
    const team = g.runs[0]
    const [first, second] = team.team.members
    g.setConnected(first, false)
    expect(g.isRunner(first)).toBe(false)
    expect(g.isRunner(second)).toBe(true)
    g.setStick(second, 0, 1)
    for (let frame = 1; frame <= 60; frame++) g.step(DT, frame * DT)
    const d = team.d
    expect(d).toBeGreaterThan(0)
    g.setConnected(first, true)
    expect(g.isRunner(first)).toBe(true)
    expect(g.stick(second).y).toBe(0)
    g.step(DT, 1 + DT)
    expect(team.d).toBe(d)
    g.step(DT, 120)
    expect(g.scores()[second]).toBeGreaterThan(g.scores()[first])
  })

  it('分成 2 隊（人數差 ≤1），每隊棒次等長、總長相同', () => {
    for (let n = 2; n <= 8; n++) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const g = new MountainRelayLogic(ids, 120, seededRandom(n))
      expect(g.runs.length).toBe(2)
      const sizes = g.runs.map((r) => r.team.members.length)
      expect(Math.abs(sizes[0] - sizes[1])).toBeLessThanOrEqual(1)
      for (const r of g.runs) expect(r.legLen * r.team.members.length).toBeCloseTo(COURSE)
      expect(Object.keys(g.teamMap()).length).toBe(n)
    }
  })

  it('地形依距離輪替：直線坡、彎道、碎石；彎道頭尾接得起來', () => {
    expect(terrainAt(10)).toBe('slope')
    expect(terrainAt(ZONE_LEN + 10)).toBe('curve')
    expect(terrainAt(ZONE_LEN * 2 + 10)).toBe('gravel')
    expect(terrainAt(ZONE_LEN * 3 + 10)).toBe('slope')
    expect(centerAt(ZONE_LEN + 1)).toBeCloseTo(0, 1)
    expect(Math.abs(centerAt(ZONE_LEN * 1.125))).toBeGreaterThan(0.3)
    expect(centerAt(ZONE_LEN * 2 - 0.01)).toBeCloseTo(0, 1)
  })

  it('只有當棒的人能動；碎石與出路面會變慢', () => {
    const g = new MountainRelayLogic(['a', 'b', 'c', 'd'], 120, seededRandom(1))
    const r = g.runs[0]
    expect(g.isRunner(r.team.members[0])).toBe(true)
    expect(g.isRunner(r.team.members[1])).toBe(false)
    g.setStick(r.team.members[1], 0, 1)
    g.step(DT, 0.01)
    expect(r.d).toBe(0)
    r.d = ZONE_LEN * 2 + 10
    expect(g.speedMul(r)).toBeCloseTo(GRAVEL_MUL)
    r.d = 10
    r.x = PATH_HALF + 0.2
    expect(g.speedMul(r)).toBeCloseTo(OFFROAD_MUL)
  })

  it('跑到本棒終點自動交棒，換下一位；被落石打中會暈眩後退', () => {
    const g = new MountainRelayLogic(['a', 'b', 'c', 'd'], 120, seededRandom(2))
    const r = g.runs[0]
    const first = g.runner(r)
    const ev = run(g, 0, 60)
    const hand = ev.find((e) => e.type === 'handoff' && e.team === r.team.id)
    expect(hand).toBeTruthy()
    expect(hand && hand.type === 'handoff' && hand.from).toBe(first)
    expect(r.legTime[0]).toBeGreaterThan(r.legLen / VMAX - 0.1)
    // 落石正面撞上
    const g2 = new MountainRelayLogic(['a', 'b'], 120, seededRandom(3))
    const r2 = g2.runs[0]
    r2.d = 200
    r2.x = 0
    r2.rocks.push({ spec: 0, d: 201, x: 0, traveled: 0 })
    const ev2 = g2.step(DT, 5)
    expect(ev2.some((e) => e.type === 'hit')).toBe(true)
    expect(r2.d).toBeLessThan(200)
    expect(r2.stunUntil).toBeCloseTo(5 + STUN)
  })

  it('任一隊登頂就結束；先登頂的隊伍總分最高，個人分數加總 = 隊伍分數', () => {
    const g = new MountainRelayLogic(['a', 'b', 'c', 'd', 'e'], 120, seededRandom(4))
    const ev = run(g, 0, 121, [1, 0.6])
    expect(g.over).toBe(true)
    const fin = ev.find((e) => e.type === 'finish')
    expect(fin).toBeTruthy()
    expect(g.now).toBeLessThan(120)
    const s = g.scores()
    const tm = g.teamMap()
    const totals: Record<string, number> = {}
    for (const id of Object.keys(s)) totals[tm[id]] = (totals[tm[id]] ?? 0) + s[id]
    const [w, l] = g.runs[0].finishedAt !== null ? g.runs : [g.runs[1], g.runs[0]]
    expect(totals[w.team.id]).toBeCloseTo(g.teamScore(w), 1)
    expect(totals[w.team.id]).toBeGreaterThan(totals[l.team.id])
    expect(g.teamScore(w)).toBeGreaterThan(200)
    expect(g.teamScore(l)).toBeLessThan(100)
  })

  it('時間到比進度；跑得快的棒次個人分數較高，沒輪到的人 0 分', () => {
    const g = new MountainRelayLogic(['a', 'b', 'c', 'd', 'e', 'f'], 30, seededRandom(5))
    const r = g.runs[0]
    // 第一棒全速，之後半速
    for (let t = 0; t < 30 && !g.over; t += DT) {
      g.runs.forEach((x) => autopilot(g, x, x.leg === 0 ? 1 : 0.5))
      g.step(DT, t)
    }
    expect(g.isOver(30)).toBe(true)
    expect(r.finishedAt).toBeNull()
    const s = g.scores()
    const [m0, m1, m2] = r.team.members
    expect(s[m0]).toBeGreaterThan(s[m1])
    expect(s[m2]).toBe(0)
    expect(g.details()[m2]).toContain('沒輪到')
  })

  it('同分：兩隊都沒動時平分、隊伍分數 0', () => {
    const g = new MountainRelayLogic(['a', 'b'], 10, seededRandom(6))
    for (let t = 0; t < 10.1; t += 0.1) g.step(0.1, t)
    expect(g.isOver(10.1)).toBe(true)
    expect(g.scores()).toEqual({ a: 0, b: 0 })
  })

  it('斷線釋放搖桿、非法輸入當 0', () => {
    const g = new MountainRelayLogic(['a', 'b'], 120, seededRandom(7))
    g.setStick('a', Number.NaN, 5)
    expect(g.stick('a')).toEqual({ x: 0, y: 1 })
    g.release('a')
    expect(g.stick('a')).toEqual({ x: 0, y: 0 })
    g.setStick('ghost', 1, 1)
    expect(g.stick('ghost')).toEqual({ x: 0, y: 0 })
  })
})
