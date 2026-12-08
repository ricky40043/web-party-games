import fs from 'fs'
import path from 'path'
import { test } from '@playwright/test'

const OUT_DIR = process.env.ALL_295_OUT_DIR || '/tmp/wpg-all-295'
const GAMES_DIR = path.resolve(process.cwd(), 'src/games')
const ALL_GAMES = fs
  .readdirSync(GAMES_DIR)
  .filter((d) => /^\d{3}-/.test(d) && fs.existsSync(path.join(GAMES_DIR, d, 'index.ts')))
  .sort()

const CHUNK_SIZE = 30
const CHUNKS: string[][] = []
for (let i = 0; i < ALL_GAMES.length; i += CHUNK_SIZE) {
  CHUNKS.push(ALL_GAMES.slice(i, i + CHUNK_SIZE))
}

test.describe.configure({ mode: 'parallel' })
// 使用本機系統 Chrome + Metal GPU 硬體加速
test.use({
  channel: 'chrome',
  viewport: { width: 960, height: 540 },
  launchOptions: {
    args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'],
  },
})

for (let ci = 0; ci < CHUNKS.length; ci++) {
  const chunk = CHUNKS[ci]
  const label = `batch-${ci + 1} (${chunk[0].slice(0, 3)}-${chunk[chunk.length - 1].slice(0, 3)})`

  test(`Capture ${label}`, async ({ page }) => {
    test.setTimeout(600000)
    fs.mkdirSync(OUT_DIR, { recursive: true })

    const report: Array<{ gameId: string; ok: boolean; detailedScene?: string; error?: string }> = []

    await page.goto('/e2e/visual-audit-harness.html?artStyle=detailed')
    await page.waitForFunction(() => Array.isArray((window as any).auditGames))

    for (const gameId of chunk) {
      const outPath = path.join(OUT_DIR, `${gameId}.jpg`)
      if (process.env.RESUME === '1' && fs.existsSync(outPath)) {
        report.push({ gameId, ok: true, detailedScene: 'resumed' })
        continue
      }

      const errors: string[] = []
      const onErr = (e: Error) => errors.push(String(e))
      page.on('pageerror', onErr)

      try {
        await page.evaluate(
          async ({ gid }) => {
            if ((window as any).__capRt) {
              try {
                ;(window as any).__capRt.destroy()
              } catch {
                /* ignore */
              }
              ;(window as any).__capRt = null
            }
            const runtimePath = '/src/sdk/runtime.ts'
            const { GameRuntime } = await import(runtimePath)
            const gamePath = `/src/games/${gid}/index.ts`
            const { default: game } = await import(gamePath)
            const stage = document.getElementById('stage')!
            stage.innerHTML = ''
            stage.style.width = '960px'
            stage.style.height = '540px'
            const colors = ['red', 'blue', 'yellow', 'green']
            const hex = ['#ea666f', '#5ca5e7', '#e6c34f', '#6cc69a']
            // 使用真實人形角色（絕不用熊或幾何動物）
            const humanChars = ['anya', 'broadside-100', 'broadside-107', 'broadside-109']
            const players = Array.from({ length: 4 }, (_, i) => ({
              id: 'p' + i,
              name: 'P' + (i + 1),
              avatar: '🧑',
              color: colors[i],
              hex: hex[i],
              character: humanChars[i],
              emoji: '🧑',
            }))
            const rt = new GameRuntime({
              game,
              roundId: `all295-${gid}`,
              practice: true,
              players,
              stage,
              sendToPlayers: () => {},
              onResult: () => {},
            })
            await rt.init()
            rt.start()
            ;(window as any).__capRt = rt
          },
          { gid: gameId },
        )

        // 先跑 250ms 讓遊戲進入開局狀態，再等待精細版資源載入完成（最多 5 秒）
        await page.waitForTimeout(250)
        await page
          .waitForFunction(
            () => {
              const c = document.querySelector('#stage canvas') as HTMLCanvasElement | null
              if (!c) return false
              const s = c.dataset.detailedScene
              return !s || s === 'loaded' || s === 'partial'
            },
            { timeout: 5000 },
          )
          .catch(() => {})

        // 等 350ms 讓 GLB 模型與人形角色完成渲染
        await page.waitForTimeout(350)

        const meta = await page.evaluate(() => {
          const c = document.querySelector('#stage canvas') as HTMLCanvasElement | null
          return c?.dataset.detailedScene || 'none'
        })

        await page.locator('#stage').screenshot({ path: outPath, type: 'jpeg', quality: 82 })

        await page.evaluate(() => {
          if ((window as any).__capRt) {
            try {
              ;(window as any).__capRt.destroy()
            } catch {
              /* ignore */
            }
            ;(window as any).__capRt = null
          }
        })

        report.push({ gameId, ok: errors.length === 0, detailedScene: meta, error: errors.join('; ') || undefined })
      } catch (err) {
        report.push({ gameId, ok: false, error: String(err) })
        await page.goto('/e2e/visual-audit-harness.html?artStyle=detailed').catch(() => {})
      } finally {
        page.off('pageerror', onErr)
      }
    }

    fs.writeFileSync(path.join(OUT_DIR, `report-batch-${ci + 1}.json`), JSON.stringify(report, null, 2))
  })
}
