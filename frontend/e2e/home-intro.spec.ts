import { test, expect, devices, type Page } from '@playwright/test'

async function assertLoops(media: ReturnType<Page['getByTestId']>) {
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
    test('muted autoplay, loop, music toggle, trial navigation', async ({ page }) => {
      await page.goto('/')
      const video = page.getByTestId('home-intro-video')
      const audio = page.getByTestId('home-intro-audio')
      const toggle = page.getByTestId('home-intro-music-toggle')
      await expect(toggle).toHaveAttribute('aria-pressed', 'false')
      expect(await audio.evaluate(el => (el as HTMLAudioElement).paused)).toBe(true)
      await expect.poll(() => video.evaluate(el => { const v = el as HTMLVideoElement; return v.muted && v.loop && v.playsInline && !v.paused && v.currentTime > 0 })).toBe(true)
      await assertLoops(video)
      await toggle.click()
      await expect.poll(() => audio.evaluate(el => { const a = el as HTMLAudioElement; return !a.paused && a.loop && a.currentTime > 0 })).toBe(true)
      await assertLoops(audio)
      await toggle.click()
      await expect.poll(() => audio.evaluate(el => (el as HTMLAudioElement).paused)).toBe(true)
      await toggle.click()
      await expect.poll(() => audio.evaluate(el => (el as HTMLAudioElement).paused)).toBe(false)
      await assertStoppedAfterNavigation(page, () => page.getByTestId('open-practice').click())
      await expect(page).toHaveURL(/\/practice$/)
    })
    test('join navigation stops both media', async ({ page }) => {
      await page.goto('/')
      await page.getByTestId('home-intro-music-toggle').click()
      await expect.poll(() => page.getByTestId('home-intro-audio').evaluate(el => (el as HTMLAudioElement).paused)).toBe(false)
      await page.getByTestId('room-code').fill('1234')
      await assertStoppedAfterNavigation(page, () => page.getByTestId('join-room').click())
      await expect(page).toHaveURL(/\/join\/1234$/)
    })
    test('create-room navigation stops both media', async ({ page }) => {
      await page.goto('/')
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
  await expect(page.locator('.home-intro-poster')).toBeVisible()
  await page.getByTestId('open-practice').click()
  await expect(page).toHaveURL(/\/practice$/)
})

test('play rejection keeps fallback and controls available', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('Blocked', 'NotAllowedError'))
  })
  await page.goto('/')
  await expect(page.locator('.home-intro-poster')).toBeVisible()
  await expect(page.getByTestId('home-intro-video')).not.toHaveClass(/is-playing/)
  await page.getByTestId('home-intro-music-toggle').click()
  await expect(page.getByRole('status')).toContainText('音樂無法播放')
  await expect(page.getByTestId('home-intro-music-toggle')).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('open-practice').click()
  await expect(page).toHaveURL(/\/practice$/)
})
