import { describe, expect, it } from 'vitest'
import { ShakeDetector, SwingDetector, TiltFilter, dominantDir, normalizePower } from './motion'

const sample = (t: number, x = 0, y = 0, z = 0) => ({ t, x, y, z })

describe('SwingDetector', () => {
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

  it('清除準備階段的搖晃樣本，不會把倒數前動作算入正式遊戲', () => {
    const d = new ShakeDetector()
    d.push(sample(0, 20))
    d.push(sample(40, -20))
    d.reset()
    expect(d.push(sample(80, 20))).toBeNull()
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
