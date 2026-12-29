import { mkdirSync } from 'node:fs'
import { expect, test, type Browser, type Page } from '@playwright/test'
import mash from './bots/001-mash-sprint'
import mining from './bots/003-mining-race'
import { createParty, startWithPlaylist } from './helpers'

// SHOTS=/tmp/late-join 時順便存電視與手機截圖
const shots = process.env.SHOTS
const shot = async (page: Page, name: string) => {
  if (!shots) return
  mkdirSync(shots, { recursive: true })
  await page.screenshot({ path: `${shots}/${name}.png` })
}

/** 打開 QR Code 的網址並選好角色；enter() 才真的加入（遊戲有時間限制，先把慢的載入做完） */
async function openJoin(browser: Browser, joinUrl: string, character: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, permissions: ['accelerometer', 'gyroscope'] })
  const page = await ctx.newPage()
  await page.addInitScript(() => sessionStorage.setItem('wpg.phonePreferences', JSON.stringify({ motion: false, vibration: false, confirmed: true })))
  await page.goto(joinUrl)
  await page.getByTestId('join-character-search').fill(character)
  await page.getByTestId('join-character-' + character).click({ timeout: 30_000 })
  const enter = async () => {
    await page.getByTestId('confirm-character').click({ timeout: 30_000 })
    await page.waitForURL(/\/play\//, { timeout: 30_000 })
    return (await page.getByTestId('my-name').textContent())!.trim()
  }
  return { ctx, page, enter }
}

/** 手機會比主畫面早一步收到新階段，所以要先等倒數出現，再等它結束；只等「不見了」會在倒數開始前就通過 */
async function countdownOver(host: Page) {
  await expect(host.getByTestId('countdown')).toBeVisible()
  await expect(host.getByTestId('countdown')).toBeHidden({ timeout: 20_000 })
}

/** 主畫面場景裡看得見、而且 3D 模型已載入（不是空位或備援造型）的角色 */
const shownModels = (host: Page) => host.evaluate(() =>
  [...document.querySelectorAll<HTMLCanvasElement>('canvas[data-party-character-audit]')]
    .flatMap((c) => JSON.parse(c.dataset.partyCharacterAudit!) as { character: string; quality: string }[])
    .filter((a) => a.quality === 'glb').map((a) => a.character))

