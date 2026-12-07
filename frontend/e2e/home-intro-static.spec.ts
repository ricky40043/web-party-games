import { test, expect } from '@playwright/test'

test.describe('static desktop homepage', () => {
  test.skip(process.env.VITE_HOME_STATIC_HERO === 'false', 'original video build')
  for (const viewport of [{ width: 1600, height: 900 }, { width: 1280, height: 720 }]) {
    test(`loads only static hero at ${viewport.width}x${viewport.height}`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport)
      const videos: string[] = []
      page.on('request', req => {
        const path = new URL(req.url()).pathname
        if (/^\\/home-intro\\/intro.*\\.(mp4|webm)$/.test(path)) videos.push(path)
      })
      const heroResponse = page.waitForResponse(r => new URL(r.url()).pathname === '/home-intro/party-home-hero.webp')
      await page.goto('/')
      expect((await heroResponse).ok()).toBe(true)
      const stage = page.getByTestId('home-intro-stage')
      await expect(stage).toHaveCSS('background-image', /party-home-hero\\.webp/)
      await expect(page.getByRole('heading', { name: '派對遊戲機' })).toBeVisible()
      await expect(page.getByTestId('home-intro-video')).not.toHaveAttribute('src', /.+/)
      await expect(page.getByTestId('home-intro-video')).not.toBeVisible()
      await expect(page.getByTestId('open-scanner')).toBeVisible()
      await expect(page.getByTestId('create-room')).toBeEnabled()
      await expect(page.getByTestId('open-practice')).toBeVisible()
      await expect(page.getByTestId('home-intro-music-toggle')).toBeVisible()
      await expect(page.getByTestId('join-room')).toBeDisabled()
      await page.screenshot({ path: testInfo.outputPath('desktop-home.png') })
      await page.getByTestId('room-code').fill('1234')
      await expect(page.getByTestId('join-room')).toBeEnabled()
      expect(videos).toEqual([])
      await page.getByTestId('join-room').click()
      await expect(page).toHaveURL(/\\/join\\/1234$/)
    })
  }
})
