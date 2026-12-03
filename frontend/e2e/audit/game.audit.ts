import { test, expect } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createParty, startWithPlaylist, stopBots, sleep, hostLatency, type Party, type Bot } from '../helpers'

const here = dirname(fileURLToPath(import.meta.url))
const media = JSON.parse(readFileSync(join(here, '../../src/gameMedia.json'), 'utf8')) as Record<string, { is3D: boolean }>
const games = Object.keys(media).sort()
if (games.length !== 112) throw new Error('遊戲清單不完整')
const requested = process.env.GAMES?.split(',').map(s => s.trim()).filter(Boolean)
if (requested?.some(id => !games.includes(id))) throw new Error('GAMES 包含未知遊戲')
const n = Number(process.env.AUDIT_PLAYERS || 8)
if (!Number.isInteger(n) || n < 2 || n > 8) throw new Error('AUDIT_PLAYERS 必須是 2～8')
const output = resolve(process.env.AUDIT_OUTPUT || 'audit-results/games')
const webgl = '[data-testid="game-layer"] canvas[data-render-engine="webgl"]'
mkdirSync(output, { recursive: true })

for (const id of requested ?? games) {
  test(n + ' 人完整驗收 ' + id, async ({ browser }) => {
    const before = new Set(browser.contexts())
    const errors: string[] = [], consoleErrors: string[] = [], botErrors: string[] = []
    const dir = join(output, id)
    mkdirSync(dir, { recursive: true })
    let party: Party | undefined
    let outcome = 'failed', stage = '建立房間'
    const detail: Record<string, unknown> = {}
    let elapsed = 0
    const started = Date.now()
    try {
      expect(media[id].is3D).toBe(true)
      expect(existsSync(join(here, '../bots', id + '.ts'))).toBe(true)
      party = await createParty(browser, n)
      const { host, players } = party
      for (const [i, page] of [host, ...players].entries()) {
        page.on('pageerror', e => errors.push(i + ': ' + e.message))
        page.on('console', m => {
          if (m.type() === 'error' && consoleErrors.length < 50) consoleErrors.push(i + ': ' + m.text().slice(0, 300))
        })
      }
      stage = '玩法說明與素材'
      await startWithPlaylist(party, [id])
      for (const p of players) await expect(p.getByTestId('player-game-title')).toBeVisible()
      detail.media = await host.evaluate(async (gameId) => {
        const image = await fetch('/media/covers/' + gameId + '.jpg', { method: 'HEAD' })
        const video = await fetch('/media/previews/' + gameId + '.webm', { method: 'HEAD' })
        return { cover: image.ok && (image.headers.get('content-type') || '').startsWith('image/'),
          preview: video.ok && (video.headers.get('content-type') || '').startsWith('video/'),
          imageStatus: image.status, videoStatus: video.status }
      }, id)
      await host.bringToFront()
      stage = '倒數及 WebGL 初始化'
      await host.getByTestId('begin-round').click()
      await expect(host.getByTestId('countdown')).toBeVisible()
      const canvas = host.locator(webgl).first()
      await expect(canvas).toBeVisible({ timeout: 20_000 })
      await host.evaluate(() => {
        const state = { lost: 0 }
        ;(window as unknown as { __auditGL: typeof state }).__auditGL = state
        document.addEventListener('webglcontextlost', e => {
          const el = e.target as HTMLCanvasElement | null
          if (el?.isConnected && el.closest('[data-testid="game-layer"]')) state.lost++
        }, true)
      })
      if (await host.getByTestId('countdown').isVisible()) await host.screenshot({ path: join(dir, 'countdown.png') })
      await expect(host.getByTestId('countdown')).toBeHidden({ timeout: 25_000 })
      stage = '自動遊玩'
      const bot = (await import('../bots/' + id + '.ts')).default as Bot
      const bots = Promise.allSettled(players.map((p, i) => bot(p, i, host).catch(e => botErrors.push(String(e)))))
      void bots
      const playStarted = Date.now()
      await sleep(2200)
      if (await canvas.isVisible()) await host.screenshot({ path: join(dir, 'playing.png') })
      stage = '遊戲結算'
      await expect(host.getByTestId('next-round')).toBeVisible({ timeout: 220_000 })
      elapsed = (Date.now() - playStarted) / 1000
      await host.screenshot({ path: join(dir, 'result.png') })
      // 作廢畫面也有 next-round，必須確認有正式結算。
      await expect(host.getByTestId('round-results')).toBeVisible({ timeout: 5000 })
      await expect(host.getByTestId('round-results').locator('li')).toHaveCount(n)
      for (const p of players) await expect(p.getByTestId('player-result')).toBeVisible()
      detail.latency = await hostLatency(host)
      const lost = await host.evaluate(() => (window as unknown as { __auditGL?: { lost: number } }).__auditGL?.lost ?? 0)
      detail.contextLosses = lost
      expect(lost, '遊戲途中 WebGL context 遺失').toBe(0)
      expect(errors, '瀏覽器未處理例外').toEqual([])
      expect(botErrors, 'Bot 執行錯誤').toEqual([])
      stage = '資源釋放及總排行'
      await expect(host.getByTestId('game-layer').locator('canvas')).toHaveCount(0)
      stopBots(players)
      await host.getByTestId('next-round').click()
      await expect(host.getByTestId('final')).toBeVisible()
      await expect(host.getByTestId('standings').locator('li')).toHaveCount(n)
      for (const p of players) await expect(p.getByTestId('final')).toBeVisible()
      outcome = 'passed'
    } catch (e) {
      detail.error = String(e)
      if (party) await party.host.screenshot({ path: join(dir, 'failure.png'), timeout: 8000 }).catch(() => {})
      throw e
    } finally {
      if (party) stopBots(party.players)
      writeFileSync(join(dir, 'result.json'), JSON.stringify({
        id, players: n, outcome, stage, elapsed, wallSeconds: (Date.now() - started) / 1000,
        errors, consoleErrors, botErrors, ...detail,
      }, null, 2) + '\n')
      await Promise.all(browser.contexts().filter(c => !before.has(c)).map(c => c.close().catch(() => {})))
    }
  })
}
