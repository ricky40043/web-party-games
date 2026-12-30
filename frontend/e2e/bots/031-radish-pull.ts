import { roundOver, sleep, tap, type Bot } from '../helpers'

// 每根蘿蔔的張力速度不同（按住約 1～2.1 秒才到綠區）。固定按同樣久的話，遇到慢的蘿蔔會永遠太早放開，
// 所以跟真人一樣看手機提示調整：太早就按久一點，滑手或繩斷就短一點。起始時長依 index 錯開，名次才有差異。
const bot: Bot = async (page, i) => {
  let hold = 700 + ((i * 115) % 801)
  while (!(await roundOver(page))) {
    await tap(page, 'btn-hold').catch(() => {})
    await sleep(hold)
    await page
      .getByTestId('btn-hold')
      .dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 })
      .catch(() => {})
    await sleep(400) // 等這一拔的結果傳回手機
    const prompt = await page
      .getByTestId('controller-prompt')
      .textContent({ timeout: 1000 })
      .catch(() => '')
    if (prompt?.includes('太早')) hold += 170 + (i % 4) * 25
    else if (prompt?.includes('滑手') || prompt?.includes('斷了')) hold = Math.max(500, hold - 130 - (i % 3) * 25)
  }
}
export default bot
