import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

/**
 * 在 freepad 上派發一整筆 touch 的 pointer 事件（座標 0..1）。
 * 合成事件的 pointerId 不是真的指標，setPointerCapture 會丟例外，先在元素上換成空函式。
 * 找不到觸控板（回合結束）就回傳 false。
 */
async function stroke(page: Page, pts: { x: number; y: number }[], gapMs: number) {
  return page
    .evaluate(
      async ({ pts, gapMs }) => {
        const el = document.querySelector('[data-testid="freepad"]') as HTMLElement | null
        if (!el) return false
        ;(el as any).setPointerCapture = () => {}
        const box = el.getBoundingClientRect()
        const fire = (type: string, p: { x: number; y: number }) =>
          el.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              pointerId: 1,
              isPrimary: true,
              pointerType: 'touch',
              buttons: type === 'pointerup' ? 0 : 1,
              clientX: box.left + p.x * box.width,
              clientY: box.top + p.y * box.height,
            }),
          )
        fire('pointerdown', pts[0])
        for (const p of pts.slice(1)) {
          await new Promise((r) => setTimeout(r, gapMs))
          fire('pointermove', p)
        }
        fire('pointerup', pts[pts.length - 1])
        return true
      },
      { pts, gapMs },
    )
    .catch(() => false)
}

// 快速來回劃線；玩家 i 越後面劃得越慢、停得越久，名次才有差異
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const y0 = 0.15 + Math.random() * 0.5
    const pts = Array.from({ length: 16 }, (_, k) => ({
      x: k % 2 ? 0.92 : 0.08,
      y: Math.min(0.95, Math.max(0.05, y0 + (Math.random() - 0.5) * 0.3)),
    }))
    const ok = await stroke(page, pts, 40 + i * 12)
    await sleep(ok ? 120 + i * 90 : 300)
  }
}
export default bot
