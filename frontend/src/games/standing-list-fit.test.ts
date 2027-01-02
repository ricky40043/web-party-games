import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cssAt } from '@/sdk/css-cascade.test-util'

/**
 * 右側 8 人排行放得下、不需捲動。尺寸係數以實拍截圖校準（1280×720 與 1920×1080）：
 * 內文行高 1.47、316 卡片 720p 高 41.4、314／315／317 列高 36、308 列高 54.6；頂欄 58、底欄 98／115。
 * 舞台固定 16:9，所以常見視窗會落在這幾種大小。
 */
const SIZES = [[1920, 1080], [1536, 864], [1366, 768], [1280, 720], [1024, 576]] as const
const px = (v?: string) => Number.parseFloat(v ?? '0')
const LINE = 1.47
const sheet = (num: string, mark: string) => {
  const dir = readdirSync(__dirname).find((d) => d.startsWith(`${num}-`))!
  const source = readFileSync(join(__dirname, dir, 'index.ts'), 'utf8')
  return source.split('`').find((part) => part.includes(`${mark} {`))!
}
const large = (w: number, h: number) => w >= 1180 && h >= 680
const clamp = (lo: number, v: number, hi: number) => Math.max(lo, Math.min(hi, v))
/** 扣掉頂欄、底欄（按鈕列＋名單）與上下留白後的高度 */
const room = (w: number, h: number) =>
  large(w, h)
    ? h - (39 + clamp(16, w * 0.012, 20) * 1.25) - (23 + clamp(44, h * 0.062, 54) + (h <= 760 ? 31 : 38)) - 20
    : h - 34 - 93 - 12

describe('右側排行 8 人完整顯示', () => {
  it.each([
    { num: '316', p: 'bp', extra: 0, tip: 2 },
    { num: '314', p: 'tb', extra: 0, tip: 2 },
    { num: '315', p: 'rc', extra: 52, tip: 1 },
    { num: '317', p: 'wc', extra: 0, tip: 0 },
  ])('$num', ({ num, p, extra, tip }) => {
    const css = sheet(num, `.${p}-standing-list`)
    for (const [w, h] of SIZES) {
      const at = cssAt(css, w, h), wide = large(w, h)
      const list = [`.${p}-standing-list`, `.${p}-standing-dense`]
      expect(at(list[0], 'max-height'), `${num} ${w}x${h} 不限高`).toBe('none')
      const avatar = px(at(`.${p}-standing-dense .pa-avatar`, 'width') ?? (num === '316' ? '28px' : '36px'))
      let row: number
      if (num === '316') {
        const sub = at('.bp-standing-dense [data-bp-card-sub]', 'font-size')
        const text = 14 * LINE + 1 + (sub ? px(sub) * 1.15 : 11 * LINE)
        row = Math.max(avatar, text) + 2 * px(at('.bp-standing-dense .bp-player-card-dense', 'padding')) + 2
      } else {
        const card = [`.${p}-standing-card`, `.${p}-standing-dense .${p}-standing-card`]
        const oneLine = at([`.${p}-standing-name`, `.${p}-standing-dense .${p}-standing-name`], 'white-space') === 'nowrap'
        row = Math.max(avatar, oneLine ? 14 * LINE : 34) + 2 * px(at(card, 'padding')) + 2
      }
      const cardPad = at(`.${p}-side-card`, 'padding')
      const pad = num === '316' && wide && h > 860 ? clamp(12, h * 0.02, 20) : px(cardPad ?? (h <= 580 ? '8px' : '12px'))
      const gap = num === '316' && wide && h > 860 ? clamp(8, h * 0.014, 12) : px(at(`.${p}-side-card`, 'gap'))
      const tipFont = num === '316' && wide && h > 860 ? clamp(14, w * 0.0105, 17) : px(at(`.${p}-side-tip`, 'font-size'))
      const tipH = tip ? tip * tipFont * 1.42 + 2 * px(at(`.${p}-side-tip`, 'padding')) + 2 : 0
      const parts = 2 + (tip ? 1 : 0) + (extra ? 1 : 0)
      const side = 2 * pad + 2 + 22 * LINE * (num === '316' && wide ? 1 : 0.7) + extra + tipH + (parts - 1) * gap
        + 8 * row + 2 + 7 * px(at(list, 'gap'))
      expect(side, `${num} ${w}x${h}`).toBeLessThanOrEqual(room(w, h))
    }
  })

  it('308', () => {
    const css = sheet('308', '.pb-rank-list')
    for (const [w, h] of SIZES) {
      const at = cssAt(css, w, h)
      expect(at('.pb-rank-list', 'max-height'), `${w}x${h} 不限高`).toBe('none')
      const line = Number(at('.pb-rank-dense .pb-rank-row', 'line-height') ?? LINE)
      const oneLine = at('.pb-rank-dense .pb-rank-name', 'white-space') === 'nowrap'
      // 右欄（線數、分數）比左欄高；名字換兩行時才由左欄決定
      const text = Math.max(25 * line, (oneLine ? 17 : 34) + 11 * line)
      const row = text + 7 + 2 + px(at(['.pb-rank-row', '.pb-rank-dense .pb-rank-row'], 'gap')) + 2 * px(at('.pb-rank-dense .pb-rank-row', 'padding'))
      const spot = at('.pb-rank-card:has(.pb-rank-dense) .pa-spotlight', 'display') === 'none' ? 0 : 63
      const gap = px(at('.pb-rank-card', 'gap'))
      const side = 2 * px(at('.pb-rank-card', 'padding')) + 2 + 21 + spot + (spot ? 2 : 1) * gap + 8 * row + 7 * px(at(['.pb-rank-list', '.pb-rank-dense'], 'gap'))
      expect(side, `308 ${w}x${h}`).toBeLessThanOrEqual(large(w, h) ? h - 59 - 57 - 20 : h - 37 - 47 - 12)
    }
  })

  it('317 左側詞牆不會被底欄切掉', () => {
    // 1280×720 實拍：內容共 589，其中輪到者的全身像 108
    const css = sheet('317', '.wc-standing-list')
    const portrait = px(cssAt(css, 1280, 720)('.wc-root .wc-turn-box .pa-spotlight-hero .pa-spotlight-portrait', 'height') ?? '108px')
    expect(589 - 108 + portrait).toBeLessThanOrEqual(room(1280, 720))
  })
})
