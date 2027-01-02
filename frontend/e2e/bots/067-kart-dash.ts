import { botJoystick, roundOver, sleep, type Bot } from '../helpers'

// 賽道中軸線段與半徑（同 logic.ts）
const LX = 530, RX = 1390, CY = 570, TRACK_R = 295

/** 搖桿是「指哪開哪」：讀車子位置，沿賽道順時針切線開，偏離中線就往回修；推力不同讓名次有差 */
const bot: Bot = async (page, i, host) => {
  if ((await page.getByTestId('joystick').count().catch(() => 0)) === 0) {
    const toggle = page.getByTestId('toggle-fallback')
    if (((await toggle.textContent({ timeout: 1000 }).catch(() => '')) ?? '').includes('改用按鍵操作')) await toggle.click({ timeout: 1000 }).catch(() => {})
  }
  await page.getByTestId('joystick').waitFor({ timeout: 5000 }).catch(() => {})
  const canvas = host.locator('canvas[data-karts]').first()
  const push = 1 - i * 0.05
  let stick = await botJoystick(page)
  try {
    while (!(await roundOver(page))) {
      const raw = await canvas.getAttribute('data-karts', { timeout: 500 }).catch(() => null)
      const kart = raw ? (JSON.parse(raw) as ([number, number] | null)[])[i] : null
      if (kart) {
        const dx = kart[0] - Math.max(LX, Math.min(RX, kart[0])), dy = kart[1] - CY
        const dist = Math.hypot(dx, dy) || 1, nx = dx / dist, ny = dy / dist
        const back = ((dist - TRACK_R - (i % 4 - 1.5) * 34) / TRACK_R) * 2.4
        const x = -ny - nx * back, y = nx - ny * back, len = Math.hypot(x, y) || 1
        stick = await botJoystick(page).catch(() => stick)
        await stick.move((x / len) * push, (y / len) * push)
      }
      await sleep(140 + i * 9)
    }
  } finally {
    await stick.release()
  }
}

export default bot
