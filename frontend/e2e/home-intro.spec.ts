import { test, expect, devices, type Page } from '@playwright/test'

const videoMode = process.env.VITE_HOME_STATIC_HERO !== 'true'

async function assertLoops(media: ReturnType<Page['getByTestId']>) {
  await expect.poll(() => media.evaluate(el => {
    const player = el as HTMLMediaElement
    return Number.isFinite(player.duration) && player.duration > 0
  })).toBe(true)
  const duration = await media.evaluate(el => {
    const player = el as HTMLMediaElement
    return new Promise<number>(resolve => {
      player.addEventListener('seeked', () => resolve(player.duration), { once: true })
      player.currentTime = player.duration - 0.7
    })
  })
  expect(duration).toBeGreaterThan(47)
  expect(duration).toBeLessThan(49)
  await expect.poll(() => media.evaluate(el => {
    const player = el as HTMLMediaElement
    return !player.paused && !player.seeking && player.currentTime < 2
  })).toBe(true)
}

async function assertStoppedAfterNavigation(page: Page, action: () => Promise<unknown>) {
  const video = await page.getByTestId('home-intro-video').elementHandle()
  const audio = await page.getByTestId('home-intro-audio').elementHandle()
  await action()
  await expect(page.getByTestId('home-intro-video')).toHaveCount(0)
  await expect(page.getByTestId('home-intro-audio')).toHaveCount(0)
  for (const handle of [video, audio]) {
    expect(await handle!.evaluate(el => (el as HTMLMediaElement).paused && !el.querySelector('source'))).toBe(true)
  }
}

for (const kind of ['desktop', 'mobile'] as const) {
  test.describe(`homepage intro ${kind}`, () => {
    const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7']
    test.use(kind === 'mobile' ? { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } : { viewport: { width: 1440, height: 900 } })
    test('gives the animation its own unobstructed stage', async ({ page }) => {
      await page.goto('/')
      if (kind === 'mobile') await page.getByTestId('phone-controller-setup').getByRole('button', { name: '先用觸控' }).click()
      const stage = page.getByTestId('home-intro-stage')
      const panel = page.getByTestId('home-panel')
      await expect(panel.getByRole('heading', { name: '派對遊戲機' })).toBeVisible()
      await expect(panel.getByTestId('home-intro-music-toggle')).toBeVisible()
      await expect(panel.locator('.animate-bob')).toHaveCount(0)
      const [media, controls] = await Promise.all([stage.boundingBox(), panel.boundingBox()])
      expect(media).not.toBeNull()
      expect(controls).not.toBeNull()
      if (kind === 'mobile') {
        expect(media!.width).toBeCloseTo(page.viewportSize()!.width, 0)
        expect(media!.width / media!.height).toBeGreaterThanOrEqual(2.3)
        expect(media!.y + media!.height).toBeLessThanOrEqual(controls!.y + 1)
        const join = await panel.getByTestId('join-room').boundingBox()
        expect(join!.y + join!.height).toBeLessThan(page.viewportSize()!.height)
      } else if (!videoMode) {
        expect(media!.width).toBeCloseTo(page.viewportSize()!.width, 0)
        expect(media!.height).toBeCloseTo(page.viewportSize()!.height, 0)
        expect(controls!.width).toBeLessThan(media!.width * .5)
        await expect(page.getByTestId('home-intro-video')).not.toBeVisible()
      } else {
        expect(controls!.x + controls!.width).toBeLessThanOrEqual(media!.x + 1)
        expect(media!.width).toBeGreaterThan(page.viewportSize()!.width * .65)
        expect(media!.height).toBeCloseTo(page.viewportSize()!.height, 0)
      }
    })
    test('muted autoplay, loop, music toggle, trial navigation', async ({ page }) => {
      await page.goto('/')
      if (kind === 'mobile') await page.getByTestId('phone-controller-setup').getByRole('button', { name: '先用觸控' }).click()
      const video = page.getByTestId('home-intro-video')
      const audio = page.getByTestId('home-intro-audio')
      const toggle = page.getByTestId('home-intro-music-toggle')
      await expect(toggle).toHaveAttribute('aria-pressed', 'false')
      expect(await audio.evaluate(el => (el as HTMLAudioElement).paused)).toBe(true)
      if (kind === 'mobile' || videoMode) {
        await expect.poll(() => video.evaluate(el => { const v = el as HTMLVideoElement; return v.muted && v.loop && v.playsInline && !v.paused && v.currentTime > 0 })).toBe(true)
        await assertLoops(video)
      } else {
        await expect(video).not.toHaveAttribute('src', /.+/)
        expect(await video.evaluate(el => (el as HTMLMediaElement).paused)).toBe(true)
      }
      await toggle.click()
      await expect.poll(() => audio.evaluate(el => {
        const a = el as HTMLAudioElement
        return !a.paused && a.loop && a.readyState >= 2 && Number.isFinite(a.duration) && a.currentTime > 0
      })).toBe(true)
      await assertLoops(audio)
      await toggle.click()
      await expect.poll(() => audio.evaluate(el => (el as HTMLAudioElement).paused)).toBe(true)
      await toggle.click()
      await expect.poll(() => audio.evaluate(el => (el as HTMLAudioElement).paused)).toBe(false)
      await assertStoppedAfterNavigation(page, () => page.getByTestId('open-practice').click())
      await expect(page).toHaveURL(/\/practice$/)
    })
    test('join navigation stops both media', async ({ page }) => {
      await page.route('**/api/rooms/1234', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ exists: true, roomId: '1234', full: false }) }))
      await page.goto('/')
      if (kind === 'mobile') await page.getByTestId('phone-controller-setup').getByRole('button', { name: '先用觸控' }).click()
      await page.getByTestId('home-intro-music-toggle').click()
      await expect.poll(() => page.getByTestId('home-intro-audio').evaluate(el => (el as HTMLAudioElement).paused)).toBe(false)
      await page.getByTestId('room-code').fill('1234')
      await assertStoppedAfterNavigation(page, () => page.getByTestId('join-room').click())
      await expect(page).toHaveURL(/\/join\/1234$/)
    })
    test('create-room navigation stops both media', async ({ page }) => {
      await page.goto('/')
      if (kind === 'mobile') await page.getByTestId('phone-controller-setup').getByRole('button', { name: '先用觸控' }).click()
      await page.getByTestId('home-intro-music-toggle').click()
      await expect.poll(() => page.getByTestId('home-intro-audio').evaluate(el => (el as HTMLAudioElement).paused)).toBe(false)
      await expect(page.getByTestId('create-room')).toBeEnabled()
      await assertStoppedAfterNavigation(page, () => page.getByTestId('create-room').click())
      await expect(page).toHaveURL(/\/host\/\d{4}$/)
    })
  })
}

