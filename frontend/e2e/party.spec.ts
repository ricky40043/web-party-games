import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { createParty, hostLatency, startWithPlaylist, type Bot } from './helpers'

/**
 * 端到端：1 個主畫面 + N 支手機，依序玩完 GAMES 指定的遊戲（預設：e2e/bots 底下有機器人的所有遊戲）。
 *   GAMES=001-mash-sprint,002-quick-fishing PLAYERS=8 npx playwright test
 */
const botDir = join(dirname(fileURLToPath(import.meta.url)), 'bots')
const allBots = readdirSync(botDir)
  .filter((f) => f.endsWith('.ts'))
  .map((f) => f.replace(/\.ts$/, ''))
  .sort()
const catalog = JSON.parse(readFileSync(join(botDir, '../../../backend/internal/catalog/games.json'), 'utf8')) as { games: { gameId: string; implementationStatus: string }[] }
const playable = new Set(catalog.games.filter(g => g.implementationStatus === 'done').map(g => g.gameId))
const games = process.env.GAMES?.split(',').map(id => id.trim()) ?? allBots.filter(id => playable.has(id))
if (!games.length || games.some(id => !playable.has(id) || !existsSync(join(botDir, `${id}.ts`)))) throw new Error('E2E 必須指定已開放且有 Bot 的遊戲；開發中遊戲請用隔離測試建置')
const N = Number(process.env.PLAYERS ?? 8)
/** 伺服器一份清單最多收 50 款（handlers_room.go）；超過要分場，不然後面的永遠不會玩到 */
const MAX_PLAYLIST = 50
const matches = Array.from({ length: Math.ceil(games.length / MAX_PLAYLIST) }, (_, i) => games.slice(i * MAX_PLAYLIST, (i + 1) * MAX_PLAYLIST))

for (const [part, games] of matches.entries()) test(`${N} 人第 ${part + 1} 場玩完 ${games.length} 款：${games.join(', ')}`, async ({ browser }) => {
  test.setTimeout(120_000 + games.length * 120_000)
  const party = await createParty(browser, N)
  const { host, players } = party
  await startWithPlaylist(party, games)

  for (const [gi, gameId] of games.entries()) {
    const bot = (await import(`./bots/${gameId}.ts`)).default as Bot
    await expect(host.getByTestId('instructions')).toBeVisible()
    if (gameId === '047-stroop-color') {
      for (const stage of [1, 2]) {
        const img = host.getByTestId('stroop-example-image-' + stage)
        await expect(img).toBeVisible()
        await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
      }
      await expect(host.getByTestId('stroop-instruction-preview')).toContainText('藍色')
      await expect(host.getByTestId('stroop-instruction-preview')).toContainText('紅色')
    }
    for (const p of players) await expect(p.getByTestId('player-game-title')).toBeVisible()
    // 先等倒數再點：機器忙時點擊要好幾秒才返回，3 秒倒數可能已經走完
    await Promise.all([expect(host.getByTestId('countdown')).toBeVisible(), host.getByTestId('begin-round').click()])
    if (gameId === '083-team-paddle' || gameId === '084-team-tug') {
      const canvas = host.getByTestId(gameId === '083-team-paddle' ? 'paddle-3d' : 'tug-3d')
      await expect(canvas).toBeVisible()
    }
    await Promise.all(players.map((p, i) => bot(p, i, host)))
    await expect(host.getByTestId('round-results')).toBeVisible({ timeout: 120_000 }).catch(async (err) => {
      await host.screenshot({ path: `test-results/stuck-${gameId}.png` })
      console.log('[卡住時的主畫面狀態]', await host.evaluate(() => document.querySelector('[data-testid=stage]')?.textContent?.slice(0, 300)))
      throw err
    })
    const rows = await host.getByTestId('round-results').locator('li').count()
    expect(rows).toBe(N)
    const lat = await hostLatency(host)
    console.log(`[${gameId}] 輸入延遲 n=${lat?.n} p50=${lat?.p50?.toFixed(1)}ms p95=${lat?.p95?.toFixed(1)}ms p99=${lat?.p99?.toFixed(1)}ms`)
    for (const p of players) await expect(p.getByTestId('player-result')).toBeVisible()
    // click 會自動捲動，即使按鈕在舞台裁切區外也可能通過。
    const next = host.getByTestId('next-round')
    await expect(next).toBeInViewport({ ratio: 1 })
    if (gi === 0) {
      const original = host.viewportSize()!
      for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080], [1024, 768]]) {
        await host.setViewportSize({ width, height })
        await expect(next).toBeInViewport({ ratio: 1 })
        for (const id of ['round-results', 'standings']) {
          const entries = host.getByTestId(id).locator('li')
          await expect(entries).toHaveCount(N)
          for (const entry of await entries.all()) await expect(entry).toBeInViewport({ ratio: 1 })
        }
      }
      await host.setViewportSize({ width: 1280, height: 720 })
      await expect(next).toBeInViewport({ ratio: 1 })
      const list = host.getByTestId('round-results').locator('ol')
      await list.evaluate(el => { el.scrollTop = el.scrollHeight })
      await expect(list.locator('li').last()).toBeInViewport()
      await expect(next).toBeInViewport({ ratio: 1 })
      const list = host.getByTestId('round-results').locator('ol')
      await list.evaluate(el => { el.scrollTop = el.scrollHeight })
      await expect(list.locator('li').last()).toBeInViewport()
      await expect(next).toBeInViewport({ ratio: 1 })
      await host.setViewportSize(original)
    }
    await next.click()
    if (gi === games.length - 1) await expect(host.getByTestId('final')).toBeVisible()
  }

  // 總分 = 各款 Party Score 加總，排行榜要有 N 人
  await expect(host.getByTestId('standings').locator('li')).toHaveCount(N)
  for (const p of players) await expect(p.getByTestId('final')).toBeVisible()

  for (const c of party.contexts) await c.close()
})
