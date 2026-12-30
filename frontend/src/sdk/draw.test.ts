import { describe, expect, it, vi } from 'vitest'
import { fitLabel, fitTwoLineLabel, hintPill, measureApprox, statusLine, text, timerBar } from './draw'

function surface() {
  let px = 0
  const g = {
    set font(v: string) { px = Number(/(\d+)px/.exec(v)![1]) },
    measureText: (s: string) => ({ width: s.length * px }),
    beginPath: vi.fn(), roundRect: vi.fn(), fill: vi.fn(), stroke: vi.fn(), fillText: vi.fn(),
  }
  return { g: g as unknown as CanvasRenderingContext2D, ...g }
}

describe('statusLine', () => {
  it('短句置中並有深色底板', () => {
    const { g, roundRect, fillText } = surface()
    statusLine(g, '剩餘 4 人')
    const [x, , w] = roundRect.mock.calls[0]
    expect(x + w / 2).toBe(960)
    expect(fillText.mock.calls[0][1]).toBe(960)
  })
  it('可以指定字色，底板仍是深色', () => {
    const { g, roundRect, fillText } = surface()
    const styles: unknown[] = []
    roundRect.mockImplementation(() => styles.push('板'))
    fillText.mockImplementation(() => styles.push((g as { fillStyle: unknown }).fillStyle))
    statusLine(g, '可抓取！', 32, '', '#86efac')
    expect(styles).toEqual(['板', '#86efac'])
  })
  it('長句不壓到左上提示，也不超出右邊', () => {
    for (const s of ['開傘上升並推金幣｜收傘下降｜顧落地', '很長的狀態說明'.repeat(9)]) {
      const { g, roundRect } = surface()
      statusLine(g, s)
      const [x, , w] = roundRect.mock.calls[0]
      expect(x).toBeGreaterThanOrEqual(612)
      expect(x + w).toBeLessThanOrEqual(1884)
    }
  })
})

describe('hintPill', () => {
  const lines = (s: string) => {
    let px = 0
    const drawn: { s: string; left: number; right: number; y: number }[] = [], box: number[][] = []
    const g = {
      set font(v: string) { px = Number(/(\d+)px/.exec(v)![1]) },
      measureText: (t: string) => ({ width: [...t].length * px }),
      beginPath() {}, fill() {}, stroke() {},
      roundRect: (...a: number[]) => box.push(a),
      fillText: (t: string, x: number, y: number) => drawn.push({ s: t, left: x - [...t].length * px / 2, right: x + [...t].length * px / 2, y }),
    }
    hintPill(g as unknown as CanvasRenderingContext2D, s)
    const [x, y, w, h] = box[0]
    for (const l of drawn) {
      expect(l.left, l.s).toBeGreaterThanOrEqual(x)
      expect(l.right, l.s).toBeLessThanOrEqual(x + w)
      expect(l.y).toBeGreaterThan(y)
      expect(l.y).toBeLessThan(y + h)
    }
    return drawn.map(l => l.s)
  }
  it('短提示維持一行', () => expect(lines('只可在己方半圓石台移動。')).toHaveLength(1))
  it('250 的長提示在標點處分兩行，不超出框也不缺字', () => {
    const hint = '對準拍點與方向猛抽桌布！連擊越高香檳塔越高，看到 💣 紅布別抽！'
    expect(lines(hint)).toEqual(['對準拍點與方向猛抽桌布！', '連擊越高香檳塔越高，看到 💣 紅布別抽！'])
  })
  it('沒有標點的長句也放得下', () => expect(lines('很長的操作提示'.repeat(6)).join('')).toBe('很長的操作提示'.repeat(6)))
})

