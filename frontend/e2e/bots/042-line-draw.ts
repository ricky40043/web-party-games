import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

/**
 * 在 freepad 上派發一整筆 touch 的 pointer 事件（座標 0..1）。
 * 合成事件的 pointerId 不是真的指標，setPointerCapture 會丟例外，先在元素上換成空函式。
 * 找不到觸控板（回合結束）就直接回傳 false。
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

// 隨機曲線：玩家 i 越後面越亂（0 號畫得最圓滑），名次才有差異
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const n = 30
    const k = 1 + Math.floor(Math.random() * 3)
    const phase = Math.random() * Math.PI * 2
    const noise = 0.02 + i * 0.03
    const pts = Array.from({ length: n }, (_, j) => {
      const t = (j / (n - 1)) * Math.PI * 2
      return {
        x: Math.min(1, Math.max(0, 0.5 + Math.cos(t) * 0.35 + (Math.random() - 0.5) * noise)),
        y: Math.min(1, Math.max(0, 0.5 + Math.sin(t * k + phase) * 0.3 + (Math.random() - 0.5) * noise)),
      }
    })
    const ok = await stroke(page, pts, 30)
    await sleep(ok ? 1500 + i * 300 : 300)
  }
}
export default bot
