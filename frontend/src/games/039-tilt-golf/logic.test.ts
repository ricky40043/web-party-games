import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import { BALL_R, CH, CW, HOLE_LIMIT, HOLES, makeCourses, PAUSE, strokesFor, TiltGolfLogic, TIMEOUT_STROKES, type Course } from './logic'

/** 空球場：從左邊打到右邊 */
const flat = (): Course => ({ start: { x: 2, y: 4.5 }, cup: { x: 14, y: 4.5 }, blocks: [], slopes: [] })
const flats = () => [flat(), flat(), flat()]

function run(g: TiltGolfLogic, from: number, to: number, each?: (t: number) => void) {
  let t = from
  const evs = { sunk: [] as string[], timeout: [] as string[] }
  while (t < to - 1e-9) {
    t = Math.min(to, t + 1 / 60)
    each?.(t)
    const e = g.step(1 / 60, t)
    evs.sunk.push(...e.sunk)
    evs.timeout.push(...e.timeout)
  }
  return evs
}

/** 用 0.1 格的網格做 BFS：球（含半徑）能不能從開球點走到洞 */
function reachable(c: Course) {
  const step = 0.1
  const nx = Math.round(CW / step)
  const ny = Math.round(CH / step)
  const free = (i: number, j: number) => {
    const x = (i + 0.5) * step
    const y = (j + 0.5) * step
    if (x < BALL_R || y < BALL_R || x > CW - BALL_R || y > CH - BALL_R) return false
    return c.blocks.every((b) => {
      const px = Math.max(b.x, Math.min(b.x + b.w, x))
      const py = Math.max(b.y, Math.min(b.y + b.h, y))
      return Math.hypot(x - px, y - py) >= BALL_R
    })
  }
  const seen = new Uint8Array(nx * ny)
  const si = Math.floor(c.start.x / step)
  const sj = Math.floor(c.start.y / step)
  const q = [[si, sj]]
  seen[sj * nx + si] = 1
  for (let h = 0; h < q.length; h++) {
    const [i, j] = q[h]
    if (Math.hypot((i + 0.5) * step - c.cup.x, (j + 0.5) * step - c.cup.y) < 0.2) return true
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const a = i + di
      const b = j + dj
      if (a < 0 || b < 0 || a >= nx || b >= ny || seen[b * nx + a] || !free(a, b)) continue
      seen[b * nx + a] = 1
      q.push([a, b])
    }
  }
  return false
}

