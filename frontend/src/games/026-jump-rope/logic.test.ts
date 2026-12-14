import { describe, expect, it } from 'vitest'
import { AIR, END_INTERVAL, FIRST_BEAT, GRACE, intervalAfter, JumpRopeLogic, makeBeats, START_INTERVAL, WINDOW } from './logic'

/** 讓 ids 在第 0..n-1 拍都準時跳 */
function jumpBeats(g: JumpRopeLogic, ids: string[], n: number, offset = 0) {
  for (let k = 0; k < n; k++) {
    const b = g.beats[k]
    ids.forEach((id) => g.press(id, b + offset, b + offset))
    g.update(b + WINDOW + GRACE)
  }
}

describe('026 跳繩大賽', () => {
  it('間隔從 1.4 秒縮短到 0.6 秒，拍子都在時限內能結算', () => {
    expect(intervalAfter(0)).toBeCloseTo(START_INTERVAL)
    expect(intervalAfter(1000)).toBeCloseTo(END_INTERVAL)
    const beats = makeBeats(60)
    expect(beats[0]).toBe(FIRST_BEAT)
    for (let i = 1; i < beats.length; i++) {
      const d = beats[i] - beats[i - 1]
      expect(d).toBeGreaterThanOrEqual(END_INTERVAL - 1e-9)
      expect(d).toBeLessThanOrEqual(START_INTERVAL + 1e-9)
      if (i > 1) expect(d).toBeLessThanOrEqual(beats[i - 1] - beats[i - 2] + 1e-9)
    }
    expect(beats[beats.length - 1] + WINDOW + GRACE).toBeLessThanOrEqual(60)
  })

  it('在 ±WINDOW 內起跳當下即刻記分，視窗邊界也算且不重複計分', () => {
    const g = new JumpRopeLogic(['a', 'b', 'c'], 60)
    const b = g.beats[0]
    const ra = g.pressDetailed('a', b - WINDOW, b)
    const rb = g.pressDetailed('b', b + WINDOW, b + WINDOW)
    const rc = g.pressDetailed('c', b, b)
    expect(ra.clearedBeat).toBe(0)
    expect(rb.clearedBeat).toBe(0)
    expect(rc.clearedBeat).toBe(0)
    // 不必等 update(GRACE) 就已經立刻得分！
    expect(g.scores()).toEqual({ a: 1, b: 1, c: 1 })
    expect(g.update(b + WINDOW + GRACE)).toEqual([])
    expect(g.scores()).toEqual({ a: 1, b: 1, c: 1 })
  })

  it('沒跳、太早跳（落地後繩子才到）或太晚跳都會絆倒', () => {
    const g = new JumpRopeLogic(['ok', 'none', 'early', 'late'], 60)
    const b = g.beats[0]
    g.press('ok', b, b)
    g.press('early', b - WINDOW - 0.05, b - 0.2)
    g.press('late', b + WINDOW + 0.05, b + 0.25)
    const outs = g.update(b + WINDOW + GRACE)
    expect(outs.sort()).toEqual(['early', 'late', 'none'])
    expect(g.jumpers.get('early')!.outAt).toBe(b)
    expect(g.alive()).toEqual(['ok'])
  })

  it('滯空中再按無效：太早跳之後補按也救不回來', () => {
    const g = new JumpRopeLogic(['a', 'b', 'c'], 60)
    const b = g.beats[0]
    g.press('c', b, b)
    expect(g.press('a', b - 0.35, b - 0.35)).toBe(true)
    expect(g.press('a', b - 0.1, b - 0.1)).toBe(false) // 還在空中（0.44 秒）
    expect(g.isAirborne('a', b - 0.1)).toBe(true)
    g.press('b', b, b)
    g.update(b + WINDOW + GRACE)
    expect(g.jumpers.get('a')!.outAt).toBe(b)
    // 落地後可以再跳
    expect(g.press('b', b + AIR, b + AIR)).toBe(true)
  })

  it('用按下的時刻判定：晚到的輸入在結算前到達仍然算', () => {
    const g = new JumpRopeLogic(['a', 'b'], 60)
    const b = g.beats[0]
    g.update(b + WINDOW) // 還沒到結算時間
    expect(g.press('a', b + 0.05, b + WINDOW + 0.12)).toBe(true) // 晚到但仍在結算前
    g.press('b', b, b)
    expect(g.update(b + WINDOW + GRACE)).toEqual([])
    expect(g.scores().a).toBe(1)
  })

  it('其他人淘汰後存活者繼續跳下去，直到全員淘汰或時間到才結束', () => {
    const g = new JumpRopeLogic(['a', 'b', 'c'], 60)
    jumpBeats(g, ['a', 'b', 'c'], 2)
    // 第 3 拍 c 沒跳 → c 個別淘汰，a、b 繼續跳
    const b2 = g.beats[2]
    g.press('a', b2, b2)
    g.press('b', b2, b2)
    expect(g.update(b2 + WINDOW + GRACE)).toEqual(['c'])
    expect(g.isOver(b2 + 1)).toBe(false)
    // 第 4 拍 b 沒跳 → 只剩 a 一人存活，遊戲不中斷，a 可繼續刷高分！
    const b3 = g.beats[3]
    g.press('a', b3, b3)
    expect(g.update(b3 + WINDOW + GRACE)).toEqual(['b'])
    expect(g.isOver(b3 + 1)).toBe(false)
    // 第 5 拍 a 繼續跳過！
    const b4 = g.beats[4]
    expect(g.press('a', b4, b4)).toBe(true)
    expect(g.update(b4 + WINDOW + GRACE)).toEqual([])
    expect(g.scores()).toEqual({ a: 5, b: 3, c: 2 })
    // 第 6 拍 a 沒跳 → 全員淘汰才結束
    const b5 = g.beats[5]
    expect(g.update(b5 + WINDOW + GRACE)).toEqual(['a'])
    expect(g.isOver(b5 + 1)).toBe(true)
    expect(g.details().c).toContain('淘汰')
    // 結束後不再結算、不能再跳
    expect(g.update(59)).toEqual([])
    expect(g.press('a', 59, 59)).toBe(false)
  })

  it('同一拍一起絆倒 = 同分，全員出局結束', () => {
    const g = new JumpRopeLogic(['a', 'b'], 60)
    jumpBeats(g, ['a', 'b'], 3)
    const b = g.beats[3]
    expect(g.update(b + WINDOW + GRACE).sort()).toEqual(['a', 'b'])
    expect(g.isOver(b + 1)).toBe(true)
    expect(g.scores()).toEqual({ a: 3, b: 3 })
  })

  it('時間到全員存活就同分結束', () => {
    const g = new JumpRopeLogic(['a', 'b'], 60)
    jumpBeats(g, ['a', 'b'], g.beats.length)
    expect(g.isOver(59.9)).toBe(false)
    expect(g.isOver(60)).toBe(true)
    expect(g.scores().a).toBe(g.beats.length)
    expect(g.scores().b).toBe(g.beats.length)
  })

  it('繩子相位：拍子時刻在腳下，兩拍中間在頭頂', () => {
    const g = new JumpRopeLogic(['a', 'b'], 60)
    const [b0, b1] = g.beats
    expect(g.ropePhase(b0).phase).toBeCloseTo(0)
    expect(g.ropePhase((b0 + b1) / 2).phase).toBeCloseTo(0.5)
    expect(g.ropePhase(b0 - START_INTERVAL / 2).phase).toBeCloseTo(0.5)
  })
})

