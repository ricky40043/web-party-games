import { describe, expect, it } from 'vitest'
import { ForwardThrustDetector, ShakeDetector, SwingDetector, TiltFilter, dominantDir, normalizeMotionTimestamp, normalizePower, resolveSwingDirection, MotionSampler } from './motion'

const sample = (t: number, x = 0, y = 0, z = 0) => ({ t, x, y, z })

describe('SwingDetector', () => {
  it('accepts separate 188 ms rhythm swings but ignores rebound', () => {
    const d = SwingDetector.forRhythm()
    const events = [0, 188].flatMap(start => [9, 15, 12, 10, 0, -13, 0].map((v, i) => d.push(sample(start + i * 16, 0, v))))
    expect(events.filter(Boolean).map(e => e?.at)).toEqual([16, 204])
  })

  it('一次揮動只觸發一次，方向與力道正確', () => {
    const d = new SwingDetector(14, 45, 350)
    const events: { dir: string; power: number }[] = []
    const series = [0, 5, 18, 30, 26, 12, 6, 2, 0]
    series.forEach((v, i) => {
      const e = d.push(sample(i * 16, 0, -v, 0))
      if (e) events.push(e)
    })
    expect(events).toHaveLength(1)
    expect(events[0].dir).toBe('down')
    expect(events[0].power).toBeGreaterThan(0.3)
    expect(events[0].power).toBeLessThanOrEqual(1)
  })

  it('冷卻時間內的回彈不會被算成第二下', () => {
    const d = new SwingDetector(14, 45, 350)
    let n = 0
    const push = (t: number, y: number) => d.push(sample(t, 0, y, 0)) && n++
    push(0, 20)
    push(16, 3) // 第一下結束
    push(40, 22) // 回彈，在冷卻內
    push(60, 2)
    expect(n).toBe(1)
    push(500, 25)
    push(520, 1)
    expect(n).toBe(2)
  })

  it('小晃動不觸發', () => {
    const d = new SwingDetector()
    for (let i = 0; i < 50; i++) expect(d.push(sample(i * 16, 3, -4, 2))).toBeNull()
  })

  it('力道正規化在 0..1', () => {
    expect(normalizePower(14, 14, 45)).toBeCloseTo(0.05)
    expect(normalizePower(100, 14, 45)).toBe(1)
    expect(dominantDir({ x: 9, y: 2, z: 1 })).toBe('right')
    expect(dominantDir({ x: 0, y: 0, z: -9 })).toBe('forward')
  })
})

describe('ShakeDetector', () => {
  it('來回搖晃會持續觸發，有冷卻', () => {
    const d = new ShakeDetector(9, 400, 2, 120)
    let n = 0
    for (let i = 0; i < 60; i++) {
      const x = i % 2 === 0 ? 18 : -18
      if (d.push(sample(i * 40, x))) n++
    }
    // 2.4 秒、冷卻 120ms：觸發次數有上限
    expect(n).toBeGreaterThan(5)
    expect(n).toBeLessThanOrEqual(20)
  })

  it('單向推動不算搖晃', () => {
    const d = new ShakeDetector()
    let n = 0
    for (let i = 0; i < 30; i++) if (d.push(sample(i * 40, 20))) n++
    expect(n).toBe(0)
  })
})

describe('TiltFilter', () => {
  it('以校正姿勢為零點、限制在 -1..1、有死區', () => {
    const f = new TiltFilter(30, 0.06)
    f.calibrate(40, 5)
    let v = { x: 0, y: 0 }
    for (let i = 0; i < 30; i++) v = f.push(40, 5 + 60)
    expect(v.x).toBeCloseTo(1, 1)
    for (let i = 0; i < 30; i++) v = f.push(41, 5)
    expect(v.x).toBeCloseTo(0, 1)
    expect(v.y).toBe(0)
  })
})

