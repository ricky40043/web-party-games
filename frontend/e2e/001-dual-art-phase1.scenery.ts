import fs from 'fs'
import path from 'path'
import { test, expect } from '@playwright/test'

const CAPTURE_DIR = process.env.PHASE1_CAPTURE_DIR || ''

async function runGameCapture(
  page: any,
  opts: {
    gameId: string
    gamePath: string
    artStyle: 'classic' | 'detailed'
    players: number
    outName: string
    spreadTest?: boolean
  },
) {
  const errors: string[] = []
  const onPageError = (e: Error) => errors.push(String(e))
  page.on('pageerror', onPageError)

  await page.goto(`/e2e/visual-audit-harness.html?artStyle=${opts.artStyle}`)
  await page.waitForFunction(() => Array.isArray((window as any).auditGames))

  await page.evaluate(
    async ({ gamePath, count, gameId }) => {
      const runtimePath = '/src/sdk/runtime.ts'
      const { GameRuntime } = await import(runtimePath)
      const { default: game } = await import(gamePath)
      const stage = document.getElementById('stage')!
      stage.innerHTML = ''
      stage.style.width = '1920px'
      stage.style.height = '1080px'
      const colors = ['red', 'blue', 'yellow', 'green', 'purple', 'orange', 'cyan', 'pink']
      const hex = ['#ea666f', '#5ca5e7', '#e6c34f', '#6cc69a', '#a68fe4', '#e5a567', '#65c7cf', '#d589ad']
      const humanChars = ['anya', 'broadside-100', 'broadside-107', 'broadside-109', 'broadside-11', 'broadside-112', 'broadside-1103', 'broadside-1108']
      const players = Array.from({ length: count }, (_, i) => ({
        id: 'p' + i,
        name: 'P' + (i + 1),
        avatar: '🧑',
        color: colors[i],
        hex: hex[i],
        character: humanChars[i % humanChars.length],
        emoji: '🧑',
      }))
      const rt = new GameRuntime({
        game,
        roundId: `phase1-${gameId}-${count}`,
        practice: true,
        players,
        stage,
        sendToPlayers: () => {},
        onResult: () => {},
      })
      await rt.init()
      rt.start()
      ;(window as any).__phase1Rt = rt
    },
    { gamePath: opts.gamePath, count: opts.players, gameId: opts.gameId },
  )

  const canvas = page.locator('#stage canvas').first()
  await expect(canvas).toBeVisible({ timeout: 25000 })
  if (opts.artStyle === 'detailed') {
    await page.waitForFunction(
      () => {
        const c = document.querySelector('#stage canvas') as HTMLCanvasElement | null
        if (!c) return false
        const s = c.dataset.detailedScene
        const d = c.dataset.dragonModel
        const sceneDone = !s || s === 'loaded' || s === 'partial'
        const dragonDone = !d || d === 'glb' || d === 'classic'
        return sceneDone && dragonDone
      },
      { timeout: 90000 },
    )
  }
  await page.waitForTimeout(1200)

  const metaBefore = await page.evaluate(() => {
    const c = document.querySelector('#stage canvas') as HTMLCanvasElement | null
    return c ? { ...c.dataset } : {}
  })

  if (CAPTURE_DIR) {
    fs.mkdirSync(CAPTURE_DIR, { recursive: true })
    await page.locator('#stage').screenshot({ path: path.join(CAPTURE_DIR, `${opts.outName}.png`) })
  }

  let spreadMeta: Record<string, string | undefined> | null = null
  if (opts.spreadTest) {
    // Move players outward in opposite directions to verify dynamic camera expansion
    await page.evaluate(() => {
      const rt = (window as any).__phase1Rt
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]
      dirs.forEach(([x, y], i) => {
        const input = { playerId: 'p' + i, inputType: 'axis', inputData: { x, y }, timestamp: Date.now() }
        if (typeof rt.handleInput === 'function') rt.handleInput(input)
        else if (typeof rt.onPlayerInput === 'function') rt.onPlayerInput(input)
      })
    })
    await page.waitForTimeout(1600)
    spreadMeta = await page.evaluate(() => {
      const c = document.querySelector('#stage canvas') as HTMLCanvasElement | null
      return c ? { ...c.dataset } : {}
    })
    if (CAPTURE_DIR) {
      await page.locator('#stage').screenshot({ path: path.join(CAPTURE_DIR, `${opts.outName}-spread.png`) })
    }
  }

  await page.evaluate(() => (window as any).__phase1Rt?.destroy())
  page.off('pageerror', onPageError)
  expect(errors, `Page errors in ${opts.gameId} (${opts.artStyle})`).toEqual([])

  return { gameId: opts.gameId, artStyle: opts.artStyle, players: opts.players, metaBefore, spreadMeta }
}

