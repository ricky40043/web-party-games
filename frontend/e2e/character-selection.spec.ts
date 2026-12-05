import { expect, test } from '@playwright/test'

test('QR join lets each player select a character before joining', async ({ browser }) => {
  const hostContext = await browser.newContext()
  const contexts = [hostContext]
  try {
    const host = await hostContext.newPage()
    await host.goto('/')
    await host.getByTestId('create-room').click()
    const roomId = (await host.getByTestId('room-id').textContent())!.trim()
    for (const character of ['fox', 'dino']) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
      contexts.push(context)
      const player = await context.newPage()
      await player.goto('/join/' + roomId)
      await player.getByTestId('join-character-' + character).click()
      await player.getByTestId('confirm-character').click()
      await expect(player.getByTestId('join-character-' + character)).toHaveAttribute('aria-pressed', 'true')
      await player.getByTestId('join-btn').click()
      await expect(player.getByTestId('lobby-character-' + character)).toHaveAttribute('aria-pressed', 'true')
      await player.reload()
      await expect(player.getByTestId('lobby-character-' + character)).toHaveAttribute('aria-pressed', 'true')
    }
    await expect(host.getByTestId('lobby-players').locator('> div')).toHaveCount(2)
  } finally {
    await Promise.allSettled(contexts.map(context => context.close()))
  }
})
