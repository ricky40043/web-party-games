import { expect, test, type Locator } from '@playwright/test'
import { createParty, startWithPlaylist } from '../helpers'

const id = '099-snow-brawl'
const otherId = '105-castle-crash'

async function checkPlaying(video: Locator, extension: 'mp4' | 'webm') {
  await expect(video).toHaveAttribute('src', new RegExp(`\\.${extension}\\?`))
  await expect.poll(() => video.evaluate(element => {
    const video = element as HTMLVideoElement
    return video.currentTime > 0.1 && !video.paused && video.loop && video.muted && video.playsInline &&
      video.preload === 'auto' &&
      video.getVideoPlaybackQuality().totalVideoFrames > 0
  })).toBe(true)
}

test('選遊戲和開場說明播放 MP4，並在切換時釋放影片', async ({ browser }) => {
  const party = await createParty(browser, 4)
  const { host } = party
  try {
    await host.getByTestId('open-gallery').click()
    const video = host.getByTestId('game-preview-video')
    await expect(video).toHaveCount(0)
    await host.getByTestId(`open-${id}`).click()
    await checkPlaying(video, 'mp4')
    const previous = await video.elementHandle()
    await host.evaluate(() => {
      document.addEventListener('game-preview-diagnostics', event => {
        const { event: name, totalVideoFrames } = (event as CustomEvent).detail
        if (name === 'sample' && totalVideoFrames > 0) document.body.dataset.previewSample = 'true'
      })
    })
    await expect(host.locator('body')).toHaveAttribute('data-preview-sample', 'true')
    await host.getByTestId('gallery-back').click()
    await host.getByTestId(`open-${otherId}`).click()
    await checkPlaying(video, 'mp4')
    await expect.poll(() => previous?.evaluate(element =>
      element instanceof HTMLVideoElement && element.paused && !element.hasAttribute('src'))).toBe(true)
    await expect(video).toHaveCount(1)
    await host.getByTestId('gallery-done').click()
    await expect(video).toHaveCount(0)
    await startWithPlaylist(party, [id])
    await checkPlaying(host.getByTestId('instructions').getByTestId('game-preview-video'), 'mp4')
  } finally {
    await Promise.allSettled(party.contexts.map(context => context.close()))
  }
})

test('MP4 載入失敗會播放 WebM，兩種格式皆失敗才顯示播放錯誤', async ({ page }) => {
  await page.route('**/media/previews/*.mp4?*', route => route.fulfill({ status: 503 }))
  await page.goto('/')
  await page.getByTestId('create-room').click()
  await page.getByTestId('open-gallery').click()
  await page.getByTestId(`open-${id}`).click()
  await checkPlaying(page.getByTestId('game-preview-video'), 'webm')
  await page.route('**/media/previews/*.webm?*', route => route.fulfill({ status: 503 }))
  await page.getByTestId('gallery-back').click()
  await page.getByTestId(`open-${otherId}`).click()
  await expect(page.getByTestId('preview-status')).toHaveText('玩法影片載入或播放失敗')
  await expect(page.getByTestId('game-preview-video')).toHaveCount(0)
})
