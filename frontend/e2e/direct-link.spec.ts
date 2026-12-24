import { expect, test, type Browser, type Page, type WebSocketRoute } from '@playwright/test'
import { createParty, sleep, startWithPlaylist } from './helpers'

/**
 * 手機直連（WebRTC）：同一套真實畫面，比較「只走伺服器」與「直連」的按鍵延遲。
 * 用 WAN_MS 模擬手機／主畫面到伺服器的單程延遲（正式站 IPv4 實測單向約 295ms → 148，IPv6 約 157ms → 78）。
 * 手機送出與主畫面收到都用同一台電腦的 Date.now()，沒有時鐘校正誤差。
 */
const WAN = Number(process.env.WAN_MS ?? 148)
const TAPS = 80

const sockets = new WeakMap<Page, WebSocketRoute>()

async function slowServer(page: Page) {
  await page.routeWebSocket(/\/ws$/, (ws) => {
    sockets.set(page, ws)
    const server = ws.connectToServer()
    ws.onMessage((m) => void setTimeout(() => server.send(m), WAN))
    server.onMessage((m) => void setTimeout(() => ws.send(m), WAN))
  })
}

/** createParty 的手機由 newContext 建立，在 newPage 時掛上延遲與開關 */
async function slowParty(browser: Browser, off: boolean) {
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
    }, off)
    const newPage = ctx.newPage.bind(ctx)
    ctx.newPage = async () => {
      const p = await newPage()
      await slowServer(p)
      return p
    }
    return ctx
  }) as typeof browser.newContext
  const party = await createParty(browser, 2).finally(() => (browser.newContext = original))
  const connected = () => party.host.evaluate(() => (window as any).__pcs.filter((p: RTCPeerConnection) => p.connectionState === 'connected').length)
  return { party, connected }
}

for (const mode of ['off', 'on', 'cut'] as const) {
  test(`直連 ${mode}：按鍵延遲與不漏按`, async ({ browser }) => {
    test.setTimeout(120_000)
    const { party, connected } = await slowParty(browser, mode === 'off')
    const { host, players } = party
    const phone = players[0]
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

/** 照手機譜面準時按 count 下 */
const jump = (page: Page, count: number) =>
  page.locator('canvas[data-song-ms]').evaluate(async (canvas, count) => {
    const button = document.querySelector('[data-testid="btn-main"]')!
    const data = (canvas as HTMLElement).dataset
    let done = 0
    let last = -1
    while (done < count && canvas.isConnected) {
      const beat = Number(data.beatAt)
      const offset = Number(data.songMs) - beat
      if (beat > last && beat > 0 && offset >= 0 && offset < 150) {
        for (const type of ['pointerdown', 'pointerup']) button.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', bubbles: true }))
        last = beat
        done++
      }
      await new Promise(requestAnimationFrame)
    }
    return done
  }, count)

test('026 跳繩：重新整理、斷線重連、直連中斷都不漏按也不重複', async ({ browser }) => {
  test.setTimeout(120_000)
  const { party, connected } = await slowParty(browser, false)
  const { host, players: [a, b] } = party
  try {
    await expect.poll(connected).toBe(2)
    await startWithPlaylist(party, ['026-jump-rope'])
    await host.evaluate(() => {
      const w = window as any
      w.__got = []
      const add = w.__partyLatency.add.bind(w.__partyLatency)
      w.__partyLatency.add = (ms: number) => (w.__got.push(Math.round(ms)), add(ms))
    })
    await host.getByTestId('begin-round').click()
    await Promise.all([jump(a, 2), jump(b, 2)])
    for (const p of [a, b]) await expect(p.getByTestId('controller-prompt')).toContainText('跳過 2 下')

    await host.getByRole('button', { name: '設定與派對控制' }).click()
    await host.getByTestId('pause').click()
    await expect(host.getByTestId('paused')).toBeVisible()
    await Promise.all([a.reload(), sockets.get(b)!.close()]) // A 重新整理，B 只斷伺服器連線
    await expect(a.locator('canvas[data-song-ms]')).toBeVisible()
    await expect.poll(connected).toBe(2)
    await sleep(3000) // 等 B 重連
    await host.getByTestId('resume').click()

    await Promise.all([jump(a, 2), jump(b, 2)])
    for (const p of [a, b]) await expect(p.getByTestId('controller-prompt')).toContainText('跳過 4 下')
    await b.evaluate(() => (window as any).__pcs.forEach((p: RTCPeerConnection) => p.close())) // B 直連中斷，退回伺服器
    await expect(host.getByTestId('round-results')).toBeVisible({ timeout: 30_000 })
    await sleep(WAN * 2 + 300)
    const got: number[] = await host.evaluate(() => (window as any).__got)
    console.log('[026 直連] 每下延遲 ms', JSON.stringify(got))
    expect(got).toHaveLength(8) // 兩人各 4 下；伺服器那份晚到也不會再算一次
    expect(Math.max(...got)).toBeLessThan(WAN) // 重新整理與重連之後仍然走直連
    await expect(host.getByTestId('round-results').locator('li')).toHaveCount(2)
    await host.getByTestId('next-round').click()
    await expect(host.getByTestId('final')).toBeVisible()
  } finally {
    for (const c of party.contexts) await c.close()
  }
})
