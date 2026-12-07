import { expect, test } from '@playwright/test'
import { createParty, startWithPlaylist, tap, hostLatency } from './helpers'

test('無玩家可本機試玩；手機加入後改為手機單人遊玩', async ({ browser }) => {
  const context = await browser.newContext()
  try {
    const host = await context.newPage()
    await host.goto('/')
    await host.getByTestId('create-room').click()
    await expect(host.getByTestId('host-open-practice')).toBeVisible()
    await expect(host.getByTestId('start-match')).toBeDisabled()
    const roomId = (await host.getByTestId('room-id').textContent())!.trim()
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    try {
      const player = await mobile.newPage()
      await player.goto('/join/' + roomId)
      await player.getByTestId('join-btn').click()
      await expect(player.getByTestId('ready')).toBeVisible()
      await expect(host.getByTestId('host-open-practice')).toHaveCount(0)
      // 手機斷線但人還在房間：不能退回主持人自己試玩
      await player.close()
      await expect(host.getByTestId('lobby-players')).toContainText('離線')
      await expect(host.getByTestId('host-open-practice')).toHaveCount(0)
      await expect(host.getByTestId('start-match')).toBeDisabled()
    } finally {
      await mobile.close()
    }
  } finally {
    await context.close()
  }
})

test('一支手機可開始試玩並送出輸入，不需第二支手機', async ({ browser }) => {
  const party = await createParty(browser, 1)
  const { host, players: [phone] } = party
  try {
    await startWithPlaylist(party, ['001-mash-sprint'])
    await host.getByTestId('begin-practice').click()
    await expect(phone.getByTestId('btn-main')).toBeVisible()
    await expect(host.getByTestId('countdown')).toHaveCount(0)
    await tap(phone, 'btn-main')
    await expect.poll(async () => (await hostLatency(host))?.n ?? 0).toBeGreaterThan(0)
  } finally {
    await Promise.all(party.contexts.map(context => context.close()))
  }
})
