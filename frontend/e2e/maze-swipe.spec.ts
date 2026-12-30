import { expect, test } from '@playwright/test'
import { createParty, startWithPlaylist, sleep } from './helpers'
import { swipeMaze } from './bots/054-arrow-route'

test('054 滑動放手持續送方向、轉向、停止', async ({ browser }) => {
  const seen: string[] = []
  let stops = 0
  const party = await createParty(browser, 2, { width: 960, height: 540 }, host => {
    host.on('websocket', ws => ws.on('framereceived', frame => {
      try {
        const msg = JSON.parse(frame.payload.toString())
        const input = msg.data
        if (msg.type === 'PLAYER_INPUT' && input?.gameId === '054-arrow-route' && input.inputType === 'press') seen.push(input.inputData.id)
        if (msg.type === 'PLAYER_INPUT' && input?.gameId === '054-arrow-route' && input.inputType === 'stop') stops++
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
    // 同一條連線保證先送先到：停止通知到了，之前的移動就全到齊，之後一筆都不能再多
    await expect.poll(() => stops).toBe(1)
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

test('054 網路慢時按停止，不會多走一步', async ({ browser }) => {
  const party = await createParty(browser, 2, { width: 960, height: 540 })
  try {
    const page = party.players[0]
    const sent: string[] = []
    // 只走伺服器，手機的每筆輸入都晚 250 ms 到
    await page.addInitScript(() => localStorage.setItem('wpg.direct', 'off'))
    await page.routeWebSocket(/\/ws$/, ws => {
      const server = ws.connectToServer()
      ws.onMessage(m => {
        const msg = JSON.parse(m.toString())
        if (msg.type !== 'GAME_INPUT') return server.send(m)
        sent.push(msg.data.inputType)
        setTimeout(() => server.send(m), 250)
      })
      server.onMessage(m => ws.send(m))
    })
    await page.reload()
    await expect(page.getByTestId('ready')).toBeVisible()
    await startWithPlaylist(party, ['054-arrow-route'])
    await party.host.getByTestId('begin-round').click()
    await expect(party.host.getByTestId('countdown')).toBeVisible()
    await expect(party.host.getByTestId('countdown')).toBeHidden({ timeout: 25_000 })
    await expect(page.getByTestId('maze-swipe-pad')).toHaveAttribute('aria-disabled', 'false')
    const steps = () => page.evaluate(() =>
      (document.querySelector('#app') as any).__vue_app__.config.globalProperties.$pinia._s.get('room').controllerState.score as string | undefined)
    const stop = () => page.getByTestId('maze-swipe-stop').dispatchEvent('pointerdown')
    // 起點在左上角，只可能往右或往下；走一步，等主畫面回報剩幾步
    let back: [number, number] = [-60, 0]
    await swipeMaze(page, 60, 0)
    if (!(await expect.poll(steps, { timeout: 1200 }).toContain('還差').then(() => true, () => false))) {
      back = [0, -60]
      await swipeMaze(page, 0, 60)
      await expect.poll(steps).toContain('還差')
    }
    await stop()
    await sleep(700)
    const before = await steps()
    // 往回滑一步（一定走得通），那一步還在路上就按停止：必須留在原地
    const count = sent.length
    await swipeMaze(page, ...back)
    await stop()
    expect(sent.slice(count)).toEqual(['press', 'stop'])
    await sleep(900)
    expect(await steps()).toBe(before)
  } finally {
    await Promise.allSettled(party.contexts.map(ctx => ctx.close()))
  }
})
