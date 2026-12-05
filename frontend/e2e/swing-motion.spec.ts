import { expect, test } from '@playwright/test'
import { createParty, startWithPlaylist, sleep } from './helpers'

for (const [gameId, dir] of [['005-hammer-nails', 'down'], ['012-quick-draw', 'up']] as const) {
  test(`${gameId} 手機感測器單次揮動 → WebSocket → 主畫面`, async ({ browser }) => {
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
      await startWithPlaylist(party, [gameId])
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
      await page.getByTestId('enable-motion').click()
      await expect(page.getByTestId('swing-feedback')).toBeVisible()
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
      await expect.poll(() => seen.length).toBe(1)
      expect(seen[0].dir).toBe(dir)
      expect(seen[0].power).toBeGreaterThan(0)
      await expect(page.getByTestId('swing-feedback')).toContainText('1')
      if (gameId === '012-quick-draw') await expect(prompt).toContainText('砰！')
      else await expect(prompt).not.toHaveText(before ?? '')
      await feed(-sign * 25)
      await feed(0)
      await sleep(400)
      expect(seen).toHaveLength(1)
    } finally {
      await Promise.allSettled(party.contexts.map(c => c.close()))
    }
  })
}