describe('單次揮動實機問題回歸', () => {
  it('自然輕揮 9～12 m/s² 即可觸發，不必用力甩手機', () => {
    const d = new SwingDetector()
    const events = [0, 4, 9, 12, 10, 3, 0].flatMap((y, i) => {
      const e = d.push(sample(i * 20, 0, y))
      return e ? [e] : []
    })
    expect(events).toHaveLength(1)
    expect(events[0].dir).toBe('up')
    expect(events[0].power).toBeGreaterThan(.2)
  })
  it('向上揮後的較強反向煞車，不會把方向判成向下', () => {
    const d = new SwingDetector()
    expect(d.push(sample(0, 0, 11))).toBeNull()
    const e = d.push(sample(40, 0, -23))
    expect(e?.dir).toBe('up')
    expect(d.push(sample(80, 0, -24))).toBeNull()
    expect(d.push(sample(120))).toBeNull()
  })
  it('低頻取樣或未回落時，最多等待 90ms 左右，不會卡住也不會連發', () => {
    const d = new SwingDetector()
    expect(d.push(sample(0, 0, 10))).toBeNull()
    expect(d.push(sample(50, 0, 11))).toBeNull()
    expect(d.push(sample(100, 0, 12))).not.toBeNull()
    for (let t = 150; t < 1000; t += 50) expect(d.push(sample(t, 0, 12))).toBeNull()
    d.push(sample(1000))
    expect(d.push(sample(1050, 0, 12))).toBeNull()
    expect(d.push(sample(1100))).not.toBeNull()
  })
  it('手腕小幅快速轉動也能揮動，慢速姿勢調整不算', () => {
    const d = new SwingDetector()
    for (let t = 0; t < 200; t += 20) expect(d.push({ ...sample(t, 1, 2), rotation: 35 })).toBeNull()
    expect(d.push({ ...sample(200, 1, 2), rotation: 180 })).toBeNull()
    expect(d.push({ ...sample(240), rotation: 20 })).not.toBeNull()
  })
  it('方向提示不再吞掉有效揮動，any 保留實際方向', () => {
    expect(resolveSwingDirection('up', 'down')).toBe('up')
    expect(resolveSwingDirection('down', 'left')).toBe('down')
    expect(resolveSwingDirection('any', 'forward')).toBe('forward')
  })
  it('倒數及鎖定時清除動作，不把上一個動作補送', () => {
    const d = new SwingDetector()
    d.push(sample(0, 0, 16))
    d.reset()
    expect(d.push(sample(30))).toBeNull()
    expect(d.push(sample(60, 0, 11))).toBeNull()
    expect(d.push(sample(100))).not.toBeNull()
  })
  it('缺值感測資料不算收到；重力回退與陀螺儀可正常讀取', () => {
    const s = new MotionSampler()
    expect(s.read({ acceleration: { x: null, y: null, z: null } }, 0)).toBeNull()
    expect(s.read({ acceleration: { x: 0, y: 0, z: 0 }, accelerationIncludingGravity: { x: 0, y: 9.8, z: 0 } }, 20)?.y).toBe(0)
    expect(s.read({ acceleration: { x: 0, y: 0, z: 0 }, accelerationIncludingGravity: { x: 0, y: 22, z: 0 } }, 40)?.y).toBeGreaterThan(9)
    expect(s.read({ rotationRate: { alpha: 180, beta: 0, gamma: 0 } }, 60)?.rotation).toBe(180)
    expect(s.read({ acceleration: { x: NaN, y: 0, z: 0 } }, 80)).toBeNull()
  })
})


describe('forward rhythm thrust', () => {
  it('returns one forward event with the peak timestamp and ignores its return', () => {
    const d = new ForwardThrustDetector()
    expect(d.push(sample(10, 1, 0, -13))).toBeNull()
    expect(d.push(sample(26, 1, 0, -9))).toMatchObject({ dir: 'forward', at: 10 })
    expect(d.push(sample(42, 0, 0, 16))).toBeNull()
    expect(d.push(sample(100, 0, 0, -17))).toBeNull()
    d.push(sample(200))
    d.push(sample(250))
    expect(d.push(sample(280, 1, 0, -8))).toBeNull()
    expect(d.push(sample(296, 1, 0, -12))).toMatchObject({ dir: 'forward', at: 296 })
  })

  it.each([
    [15, 1, -5, 0], [0, -15, -4, 0], [1, 0, 15, 0], [1, 0, -10, 145],
  ])('does not score the wrong direction or a rotation', (x, y, z, rotation) => {
    const d = new ForwardThrustDetector()
    for (let i = 0; i < 5; i++) expect(d.push({ x, y, z, rotation, t: i * 16 })).toBeNull()
  })
})

describe('normalizeMotionTimestamp', () => {
  it('keeps monotonic timestamps near performance.now() and falls back for epoch/invalid values', () => {
    expect(normalizeMotionTimestamp(12340, 12400)).toBe(12340)
    expect(normalizeMotionTimestamp(12420, 12400)).toBe(12420)
    // Unix epoch timestamp or 0 or NaN must fall back to performance.now()
    expect(normalizeMotionTimestamp(1_766_000_000_000, 12400)).toBe(12400)
    expect(normalizeMotionTimestamp(0, 12400)).toBe(12400)
    expect(normalizeMotionTimestamp(NaN, 12400)).toBe(12400)
    expect(normalizeMotionTimestamp(undefined, 12400)).toBe(12400)
  })
})
