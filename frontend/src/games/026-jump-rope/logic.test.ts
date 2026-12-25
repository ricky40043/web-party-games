import { describe, expect, it } from 'vitest'
import { AIR, RECOVERY, END_INTERVAL, FIRST_BEAT, GRACE, intervalAfter, JumpRopeLogic, LATE, makeBeats, START_INTERVAL, WINDOW } from './logic'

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

  it('在有效時間內起跳當下即刻記分，視窗邊界也算且不重複計分', () => {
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
    g.press('early', b - AIR - 0.05, b - AIR - 0.05)
    g.press('late', b + WINDOW + 0.05, b + 0.25)
    const outs = g.update(b + WINDOW + GRACE)
    expect(outs.sort()).toEqual(['early', 'late', 'none'])
    expect(g.jumpers.get('early')!.outAt).toBe(b)
    expect(g.alive()).toEqual(['ok'])
    expect(['early', 'late', 'none'].map(id => g.jumpers.get(id)?.miss)).toEqual(['太早', '太晚', '沒跳'])
  })

  it('滯空中再按無效：第一次跳躍已跨過繩子，補按不重複得分', () => {
    const g = new JumpRopeLogic(['a', 'b', 'c'], 60)
    const b = g.beats[0]
    g.press('c', b, b)
    expect(g.press('a', b - 0.35, b - 0.35)).toBe(true)
    expect(g.press('a', b - 0.1, b - 0.1)).toBe(false) // 還在空中（0.44 秒）
    expect(g.isAirborne('a', b - 0.1)).toBe(true)
    g.press('b', b, b)
    g.update(b + WINDOW + GRACE)
    expect(g.jumpers.get('a')!.outAt).toBeNull()
    expect(g.scores().a).toBe(1)
    // 落地恢復後可以再跳
    expect(g.press('c', b + AIR, b + AIR)).toBe(false)
    expect(g.press('b', b + AIR + RECOVERY, b + AIR + RECOVERY)).toBe(true)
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
    expect(g.isOver(b5 + 1)).toBe(false) // 還在等可能晚到的封包
    expect(g.isOver(b5 + WINDOW + LATE + 0.01)).toBe(true)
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
    expect(g.isOver(b + WINDOW + LATE + 0.01)).toBe(true)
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
    expect(g.ropePhase(b0).index).toBe(1)
    expect(g.resolved).toBe(0)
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
    expect(g.ropePhase(60).phase).toBeCloseTo(0.5)
  })

  it('每拍有效窗口完整顯示，準備提示不可當作起跳提示', () => {
    const g = new JumpRopeLogic(['a', 'b'], 60)
    for (const [i, b] of g.beats.entries()) {
      // 最快時相鄰窗口重疊，前後拍任一有效就必須顯示跳。
      const before = b - AIR - 0.01
      expect(g.jumpCue(before)).toBe(before <= g.beats[i - 1] + WINDOW + 1e-9 ? 'jump' : 'ready')
      expect(g.jumpCue(b - WINDOW)).toBe('jump')
      expect(g.jumpCue(b)).toBe('jump')
      expect(g.jumpCue(b + WINDOW)).toBe('jump')
      const after = b + WINDOW + 0.01
      expect(g.jumpCue(after) === 'jump').toBe(after + AIR > g.beats[i + 1])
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

describe('026 掃腳判定回歸', () => {
  it.each([0.25, 0.29, 0.30, 0.35, 0.40])('提早 %s 秒，掃腳仍滯空就算過關', lead => {
    const g = new JumpRopeLogic(['a'], 60)
    const t = FIRST_BEAT - lead
    g.press('a', t, t + 0.3)
    expect(g.isAirborne('a', FIRST_BEAT)).toBe(true)
    expect(g.jumpCue(t)).toBe('jump')
    expect(g.update(FIRST_BEAT + WINDOW + GRACE)).toEqual([])
    expect(g.scores().a).toBe(1)
  })

  it('有效視窗最後一刻按下，延遲 300ms 到達也不會先被淘汰', () => {
    const g = new JumpRopeLogic(['a'], 60)
    const t = FIRST_BEAT + WINDOW
    expect(g.update(t + 0.299)).toEqual([])
    expect(g.pressDetailed('a', t, t + 0.3).clearedBeat).toBe(0)
  })

  it.each([10, 20, 50, 80, 100, 120, 150, 200, 300])('每 %i ms 盲目連按不會全通', step => {
    for (let start = 0; start < 600; start += 25) {
      const g = new JumpRopeLogic(['a'], 60)
      for (let ms = start; ms < 60000 && !g.isOver(ms / 1000); ms += step) {
        g.update(ms / 1000)
        g.press('a', ms / 1000, ms / 1000)
      }
      g.update(60)
      expect(g.scores().a).toBeLessThan(g.beats.length)
      expect(g.alive()).toEqual([])
    }
  })
})

it.each([0.5, 1, 2])('時間倍率 %s，兩種跳法延遲 300ms 仍可連跳至最快節奏', scale => {
  const g = new JumpRopeLogic(['early', 'onTime'], 60, 30, GRACE / scale)
  for (const b of g.beats) {
    for (const [id, t] of [['early', b - 0.3], ['onTime', b]] as const) {
      const arrival = t + 0.3 / scale
      expect(g.update(arrival)).toEqual([])
      expect(g.pressDetailed(id, t, arrival).clearedBeat).not.toBeNull()
    }
  }
  expect(g.update(60)).toEqual([])
  expect(g.scores()).toEqual({ early: g.beats.length, onTime: g.beats.length })
})

it('漏拍等待結算時不可預先取得下一拍的分數，重複結算也不影響分數', () => {
  const g = new JumpRopeLogic(['a'], 60, 1)
  jumpBeats(g, ['a'], 1)
  const t = g.beats[2] - 0.3
  expect(g.pressDetailed('a', t, t).clearedBeat).toBeNull()
  expect(g.update(60)).toEqual(['a'])
  expect(g.update(60)).toEqual([])
  expect(g.scores().a).toBe(1)
})

describe.each([15, 20, 30, 40])('026 加速設定 %i 拍', ramp => {
  it.each([-0.29, 0, 0.1, 0.19, 0.2])('偏移 %s 秒並延遲 300ms，逐拍跳至結束', offset => {
    const g = new JumpRopeLogic(['p'], 60, ramp)
    for (const [i, beat] of g.beats.entries()) {
      const t = beat + offset
      expect(g.jumpCue(t)).toBe('jump')
      expect(g.update(t + 0.3)).toEqual([])
      expect(g.pressDetailed('p', t, t + 0.3).clearedBeat).toBe(i)
    }
    expect(g.update(60)).toEqual([])
    expect(g.scores().p).toBe(g.beats.length)
  })

  it('固定頻率從慢到快，包含最快拍距 600ms，均無法全通', () => {
    for (let period = 320; period <= 1400; period += 5) {
      for (let start = 0; start < period; start += 10) {
        const g = new JumpRopeLogic(['p'], 60, ramp)
        for (let ms = start; ms < 60000; ms += period) {
          if (g.update(ms / 1000).length) break
          g.press('p', ms / 1000, ms / 1000)
        }
        if (g.scores().p === g.beats.length) throw Error(`每 ${period}ms 按一次，從 ${start}ms 全通`)
      }
    }
  })
})

it('最快拍距下，上一跳仍跨過下一次掃腳，不能判沒跳或重複加分', () => {
  const g = new JumpRopeLogic(['p'], 60, 15)
  jumpBeats(g, ['p'], 16, 0.2)
  const b = g.beats[16]
  expect(g.isAirborne('p', b)).toBe(true)
  expect(g.update(b + WINDOW + GRACE)).toEqual([])
  expect(g.update(b + WINDOW + GRACE)).toEqual([])
  expect(g.scores().p).toBe(17)
})

describe('026 準時按但封包晚到（走伺服器、網路抖動）', () => {
  it.each([0.5, 0.7, 0.9, 1.0])('準時按、延遲 %s 秒才到：撤回淘汰並補分，之後照常跳', delay => {
    const g = new JumpRopeLogic(['a', 'b'], 60)
    const [b0, b1] = g.beats
    g.press('b', b0, b0)
    g.update(b0 + delay)
    const r = g.pressDetailed('a', b0, b0 + delay)
    expect(r.clearedBeat).toBe(0)
    expect(g.jumpers.get('a')!.outAt).toBeNull()
    g.press('a', b1, b1)
    g.press('b', b1, b1)
    expect(g.update(b1 + WINDOW + GRACE)).toEqual([])
    expect(g.scores()).toEqual({ a: 2, b: 2 })
  })

  it('最快節奏連續兩拍都晚到，依序補回', () => {
    const g = new JumpRopeLogic(['a', 'b'], 60, 2)
    jumpBeats(g, ['a', 'b'], 5)
    const [x, y] = g.beats.slice(5)
    expect(y - x).toBeCloseTo(END_INTERVAL)
    g.press('b', x, x)
    g.press('b', y, y)
    expect(g.update(y + WINDOW + GRACE)).toEqual(['a'])
    // 判定的寬限從各自的拍點算，x 的那一下此時仍在寬限內
    const now = x + WINDOW + LATE
    expect(g.pressDetailed('a', x, now)).toMatchObject({ clearedBeat: 5, revived: false })
    expect(g.pressDetailed('a', y, now)).toMatchObject({ clearedBeat: 6, revived: true })
    expect(g.jumpers.get('a')).toMatchObject({ outAt: null, miss: null, cleared: 7 })
  })

  it('太早、太晚或定案後才到的按鍵都不能撤回淘汰', () => {
    for (const [t, at] of [[-AIR - 0.05, 0.7], [WINDOW + 0.02, 0.7], [0, WINDOW + LATE + 0.05]]) {
      const g = new JumpRopeLogic(['a', 'b'], 60)
      const b = g.beats[0]
      g.press('b', b, b)
      expect(g.update(b + WINDOW + GRACE)).toEqual(['a'])
      expect(g.pressDetailed('a', b + t, b + at).clearedBeat).toBeNull()
      expect(g.jumpers.get('a')!.outAt).toBe(b)
    }
  })

  it.each([100, 200, 320, 450, 600, 700])('每 %i ms 亂按，加上忽快忽慢的延遲，仍不能全通', step => {
    for (let start = 0; start < 600; start += 50) {
      const g = new JumpRopeLogic(['a'], 60)
      const queue: { t: number; at: number }[] = []
      let last = 0
      for (let ms = start, i = 0; ms < 60000; ms += step, i++) {
        last = Math.max(last, ms / 1000 + [0.05, 0.9, 0.3, 0.6][i % 4])
        queue.push({ t: ms / 1000, at: last })
      }
      for (const q of queue) {
        g.update(q.at)
        g.press('a', q.t, q.at)
      }
      g.update(60)
      expect(g.scores().a).toBeLessThan(g.beats.length)
      expect(g.alive()).toEqual([])
    }
  })
})
