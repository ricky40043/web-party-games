import { roundOver, sleep, type Bot } from '../helpers'

// 機器人看不到大螢幕：在觸控板上隨機位置點一下（pointerdown 帶座標，再放開），index 越小點越勤
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const pad = page.getByTestId('freepad')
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
        { x: 0.05 + Math.random() * 0.9, y: 0.05 + Math.random() * 0.9 },
        { timeout: 1000 },
      )
      .catch(() => {})
    await sleep(250 + i * 60 + Math.random() * 150)
  }
}
export default bot
