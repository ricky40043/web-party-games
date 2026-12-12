import { test, expect, devices, type Page } from '@playwright/test'

const HD = '/home-intro/intro-1080.mp4'
const LEGACY = /^\/home-intro\/intro\.(webm|mp4)$/
const SD = /^\/home-intro\/intro-720\.(webm|mp4)$/
type Net = { effectiveType: string; downlink: number; saveData: boolean } | null
const fast = { effectiveType: '4g', downlink: 50, saveData: false }
const requests = new WeakMap<Page, string[]>()
test.afterEach(({ page }) => {
  expect((requests.get(page) ?? []).filter(p => LEGACY.test(p)), 'legacy 360p must never be requested').toEqual([])
})
async function setup(page: Page, net: Net = fast) {
  await page.addInitScript(net => {
    Object.defineProperty(navigator, 'connection', { configurable: true,
      value: net === null ? undefined : Object.assign(new EventTarget(), net) })
  }, net)
  const paths: string[] = []
  requests.set(page, paths)
  page.on('request', r => {
    const path = new URL(r.url()).pathname
    if (path === HD || SD.test(path) || LEGACY.test(path)) paths.push(path)
  })
  return paths
}
async function assertPlaying(page: Page, width: number, height: number) {
  const video = page.getByTestId('home-intro-video')
  await expect.poll(() => video.evaluate(el => {
    const v = el as HTMLVideoElement
    return [v.videoWidth, v.videoHeight, v.muted, v.loop, v.playsInline, !v.paused && v.currentTime > 0]
  })).toEqual([width, height, true, true, true, true])
  expect(await video.evaluate(el => (el as HTMLMediaElement).duration)).toBeCloseTo(48, 2)
}