test('reduced motion avoids video load; poster and controls still work', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.getByTestId('home-intro-video').locator('source')).toHaveCount(0)
  if (videoMode) await expect(page.locator('.home-intro-poster')).toBeVisible()
  else await expect(page.getByTestId('home-intro-stage')).toBeVisible()
  await page.getByTestId('open-practice').click()
  await expect(page).toHaveURL(/\/practice$/)
})

test('play rejection keeps fallback and controls available', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('Blocked', 'NotAllowedError'))
  })
  await page.goto('/')
  if (videoMode) await expect(page.locator('.home-intro-poster')).toBeVisible()
  else await expect(page.getByTestId('home-intro-stage')).toBeVisible()
  await expect(page.getByTestId('home-intro-video')).not.toHaveClass(/is-playing/)
  await page.getByTestId('home-intro-music-toggle').click()
  await expect(page.getByText('音樂無法播放，仍可正常遊玩。')).toBeVisible()
  await expect(page.getByTestId('home-intro-music-toggle')).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('open-practice').click()
  await expect(page).toHaveURL(/\/practice$/)
})

test.describe('compact portrait phone launcher', () => {
  const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7']
  test.use({ userAgent, deviceScaleFactor, isMobile, hasTouch })
  for (const viewport of [{ width: 320, height: 568 }, { width: 393, height: 660 }, { width: 430, height: 740 }]) {
    test(`primary controls fit without scrolling at ${viewport.width}x${viewport.height}`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.route('**/api/rooms/1234', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ exists: true, roomId: '1234', full: false }) }))
      await page.goto('/')
      await page.getByTestId('phone-controller-setup').getByRole('button', { name: '先用觸控' }).click()
      const panel = page.getByTestId('home-panel')
      const stage = page.getByTestId('home-intro-stage')
      const join = panel.getByTestId('join-room')
      const create = panel.getByTestId('create-room')
      const input = panel.getByTestId('room-code')
      await expect(stage).toBeInViewport({ ratio: 1 })
      await expect(join).toBeInViewport({ ratio: 1 })
      await expect(panel.getByTestId('open-scanner')).toBeInViewport({ ratio: 1 })
      await expect(create).toBeInViewport({ ratio: 1 })
      await expect(panel.locator('.home-helper').first()).not.toBeVisible()
      await expect(panel.locator('.home-description')).not.toBeVisible()
      await expect(panel.getByTestId('host-name')).toBeVisible()
      const cells = panel.locator('.home-code [aria-hidden="true"] > div')
      await expect(cells).toHaveCount(4)
      for (const cell of await cells.all()) {
        const box = await cell.boundingBox()
        expect(box!.width).toBeGreaterThanOrEqual(54)
        expect(box!.height).toBeGreaterThanOrEqual(54)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width)
      await expect(join).toBeDisabled()
      await page.screenshot({ path: testInfo.outputPath('compact-mobile.png') })
      await input.fill('1234')
      await expect(join).toBeEnabled()
      await join.click()
      await expect(page).toHaveURL(/\/join\/1234$/)
    })
  }
})

