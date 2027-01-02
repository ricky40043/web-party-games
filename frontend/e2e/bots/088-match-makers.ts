import type { Page } from '@playwright/test'
import { roundOver, sleep, tap, type Bot } from '../helpers'

// 機器人看不到盤面。兩隊的盤面相同，所以同一局的機器人共用筆記：猜錯的兩格不再猜，猜對的兩格另一隊也去點。
// 完全亂猜每次只有 1/46 機會，常常整局沒有人得分。
interface Notes {
  tried: Set<string>
  found: [number, number][]
  joined: Set<number>
}
const notesOf = new WeakMap<Page, Notes>()
const CELLS = 24
const label = (c: number) => `${String.fromCharCode(65 + Math.floor(c / 6))}${(c % 6) + 1}`

const bot: Bot = async (page, i, host) => {
  let notes = notesOf.get(host)
  // 同一個機器人再次進來代表新的一局，盤面已換，舊筆記作廢
  if (!notes || notes.joined.has(i)) notesOf.set(host, (notes = { tried: new Set(), found: [], joined: new Set() }))
  notes.joined.add(i)
  const known = notes
  const mine = new Set<string>()

  /** 等手機提示出現其中一段文字；等不到（點到已消掉的格子會被忽略）回傳空字串 */
  const waitPrompt = async (texts: string[]) => {
    for (let n = 0; n < 12; n++) {
      const prompt = await page
        .getByTestId('controller-prompt')
        .textContent({ timeout: 1000 })
        .catch(() => '')
      const hit = texts.find((t) => prompt?.includes(t))
      if (hit) return hit
      await sleep(80)
    }
    return ''
  }
  const pick = (): [number, number] => {
    const ready = known.found.find((p) => !mine.has(p.join()))
    if (ready) return ready
    for (let n = 0; n < 200; n++) {
      const a = Math.floor(Math.random() * CELLS)
      const b = Math.floor(Math.random() * CELLS)
      if (a < b && !known.tried.has([a, b].join())) return [a, b]
    }
    return [0, 1]
  }

  while (!(await roundOver(page))) {
    const [a, b] = pick()
    const key = [a, b].join()
    known.tried.add(key)
    mine.add(key)
    await tap(page, `cell-${a}`).catch(() => {})
    if (await waitPrompt([`已選 ${label(a)}`])) {
      await sleep(150 + i * 25)
      await tap(page, `cell-${b}`).catch(() => {})
      const result = await waitPrompt(['不一樣', '找到一對', '最後一對'])
      if (result === '不一樣') await sleep(2050) // 猜錯鎖 2 秒
      else if (result) {
        if (!known.found.some((p) => p.join() === key)) known.found.push([a, b])
      } else await tap(page, `cell-${a}`).catch(() => {}) // 第二格已被隊友消掉：取消選擇
    }
    await sleep(200 + i * 50 + Math.random() * 150)
  }
}
export default bot
