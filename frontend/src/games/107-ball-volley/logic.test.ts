import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { BallVolleyLogic, GRACE, HALF, LEFT, NET, POINT_SCALE, RIGHT, SERVE_DELAY, WINDOW, WIN_POINTS, distribute } from './logic'

const make = (ids = ['a', 'b', 'c', 'd'], seed = 's') => new BallVolleyLogic(ids, 60, seededRandom(seed))

/** 開賽並推進到第一球發出 */
function served(g: BallVolleyLogic) {
  g.begin(0)
  const ev = g.tick(1)
  expect(ev?.kind).toBe('serve')
  return g.ball!
}

describe('107 排球對打', () => {
  it('分兩隊；區域依人數平分己方場地', () => {
    const g = make(['a', 'b', 'c', 'd', 'e'])
    expect(g.teams.map((t) => t.members.length).sort()).toEqual([2, 3])
    for (let side = 0; side < 2; side++) {
      const z = g.zones(side)
      expect(z).toHaveLength(g.teams[side].members.length)
      expect(z[0].x0).toBe(side === 0 ? LEFT : NET)
      expect(z[z.length - 1].x1).toBeCloseTo(side === 0 ? NET : RIGHT)
    }
    const z0 = g.zones(0)
    expect(g.receiverAt(0, z0[0].cx)).toBe(z0[0].id)
    expect(g.receiverAt(0, z0[z0.length - 1].cx)).toBe(z0[z0.length - 1].id)
  })

  it('發球落在對方場地，接球者是落點區域的隊員', () => {
    const g = make()
    const b = served(g)
    expect(b.side).toBe(1 - g.serverSide)
    if (b.side === 1) expect(b.landX).toBeGreaterThan(NET)
    else expect(b.landX).toBeLessThan(NET)
    expect(b.receiver).toBe(g.receiverAt(b.side, b.landX))
  })

  it('擊球窗內揮動就擊回，球飛向另一邊；力道越大飛越遠', () => {
    const g = make()
    const b = served(g)
    const land = b.t0 + b.T
    const r = g.swing(b.receiver!, land - WINDOW / 2, 1, land - WINDOW / 2 + 0.05)
    expect(r.kind).toBe('hit')
    expect(g.ball!.side).toBe(1 - b.side)
    expect(g.hits.get(b.receiver!)).toBe(1)
    expect(BallVolleyLogic.distance(1)).toBeGreaterThan(BallVolleyLogic.distance(0.2))
    expect(BallVolleyLogic.distance(1)).toBeLessThan(HALF)
  })

  it('太早揮會揮空、這球不能再揮；不是自己區域的揮動不算', () => {
    const g = make()
    const b = served(g)
    const land = b.t0 + b.T
    const other = g.teams[b.side].members.find((m) => m !== b.receiver)!
    expect(g.swing(other, land - 0.1, 1, land - 0.1).kind).toBe('not-yours')
    expect(g.swing(b.receiver!, land - WINDOW - 0.05, 1, land - WINDOW).kind).toBe('early')
    expect(g.swing(b.receiver!, land - 0.1, 1, land - 0.1).kind).toBe('ignored')
  })

  it('用輸入時間判定：網路慢到落地後才收到，但揮動時間在窗內仍算', () => {
    const g = make()
    const b = served(g)
    const land = b.t0 + b.T
    expect(g.tick(land + GRACE / 2)?.kind).toBe('window')
    expect(g.swing(b.receiver!, land - 0.05, 0.5, land + GRACE / 2).kind).toBe('hit')
  })

  it('漏接對方得分、得分方下一球發球；先到 7 分結束', () => {
    const g = make()
    let b = served(g)
    let now = b.t0
    for (let k = 0; k < WIN_POINTS; k++) {
      const scorer = 1 - b.side
      now = b.t0 + b.T + GRACE
      g.tick(now - GRACE) // 擊球窗
      const ev = g.tick(now)
      expect(ev).toMatchObject({ kind: 'point', side: scorer })
      if (k < WIN_POINTS - 1) {
        expect(g.serverSide).toBe(scorer)
        expect(g.tick(now + SERVE_DELAY - 0.01)).toBeNull()
        now += SERVE_DELAY
        expect(g.tick(now)?.kind).toBe('serve')
        b = g.ball!
      }
    }
    expect(Math.max(...g.points)).toBe(WIN_POINTS)
    expect(g.isOver(now)).toBe(true)
    expect(g.winner()).not.toBeNull()
  })

  it('時間到結束；平手 winner 為 null', () => {
    const g = make()
    g.begin(0)
    expect(g.isOver(59.9)).toBe(false)
    g.tick(60)
    expect(g.isOver(60)).toBe(true)
    expect(g.winner()).toBeNull()
  })

  it('斷線的人讓出防守區域，重連後恢復', () => {
    const g = make(['a', 'b', 'c', 'd'])
    const [m1, m2] = g.teams[0].members
    g.disconnect(m1)
    expect(g.zones(0).map((z) => z.id)).toEqual([m2])
    g.reconnect(m1)
    expect(g.zones(0)).toHaveLength(2)
  })

  it('分數：隊伍總分 = 得分 × 10，隊內依擊球數分配', () => {
    expect(distribute(30, [3, 1])).toEqual([23, 7])
    const g = make()
    const b = served(g)
    const land = b.t0 + b.T
    g.swing(b.receiver!, land - 0.1, 0.5, land - 0.1)
    g.points[b.side] = 3
    const s = g.scores()
    const team = g.teams[b.side]
    const total = team.members.reduce((a, m) => a + s[m], 0)
    expect(total).toBe(3 * POINT_SCALE)
    const other = team.members.find((m) => m !== b.receiver)!
    expect(s[b.receiver!]).toBeGreaterThan(s[other])
    expect(g.teams[1 - b.side].members.every((m) => s[m] === 0)).toBe(true)
    expect(Object.keys(g.teamMap())).toHaveLength(4)
  })

  it('2 人時 1 對 1，一人負責整個半場', () => {
    const g = make(['a', 'b'])
    expect(g.zones(0)).toHaveLength(1)
    const b = served(g)
    expect(b.receiver).toBe(g.teams[b.side].members[0])
  })
})
