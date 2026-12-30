import { roundOver, sleep, type Bot } from '../helpers'

// 照大螢幕的下一顆星去點（帶一點誤差，偶爾點錯），index 越小點越勤
const bot: Bot = async (page, i, host) => {
  const canvas = host.locator('canvas[data-preview-stars]').first()
  while (!(await roundOver(page))) {
    const pad = page.getByTestId('freepad')
    const raw = await canvas.getAttribute('data-preview-stars', { timeout: 500 }).catch(() => null)
    const star = raw && Math.random() > 0.1 ? (JSON.parse(raw) as ({ x: number; y: number } | null)[])[i] : null
    const near = (v: number) => Math.min(0.99, Math.max(0.01, v + (Math.random() - 0.5) * 0.06))
    await pad
      .evaluate(
        (el, pos) => {
          const box = el.getBoundingClientRect()
          const init = {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            isPrimary: true,
            pointerType: 'touch',
            clientX: box.left + box.width * pos.x,
            clientY: box.top + box.height * pos.y,
          }
          el.dispatchEvent(new PointerEvent('pointerdown', { ...init, buttons: 1 }))
          el.dispatchEvent(new PointerEvent('pointerup', { ...init, buttons: 0 }))
        },
        star ? { x: near(star.x), y: near(star.y) } : { x: 0.05 + Math.random() * 0.9, y: 0.05 + Math.random() * 0.9 },
        { timeout: 1000 },
      )
      .catch(() => {})
    await sleep(500 + i * 90 + Math.random() * 150)
  }
}
export default bot
