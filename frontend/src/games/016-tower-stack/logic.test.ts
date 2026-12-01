import { describe, expect, it } from 'vitest'
import { BASE_SPEED, BASE_W, FIELD, MAX_SPEED, moverLeft, NEXT_DELAY, speedFor, TowerStackLogic } from './logic'

const BASE_LEFT = (FIELD - BASE_W) / 2 // 20

describe('016 疊疊高塔', () => {
  it('方塊位置以開始移動的時間推算，碰到邊界反彈', () => {
    const m = { width: 60, startT: 1, fromRight: false, speed: 40 }
    expect(moverLeft(m, 1)).toBe(0)
    expect(moverLeft(m, 0.5)).toBe(0) // 還沒開始
    expect(moverLeft(m, 1.5)).toBeCloseTo(20)
    expect(moverLeft(m, 2)).toBeCloseTo(40) // 右邊界（100-60）
    expect(moverLeft(m, 2.5)).toBeCloseTo(20) // 反彈回來
    expect(moverLeft({ ...m, fromRight: true }, 1)).toBeCloseTo(40)
    expect(moverLeft({ ...m, fromRight: true }, 1.5)).toBeCloseTo(20)
  })

  it('速度逐層加快但有上限', () => {
    expect(speedFor(0)).toBe(BASE_SPEED)
    expect(speedFor(5)).toBeGreaterThan(speedFor(4))
    expect(speedFor(999)).toBe(MAX_SPEED)
  })

  it('對準下層 = 完美不切；偏一點 = 切掉超出部分', () => {
    const g = new TowerStackLogic(['a'], 40, 0)
    // 從左邊 0 出發，速度 45：到 left=20 需 20/45 秒
    const tPerfect = BASE_LEFT / BASE_SPEED
    const r1 = g.press('a', tPerfect, 5)!
    expect(r1.kind).toBe('perfect')
    expect(g.layers('a')).toBe(1)
    expect(g.topWidth('a')).toBe(BASE_W)

    // 第 2 塊從右側出發（left=40），速度 51，按在 left=30 的瞬間 → 右邊超出 10 被切掉
    const t0 = tPerfect + NEXT_DELAY
    const sp = speedFor(1)
    const r2 = g.press('a', t0 + 10 / sp, 5)!
    expect(r2.kind).toBe('place')
    if (r2.kind !== 'place') return
    expect(r2.block.left).toBeCloseTo(30)
    expect(r2.block.width).toBeCloseTo(50)
    expect(r2.cut.left).toBeCloseTo(80)
    expect(r2.cut.width).toBeCloseTo(10)
    expect(g.topWidth('a')).toBeCloseTo(50)
  })

  it('用按下的時刻而不是收到的時刻計算（晚到的輸入也公平）', () => {
    const g1 = new TowerStackLogic(['a'], 40, 0)
    const g2 = new TowerStackLogic(['a'], 40, 0)
    const t = 0.3
    const r1 = g1.press('a', t, 0.3)!
    const r2 = g2.press('a', t, 0.6)! // 晚 300ms 才收到
    expect(r1).toEqual(r2)
  })

  it('放下後的空檔內按不算，方塊還沒出現', () => {
    const g = new TowerStackLogic(['a'], 40, 0)
    expect(g.press('a', 0.2, 1)).not.toBeNull()
    expect(g.press('a', 0.2 + NEXT_DELAY / 2, 1)).toBeNull()
    expect(g.layers('a')).toBe(1)
    const g2 = new TowerStackLogic(['a'], 40, 1)
    expect(g2.press('a', 0.5, 1)).toBeNull() // 開始前
  })

  it('完全沒重疊就倒塌，之後不能再按', () => {
    const g = new TowerStackLogic(['a', 'b'], 40, 0)
    // 先切成很窄：在 left=0 時按（t=0）→ 重疊 [20,60] 寬 40
    expect(g.press('a', 0, 1)!.kind).toBe('place')
    expect(g.topWidth('a')).toBeCloseTo(40)
    // 下一塊寬 40、從右側 left=60 出發，正好在 left=60 按下 → 與 [20,60] 只碰邊，倒塌
    const r = g.press('a', NEXT_DELAY, 1)!
    expect(r.kind).toBe('collapse')
    const ta = g.towers.get('a')!
    expect(ta.collapsed).toBe(true)
    expect(ta.collapsedAt).toBeCloseTo(NEXT_DELAY)
    expect(g.press('a', 5, 5)).toBeNull()
    expect(g.layers('a')).toBe(1)
    expect(g.scores().a).toBe(1) // 倒塌的寬度算 0
    expect(g.details().a).toContain('倒塌')
  })

  it('分數 = 層數，同層數比剩餘寬度', () => {
    const g = new TowerStackLogic(['a', 'b', 'c'], 40, 0)
    g.press('a', BASE_LEFT / BASE_SPEED, 1) // 完美：寬 60
    g.press('b', 0.1, 1) // 偏移：寬較窄
    const s = g.scores()
    expect(Math.floor(s.a)).toBe(1)
    expect(Math.floor(s.b)).toBe(1)
    expect(s.a).toBeGreaterThan(s.b)
    expect(s.b).toBeGreaterThan(s.c)
    expect(Math.floor(s.c)).toBe(0)
  })

  it('每人節奏獨立：一人按不影響別人的方塊', () => {
    const g = new TowerStackLogic(['a', 'b'], 40, 0)
    g.press('a', 0.4, 1)
    expect(g.towers.get('b')!.mover!.startT).toBe(0)
    expect(g.towers.get('a')!.mover!.startT).toBeCloseTo(0.4 + NEXT_DELAY)
  })

  it('時間到或全員倒塌就結束，同分同分數', () => {
    const g = new TowerStackLogic(['a', 'b'], 40, 0)
    expect(g.isOver(10)).toBe(false)
    expect(g.isOver(40)).toBe(true)
    expect(g.press('a', 40, 40)).toBeNull()
    expect(g.scores().a).toBe(g.scores().b)

    const h = new TowerStackLogic(['a'], 40, 0)
    h.press('a', 0, 1)
    h.press('a', NEXT_DELAY, 1)
    expect(h.isOver(1)).toBe(true)
  })
})
