import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import { allReady, type Bot } from './helpers'

// Records the host screen through a whole party with mocap characters:
// portal arrival → lobby (run, wave, high five) → several games played by bots → award stage.
// Opt-in only (long, writes video): RECORD_MOTION=1 npx playwright test e2e/motion-showcase.spec.ts
test.skip(!process.env.RECORD_MOTION, 'set RECORD_MOTION=1 to record the showcase')
test.use({ actionTimeout: 30_000, launchOptions: { args: ['--use-angle=metal', '--enable-gpu'] } })
const characters = (process.env.MOTION_CHARS ?? 'broadside-100,vroid-vivi,vroid-vita,broadside-107').split(',')
const games = (process.env.MOTION_GAMES ?? '101-dragon-raid,005-hammer-nails,029-dart-throw,018-beat-drummer,071-bumper-cars').split(',')
const OUT = process.env.MOTION_OUT ?? 'test-results/motion-showcase'

test('motion showcase recording', async ({ browser }) => {
  test.setTimeout(30 * 60_000)
  fs.mkdirSync(OUT, { recursive: true })
  const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: OUT, size: { width: 1280, height: 720 } } })
  const t0 = Date.now()
  const marks: { label: string; t: number }[] = []
  const mark = (label: string) => { marks.push({ label, t: (Date.now() - t0) / 1000 }); console.log(`[mark] ${label} @${marks.at(-1)!.t.toFixed(1)}s`) }
  const host = await hostCtx.newPage()
  await host.goto('/')
  await host.getByTestId('create-room').click()
  const roomId = (await host.getByTestId('room-id').textContent())!.trim()
  const players: Page[] = []
  const contexts = [hostCtx]
  try {
    mark('join')
    for (const id of characters) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
      contexts.push(ctx)
      const p = await ctx.newPage()
      await p.goto(`/join/${roomId}`)
      await p.getByTestId('join-character-search').fill(id)
      await p.getByTestId('join-character-' + id).click()
      await p.getByTestId('confirm-character').click()
      await expect(p.getByTestId('ready')).toBeVisible({ timeout: 60_000 })
      players.push(p)
      await host.waitForTimeout(2500) // let each portal arrival play on camera
    }
    await host.waitForTimeout(3000)
    mark('lobby')
    // Run around with the joystick (touch), then wave and high five.
    for (const [i, p] of players.entries()) {
      const pad = p.getByTestId('lobby-direction-pad')
      await pad.scrollIntoViewIfNeeded()
      const b = (await pad.boundingBox())!
      const cdp = await p.context().newCDPSession(p)
      const cx = b.x + b.width / 2, cy = b.y + b.height / 2, dx = [1, -1, 0, 0][i] * 55, dy = [0, 0, 1, -1][i] * 55
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + dx, y: cy + dy }] })
      void host.waitForTimeout(1200).then(() => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }))
    }
    await host.waitForTimeout(2500)
    mark('wave')
    for (const p of players) await p.getByTestId('lobby-wave').click()
    await host.waitForTimeout(3500)
    for (const p of players) await p.getByTestId('lobby-highfive').click().catch(() => {})
    await host.waitForTimeout(3500)

    await host.getByTestId('mode-custom').click()
    await host.getByTestId('open-gallery').click()
    for (const id of games) { await host.getByTestId(`pick-${id}`).scrollIntoViewIfNeeded(); await host.getByTestId(`pick-${id}`).click() }
    await host.getByTestId('gallery-done').click()
    await allReady({ host, players, roomId, contexts })
    await expect(host.getByTestId('start-match')).toBeEnabled()
    await host.getByTestId('start-match').click()
    for (const [gi, gameId] of games.entries()) {
      const bot = (await import(`./bots/${gameId}.ts`)).default as Bot
      await expect(host.getByTestId('instructions')).toBeVisible({ timeout: 60_000 })
      await host.getByTestId('begin-round').click()
      await expect(host.getByTestId('countdown')).toBeHidden({ timeout: 25_000 })
      mark('game:' + gameId)
      await Promise.all(players.map((p, i) => bot(p, i, host)))
      await expect(host.getByTestId('round-results')).toBeVisible({ timeout: 180_000 })
      mark('results:' + gameId)
      await host.waitForTimeout(1500)
      await host.getByTestId('next-round').click()
      if (gi === games.length - 1) await expect(host.getByTestId('final')).toBeVisible()
    }
    mark('awards')
    await expect(host.getByTestId('grand-award-3d')).toBeVisible({ timeout: 30_000 })
    await host.waitForTimeout(14_000)
    mark('end')
  } finally {
    fs.writeFileSync(`${OUT}/marks.json`, JSON.stringify(marks, null, 1))
    const video = host.video()
    await Promise.allSettled(contexts.map(c => c.close()))
    if (video) fs.copyFileSync(await video.path(), `${OUT}/host.webm`)
  }
})
