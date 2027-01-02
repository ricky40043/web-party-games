import { expect, test, type Page } from '@playwright/test'

/** A first visit asks how to control the phone, over the join page. */
const chooseTouch = (page: Page) => page.getByRole('button', { name: '先用觸控' }).click({ timeout: 20000 })

test('QR join lets each player select a character before joining', async ({ browser }) => {
  const hostContext = await browser.newContext()
  const contexts = [hostContext]
  try {
    const host = await hostContext.newPage()
    await host.goto('/')
    await host.getByTestId('create-room').click()
    const roomId = (await host.getByTestId('room-id').textContent())!.trim()
    for (const character of ['naruto', 'law']) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
      contexts.push(context)
      const player = await context.newPage()
      await player.goto('/join/' + roomId)
      await chooseTouch(player)
      await player.getByTestId('join-character-search').fill(character,{timeout:30000})
      await player.getByTestId('join-character-' + character).click({timeout:20000})
      await player.getByTestId('confirm-character').click({timeout:20000})
      await expect(player.getByTestId('character-preview')).toHaveCount(0)
      await expect(player).toHaveURL(url => url.pathname.startsWith('/play/'))
      await expect(player.getByTestId('lobby-character-' + character)).toHaveAttribute('aria-pressed', 'true')
      await player.reload()
      await expect(player.getByTestId('lobby-character-' + character)).toHaveAttribute('aria-pressed', 'true')
    }
    await expect(host.getByTestId('lobby-players').locator('> div')).toHaveCount(2)
  } finally {
    await Promise.allSettled(contexts.map(context => context.close()))
  }
})

test('series portrait opens the first character with single-canvas carousel and greeting', async ({ browser }) => {
  const host = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  try {
    await host.goto('/')
    await host.getByTestId('create-room').click()
    const roomId = (await host.getByTestId('room-id').textContent())!.trim()
    const page = await context.newPage()
    await page.goto('/join/' + roomId)
    await chooseTouch(page)
    const zoroBefore = await page.getByTestId('join-character-zoro').getAttribute('aria-pressed').catch(() => null)
    // original characters group by gender / look; fan-made anime models group by series
    const category = page.getByTestId('join-character-group-航海王')
    await expect(category.getByTestId('character-portrait')).toHaveAttribute('data-character', 'zoro')
    await expect(page.getByTestId('join-character-group-火影忍者').getByTestId('character-portrait')).toHaveAttribute('data-character', 'naruto')
    await expect(page.getByTestId('join-character-group-女生・學院制服').getByTestId('character-portrait')).toHaveAttribute('data-character', 'vroid-cis-meimi')
    // original animals now include all 12 approved GLB models; hidden series remain excluded
    await expect(page.getByTestId('join-character-group-原創動物').getByTestId('character-portrait')).toHaveAttribute('data-character', 'bunny')
    await expect(page.getByTestId('join-character-group-美少女戰士')).toHaveCount(0)
    await page.screenshot({path:'test-results/character-picker/mobile-series.png'})
    // tapping a category only unfolds its characters (two per row); tapping one opens the large preview
    await category.tap()
    await expect(category).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByTestId('character-preview')).toHaveCount(0)
    await page.getByTestId('join-character-zoro').tap()
    await expect(page.getByTestId('preview-character-name')).toHaveText('索隆')
    await expect(page.getByTestId('preview-character-position')).toHaveText(/^1 \/ \d+$/)
    const stage = page.getByTestId('preview-scene')
    const canvas = stage.locator('canvas')
    await expect(canvas).toBeVisible()
    await canvas.evaluate(el => { (el as HTMLElement).dataset.carouselReuse = 'same' })
    const angle = () => stage.getAttribute('data-preview-angle-deg').then(value => Number(value))
    await expect.poll(angle, {timeout:8000}).toBeGreaterThan(8)
    await expect.poll(angle, {timeout:10000}).toBeLessThan(-8)
    expect(Math.abs(await angle())).toBeLessThanOrEqual(45)
    await page.getByTestId('preview-next').tap()
    await expect(page.getByTestId('preview-character-name')).toHaveText('香吉士')
    await expect(canvas).toHaveAttribute('data-carousel-reuse', 'same')
    await expect(page.getByTestId('preview-character-position')).toHaveText(/^2 \/ \d+$/)
    // every offered character is a GLB; greeting starts once the model has rendered
    await expect(page.getByTestId('character-model-quality')).toHaveText('高品質模型', {timeout:20000})
    await stage.tap()
    await expect(stage).toHaveAttribute('data-preview-animation', 'emote')
    await page.screenshot({path:'test-results/character-picker/mobile-greeting.png'})
    await expect(stage).toHaveAttribute('data-preview-animation', 'idle')
    await page.getByTestId('preview-previous').tap()
    await expect(page.getByTestId('preview-character-name')).toHaveText('索隆')
    await page.getByTestId('cancel-character').tap()
    // cancelling never changes the selection (the join page starts with a random character)
    if (zoroBefore) await expect(page.getByTestId('join-character-zoro')).toHaveAttribute('aria-pressed', zoroBefore)
    else await expect(page.getByTestId('join-character-zoro')).not.toHaveAttribute('aria-pressed', 'true')
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.getByTestId('join-character-zoro').tap()
    await expect(canvas).toBeVisible()
    await expect(stage).toHaveAttribute('data-preview-angle-deg','0')
    await stage.tap()
    await expect(stage).toHaveAttribute('data-preview-animation','idle')
    await page.getByTestId('confirm-character').click({timeout:20000})
    await expect(page.getByTestId('character-preview')).toHaveCount(0)
    await expect(page.getByTestId('lobby-character-zoro')).toHaveAttribute('aria-pressed','true')
  } finally {
    await context.close()
    await host.close()
  }
})
