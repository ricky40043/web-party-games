import { mkdirSync } from 'node:fs'
import jsQR from 'jsqr'
import { expect, test, type Page } from '@playwright/test'
import { createParty, openJoin, startWithPlaylist, type Bot } from './helpers'
import pump from './bots/011-balloon-pump'
import race from './bots/068-obstacle-run'
import rhythm from './bots/018-beat-drummer'
import turns from './bots/050-flip-match'
import team from './bots/083-team-paddle'
import boss from './bots/101-dragon-raid'
import board from './bots/301-bomberman'

async function shorterRound(host: Page) {
  await host.getByTestId('quality-toggle').click()
  await host.getByTestId('game-time-scale').press('Home')
  await expect(host.getByTestId('selected-time-scale')).toHaveText('×0.5')
  await host.getByTestId('quality-toggle').click()
}

const cases: [string, Bot][] = [
  ['068-obstacle-run', race], ['083-team-paddle', team], ['050-flip-match', turns],
  ['018-beat-drummer', rhythm], ['101-dragon-raid', boss], ['301-bomberman', board],
]

for (const [id, bot] of cases) {
  test(id + ' 進行中加入，下一款能操作', async ({ browser }) => {
    const party = await createParty(browser, 2)
    const { host, roomId, players, contexts } = party
    try {
      const late = await openJoin(browser, '/join/' + roomId, 'zoro')
      contexts.push(late.ctx)
      await startWithPlaylist(party, [id, '011-balloon-pump'])
      await shorterRound(host)
      await host.getByTestId('begin-round').click()
      await expect(host.getByTestId('countdown')).toBeVisible()
      await expect(host.getByTestId('countdown')).toBeHidden({ timeout: 20000 })
      // 301 首批炸彈就可能結算。先驗證觀戰並關閉選單，避免階段切換
      // 自動收起選單後，第二次齒輪點擊反而在結算畫面重新開啟。
      const play = () => Promise.all(players.map((p, i) => bot(p, i, host)))
      let playing = bot === board ? undefined : play()
      const name = await late.enter()
      await expect(late.page.getByTestId('spectating')).toContainText('下一款會自動上場')
      await host.getByTestId('quality-toggle').click()
      await expect(host.getByTestId('host-invite')).toContainText('3 / 8')
      const toggle = host.getByTestId('quality-toggle')
      await (bot === board ? toggle.and(host.locator('[aria-expanded="true"]')) : toggle).click()
      if (!playing) {
        await expect(host.getByTestId('quality-menu')).toBeHidden()
        await expect(late.page.getByTestId('spectating')).toBeVisible()
        playing = play()
      }
      const rows = host.getByTestId('round-results').locator('li')
      await expect(rows).toHaveCount(2, { timeout: 120000 })
      await expect(late.page.getByTestId('late-result-note')).toBeVisible()
      await playing
      await host.getByTestId('next-round').click()
      await expect(host.getByTestId('begin-round')).toBeVisible()
      await shorterRound(host)
      await host.getByTestId('begin-round').click()
      await expect(late.page.getByTestId('btn-main')).toBeVisible()
      await expect(late.page.getByTestId('spectating')).toHaveCount(0)
      // 只有新玩家打氣，若仍被鎖定或輸入沒送到，不可能獨得第一。
      await pump(late.page, 0, host)
      await expect(rows).toHaveCount(3, { timeout: 60000 })
      await expect(rows.first()).toContainText(name)
    } finally {
      await Promise.all(contexts.map(c => c.close()))
    }
  })
}

async function invite(host: Page, phase: string, roomId: string) {
  async function shot(suffix: string) {
    if (!process.env.SHOTS) return
    mkdirSync(process.env.SHOTS, { recursive: true })
    await host.screenshot({ path: process.env.SHOTS + '/' + host.viewportSize()!.width + '-' + phase + suffix + '.jpg', quality: 85 })
  }
  await host.getByTestId('quality-toggle').click()
  await expect(host.getByTestId('host-invite')).toContainText(roomId)
  await expect(host.getByTestId('quality-menu')).toBeInViewport({ ratio: 1 })
  await shot('-settings')
  await host.getByTestId('host-invite-open').click()
  const panel = host.getByTestId('join-badge-panel')
  await expect(panel.locator('img')).toBeVisible()
  await expect(panel).toBeInViewport({ ratio: 1 })
  if (phase === '02-instructions') {
    const rgba = await panel.locator('img').evaluate(async img => {
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 240
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, 240, 240)
      return Array.from(ctx.getImageData(0, 0, 240, 240).data)
    })
    const url = jsQR(new Uint8ClampedArray(rgba), 240, 240)?.data
    expect(new URL(url!, host.url()).pathname).toBe('/join/' + roomId)
  }
  await expect(host.getByTestId('join-badge-close')).toBeInViewport({ ratio: 1 })
  await shot('-qr')
  await host.getByTestId('join-badge-close').click()
  await expect(panel).toBeHidden()
}

for (const [width, height] of [[1920, 1080], [1280, 720], [640, 360]]) {
  test(width + ' 各階段開啟邀請不改變遊戲狀態', async ({ browser }) => {
    const party = await createParty(browser, 2, { width: 1920, height: 1080 })
    const { host, roomId, contexts } = party
    try {
      const checkInvite = async (phase: string) => {
        await host.setViewportSize({ width, height })
        await invite(host, phase, roomId)
        await host.setViewportSize({ width: 1280, height: 720 })
      }
      // 保留遊戲模組的請求，確定尚未載完時就能使用設定。
      let release!: () => void
      const gate = new Promise<void>(resolve => { release = resolve })
      let requested = false
      await host.route('**/assets/011-balloon-pump-*.js', async route => {
        requested = true
        await gate
        await route.continue()
      })
      const steps = host.getByTestId('instructions').locator('li')
      try {
        await startWithPlaylist(party, ['011-balloon-pump'])
        await expect.poll(() => requested).toBe(true)
        await expect(steps).toHaveCount(0)
        await checkInvite('01-loading')
      } finally {
        release()
      }
      await expect(steps.first()).toBeVisible()
      await checkInvite('02-instructions')
      await shorterRound(host)
      await host.getByTestId('begin-practice').click()
      const countdown = host.getByTestId('countdown')
      await expect(countdown).toBeVisible()
      await checkInvite('03-countdown')
      await expect(countdown).toBeHidden()
      await checkInvite('04-practice')
      const practice = host.getByTestId('practice-result-inline')
      await expect(practice).toBeVisible({ timeout: 60000 })
      await expect(practice.locator('li').last()).toBeInViewport({ ratio: 1 })
      await expect(host.getByTestId('begin-round')).toBeInViewport({ ratio: 1 })
      await host.getByTestId('begin-round').click()
      await expect(countdown).toBeVisible()
      await expect(countdown).toBeHidden()
      await checkInvite('05-playing')
      await host.getByTestId('quality-toggle').click()
      await host.getByTestId('pause').click()
      await expect(host.getByTestId('paused')).toBeVisible()
      await checkInvite('06-paused')
      await host.getByTestId('resume').click()
      await expect(host.getByTestId('round-results')).toBeVisible({ timeout: 60000 })
      await checkInvite('07-results')
      await host.getByTestId('next-round').click()
      await expect(host.getByTestId('final')).toBeVisible()
      await checkInvite('08-final')
    } finally {
      await Promise.all(contexts.map(c => c.close()))
    }
  })
}