describe('026 畫面提示與判定同步', () => {
  it('首拍前繩子在頭頂等待，不顯示虛假的掃腳時機', () => {
    const g = new JumpRopeLogic(['a'], 60)
    expect(g.ropePhase(0).phase).toBeCloseTo(0.5)
    expect(g.ropePhase(1.1).phase).toBeCloseTo(0.5)
    expect(g.jumpCue(0)).toBe('wait')
  })

  it('每拍有效窗口完整顯示，準備提示不可當作起跳提示', () => {
    const g = new JumpRopeLogic(['a', 'b'], 60)
    for (const b of g.beats) {
      expect(g.jumpCue(b - WINDOW - 0.01)).toBe('ready')
      expect(g.jumpCue(b - WINDOW)).toBe('jump')
      expect(g.jumpCue(b)).toBe('jump')
      expect(g.jumpCue(b + WINDOW)).toBe('jump')
      expect(g.jumpCue(b + WINDOW + 0.01)).not.toBe('jump')
    }
  })

  it('單人與兩人跟著提示連續三拍得分，保留延遲寬限', () => {
    for (const ids of [['a'], ['a', 'b']]) {
      const g = new JumpRopeLogic(ids, 60)
      for (const b of g.beats.slice(0, 3)) {
        const t = b - WINDOW + 0.12
        expect(g.jumpCue(t)).toBe('jump')
        ids.forEach(id => expect(g.press(id, t, t + 0.15)).toBe(true))
        expect(g.update(b + WINDOW + GRACE)).toEqual([])
      }
      ids.forEach(id => expect(g.scores()[id]).toBe(3))
    }
  })
})
