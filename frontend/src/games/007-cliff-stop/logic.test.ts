import { describe, expect, it } from 'vitest'
import {
  CLIFF,
  CliffStopLogic,
  crossTime,
  FALL_ANIM_MS,
  motionAt,
  SETTLE_MS,
  stopPosition,
  stopTime,
  T_HOLD_FALL,
  T_VMAX,
  X_VMAX,
} from './logic'

// 剛好停在崖邊的按住秒數：7H² + (14H)²/36 = 100
const H_BEST = Math.sqrt(100 / (7 + 196 / 36))

describe('007 懸崖急停：物理公式', () => {
  it('加速段與煞車距離符合封閉公式', () => {
    expect(stopPosition(0)).toBe(0)
    expect(stopPosition(1)).toBeCloseTo(7 + 196 / 36, 6)
    expect(stopPosition(H_BEST)).toBeCloseTo(CLIFF, 6)
    // 超過極速上限後以 40 m/s 巡航
    expect(T_VMAX).toBeCloseTo(40 / 14, 9)
    expect(X_VMAX).toBeCloseTo(0.5 * 14 * T_VMAX ** 2, 9)
    expect(stopPosition(T_VMAX + 0.1)).toBeCloseTo(X_VMAX + 4 + 1600 / 36, 6)
  })

  it('動畫位置會連續地走到停止位置', () => {
    const H = 2
    expect(motionAt(H, H).x).toBeCloseTo(28, 6)
    expect(motionAt(H, stopTime(H)).x).toBeCloseTo(stopPosition(H), 6)
    expect(motionAt(H, stopTime(H) + 5).x).toBeCloseTo(stopPosition(H), 6)
    expect(motionAt(H, stopTime(H) + 5).v).toBeCloseTo(0, 6)
    let prev = -1
    for (let t = 0; t < stopTime(H); t += 0.05) {
      const x = motionAt(H, t).x
      expect(x).toBeGreaterThanOrEqual(prev)
      prev = x
    }
  })

  it('一直按住約 3.93 秒到崖邊；越過崖邊的時間正確', () => {
    expect(T_HOLD_FALL).toBeCloseTo(T_VMAX + (CLIFF - X_VMAX) / 40, 9)
    expect(crossTime(Infinity)).toBe(T_HOLD_FALL)
    expect(crossTime(2)).toBeNull()
    const c = crossTime(H_BEST + 0.1)!
    expect(c).toBeGreaterThan(H_BEST + 0.1)
    expect(motionAt(H_BEST + 0.1, c).x).toBeCloseTo(CLIFF, 6)
  })
})