describe('timerBar', () => {
  function recordTimerBar(remaining: number, total: number) {
    const rects: { x: number; y: number; w: number; h: number; r: number; fill: string; stroke: string }[] = []
    const texts: { s: string; x: number; y: number; color: string }[] = []
    let fillStyle = ''
    let strokeStyle = ''
    let px = 30
    let lastRect: number[] = []
    const g = {
      canvas: { dataset: {} },
      set font(v: string) { const m = /(\d+)px/.exec(v); if (m) px = Number(m[1]) },
      set fillStyle(v: string) { fillStyle = v },
      get fillStyle() { return fillStyle },
      set strokeStyle(v: string) { strokeStyle = v },
      get strokeStyle() { return strokeStyle },
      measureText: (s: string) => ({ width: [...s].length * px * 0.6 }),
      beginPath: () => { lastRect = [] },
      roundRect: (...a: number[]) => { lastRect = a },
      fill: () => {
        if (lastRect.length >= 5) {
          rects.push({ x: lastRect[0], y: lastRect[1], w: lastRect[2], h: lastRect[3], r: lastRect[4], fill: fillStyle, stroke: strokeStyle })
        }
      },
      stroke: () => {
        if (rects.length) rects[rects.length - 1].stroke = strokeStyle
      },
      fillText: (s: string, x: number, y: number) => { texts.push({ s, x, y, color: fillStyle }) },
    }
    timerBar(g as unknown as CanvasRenderingContext2D, remaining, total)
    return { rects, texts }
  }

  function alphaOf(color: string): number {
    const m = /rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/.exec(color)
    return m ? Number(m[1]) : 1
  }

  it('任何剩餘長度（含過半與紅警）皆有高不透明底槽、獨立置中數字膠囊與淺色數字', () => {
    for (const [remaining, total] of [[45, 45], [22.5, 45], [4.5, 45], [3, 45], [0.5, 45]]) {
      const { rects, texts } = recordTimerBar(remaining, total)
      // 背景底槽 alpha >= 0.8
      expect(alphaOf(rects[0].fill), `rem=${remaining}`).toBeGreaterThanOrEqual(0.8)
      // 獨立置中數字膠囊（寬小於進度條底槽且置中 x=960，覆蓋數字區域）
      const pill = rects[rects.length - 1]
      expect(pill.x + pill.w / 2).toBeCloseTo(960, 1)
      expect(pill.w).toBeGreaterThanOrEqual(80)
      expect(pill.w).toBeLessThan(200)
      expect(alphaOf(pill.fill)).toBeGreaterThanOrEqual(0.9)
      // 數字使用高對比淺色（#fff / #ffffff / #fef08a）而非深棕黑
      expect(texts).toHaveLength(1)
      expect(['#fff', '#ffffff', '#fef08a']).toContain(texts[0].color.toLowerCase())
      expect(texts[0].x).toBe(960)
      expect(Number.isNaN(Number(texts[0].s))).toBe(false)
    }
  })

  it('total 為 0 時安全繪製不產生 NaN', () => {
    const { rects, texts } = recordTimerBar(0, 0)
    for (const r of rects) {
      expect(Number.isFinite(r.x + r.y + r.w + r.h)).toBe(true)
    }
    expect(texts[0].s).toBe('0')
  })
})

describe('text 的寬度上限', () => {
  const drawn = (s: string, size: number, max?: number) => {
    const { g, fillText } = surface()
    text(g, s, 0, 0, size, '#fff', 'left', 800, max)
    const out = fillText.mock.calls[0][0] as string
    return { out, width: (g.measureText(out) as { width: number }).width }
  }
  it('放得下或沒給上限就照原樣', () => {
    expect(drawn('小晴', 30, 100)).toEqual({ out: '小晴', width: 60 })
    expect(drawn('傳說中的漩渦鳴人（仙人模式）', 30).width).toBe(420)
  })
  it('長名字先縮字、全名保留；真的放不下才加「…」，一定不超出', () => {
    expect(drawn('傳說中的漩渦鳴人（仙人模式）', 30, 300).out).toBe('傳說中的漩渦鳴人（仙人模式）')
    const tight = drawn('傳說中的漩渦鳴人（仙人模式）', 30, 120)
    expect(tight.out.endsWith('…')).toBe(true)
    for (const max of [300, 200, 120]) expect(drawn('傳說中的漩渦鳴人（仙人模式）', 30, max).width).toBeLessThanOrEqual(max)
  })
})

describe('fitLabel & fitTwoLineLabel', () => {
  it('短名維持 maxSize 不截斷，中等長名先縮字完整顯示', () => {
    expect(fitLabel(measureApprox, '小明', 140, 20, 12)).toEqual({ text: '小明', size: 20, truncated: false })
    const mid = fitLabel(measureApprox, '唱歌的Spark', 110, 20, 12)
    expect(mid.truncated).toBe(false)
    expect(mid.text).toBe('唱歌的Spark')
    expect(mid.size).toBeLessThan(20)
    expect(measureApprox(mid.text, mid.size)).toBeLessThanOrEqual(110)

    const paren = fitLabel(measureApprox, '無敵的大和（狼形態）', 140, 22, 12)
    expect(paren.truncated).toBe(false)
    expect(paren.text).toBe('無敵的大和（狼形態）')
  })

  it('超長名降到 minSize 才加省略號，不硬切也不切壞 emoji', () => {
    const emojiName = '🎮🎉超級無敵霹靂長名稱測試玩家'
    const res = fitLabel(measureApprox, emojiName, 110, 20, 12)
    expect(res.truncated).toBe(true)
    expect(res.size).toBe(12)
    expect(res.text.endsWith('…')).toBe(true)
    expect(measureApprox(res.text, res.size)).toBeLessThanOrEqual(110)
    expect(() => decodeURIComponent(encodeURIComponent(res.text))).not.toThrow()
  })

  it('fitTwoLineLabel 先縮字再換兩行顯示全名，兩行仍超寬才在第二行補省略號', () => {
    const mid = fitTwoLineLabel(measureApprox, '軟綿綿的Crimson', 100, 17, 11)
    expect(mid.truncated).toBe(false)
    expect(mid.lines.join('')).toBe('軟綿綿的Crimson')
    for (const line of mid.lines) expect(measureApprox(line, mid.size)).toBeLessThanOrEqual(100)

    const long = fitTwoLineLabel(measureApprox, '拍照很兇的星野愛（Vega）極長後綴測試', 96, 17, 11)
    expect(long.truncated).toBe(true)
    expect(long.lines).toHaveLength(2)
    expect(long.lines[1].endsWith('…')).toBe(true)
    for (const line of long.lines) expect(measureApprox(line, long.size)).toBeLessThanOrEqual(96)
  })
})
