import type { Page } from '@playwright/test'
import { roundOver, sleep, type Bot } from '../helpers'

/**
 * 在 freepad 上派發一整筆 touch 的 pointer 事件（座標 0..1）；只有一個點就是「點一下」。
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
        await new Promise((r) => setTimeout(r, gapMs))
        fire('pointerup', pts[pts.length - 1])
        return true
      },
      { pts, gapMs },
    )
    .catch(() => false)
}

// 先把整張卡之字形刮一遍，再隨機點幾格；玩家 i 越後面動作越慢
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const zig = Array.from({ length: 13 }, (_, k) => ({ x: k % 2 ? 0.9 : 0.1, y: 0.05 + k * 0.075 }))
    if (!(await stroke(page, zig, 45))) {
      await sleep(300)
      continue
    }
    for (let k = 0; k < 3; k++) {
      const cell = Math.floor(Math.random() * 9)
      const p = { x: ((cell % 3) + 0.5) / 3, y: (Math.floor(cell / 3) + 0.5) / 3 }
      await stroke(page, [p], 60)
      await sleep(250 + i * 120)
    }
  }
}
export default bot