test('遊戲中加入：當局觀戰、下一款自動上場並能操作、結算三人', async ({ browser }) => {
  const party = await createParty(browser, 2, shots ? { width: 1920, height: 1080 } : { width: 1280, height: 720 }, async (h) => {
    await h.addInitScript(() => { (globalThis as typeof globalThis & { __partyCharacterAudit?: boolean }).__partyCharacterAudit = true })
  }, ['conan', 'rimuru'])
  const { host, players, roomId, contexts } = party
  const late = await openJoin(browser, `/join/${roomId}`, 'zoro')
  contexts.push(late.ctx)
  await startWithPlaylist(party, ['003-mining-race', '001-mash-sprint'])

  // 電視：遊戲中只有小房號，點開才有 QR Code（沒有 GPU 時畫面很慢，直接送點擊事件，不等動畫穩定）
  await host.getByTestId('begin-round').click()
  await expect(players[0].getByTestId('btn-L')).toBeVisible()
  await countdownOver(host)
  await expect(host.getByTestId('join-badge-code')).toHaveText(roomId)
  await expect(host.getByTestId('join-badge-panel')).toBeHidden()
  await shot(host, '1-tv-badge')
  await host.getByTestId('join-badge-toggle').dispatchEvent('click')
  await expect(host.getByTestId('join-badge-panel').locator('img')).toBeVisible()
  await shot(host, '2-tv-qr')
  await host.getByTestId('join-badge-close').dispatchEvent('click')

  // 第三人遊戲中加入 → 觀戰
  const firstGame = Promise.all(players.map((p, i) => mining(p, i, host)))
  const lateName = await late.enter()
  await expect(host.getByTestId('join-notice')).toContainText(`${lateName} 已加入，下一款上場`)
  await shot(host, '3-tv-notice')
  await expect(late.page.getByTestId('spectating')).toContainText('下一款會自動上場')
  await expect(late.page.getByTestId('btn-L')).toHaveCount(0)
  await expect(late.page.getByTestId('my-total')).toHaveText('0 分')
  await shot(late.page, '4-phone-spectating')
  await firstGame

  // 當局只結算原本兩人；主畫面在結算畫面重整也不會卡住
  await expect(host.getByTestId('round-results').locator('li')).toHaveCount(2, { timeout: 90_000 })
  await expect(late.page.getByTestId('late-result-note')).toContainText('下一款就上場')
  await shot(late.page, '5-phone-settled')
  await host.reload()
  await expect(host.getByTestId('round-results').locator('li')).toHaveCount(2)
  await expect(host.getByTestId('join-notice')).toHaveCount(0)
  await host.getByTestId('next-round').click()

  // 下一款：不重新整理就有控制器，而且只有他在按 → 他要拿第一
  await expect(late.page.getByTestId('player-game-title')).toBeVisible()
  const last = await openJoin(browser, `/join/${roomId}`, 'anya')
  contexts.push(last.ctx)
  if (shots) await host.waitForTimeout(3000) // 說明步驟逐條出現
  await shot(host, '12-tv-instructions')
  await host.getByTestId('begin-round').click()
  await expect(host.getByTestId('countdown')).toBeVisible()
  await shot(host, '13-tv-countdown')
  await expect(late.page.getByTestId('btn-main')).toBeVisible()
  await expect(host.getByTestId('countdown')).toBeHidden({ timeout: 20_000 })
  // 三人的 3D 角色都真的在場上，包含中途加入的索隆
  await expect.poll(async () => (await shownModels(host)).sort()).toEqual(['conan', 'rimuru', 'zoro'])
  await shot(host, '6-tv-next-game')
  if (shots) {
    await host.getByTestId('quality-toggle').dispatchEvent('click')
    await host.getByTestId('pause').dispatchEvent('click')
    await expect(host.getByTestId('paused')).toBeVisible()
    await shot(host, '14-tv-paused')
    await host.getByTestId('resume').dispatchEvent('click')
  }
  await shot(late.page, '7-phone-playing')

  // 最後一款才來的第四人：說清楚沒有下一款
  const playing = mash(late.page, 0, host)
  await last.enter()
  await expect(last.page.getByTestId('spectating')).toContainText('沒有下一款')
  await expect(host.getByTestId('join-notice')).toContainText('下一場上場')
  await shot(last.page, '8-phone-last-game')
  await playing

  const rows = host.getByTestId('round-results').locator('li')
  await expect(rows).toHaveCount(3, { timeout: 90_000 })
  await expect(rows.first()).toContainText(lateName)
  await expect(rows.nth(2)).toBeInViewport()
  if (shots) await host.waitForTimeout(800) // 名次逐列彈出
  await shot(host, '9-tv-results')
  await host.getByTestId('next-round').click()
  await expect(host.getByTestId('final')).toBeVisible()
  await expect(host.getByTestId('standings').locator('li')).toHaveCount(3)
  await expect(late.page.getByTestId('my-total')).not.toHaveText('0 分')
  await expect(last.page.getByTestId('final-waiting')).toContainText('下一場')
  await expect(last.page.getByTestId('final-waiting')).toBeInViewport({ ratio: 1 })
  if (shots) await host.waitForTimeout(4000) // 等 3D 頒獎台載入
  await shot(host, '10-tv-final')
  await shot(last.page, '11-phone-final')

  // 回大廳後四人都在，角色沒變
  await host.getByTestId('to-lobby').click()
  await expect(host.getByTestId('lobby-players').locator('> div')).toHaveCount(4)
  await expect(last.page.getByTestId('ready')).toBeVisible()
  await Promise.all(contexts.map((c) => c.close()))
})