describe('007 懸崖急停：規則', () => {
  it('用輸入時間計算按住時長，與收到時間無關；第二次 press 忽略', () => {
    const g = new CliffStopLogic(['a'], 30)
    expect(g.press('a', 1000)).toBe(true)
    expect(g.release('a', 3000)).toBe(true)
    expect(g.finalPosition('a')).toBeCloseTo(stopPosition(2), 9)
    expect(g.press('a', 5000)).toBe(false)
    expect(g.release('a', 9000)).toBe(false)
    expect(g.finalPosition('a')).toBeCloseTo(stopPosition(2), 9)
    expect(g.press('ghost', 0)).toBe(false)
  })

  it('沒按就放開不算；放開時間早於按下時視為 0 秒', () => {
    const g = new CliffStopLogic(['a', 'b'], 30)
    expect(g.release('a', 100)).toBe(false)
    g.press('b', 5000)
    g.release('b', 4000)
    expect(g.finalPosition('b')).toBe(0)
  })

  it('越接近崖邊分數越高；掉下去 -1、沒按 0', () => {
    const g = new CliffStopLogic(['near', 'far', 'fall', 'none'], 30)
    g.press('near', 0)
    g.release('near', Math.floor(H_BEST * 1000) - 5)
    g.press('far', 0)
    g.release('far', 1500)
    g.press('fall', 0)
    g.release('fall', Math.ceil(H_BEST * 1000) + 30)
    const s = g.scores()
    expect(s.near).toBeGreaterThan(99)
    expect(s.near).toBeLessThanOrEqual(CLIFF)
    expect(s.near).toBeGreaterThan(s.far)
    expect(s.far).toBeGreaterThan(s.none)
    expect(s.none).toBe(0)
    expect(s.fall).toBe(-1)
    const d = g.details()
    expect(d.fall).toBe('掉下去了')
    expect(d.none).toBe('離崖邊 100.00 m')
    expect(d.near).toMatch(/^離崖邊 0\.\d\d m$/)
  })

  it('崖邊的臨界點：差 1 ms 就是停住與掉下去的差別', () => {
    const g = new CliffStopLogic(['a', 'b'], 30)
    const edge = Math.floor(H_BEST * 1000)
    g.press('a', 0)
    g.release('a', edge)
    g.press('b', 0)
    g.release('b', edge + 1)
    expect(g.cars.get('a')!.fallen).toBe(false)
    expect(g.scores().a).toBeGreaterThan(99.9)
    expect(g.cars.get('b')!.fallen).toBe(true)
    expect(g.scores().b).toBe(-1)
  })

  it('一直按著不放，開到崖邊就掉下去，之後放開無效', () => {
    const g = new CliffStopLogic(['a', 'b'], 30)
    g.press('a', 0)
    expect(g.tick(T_HOLD_FALL * 1000 - 10)).toEqual([])
    expect(g.tick(T_HOLD_FALL * 1000 + 1)).toEqual(['a'])
    expect(g.tick(T_HOLD_FALL * 1000 + 100)).toEqual([])
    expect(g.release('a', 5000)).toBe(false)
    expect(g.scores().a).toBe(-1)
  })

  it('同樣的按住時長同分', () => {
    const g = new CliffStopLogic(['a', 'b'], 30)
    g.press('a', 100)
    g.release('a', 2100)
    g.press('b', 700)
    g.release('b', 2700)
    const s = g.scores()
    expect(s.a).toBe(s.b)
  })

  it('全部停穩或掉落動畫播完才結束；時間到一定結束', () => {
    const g = new CliffStopLogic(['a', 'b'], 30)
    expect(g.isOver(0, 1)).toBe(false)
    expect(g.isOver(0, 30)).toBe(true)
    g.press('a', 0)
    g.release('a', 2000)
    g.press('b', 0)
    g.release('b', 3000) // 掉下去
    const aDone = stopTime(2) * 1000 + SETTLE_MS
    const bDone = crossTime(3)! * 1000 + FALL_ANIM_MS
    expect(g.settled('a', aDone - 1)).toBe(false)
    expect(g.settled('a', aDone + 1)).toBe(true)
    expect(g.isOver(Math.max(aDone, bDone) - 1, 5)).toBe(false)
    expect(g.isOver(Math.max(aDone, bDone) + 1, 5)).toBe(true)
  })

  it('沒按的人會讓遊戲等到時間到', () => {
    const g = new CliffStopLogic(['a', 'b'], 30)
    g.press('a', 0)
    g.release('a', 1000)
    expect(g.isOver(60000, 29)).toBe(false)
    expect(g.isOver(60000, 30)).toBe(true)
  })

  it('時間到時還按著的人視為當下放開', () => {
    const g = new CliffStopLogic(['a'], 30)
    g.press('a', 27000)
    g.finishAll(28500)
    expect(g.finalPosition('a')).toBeCloseTo(stopPosition(1.5), 9)
  })

  it('畫面狀態：加速、煞車（有煞車痕）、停止、掉落', () => {
    const g = new CliffStopLogic(['a', 'b', 'c'], 30)
    expect(g.view('a', 0).phase).toBe('idle')
    g.press('a', 0)
    expect(g.view('a', 1000).phase).toBe('accel')
    g.release('a', 2000)
    const brake = g.view('a', 2500)
    expect(brake.phase).toBe('brake')
    expect(brake.releaseX).toBeCloseTo(28, 6)
    const stop = g.view('a', 10000)
    expect(stop.phase).toBe('stopped')
    expect(stop.x).toBeCloseTo(stopPosition(2), 6)
    g.press('b', 0)
    g.release('b', 3500)
    const f = g.view('b', 6000)
    expect(f.phase).toBe('falling')
    expect(f.x).toBeGreaterThan(CLIFF)
    expect(f.fallFor).toBeGreaterThan(0)
    // 一直按著的人在掉落前畫面上不會超過崖邊
    g.press('c', 0)
    expect(g.view('c', T_HOLD_FALL * 1000 - 50).x).toBeLessThanOrEqual(CLIFF)
  })
})
