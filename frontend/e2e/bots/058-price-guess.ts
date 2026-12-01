import { roundOver, sleep, type Bot } from '../helpers'

// 機器人看不到題目：按下 → 拖幾下 → 放開鎖定一個隨機價格；index 不同，停的位置偏好不同，名次才有差異
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const target = Math.min(0.95, Math.max(0.05, 0.35 + i * 0.07 + (Math.random() - 0.5) * 0.3))
    await page
      .getByTestId('freepad')
      .evaluate(
        async (el, target) => {
          const box = el.getBoundingClientRect()
          const fire = (type: string, x: number) =>
            el.dispatchEvent(
              new PointerEvent(type, {
                bubbles: true,
                cancelable: true,
                pointerId: 1,
                isPrimary: true,
                pointerType: 'touch',
                buttons: type === 'pointerup' ? 0 : 1,
                clientX: box.left + box.width * x,
                clientY: box.top + box.height * 0.5,
              }),
            )
          let x = 0.5
          fire('pointerdown', x)
          for (let k = 1; k <= 5; k++) {
            x = 0.5 + ((target - 0.5) * k) / 5
            fire('pointermove', x)
            await new Promise((r) => setTimeout(r, 80))
          }
          fire('pointerup', target)
        },
        target,
        { timeout: 2000 },
      )
      .catch(() => {})
    // 鎖定後等下一題（觸控板被鎖住時事件不會送出，重試無害）
    await sleep(1200 + i * 100)
  }
}
export default bot