describe('039 滾球高爾夫', () => {
  it('桿數換算：每 3 秒 1 桿（進位、至少 1 桿），超時 = 限時桿數 + 3', () => {
    expect(strokesFor(0.4)).toBe(1)
    expect(strokesFor(3)).toBe(1)
    expect(strokesFor(3.01)).toBe(2)
    expect(strokesFor(13.9)).toBe(5)
    expect(TIMEOUT_STROKES).toBe(strokesFor(HOLE_LIMIT) + 3)
    expect(HOLES * (HOLE_LIMIT + PAUSE)).toBeLessThanOrEqual(45 + PAUSE)
  })

  it('球場由種子決定；開球點、洞不會被障礙蓋住，而且一定滾得到', () => {
    expect(makeCourses(seededRandom('a'))).toEqual(makeCourses(seededRandom('a')))
    for (let s = 0; s < 40; s++) {
      const cs = makeCourses(seededRandom(`s${s}`))
      expect(cs.length).toBe(HOLES)
      for (const c of cs) {
        expect(c.blocks.length).toBeGreaterThanOrEqual(2)
        expect(c.slopes.length).toBeGreaterThanOrEqual(1)
        for (const b of c.blocks) {
          expect(b.h).toBeLessThanOrEqual(CH / 2)
          expect(b.y).toBeGreaterThanOrEqual(0)
          expect(b.y + b.h).toBeLessThanOrEqual(CH)
        }
        expect(reachable(c)).toBe(true)
      }
    }
  })

  it('往洞的方向傾斜會滾進洞：記下秒數換算的桿數，休息後換下一洞', () => {
    const g = new TiltGolfLogic(['a', 'b'], 45, flats())
    g.tilt('a', 0.6, 0)
    const a = g.golfers.get('a')!
    let t = 0
    const ev = { sunk: [] as string[] }
    while (t < 10 && !ev.sunk.length) ev.sunk = run(g, t, (t += 1 / 60)).sunk
    expect(ev.sunk).toEqual(['a'])
    expect(t).toBeGreaterThan(1)
    expect(t).toBeLessThan(6)
    expect(a.strokes.length).toBe(1)
    expect(a.strokes[0]).toBe(strokesFor(a.seconds[0]))
    expect(a.restUntil).not.toBeNull()
    // b 沒動
    expect(g.golfers.get('b')!.x).toBeCloseTo(2)
    run(g, t, t + PAUSE + 0.1)
    expect(a.hole).toBe(1)
    expect(a.restUntil).toBeNull()
  })

  it('球太快會從洞口滑過，不算進洞', () => {
    const g = new TiltGolfLogic(['a'], 45, flats())
    const a = g.golfers.get('a')!
    a.x = 12
    a.vx = 8
    g.tilt('a', 1, 0)
    const ev = run(g, 0, 0.3)
    expect(ev.sunk).toEqual([])
    expect(a.x).toBeGreaterThan(14)
  })

  it('撞到障礙與邊框會被擋住', () => {
    const c = flat()
    c.blocks = [{ x: 6, y: 0, w: 1, h: 9 }]
    const g = new TiltGolfLogic(['a'], 45, [c, c, c])
    g.tilt('a', 1, 0)
    run(g, 0, 3)
    const a = g.golfers.get('a')!
    expect(a.x).toBeLessThanOrEqual(6 - BALL_R + 1e-6)
    g.tilt('a', 0, 1) // 往前 → 往畫面上方
    run(g, 3, 5)
    expect(a.y).toBeGreaterThanOrEqual(BALL_R - 1e-6)
    expect(a.y).toBeLessThan(1)
  })

  it('坡道會把球推向坡的方向', () => {
    const c = flat()
    c.slopes = [{ x: 0, y: 0, w: 16, h: 9, ax: 0, ay: 3 }]
    const g = new TiltGolfLogic(['a'], 45, [c, c, c])
    run(g, 0, 1)
    expect(g.golfers.get('a')!.vy).toBeGreaterThan(0)
  })

  it('每洞超時算限時桿數 + 3，三洞打完就結束', () => {
    const g = new TiltGolfLogic(['a'], 45, flats())
    const ev = run(g, 0, 44.5)
    expect(ev.timeout).toEqual(['a', 'a', 'a'])
    expect(g.total('a')).toBe(TIMEOUT_STROKES * 3)
    expect(g.isOver(44.5)).toBe(true)
    expect(g.details().a).toBe(`${TIMEOUT_STROKES * 3} 桿（${TIMEOUT_STROKES}+${TIMEOUT_STROKES}+${TIMEOUT_STROKES}）`)
  })

  it('計分：桿數越少越好；時間到沒打完的洞以超時計；同桿數同分', () => {
    const g = new TiltGolfLogic(['a', 'b', 'c'], 45, flats())
    g.golfers.get('a')!.strokes = [1, 2, 2]
    g.golfers.get('a')!.hole = HOLES
    g.golfers.get('b')!.strokes = [2, 3]
    g.golfers.get('c')!.strokes = [2, 3]
    const s = g.scores()
    expect(s.a).toBe(5)
    expect(s.b).toBe(5 + TIMEOUT_STROKES)
    expect(s.b).toBe(s.c)
    expect(g.isOver(30)).toBe(false)
    expect(g.isOver(45)).toBe(true)
    // 結束後不再前進
    g.tilt('b', 1, 0)
    g.step(0.1, 45)
    expect(g.golfers.get('b')!.vx).toBe(0)
  })

  it('輸入亂值被夾住，斷線歸零，未知玩家忽略', () => {
    const g = new TiltGolfLogic(['a'], 45, flats())
    g.tilt('a', -7, NaN)
    expect(g.golfers.get('a')!.tx).toBe(-1)
    expect(g.golfers.get('a')!.ty).toBe(0)
    g.release('a')
    expect(g.golfers.get('a')!.tx).toBe(0)
    g.tilt('ghost', 1, 1)
    expect(g.golfers.size).toBe(1)
  })
})
