import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createParty, startWithPlaylist, sleep, stopBots, type Bot } from './helpers'

// Playwright runs on Node ESM, not Vite; read JSON without ESM import attributes.
const gameCatalog = JSON.parse(readFileSync(new URL('../../backend/internal/catalog/games.json', import.meta.url), 'utf8')) as {
  games: { gameId: string; duration: number }[]
}

const ids = (process.env.NEW_GAME_IDS || process.env.NEW_GAME_ID || '113-tower-smash').split(',')
const n = Number(process.env.PLAYERS || 8)
if (ids.some(id=>!/^\d{3}-[a-z0-9-]+$/.test(id)) || !Number.isInteger(n) || n < 2 || n > 8) throw new Error('遊戲或人數設定無效')

// Fail during test discovery instead of silently running a partial or incorrect catalog.
if (new Set(ids).size !== ids.length || ids.some(id => !gameCatalog.games.some(g => g.gameId === id && Number.isFinite(g.duration) && g.duration > 0))) {
  throw new Error('驗收遊戲 ID 重複、不存在或缺少有效遊戲時間')
}

for (const id of ids) test(n + ' 人完整遊玩 ' + id, async ({ browser }, info) => {
  const party = await createParty(browser, n, {width: 960, height: 540})
  const { host, players } = party
  const errors: string[] = []
  for (const page of [host, ...players]) page.on('pageerror', e => errors.push(e.message))
  try {
    await startWithPlaylist(party, [id])
    for (const p of players) await expect(p.getByTestId('player-game-title')).toBeVisible()
    await host.bringToFront()
    await host.getByTestId('begin-round').click()
    await expect(host.getByTestId('countdown')).toBeVisible()
    const canvas = host.locator('[data-testid="game-layer"] canvas[data-render-engine="webgl"]').first()
    await expect(canvas).toBeVisible()
    // 軟體渲染的截圖曾阻斷整個驗收；硬體驗收仍要求保存全部畫面。
    if (process.env.NEW_GAME_GL === 'metal') await host.screenshot({ path: info.outputPath('countdown.png'), timeout: 20_000 })
    await expect(host.getByTestId('countdown')).toBeHidden({ timeout: 25_000 })
    if (process.env.RHYTHM_QA === 'on') {
      const unlock = host.getByTestId('rhythm-unlock')
      if (await unlock.isVisible()) await unlock.click()
    }
    const bot = (await import('./bots/' + id + '.ts')).default as Bot
    const running = Promise.allSettled(players.map((p, i) => bot(p, i, host)))
    await sleep(1200)
    if (process.env.NEW_GAME_GL === 'metal') await host.screenshot({ path: info.outputPath('playing.png'), timeout: 20_000 })
    const duration = gameCatalog.games.find(g => g.gameId === id)!.duration
    await expect(host.getByTestId('round-results')).toBeVisible({ timeout: Math.max(100_000, (duration+25)*1000) })
    await expect(host.getByTestId('round-results').locator('li')).toHaveCount(n)
    if (id === '113-tower-smash') {
      await expect(host.getByTestId('round-results').getByText('全部擊破！', { exact: true })).toHaveCount(1)
    }
    for (const p of players) await expect(p.getByTestId('player-result')).toBeVisible()
    stopBots(players)
    const result = await running
    expect(result.every(r => r.status === 'fulfilled')).toBe(true)
    if (process.env.NEW_GAME_GL === 'metal') await host.screenshot({ path: info.outputPath('settled.png'), timeout: 20_000 })
    await expect(host.getByTestId('game-layer').locator('canvas')).toHaveCount(0)
    await host.getByTestId('next-round').click()
    await expect(host.getByTestId('final')).toBeVisible()
    await expect(host.getByTestId('standings').locator('li')).toHaveCount(n)
    for (const p of players) await expect(p.getByTestId('final')).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    stopBots(players)
    await Promise.allSettled(party.contexts.map(c => c.close()))
  }
})
