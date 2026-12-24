import { expect, test, type Page } from '@playwright/test'
import { createParty, sleep, startWithPlaylist } from './helpers'

/**
 * 手機直連（WebRTC）：同一套真實畫面，比較「只走伺服器」與「直連」的按鍵延遲。
 * 用 WAN_MS 模擬手機／主畫面到伺服器的單程延遲（正式站 IPv4 實測單向約 295ms → 148，IPv6 約 157ms → 78）。
 * 手機送出與主畫面收到都用同一台電腦的 Date.now()，沒有時鐘校正誤差。
 */
const WAN = Number(process.env.WAN_MS ?? 148)
const TAPS = 80

async function slowServer(page: Page) {
  await page.routeWebSocket(/\/ws$/, (ws) => {
    const server = ws.connectToServer()
    ws.onMessage((m) => void setTimeout(() => server.send(m), WAN))
    server.onMessage((m) => void setTimeout(() => ws.send(m), WAN))
  })
}

for (const mode of ['off', 'on', 'cut'] as const) {
  test(`直連 ${mode}：按鍵延遲與不漏按`, async ({ browser }) => {
    test.setTimeout(120_000)
    // createParty 的手機由 newContext 建立，在 newPage 時掛上延遲與開關
    const original = browser.newContext.bind(browser)
    browser.newContext = (async (o?: Parameters<typeof original>[0]) => {
      const ctx = await original(o)
      await ctx.addInitScript((off) => {
        if (off) localStorage.setItem('wpg.direct', 'off')
        const w = window as any
        w.__pcs = []
        const PC = window.RTCPeerConnection
        window.RTCPeerConnection = class extends PC {
          constructor(c?: RTCConfiguration) {
            super(c)
            w.__pcs.push(this)
          }
        }
      }, mode === 'off')
      const newPage = ctx.newPage.bind(ctx)
      ctx.newPage = async () => {
        const p = await newPage()
        await slowServer(p)
        return p
      }
      return ctx
    }) as typeof browser.newContext
    const party = await createParty(browser, 2).finally(() => (browser.newContext = original))
    const { host, players } = party
    const phone = players[0]
    const connected = () => host.evaluate(() => (window as any).__pcs.filter((p: RTCPeerConnection) => p.connectionState === 'connected').length)
    if (mode === 'off') expect(await connected()).toBe(0)
    else await expect.poll(connected).toBe(2)

    await startWithPlaylist(party, ['001-mash-sprint'])
    await host.getByTestId('begin-round').click()
    await expect(phone.getByTestId('btn-main')).toBeVisible()
    await expect(host.getByTestId('countdown')).toBeHidden({ timeout: 15_000 })
    await sleep(WAN * 2 + 300)
    await host.evaluate(() => {
      const w = window as any
      w.__got = []
      const add = w.__partyLatency.add.bind(w.__partyLatency)
      w.__partyLatency.add = (ms: number) => (w.__got.push(Date.now()), add(ms))
    })
    const sent: number[] = await phone.evaluate(async ({ taps, cut }) => {
      const el = document.querySelector('[data-testid=btn-main]')!
      const at: number[] = []
      for (let i = 0; i < taps; i++) {
        if (cut && i === taps / 2) (window as any).__pcs.forEach((p: RTCPeerConnection) => p.close())
        at.push(Date.now())
        el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, isPrimary: true, bubbles: true }))
        await new Promise((r) => setTimeout(r, 90))
      }
      return at
    }, { taps: TAPS, cut: mode === 'cut' })
    await sleep(WAN * 2 + 500)
    const got: number[] = await host.evaluate(() => (window as any).__got)
    expect(got).toHaveLength(TAPS) // 不漏、不重複
    const stat = (from: number, to: number) => {
      const d = got.slice(from, to).map((t, i) => t - sent[from + i]).sort((a, b) => a - b)
      return { p50: d[Math.floor(d.length / 2)], p95: d[Math.floor(d.length * 0.95)], max: d[d.length - 1] }
    }
    const first = stat(0, TAPS / 2)
    const second = stat(TAPS / 2, TAPS)
    console.log(`[直連 ${mode}] WAN單程=${WAN}ms n=${TAPS} 前半 ${JSON.stringify(first)} 後半 ${JSON.stringify(second)}`)
    if (mode === 'off') expect(first.p50).toBeGreaterThanOrEqual(WAN * 2 - 5)
    else expect(first.p50).toBeLessThan(50)
    if (mode === 'cut') expect(second.p50).toBeGreaterThanOrEqual(WAN * 2 - 5)
    for (const c of party.contexts) await c.close()
  })
}