test.describe('desktop quality', () => {
  test.skip(process.env.VITE_HOME_STATIC_HERO === 'true', 'desktop video is disabled in the static fallback')
  test.use({ viewport: { width: 1440, height: 900 } })
  test('fast connection plays only real 1080p, loops, releases on navigation', async ({ page }) => {
    const paths = await setup(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await assertPlaying(page, 1920, 1080)
    expect(paths).toContain(HD)
    expect(paths.some(p => SD.test(p))).toBe(false)
    const video = page.getByTestId('home-intro-video')
    const audio = page.getByTestId('home-intro-audio')
    expect(await audio.evaluate(el => (el as HTMLMediaElement).paused)).toBe(true)
    expect(await video.evaluate(el => (el as HTMLMediaElement).duration)).toBeCloseTo(48, 2)
    await video.evaluate(el => { (el as HTMLMediaElement).currentTime = 47.5 })
    await expect.poll(() => video.evaluate(el => {
      const v = el as HTMLMediaElement; return !v.paused && !v.seeking && v.currentTime < 2
    })).toBe(true)
    await video.evaluate(el => { (el as HTMLMediaElement).currentTime = 12 })
    await expect.poll(() => video.evaluate(el => (el as HTMLMediaElement).seeking)).toBe(false)
    await page.getByTestId('home-intro-music-toggle').click()
    await expect.poll(() => audio.evaluate(el => {
      const music = el as HTMLAudioElement
      const intro = document.querySelector<HTMLVideoElement>('[data-testid="home-intro-video"]')!
      return !music.paused && Math.abs(intro.currentTime - music.currentTime) < 1
    })).toBe(true)
    const handles = [await video.elementHandle(), await audio.elementHandle()]
    await page.getByTestId('open-practice').click()
    await expect(page).toHaveURL(/\/practice$/)
    for (const h of handles) expect(await h!.evaluate(el => {
      const m = el as HTMLMediaElement; return m.paused && !m.hasAttribute('src') && !m.querySelector('source')
    })).toBe(true)
    expect(paths.some(p => SD.test(p))).toBe(false)
  })
  for (const [name, net] of [['slow', { ...fast, effectiveType: '3g', downlink: 1 }],
    ['low downlink', { ...fast, downlink: 5 }], ['save data', { ...fast, saveData: true }], ['unknown', null]] as const) {
    test(`${name} uses only 720p`, async ({ page }) => {
      const paths = await setup(page, net)
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await assertPlaying(page, 1280, 720)
      expect(paths.some(p => SD.test(p))).toBe(true)
      expect(paths).not.toContain(HD)
    })
  }
  for (const failure of ['404', 'decode', 'timeout'] as const) {
    test(`HD ${failure} falls back to 720p`, async ({ page }) => {
      const paths = await setup(page)
      await page.route(`**${HD}`, async route => {
        if (failure === '404') await route.fulfill({ status: 404, body: '' })
        else if (failure === 'decode') await route.fulfill({ status: 200, contentType: 'video/mp4', body: 'not a video' })
        else await new Promise<void>(resolve => setTimeout(resolve, 10_000)).then(() => route.abort().catch(() => {}))
      })
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await assertPlaying(page, 1280, 720)
      expect(paths[0]).toBe(HD)
      expect(paths.some(p => SD.test(p))).toBe(true)
    })
  }
  test('720p WebM failure falls back to real 720p MP4 without HD', async ({ page }) => {
    const paths = await setup(page, null)
    await page.addInitScript(() => {
      const original = HTMLMediaElement.prototype.canPlayType
      HTMLMediaElement.prototype.canPlayType = function (type) {
        return type === 'video/webm' ? 'probably' : original.call(this, type)
      }
    })
    await page.route('**/home-intro/intro-720.webm', r => r.fulfill({ status: 404, body: '' }))
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await assertPlaying(page, 1280, 720)
    expect(paths[0]).toBe('/home-intro/intro-720.webm')
    expect(paths).toContain('/home-intro/intro-720.mp4')
    expect(paths).not.toContain(HD)
  })
  test('720p loops and releases without requesting HD', async ({ page }) => {
    const paths = await setup(page, null)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await assertPlaying(page, 1280, 720)
    const video = page.getByTestId('home-intro-video')
    await video.evaluate(el => { (el as HTMLMediaElement).currentTime = 47.5 })
    await expect.poll(() => video.evaluate(el => {
      const v = el as HTMLMediaElement; return !v.paused && !v.seeking && v.currentTime < 2
    })).toBe(true)
    const handle = await video.elementHandle()
    await page.getByTestId('open-practice').click()
    await expect(page).toHaveURL(/\/practice$/)
    expect(await handle!.evaluate(el => (el as HTMLMediaElement).paused && !el.hasAttribute('src'))).toBe(true)
    expect(paths.every(p => SD.test(p))).toBe(true)
  })
  test('720p pending navigation cancels format fallback', async ({ page }) => {
    const paths = await setup(page, null)
    const releases: (() => void)[] = []
    await page.route(/\/home-intro\/intro-720\.(mp4|webm)(?:\?.*)?$/, async route => {
      await new Promise<void>(resolve => { releases.push(resolve) }); await route.abort().catch(() => {})
    })
    try {
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await expect.poll(() => paths.some(p => SD.test(p))).toBe(true)
      const count = paths.length
      const handle = await page.getByTestId('home-intro-video').elementHandle()
      await page.getByTestId('open-practice').click()
      await expect(page).toHaveURL(/\/practice$/)
      expect(await handle!.evaluate(el => (el as HTMLMediaElement).paused && !el.hasAttribute('src'))).toBe(true)
      await page.waitForTimeout(8500)
      expect(paths).toHaveLength(count)
      expect(paths.every(p => SD.test(p))).toBe(true)
    } finally { releases.forEach(release => release()) }
  })
  test('all media fails: poster and buttons remain', async ({ page }) => {
    const paths = await setup(page)
    await page.route(/\/home-intro\/intro(?:-1080|-720)?\.(mp4|webm)(?:\?.*)?$/, r => r.fulfill({ status: 404, body: '' }))
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect.poll(() => paths.some(p => SD.test(p))).toBe(true)
    await expect.poll(() => page.getByTestId('home-intro-video').getAttribute('src')).toBeNull()
    await expect(page.locator('.home-intro-poster')).toBeVisible()
    await expect(page.getByTestId('home-intro-video')).not.toHaveClass(/is-playing/)
    await expect(page.getByTestId('open-practice')).toBeVisible()
  })
  test('reduced motion never requests either quality', async ({ page }) => {
    const paths = await setup(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('home-intro-video')).not.toHaveAttribute('src', /.+/)
    await expect(page.locator('.home-intro-poster')).toBeVisible()
    expect(paths).toEqual([])
  })
  test('network downgrade does not upgrade again during same visit', async ({ page }) => {
    const paths = await setup(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await assertPlaying(page, 1920, 1080)
    await page.evaluate(() => {
      const c = (navigator as Navigator & { connection: EventTarget & { saveData: boolean } }).connection
      c.saveData = true; c.dispatchEvent(new Event('change'))
    })
    await assertPlaying(page, 1280, 720)
    const count = paths.filter(p => p === HD).length
    await page.evaluate(() => {
      const c = (navigator as Navigator & { connection: EventTarget & { saveData: boolean } }).connection
      c.saveData = false; c.dispatchEvent(new Event('change'))
    })
    await assertPlaying(page, 1280, 720)
    expect(paths.filter(p => p === HD)).toHaveLength(count)
  })
  test('leave while HD pending cancels fallback and clears source', async ({ page }) => {
    const paths = await setup(page)
    let release: () => void = () => {}
    await page.route(`**${HD}`, async route => {
      await new Promise<void>(resolve => { release = resolve }); await route.abort().catch(() => {})
    })
    try {
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await expect.poll(() => paths.includes(HD)).toBe(true)
      const handle = await page.getByTestId('home-intro-video').elementHandle()
      await page.getByTestId('open-practice').click()
      await expect(page).toHaveURL(/\/practice$/)
      expect(await handle!.evaluate(el => (el as HTMLMediaElement).paused && !el.hasAttribute('src'))).toBe(true)
      await page.waitForTimeout(8500) // exceed the fallback timer
      expect(paths.some(p => SD.test(p))).toBe(false)
    } finally { release() }
  })
})

test.describe('mobile quality', () => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7']
  test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch })
  for (const landscape of [false, true]) {
    test(`fast mobile ${landscape ? 'landscape' : 'portrait'} never requests HD`, async ({ page }) => {
      if (landscape) await page.setViewportSize({ width: 1100, height: 400 })
      const paths = await setup(page)
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await assertPlaying(page, 1280, 720)
      expect(paths.some(p => SD.test(p))).toBe(true)
      expect(paths).not.toContain(HD)
    })
  }
})
