import { expect, test, type Page } from '@playwright/test'
import { createParty, startWithPlaylist } from './helpers'

test.use({
  actionTimeout: 30000,
  launchOptions: { args: [
    ...(process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--enable-unsafe-swiftshader']),
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  ] },
})

const press = (page: Page, times: number) => page.evaluate(async (times) => {
  const b = document.querySelector('[data-testid="btn-main"]')!
  for (let i = 0; i < times; i++) {
    for (const t of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(t, { pointerType: 'touch', bubbles: true }))
    await new Promise((r) => setTimeout(r, 60))
  }
}, times)

const playing = (page: Page) => expect.poll(() => page.evaluate(() =>
  (document.querySelector('#app') as any)?.__vue_app__?.config.globalProperties.$pinia?._s.get('room')?.round?.phase), { timeout: 40_000 }).toBe('playing')

test('手機玩到一半重新整理，之後的輸入仍然有效', async ({ browser }) => {
  test.setTimeout(150_000)
  const party = await createParty(browser, 2)
  const { host, players: [a] } = party
  const accepted: number[] = []
  try {
    await host.exposeFunction('__seen', (seq: number) => accepted.push(seq))
    await startWithPlaylist(party, ['001-mash-sprint'])
    await host.evaluate(() => {
      const pinia = (document.querySelector('#app') as any).__vue_app__.config.globalProperties.$pinia
      const me = pinia._s.get('room').players[0].id
      const parse = JSON.parse
      JSON.parse = function (text: string, r?: any) {
        const v = parse.call(this, text, r)
        if (v?.type === 'PLAYER_INPUT' && v.data.playerId === me) (window as any).__seen(v.data.sequenceNumber)
        return v
      }
    })
    await host.getByTestId('begin-round').click()
    await playing(a)
    await press(a, 25)
    await expect.poll(() => accepted.length).toBeGreaterThanOrEqual(20)
    const before = accepted.length
    await a.reload()
    await expect(a.getByTestId('btn-main')).toBeVisible({ timeout: 30_000 })
    await playing(a)
    await press(a, 5)
    await expect.poll(() => accepted.length - before, { message: '重新整理後按 5 下，伺服器要全部轉給主畫面' }).toBe(5)
  } finally {
    await Promise.allSettled(party.contexts.map((c) => c.close()))
  }
})

test('連續快速選三款遊戲，三款都進清單', async ({ browser }) => {
  const party = await createParty(browser, 1, undefined, async (host) => {
    // 伺服器回覆慢 400ms，重現真實網路下連點的情形
    await host.routeWebSocket(/\/ws/, (ws) => {
      const server = ws.connectToServer()
      server.onMessage((m) => void setTimeout(() => ws.send(m), 400))
    })
  })
  const { host } = party
  try {
    await host.getByTestId('mode-custom').click()
    await host.getByTestId('open-gallery').click()
    const ids = ['001-mash-sprint', '002-quick-fishing', '003-mining-race']
    await host.evaluate((ids) => {
      ids.forEach((id, i) => setTimeout(() => (document.querySelector(`[data-testid="pick-${id}"]`) as HTMLElement).click(), i * 60))
    }, ids)
    await host.waitForTimeout(3500) // 超過本機暫存期，確認伺服器也是三款
    await expect(host.getByTestId('gallery-playlist').locator('> div')).toHaveCount(3)
  } finally {
    await Promise.allSettled(party.contexts.map((c) => c.close()))
  }
})

test('026 只走伺服器：準時按但封包偶爾晚 0.7 秒，仍算跳過；亂按不能過關', async ({ browser }) => {
  test.setTimeout(150_000)
  let inputs = 0
  const party = await createParty(browser, 2, { width: 1920, height: 1080 }, async (host) => {
    await host.addInitScript(() => localStorage.setItem('wpg.direct', 'off'))
    await host.routeWebSocket(/\/ws/, (ws) => {
      const server = ws.connectToServer()
      let ready = Promise.resolve()
      server.onMessage((m) => {
        const spike = String(m).includes('"PLAYER_INPUT"') && String(m).includes('"press"') && ++inputs % 3 === 0
        ready = ready.then(() => new Promise<void>((r) => setTimeout(r, spike ? 700 : 0)))
        void ready.then(() => ws.send(m))
      })
    })
  })
  const { host, players: [a, b] } = party
  try {
    await startWithPlaylist(party, ['026-jump-rope'])
    await host.getByTestId('begin-round').click()
    const timed = a.locator('canvas[data-song-ms]').evaluate(async (canvas: HTMLCanvasElement) => {
      const button = document.querySelector('[data-testid="btn-main"]')!
      let last = -1
      let taps = 0
      while (taps < 8 && canvas.isConnected && Number(canvas.dataset.songMs) < 15_000) {
        const beat = Number(canvas.dataset.beatAt)
        if (beat > last && beat > 0 && Number(canvas.dataset.songMs) >= beat) {
          for (const t of ['pointerdown', 'pointerup']) button.dispatchEvent(new PointerEvent(t, { pointerType: 'touch', bubbles: true }))
          last = beat
          taps++
        }
        await new Promise(requestAnimationFrame)
      }
      return taps
    })
    const mash = b.locator('canvas[data-song-ms]').evaluate(async (canvas: HTMLCanvasElement) => {
      while (Number(canvas.dataset.songMs) <= 0) await new Promise(requestAnimationFrame)
      const button = document.querySelector('[data-testid="btn-main"]')!
      for (let i = 0; i < 25; i++) {
        for (const t of ['pointerdown', 'pointerup']) button.dispatchEvent(new PointerEvent(t, { pointerType: 'touch', bubbles: true }))
        await new Promise((r) => setTimeout(r, 450))
      }
    })
    expect(await timed).toBe(8)
    await expect(a.getByTestId('controller-prompt')).toContainText('跳過 8 下', { timeout: 10_000 })
    await mash
    await expect(b.getByTestId('controller-prompt')).toContainText('已淘汰')
    await expect(host.getByTestId('round-results')).toBeVisible({ timeout: 40_000 })
  } finally {
    await Promise.allSettled(party.contexts.map((c) => c.close()))
  }
})
