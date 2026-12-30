import { roundOver, sleep, tap, type Bot } from '../helpers'

/** 泡泡洗衣舞會：略過或沿用校正，點擊外圈並用觸控鍵完成脫水拍 */
const bot: Bot = async (page, index) => {
  let step = index
  while (!(await roundOver(page))) {
    const skip = page.getByTestId('laundry-cal-skip').or(page.getByTestId('laundry-cal-reuse'))
    if (await skip.isVisible().catch(() => false)) {
      await skip.click({ timeout: 800 }).catch(() => {})
      await sleep(180)
      continue
    }
    const ring = page.getByTestId('laundry-ring')
    const box = await ring.boundingBox({ timeout: 1000 }).catch(() => null)
    if (box && box.width > 20 && box.height > 20) {
      const lane = step++ % 8
      const angle = ((lane * 45 - 67.5) * Math.PI) / 180
      const r = Math.min(box.width, box.height) * 0.41
      const x = box.x + box.width / 2 + Math.cos(angle) * r
      const y = box.y + box.height / 2 + Math.sin(angle) * r
      await page.mouse.move(x, y).catch(() => {})
      await page.mouse.down().catch(() => {})
      await sleep(45)
      await page.mouse.up().catch(() => {})
      // 脫水拍在曲尾，觸控與體感走同一個 shake 判定。
      const songMs = Number(await ring.getAttribute('data-song-ms', { timeout: 500 }).catch(() => null))
      if (songMs >= 25000) await tap(page, 'laundry-shake').catch(() => {})
    }
    await sleep(190 + (index % 4) * 35)
  }
}

export default bot
