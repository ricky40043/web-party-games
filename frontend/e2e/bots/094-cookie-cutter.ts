import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

/**
 * 在 freepad 上派發一筆 touch 拖曳（座標 0..1）。找不到觸控板（回合結束）就回傳 false。
 * 合成事件的 pointerId 不是真的指標，setPointerCapture 會丟例外，先換成空函式。
 */
async function stroke(page: Page, a: { x: number; y: number }, b: { x: number; y: number }, steps: number, gapMs: number) {
  return page
    .evaluate(
      async ({ a, b, steps, gapMs }) => {
        const el = document.querySelector('[data-testid="freepad"]') as HTMLElement | null
        if (!el) return false
        ;(el as any).setPointerCapture = () => {}
        const box = el.getBoundingClientRect()
        const fire = (type: string, t: number) =>
          el.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              pointerId: 1,
              isPrimary: true,
              pointerType: 'touch',
              buttons: type === 'pointerup' ? 0 : 1,
              clientX: box.left + (a.x + (b.x - a.x) * t) * box.width,
              clientY: box.top + (a.y + (b.y - a.y) * t) * box.height,
            }),
          )
        fire('pointerdown', 0)
        for (let k = 1; k <= steps; k++) {
          await new Promise((r) => setTimeout(r, gapMs))
          fire('pointermove', k / steps)
        }
        fire('pointerup', 1)
        return true
      },
      { a, b, steps, gapMs },
    )
    .catch(() => false)
}

// 同一個動作兩種角色都適用：躲藏者拖一下 = 移動到終點；切刀手拖一下 = 切一刀。
// index 越後面拖得越慢、停越久，表現才有差異
const bot: Bot = async (page, i) => {
  await sleep(150 + i * 100)
  while (!(await roundOver(page))) {
    const a = { x: 0.1 + Math.random() * 0.8, y: 0.1 + Math.random() * 0.8 }
    const b = { x: 0.1 + Math.random() * 0.8, y: 0.1 + Math.random() * 0.8 }
    const ok = await stroke(page, a, b, 6, 40 + i * 10)
    await sleep(ok ? 500 + i * 120 + Math.random() * 600 : 300)
  }
}
export default bot
