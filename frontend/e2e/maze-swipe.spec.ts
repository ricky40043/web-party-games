import { expect, test } from '@playwright/test'
import { createParty, startWithPlaylist, sleep } from './helpers'
import { swipeMaze } from './bots/054-arrow-route'

test('054 滑動放手持續送方向、轉向、停止', async ({ browser }) => {
  const seen: string[] = []
  const party = await createParty(browser, 2, { width: 960, height: 540 }, host => {
    host.on('websocket', ws => ws.on('framereceived', frame => {
      try {
        const msg = JSON.parse(frame.payload.toString())
        const input = msg.data
        if (msg.type === 'PLAYER_INPUT' && input?.gameId === '054-arrow-route' && input.inputType === 'press') seen.push(input.inputData.id)
      } catch { /* 不屬於輸入訊息 */ }
    }))
  })
  try {
    await startWithPlaylist(party, ['054-arrow-route'])
    await party.host.getByTestId('begin-round').click()
    await expect(party.host.getByTestId('countdown')).toBeHidden({ timeout: 25_000 })
    const page = party.players[0], pad = page.getByTestId('maze-swipe-pad')
    await expect(pad).toHaveAttribute('aria-disabled', 'false')
    await swipeMaze(page, 60, 0)
    await expect(pad).toHaveAttribute('data-direction', 'right')
    await expect.poll(() => seen.filter(id => id === 'right').length).toBeGreaterThanOrEqual(3)
    await swipeMaze(page, 0, -60)
    await expect(pad).toHaveAttribute('data-direction', 'up')
    await expect.poll(() => seen.filter(id => id === 'up').length).toBeGreaterThanOrEqual(2)
    await page.getByTestId('maze-swipe-stop').click()
    await expect(pad).toHaveAttribute('data-direction', 'stop')
    await sleep(120) // 讓已在網路中的最後一筆輸入抵達
    const count = seen.length
    await sleep(750)
    expect(seen).toHaveLength(count)
    await swipeMaze(page, -60, 0)
    await expect(pad).toHaveAttribute('data-direction', 'left')
    // 輕點面板同樣可停止。
    await swipeMaze(page, 0, 0)
    await expect(pad).toHaveAttribute('data-direction', 'stop')
  } finally {
    await Promise.allSettled(party.contexts.map(ctx => ctx.close()))
  }
})
