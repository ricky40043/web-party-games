import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  BALL_R,
  BUMPER_DEF,
  BUMPER_POINTS,
  flipperTip,
  FLIP_THICK,
  LIVES,
  MAX_SPEED,
  PinballLogic,
  SUB_DT,
  SWING_SEC,
  Table,
  TARGET_BONUS,
  TW,
  WALLS,
  WALL_THICK,
  type Flipper,
  type StepEvents,
} from './logic'

const noEv = (): StepEvents => ({ bumpers: [], targetsLit: [], bonus: false, drained: false, out: false })

/** 球心相對於線段的位置：s = 投影比例（0..1 在線段範圍內），side = 有號距離（正 = 上方那側） */
function sideOf(ax: number, ay: number, bx: number, by: number, x: number, y: number) {
  const ex = bx - ax
  const ey = by - ay
  const l = Math.hypot(ex, ey)
  const s = ((x - ax) * ex + (y - ay) * ey) / (l * l)
  // 法向量取朝上（y 較小）那一側
  let nx = ey / l
  let ny = -ex / l
  if (ny > 0) {
    nx = -nx
    ny = -ny
  }
  return { s, side: (x - ax) * nx + (y - ay) * ny }
}

function flipperSide(f: Flipper, x: number, y: number) {
  const tip = flipperTip(f)
  return sideOf(f.px, f.py, tip.x, tip.y, x, y)
}

describe('111 彈珠台：擋板', () => {
  it('按一下擋板揮上去，約 0.25 秒後自己放下', () => {
    const t = new Table(seededRandom(1))
    const f = t.flippers.L
    t.flip('L')
    for (let k = 0; k < 24; k++) t.substep(SUB_DT, noEv()) // 0.1 秒
    expect(f.angle).toBeCloseTo(f.up, 5)
    for (let k = 0; k < Math.round((SWING_SEC + 0.2) / SUB_DT); k++) t.substep(SUB_DT, noEv())
    expect(f.angle).toBeCloseTo(f.rest, 5)
  })

  it('連按會延長揮動時間；延遲到的按鍵從按下時算起', () => {
    const t = new Table(seededRandom(2))
    t.time = 10
    t.flip('R', 9.9)
    expect(t.flippers.R.upUntil).toBeCloseTo(9.9 + SWING_SEC)
    t.flip('R', 10)
    expect(t.flippers.R.upUntil).toBeCloseTo(10 + SWING_SEC)
  })

  it('揮動時給球往上的衝量', () => {
    const t = new Table(seededRandom(3))
    const f = t.flippers.L
    // 把球放在靜止的左擋板中段上方
    const mid = { x: f.px + Math.cos(f.angle) * 55, y: f.py + Math.sin(f.angle) * 55 }
    t.ball = { x: mid.x, y: mid.y - (BALL_R + FLIP_THICK) - 0.5, vx: 0, vy: 0 }
    t.flip('L')
    let minVy = 0
    for (let k = 0; k < 60; k++) {
      t.substep(SUB_DT, noEv())
      if (t.ball) minVy = Math.min(minVy, t.ball.vy)
    }
    expect(minVy).toBeLessThan(-700)
  })

  it('不管怎麼揮、球多快，球都不會從上方穿到擋板下面', () => {
    const rnd = seededRandom(4)
    for (let trial = 0; trial < 300; trial++) {
      const t = new Table(seededRandom(100 + trial))
      const side = rnd() < 0.5 ? 'L' : 'R'
      const f = t.flippers[side]
      const s0 = 0.15 + rnd() * 0.8
      const tip = flipperTip(f)
      const x0 = f.px + (tip.x - f.px) * s0
      const y0 = f.py + (tip.y - f.py) * s0 - 60 - rnd() * 40
      const ang = Math.PI / 2 + (rnd() - 0.5) * 1.2
      t.ball = { x: x0, y: y0, vx: Math.cos(ang) * MAX_SPEED, vy: Math.sin(ang) * MAX_SPEED }
      const flipAt = Math.floor(rnd() * 40)
      let prev = flipperSide(f, x0, y0)
      for (let k = 0; k < 120 && t.ball; k++) {
        if (k === flipAt) t.flip(side)
        if (k === flipAt + 70) t.flip(side)
        t.substep(SUB_DT, noEv())
        const b = t.ball as { x: number; y: number } | null
        if (!b) break
        const r = flipperSide(f, b.x, b.y)
        // 在擋板範圍內，球心不可能一步從上方跑到下方（穿過板身）
        if (r.s > 0 && r.s < 1 && prev.s > 0 && prev.s < 1) expect(Math.sign(r.side)).toBe(Math.sign(prev.side))
        // 球在板身範圍內時，球心與板面距離至少是半徑＋厚度（允許浮點誤差）
        if (r.s > 0.02 && r.s < 0.98) expect(Math.abs(r.side)).toBeGreaterThan(BALL_R + FLIP_THICK - 1)
        prev = r
      }
    }
  })
})

