import { describe, expect, it } from 'vitest'
import { directionFromDelta, SwipeRunner } from './swipeDirection'

describe('054 四方向滑動', () => {
  it('上下左右與螢幕方向一致，斜滑依主要軸', () => {
    expect(directionFromDelta(40, 0)).toBe('right')
    expect(directionFromDelta(-40, 0)).toBe('left')
    expect(directionFromDelta(0, -40)).toBe('up')
    expect(directionFromDelta(0, 40)).toBe('down')
    expect(directionFromDelta(60, -30)).toBe('right')
    expect(directionFromDelta(10, -60)).toBe('up')
  })
  it('輕點、小幅抖動與無效數值不選方向', () => {
    expect(directionFromDelta(0, 0)).toBeNull()
    expect(directionFromDelta(23, -23)).toBeNull()
    expect(directionFromDelta(NaN, 40)).toBeNull()
    expect(directionFromDelta(Infinity, 0)).toBeNull()
  })
  it('滑一次並放手後每330ms持續同方向輸入', () => {
    const r = new SwipeRunner()
    expect(r.tick(0)).toBeNull()
    expect(r.choose('right', 0)).toBe('right')
    expect(r.tick(329)).toBeNull()
    expect(r.tick(330)).toBe('right')
    expect(r.tick(660)).toBe('right')
  })
  it('轉向立刻替換舊方向，仍遵守既有步進冷卻', () => {
    const r = new SwipeRunner()
    r.choose('right', 0)
    expect(r.choose('up', 150)).toBeNull()
    expect(r.direction).toBe('up')
    expect(r.tick(330)).toBe('up')
    expect(r.choose('left', 660)).toBe('left')
  })
  it('停止後不再送出，重新滑動不繞過冷卻', () => {
    const r = new SwipeRunner()
    r.choose('right', 0)
    r.stop()
    expect(r.tick(100)).toBeNull()
    expect(r.direction).toBeNull()
    expect(r.choose('down', 200)).toBeNull()
    expect(r.tick(330)).toBe('down')
    r.stop()
    expect(r.tick(4000)).toBeNull()
  })
  it('瀏覽器計時延遲不會補送大量舊指令', () => {
    const r = new SwipeRunner()
    r.choose('up', 0)
    expect(r.tick(10000)).toBe('up')
    expect(r.tick(10000)).toBeNull()
    expect(r.tick(10329)).toBeNull()
    expect(r.tick(10330)).toBe('up')
  })
})
