import { expect, test, type Page } from '@playwright/test'
import { createParty, startWithPlaylist } from './helpers'

test.use({
  actionTimeout: 30000,
  launchOptions: { args: [
    ...(process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--enable-unsafe-swiftshader']),
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  ] },
})

async function play(page: Page, lead: number, delay: number) {
  return page.locator('canvas[data-song-ms]').evaluate(async (canvas, { lead, delay }) => {
    const button = document.querySelector<HTMLButtonElement>('[data-testid="btn-main"]')!
    const send = WebSocket.prototype.send
    WebSocket.prototype.send = function (packet) {
      if (delay && typeof packet === 'string' && JSON.parse(packet).type === 'GAME_INPUT') {
        setTimeout(() => send.call(this, packet), delay)
      } else send.call(this, packet)
    }
    // 直連那一份也要一起延遲，否則模擬的網路延遲會被繞過
    const direct = RTCDataChannel.prototype.send as (this: RTCDataChannel, packet: any) => void
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, packet: any) {
      if (delay) setTimeout(() => this.readyState === 'open' && direct.call(this, packet), delay)
      else direct.call(this, packet)
    }
    const taps: number[] = []
    let last = -1
    while (taps.length < 4 && canvas.isConnected && Number(canvas.dataset.songMs) < 7500) {
      const beat = Number(canvas.dataset.beatAt)
      const offset = Number(canvas.dataset.songMs) - beat
      if (beat > last && beat > 0 && offset >= (delay && lead === 0 && taps.length >= 2 ? 160 : -lead)) {
        button.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }))
        button.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', bubbles: true }))
        last = beat
        taps.push(offset)
      }
      await new Promise(requestAnimationFrame)
    }
    return taps
  }, { lead, delay })
}

for (const [name, delay, idle] of [['normal', 0, false], ['delay', 300, false], ['idle', 0, true]] as const) {
  test(`026 手機跳繩 ${name}`, async ({ browser }) => {
    const party = await createParty(browser, 2, { width: 1920, height: 1080 })
    const { host, players: [a, b] } = party
    try {
      await startWithPlaylist(party, ['026-jump-rope'])
      await host.getByTestId('begin-round').click()
      const playing = Promise.all([play(a, 0, delay), idle ? [] : play(b, 300, delay)])
      if (idle) {
        await expect(a.getByTestId('controller-prompt')).toContainText('跳過 1 下')
        await expect(b.getByTestId('controller-prompt')).toContainText('沒跳，已淘汰')
        await host.getByRole('button', { name: '設定與派對控制' }).click()
        await host.getByTestId('pause').click()
        await expect(host.getByTestId('paused')).toBeVisible()
        const chart = a.locator('canvas[data-song-ms]')
        await a.waitForTimeout(200)
        const before = await chart.getAttribute('data-song-ms')
        await a.waitForTimeout(600)
        expect(await chart.getAttribute('data-song-ms')).toBe(before)
        await b.reload()
        await expect(b.getByTestId('controller-prompt')).toContainText('沒跳，已淘汰')
        await expect(b.getByTestId('btn-main')).toContainText('等一下')
        await host.getByTestId('resume').click()
      }
      const taps = await playing
      console.log(name, taps)
      await expect(a.getByTestId('controller-prompt')).toContainText('跳過 4 下')
      await expect(b.getByTestId('controller-prompt')).toContainText(idle ? '沒跳，已淘汰' : '跳過 4 下')
      const latency = await host.evaluate(() => (window as any).__partyLatency.percentiles())
      console.log(name, latency)
      if (delay) expect(latency.p50).toBeGreaterThanOrEqual(delay - 10)
      if (process.env.ROPE_SCREENSHOTS) {
        const dir = process.env.ROPE_SCREENSHOTS
        await Promise.all([host.screenshot({ path: `${dir}/host-${name}.png` }),
          b.screenshot({ path: `${dir}/phone-${name}.png` })])
      }
      expect(taps[0]).toHaveLength(4)
      expect(taps[0].every((ms, i) => delay && i >= 2 ? ms >= 160 && ms <= 200 : ms >= 0 && ms <= 80)).toBe(true)
      if (!idle) {
        expect(taps[1]).toHaveLength(4)
        expect(taps[1].every(ms => ms >= -300 && ms <= -240)).toBe(true)
      }
      await expect(host.getByTestId('round-results')).toBeVisible({ timeout: 30000 })
      await expect(host.getByTestId('round-results').locator('li')).toHaveCount(2)
      await host.getByTestId('next-round').click()
      await expect(host.getByTestId('final')).toBeVisible()
    } finally {
      await Promise.allSettled(party.contexts.map(c => c.close()))
    }
  })
}