describe('111 彈珠台：牆', () => {
  it('高速撞左右上牆不會穿出', () => {
    const rnd = seededRandom(5)
    for (let trial = 0; trial < 200; trial++) {
      const t = new Table(seededRandom(trial))
      const a = rnd() * Math.PI * 2
      t.ball = { x: 100 + rnd() * 300, y: 60 + rnd() * 400, vx: Math.cos(a) * MAX_SPEED, vy: Math.sin(a) * MAX_SPEED }
      for (let k = 0; k < 480 && t.ball; k++) {
        t.substep(SUB_DT, noEv())
        if (!t.ball) break
        expect(t.ball.x).toBeGreaterThanOrEqual(BALL_R - 1e-9)
        expect(t.ball.x).toBeLessThanOrEqual(TW - BALL_R + 1e-9)
        expect(t.ball.y).toBeGreaterThanOrEqual(BALL_R - 1e-9)
      }
    }
  })

  it('斜導軌擋得住高速球（不會鑽到導軌下方）', () => {
    const rnd = seededRandom(6)
    const guides = [WALLS[2], WALLS[3]]
    for (let trial = 0; trial < 200; trial++) {
      const t = new Table(seededRandom(trial + 7))
      const g = guides[trial % 2]
      const s0 = 0.1 + rnd() * 0.8
      const x0 = g.ax + (g.bx - g.ax) * s0
      const y0 = g.ay + (g.by - g.ay) * s0 - 50
      t.ball = { x: x0, y: y0, vx: (rnd() - 0.5) * 600, vy: MAX_SPEED }
      for (let k = 0; k < 60 && t.ball; k++) {
        t.substep(SUB_DT, noEv())
        if (!t.ball) break
        const r = sideOf(g.ax, g.ay, g.bx, g.by, t.ball.x, t.ball.y)
        if (r.s > 0 && r.s < 1) expect(r.side).toBeGreaterThan(BALL_R + WALL_THICK - 1)
      }
    }
  })
})

describe('111 彈珠台：計分與命數', () => {
  it('擊中保險桿 +10 並被彈開', () => {
    const t = new Table(seededRandom(8))
    const bp = BUMPER_DEF[2]
    t.ball = { x: bp.x, y: bp.y - bp.r - BALL_R - 10, vx: 0, vy: 400 }
    const ev = noEv()
    for (let k = 0; k < 30; k++) t.substep(SUB_DT, ev)
    expect(ev.bumpers).toContain(2)
    expect(t.score).toBe(BUMPER_POINTS)
    expect(t.ball!.vy).toBeLessThan(0)
  })

  it('目標燈全亮 +100，之後重置', () => {
    const t = new Table(seededRandom(9))
    const ev = noEv()
    t.targets.forEach((tg) => {
      t.ball = { x: tg.x, y: tg.y - tg.r - BALL_R + 1, vx: 0, vy: 50 }
      t.substep(SUB_DT, ev)
    })
    expect(ev.bonus).toBe(true)
    expect(t.score).toBe(TARGET_BONUS)
    expect(t.bonusCount).toBe(1)
    t.ball = null
    t.respawnAt = 999
    for (let k = 0; k < 240; k++) t.substep(SUB_DT, noEv())
    expect(t.targets.every((x) => !x.lit)).toBe(true)
  })

  it('球掉出底部扣一顆命、稍後重新發球；3 顆用完該台結束', () => {
    const t = new Table(seededRandom(10))
    for (let life = LIVES; life > 0; life--) {
      t.ball = { x: TW / 2, y: 790, vx: 0, vy: 900 }
      const ev = t.step(0.1)
      expect(ev.drained).toBe(true)
      expect(t.lives).toBe(life - 1)
      if (life > 1) {
        for (let k = 0; k < 11; k++) t.step(0.1)
        expect(t.ball).not.toBeNull()
      } else expect(ev.out).toBe(true)
    }
    expect(t.out).toBe(true)
    expect(t.flip('L')).toBe(false)
  })

  it('沒人按擋板的球最後會掉下去（中間缺口夠大）', () => {
    const t = new Table(seededRandom(11))
    t.ball = { x: TW / 2, y: 600, vx: 0, vy: 0 }
    let drained = false
    for (let k = 0; k < 40 && !drained; k++) drained = t.step(0.1).drained
    expect(drained).toBe(true)
  })

  it('時間到或全員球用完結束；分數為各台得分', () => {
    const L = new PinballLogic(['a', 'b'], 90, seededRandom(12))
    expect(L.isOver(10)).toBe(false)
    expect(L.isOver(90)).toBe(true)
    L.tables.get('a')!.score = 230
    L.tables.forEach((t) => (t.lives = 0))
    expect(L.isOver(10)).toBe(true)
    expect(L.scores()).toEqual({ a: 230, b: 0 })
    expect(L.flip('a', 'X')).toBe(false)
  })

  it('長時間模擬：多台同時跑不會出現 NaN，球都在桌內', () => {
    const L = new PinballLogic(['a', 'b', 'c'], 90, seededRandom(13))
    const rnd = seededRandom(14)
    for (let k = 0; k < 60 * 60; k++) {
      if (rnd() < 0.08) L.flip(['a', 'b', 'c'][Math.floor(rnd() * 3)], rnd() < 0.5 ? 'L' : 'R')
      L.step(1 / 60)
      L.tables.forEach((t) => {
        if (!t.ball) return
        expect(Number.isFinite(t.ball.x) && Number.isFinite(t.ball.y)).toBe(true)
        expect(t.ball.x).toBeGreaterThanOrEqual(BALL_R - 1e-9)
        expect(t.ball.x).toBeLessThanOrEqual(TW - BALL_R + 1e-9)
      })
    }
  })
})
