// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { drawVoyageHostHud, geometry } from './visual'
import { draw } from '@/sdk'
import type { Note } from './logic'

const LONG_NAME = '剛睡醒的星野愛超級無敵長名字選手（Aelynn）'

function makeRecordingCtx() {
  const texts: { s: string; x: number; y: number; size: number; align: CanvasTextAlign }[] = []
  const rects: { x: number; y: number; w: number; h: number }[] = []
  let px = 14
  let align: CanvasTextAlign = 'center'
  const g = {
    set font(v: string) {
      const m = /(\d+(?:\.\d+)?)px/.exec(v)
      if (m) px = Number(m[1])
    },
    set textAlign(v: CanvasTextAlign) {
      align = v
    },
    get textAlign() {
      return align
    },
    textBaseline: 'middle',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    globalAlpha: 1,
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    beginPath() {},
    closePath() {},
    arc() {},
    ellipse() {},
    moveTo() {},
    lineTo() {},
    fill() {},
    stroke() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
    fillRect: (x: number, y: number, w: number, h: number) => {
      rects.push({ x, y, w, h })
    },
    measureText: (t: string) => ({ width: draw.measureApprox(t, px) }),
    fillText: (t: string, x: number, y: number) => {
      texts.push({ s: String(t), x, y, size: px, align })
    },
  } as unknown as CanvasRenderingContext2D
  return { g, texts, rects }
}

describe('297-star-voyage display', () => {
  it.each([
    { w: 480, h: 490 },
    { w: 320, h: 310 },
  ])('單格 $w×$h 下長名＋高分 999,999 不橫切星環、不碰右上分數且不壓進度條', ({ w, h }) => {
    const { g, texts, rects } = makeRecordingCtx()
    // 造足量命中讓分數達高分級距（用滿 200 顆 perfect）
    const notes: Note[] = Array.from({ length: 200 }, (_, i) => ({
      id: i,
      kind: 'tap' as const,
      t: 1000 + i * 200,
      angle: (i * 37) % 360,
    }))
    const judged = new Map(notes.map((n) => [n.id, 'perfect' as const]))

    drawVoyageHostHud(g, w, h, { notes, judged, song: 12000, duration: 40000, roll: 0, name: LONG_NAME }, false)

    const { cy, r } = geometry(w, h, false)
    const ringTop = cy - r
    const ringBottom = cy + r * 1.1

    const nameItem = texts.find((t) => t.align === 'left')
    const scoreItem = texts.find((t) => t.align === 'right')
    expect(nameItem, '缺少玩家名字').toBeTruthy()
    expect(scoreItem, '缺少右上分數').toBeTruthy()

    // 分數必須完整保留千分位數字
    expect(scoreItem!.s).toMatch(/^\d{1,3}(,\d{3})*$/)

    // 名字不得無「…」硬切，且與右上分數保留至少 10px 淨空
    expect(nameItem!.s.endsWith('…') || nameItem!.s === LONG_NAME).toBe(true)
    const nameRight = nameItem!.x + draw.measureApprox(nameItem!.s, nameItem!.size)
    const scoreLeft = scoreItem!.x - draw.measureApprox(scoreItem!.s, scoreItem!.size)
    expect(nameRight, `名字靠近或重疊分數: nameRight=${nameRight} scoreLeft=${scoreLeft}`).toBeLessThanOrEqual(scoreLeft - 10)

    // 頂部名字底緣不可壓到星環本體
    expect(nameItem!.y + nameItem!.size / 2, `名字壓到星環頂緣: ${ringTop}`).toBeLessThanOrEqual(ringTop)

    // 進度條移至底緣，不可橫切名字與星環外圈刻度
    const progressBar = rects.find((rc) => rc.h === 3 && rc.w >= w * 0.5)
    expect(progressBar, '缺少底部進度條').toBeTruthy()
    expect(progressBar!.y, `進度條壓到星環外圈刻度: ringBottom=${ringBottom}`).toBeGreaterThanOrEqual(ringBottom)
  })
})