test.describe('mobile join card keyboard positioning', () => {
  for (const width of [320, 393, 430]) {
    test(`join card stays above simulated keyboard at ${width}px`, async ({ browser }, info) => {
      const page = await browser.newPage({
        viewport: { width, height: 660 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
        userAgent: devices['iPhone 13'].userAgent,
      })
      try {
        await page.route('**/api/rooms/1234', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ exists: true, roomId: '1234', full: false }) }))
        await page.goto('/')
        await page.getByTestId('phone-controller-setup').getByRole('button', { name: '先用觸控' }).click()
        const code = page.getByTestId('room-code')
        const panel = page.getByTestId('home-panel')
        const stage = page.getByTestId('home-intro-stage')
        const section = page.getByTestId('home-join-section')
        const join = page.getByTestId('join-room')
        const scan = page.getByTestId('open-scanner')
        const cells = panel.locator('.home-code [aria-hidden="true"] > div')
        const before = await cells.first().boundingBox()
        const video = await stage.boundingBox()
        if (width >= 393) expect(before!.width).toBeGreaterThan(60)
        else expect(before!.width).toBeGreaterThanOrEqual(54)
        await page.screenshot({ path: info.outputPath('before-input.png') })
        await code.tap()
        await page.setViewportSize({ width, height: 300 })
        await code.fill('12')
        await expect.poll(async () => Math.round((await section.boundingBox())!.y)).toBeGreaterThanOrEqual(0)
        await expect.poll(async () => Math.round((await section.boundingBox())!.y)).toBeLessThanOrEqual(15)
        await expect(join).toBeInViewport({ ratio: 1 })
        await expect(scan).toBeInViewport({ ratio: 1 })
        for (const cell of await cells.all()) await expect(cell).toBeInViewport({ ratio: 1 })
        await expect(panel.locator('.home-description')).not.toBeVisible()
        await expect(panel.locator('.home-num').first()).not.toBeVisible()
        await expect(panel.locator('.home-gold-icon').first()).toBeVisible()
        expect((await cells.last().boundingBox())!.width).toBeCloseTo(before!.width, 0)
        expect((await stage.boundingBox())!.height).toBeCloseTo(video!.height, 0)
        await code.fill('1234')
        await expect(join).toBeEnabled()
        await page.screenshot({ path: info.outputPath('keyboard-viewport.png') })
        await code.blur()
        await page.setViewportSize({ width, height: 660 })
        await expect(stage).toBeInViewport({ ratio: 1 })
        await expect(join).toBeEnabled()
        await expect(page.getByTestId('create-room')).toBeInViewport({ ratio: 1 })
        await expect(code).toHaveValue('1234')
        await page.screenshot({ path: info.outputPath('keyboard-dismissed.png') })
        // A second focus must still permit actual navigation with the keyboard up.
        await code.tap()
        await page.setViewportSize({ width, height: 300 })
        await expect(join).toBeInViewport({ ratio: 1 })
        await join.click()
        await expect(page).toHaveURL(/\/join\/1234$/)
      } finally {
        await page.close()
      }
    })
  }
})
