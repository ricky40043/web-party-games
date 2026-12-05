import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test'

export interface Party {
  host: Page
  players: Page[]
  roomId: string
  contexts: BrowserContext[]
}

/** 開房並讓 n 支「手機」加入（每支手機是獨立的 browser context，互不共用 storage） */
export async function createParty(
  browser: Browser,
  n: number,
  viewport = { width: 1600, height: 900 },
  configureHost?: (host: Page) => void | Promise<void>,
  characterIds?: readonly string[],
): Promise<Party> {
  const hostCtx = await browser.newContext({ viewport })
  const contexts = [hostCtx]
  try {
    const host = await hostCtx.newPage()
    await configureHost?.(host)
    host.on('pageerror', (e) => console.log('[host pageerror]', e.message))
    host.on('console', (m) => m.type() === 'error' && console.log('[host console]', m.text().slice(0, 300)))
    await host.goto('/')
    await expect(host.getByTestId('create-room')).toBeEnabled()
    await host.getByTestId('create-room').click()
    const roomId = (await host.getByTestId('room-id').textContent())!.trim()
    const players: Page[] = []
    for (let i = 0; i < n; i++) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
      contexts.push(ctx)
      const p = await ctx.newPage()
      await p.goto(`/join/${roomId}`)
      const id = characterIds?.[i]
      if (id) {
        await p.getByTestId('join-character-search').fill(id)
        const card = p.getByTestId('join-character-' + id)
        await card.click()
        await p.getByTestId('confirm-character').click()
        await expect(card).toHaveAttribute('aria-pressed', 'true')
      }
      await p.getByTestId('join-btn').click()
      await expect(p.getByTestId('ready')).toBeVisible()
      players.push(p)
    }
    await expect(host.getByTestId('lobby-players').locator('> div')).toHaveCount(n)
    return { host, players, roomId, contexts }
  } catch (error) {
    await Promise.allSettled(contexts.map((context) => context.close()))
    throw error
  }
}

export async function allReady(party: Party) {
  for (const p of party.players) await p.getByTestId('ready').click()
}

/** 用自選清單開賽 */
export async function startWithPlaylist(party: Party, gameIds: string[]) {
  const { host } = party
  await host.getByTestId('mode-custom').click()
  await host.getByTestId('open-gallery').click()
  for (const id of gameIds) {
    await host.getByTestId(`pick-${id}`).scrollIntoViewIfNeeded()
    await host.getByTestId(`pick-${id}`).click()
  }
  await expect(host.getByTestId('gallery-playlist').locator('> div')).toHaveCount(gameIds.length)
  await host.getByTestId('gallery-done').click()
  await expect(host.getByTestId('playlist').locator('> div')).toHaveCount(gameIds.length)
  await allReady(party)
  await expect(host.getByTestId('start-match')).toBeEnabled()
  await host.getByTestId('start-match').click()
  await expect(host.getByTestId('instructions')).toBeVisible()
}

/** 對元素送 pointerdown（手機控制器都用 pointer events） */
export async function tap(page: Page, testId: string) {
  // 回合一結束按鈕就會消失；dispatchEvent 預設會無限等元素出現，機器人迴圈就永遠卡住
  await page.getByTestId(testId).dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 }, { timeout: 1000 })
}

/** 這一款在這支手機上結束了沒（頁面關掉或出錯也當作結束，避免機器人迴圈卡住） */
const stoppedBots = new WeakSet<Page>()
/** 讓這些手機上的機器人迴圈下一圈就結束（素材擷取時提早跳過一款用） */
export function stopBots(pages: Page[]) {
  pages.forEach((p) => stoppedBots.add(p))
}
export function resumeBots(pages: Page[]) {
  pages.forEach((p) => stoppedBots.delete(p))
}

export async function roundOver(page: Page) {
  if (stoppedBots.has(page)) return true
  try {
    return (await page.getByTestId('player-result').count()) > 0 || (await page.getByTestId('final').count()) > 0
  } catch {
    return true
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export type Bot = (page: Page, index: number, host: Page) => Promise<void>

export async function hostLatency(host: Page) {
  return host.evaluate(() => (window as any).__partyLatency?.percentiles?.())
}

/** 以虛擬搖桿送出實際手機輸入，dx/dy 是畫面座標系內的相對方向。 */
export async function botJoystick(page: Page) {
  const stick = page.getByTestId('joystick')
  const opts = { timeout: 1000 }
  const box = await stick.boundingBox(opts)
  if (!box) throw new Error('找不到虛擬搖桿')
  const { x, y, width, height } = box
  const pointer = { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 }

  async function send(type: 'pointerdown' | 'pointerup', dx: number, dy: number) {
    await stick.dispatchEvent(type, {
      ...pointer,
      clientX: x + ((1 + dx) * width) / 2,
      clientY: y + ((1 + dy) * height) / 2,
    }, opts).catch(() => {})
  }

  return {
    move: (dx: number, dy: number) => send('pointerdown', dx, dy),
    release: () => send('pointerup', 0, 0),
  }
}
