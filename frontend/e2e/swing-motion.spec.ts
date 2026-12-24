import { expect, test } from '@playwright/test'
import { createParty, startWithPlaylist, sleep } from './helpers'

for (const [gameId, dir] of [['005-hammer-nails', 'down'], ['012-quick-draw', 'up']] as const) for (const direct of [false, true]) {
  test(`${gameId} 手機感測器單次揮動 → ${direct ? '直連' : 'WebSocket'} → 主畫面`, async ({ browser }) => {
    const seen: { dir: string; power: number }[] = []
    const party = await createParty(browser, 2, { width: 960, height: 540 }, host => {
      host.on('websocket', ws => ws.on('framereceived', frame => {
        try {
          const msg = JSON.parse(frame.payload.toString())
          if (msg.type === 'PLAYER_INPUT' && msg.data?.gameId === gameId && msg.data?.inputType === 'swing') seen.push(msg.data.inputData)
        } catch { /* ignore other frames */ }
      }))
    })
    try {
      const page = party.players[0]
      // createParty 的手機預設選觸控；這裡改成進場時選了體感的玩家
      await page.addInitScript(off => {
        sessionStorage.setItem('wpg.phonePreferences', JSON.stringify({ motion: true, vibration: false, confirmed: true }))
        if (off) localStorage.setItem('wpg.direct', 'off')
      }, !direct)
      // 直連時把伺服器路線放慢，確認主畫面先收到的是直連那一份
      if (direct) await page.routeWebSocket(/\/ws$/, ws => {
        const server = ws.connectToServer()
        ws.onMessage(m => void setTimeout(() => server.send(m), 150))
        server.onMessage(m => void setTimeout(() => ws.send(m), 150))
      })
      await page.reload()
      await expect(page.getByTestId('ready')).toBeVisible()
      const handled = () => party.host.evaluate(() => (window as any).__handled as number[])
      await startWithPlaylist(party, [gameId])
      await party.host.evaluate(() => {
        const w = window as any
        w.__handled = []
        const add = w.__partyLatency.add.bind(w.__partyLatency)
        w.__partyLatency.add = (ms: number) => (w.__handled.push(ms), add(ms))
      })
      await party.host.getByTestId('begin-round').click()
      await expect(party.host.getByTestId('countdown')).toBeHidden()
      const feed = async (y: number) => page.evaluate(y => {
        const e = new Event('devicemotion')
        Object.defineProperties(e, {
          acceleration: { value: { x: 0, y, z: 0 } },
          accelerationIncludingGravity: { value: { x: 0, y: y + 9.8, z: 0 } },
          rotationRate: { value: { alpha: 0, beta: 0, gamma: 0 } },
        })
        window.dispatchEvent(e)
      }, y)
      // Simulate a continuously reporting sensor, not one event racing Vue mount or the watchdog.
      await page.evaluate(() => {
        const emit = () => {
          const e = new Event('devicemotion')
          Object.defineProperties(e, {
            acceleration: { value: { x: 0, y: 0, z: 0 } },
            accelerationIncludingGravity: { value: { x: 0, y: 9.8, z: 0 } },
          })
          window.dispatchEvent(e)
        }
        const timer = window.setInterval(emit, 30)
        window.addEventListener('party-test-stop-neutral', () => clearInterval(timer), { once: true })
      })
      // 重新整理後瀏覽器要再點一次才給感測器權限
      const enable = page.getByRole('button', { name: /^(改用體感|啟用體感)$/ })
      const feedback = page.getByTestId('swing-feedback')
      await expect(enable.or(feedback).first()).toBeVisible()
      if (!(await feedback.isVisible())) await enable.first().click()
      await expect(feedback).toBeVisible()
      await page.evaluate(() => window.dispatchEvent(new Event('party-test-stop-neutral')))
      await feed(0)
      const prompt = page.getByTestId('controller-prompt')
      if (gameId === '012-quick-draw') await expect(prompt).toContainText('拔槍', { timeout: 12_000 })
      else await expect(prompt).toContainText('剩下')
      const before = await prompt.textContent()
      const sign = dir === 'up' ? 1 : -1
      await feed(sign * 11)
      await sleep(35)
      await feed(-sign * 22)
      await feed(0)
      await sleep(60)
      // 手機回彈：落在 350ms 冷卻內，不能算成第二下。不等伺服器那份，直連測試裡它會晚 300ms 才到
      await feed(-sign * 25)
      await feed(0)
      await expect.poll(() => seen.length).toBe(1)
      expect(seen[0].dir).toBe(dir)
      expect(seen[0].power).toBeGreaterThan(0)
      await expect(page.getByTestId('swing-feedback')).toContainText('1')
      if (gameId === '012-quick-draw') await expect(prompt).toContainText('砰！')
      else await expect(prompt).not.toHaveText(before ?? '')
      await sleep(400)
      expect(seen).toHaveLength(1)
      const got = await handled()
      expect(got).toHaveLength(1) // 直連與伺服器兩份只算一次
      if (direct) expect(got[0]).toBeLessThan(100)
      console.log(`${gameId} ${direct ? '直連' : '伺服器'} 延遲 ${Math.round(got[0])} ms`)
    } finally {
      await Promise.allSettled(party.contexts.map(c => c.close()))
    }
  })
}