test('Phase 1 representative games: Classic vs Detailed & Dynamic Camera capture', async ({ page }) => {
  test.setTimeout(240000)
  await page.setViewportSize({ width: 1920, height: 1080 })

  const results = []
  const specs: Array<{ gameId: string; gamePath: string; players: number; spreadTest?: boolean }> = [
    { gameId: '101-dragon-raid', gamePath: '/src/games/101-dragon-raid/index.ts', players: 4 },
    { gameId: '129-snowball-arena', gamePath: '/src/games/129-snowball-arena/index.ts', players: 4, spreadTest: true },
    { gameId: '067-kart-dash', gamePath: '/src/games/067-kart-dash/index.ts', players: 4 },
    { gameId: '114-returning-disc', gamePath: '/src/games/114-returning-disc/index.ts', players: 4 },
    { gameId: '068-obstacle-run', gamePath: '/src/games/068-obstacle-run/index.ts', players: 4 },
  ]

  const sampleGames = (process.env.SAMPLE_GAMES || '').split(',').map((s) => s.trim()).filter(Boolean)
  if (sampleGames.length > 0) {
    for (const gid of sampleGames) {
      results.push(
        await runGameCapture(page, {
          gameId: gid,
          gamePath: `/src/games/${gid}/index.ts`,
          artStyle: 'detailed',
          players: 4,
          outName: `${gid}-detailed`,
        }),
      )
    }
    if (CAPTURE_DIR) {
      fs.writeFileSync(path.join(CAPTURE_DIR, 'capture_metadata.json'), JSON.stringify(results, null, 2))
    }
    return
  }

  const onlyGame = process.env.ONLY_GAME || ''
  for (const s of specs) {
    if (onlyGame && s.gameId !== onlyGame) continue
    results.push(await runGameCapture(page, { ...s, artStyle: 'classic', outName: `${s.gameId}-classic`, spreadTest: false }))
    results.push(await runGameCapture(page, { ...s, artStyle: 'detailed', outName: `${s.gameId}-detailed` }))
  }

  if (onlyGame) {
    if (CAPTURE_DIR) {
      fs.writeFileSync(path.join(CAPTURE_DIR, 'capture_metadata.json'), JSON.stringify(results, null, 2))
    }
    return
  }

  // 8-player verification on #101 Detailed
  results.push(
    await runGameCapture(page, {
      gameId: '101-dragon-raid',
      gamePath: '/src/games/101-dragon-raid/index.ts',
      artStyle: 'detailed',
      players: 8,
      outName: '101-dragon-raid-detailed-8p',
    }),
  )

  // Fixed-camera regression verification (#018)
  results.push(
    await runGameCapture(page, {
      gameId: '018-beat-drummer',
      gamePath: '/src/games/018-beat-drummer/index.ts',
      artStyle: 'classic',
      players: 4,
      outName: '018-beat-drummer-fixed-regression',
    }),
  )

  if (CAPTURE_DIR) {
    fs.writeFileSync(path.join(CAPTURE_DIR, 'capture_metadata.json'), JSON.stringify(results, null, 2))
  }
})
