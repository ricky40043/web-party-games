import { writeFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'

const games = ['101-dragon-raid', '104-sumo-boss', '105-castle-crash', '159-night-dragon']

for (const id of games)
  test(id + ' 雙版本魔王實景', async ({ page }, info) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.text().includes('Shader Error')) errors.push(m.text())
    })
    await page.setViewportSize({ width: 1920, height: 1080 })
    for (const style of ['classic', 'detailed'])
      for (const n of [1, 4, 8]) {
        await page.goto('/e2e/visual-audit-harness.html?artStyle=' + style)
        await page.waitForFunction(() => Array.isArray((window as any).auditGames))
        await page.evaluate(
          async ({ id, n }) => {
            const runtime = '/src/sdk/runtime.ts'
            const { GameRuntime } = await import(runtime)
            const { default: game } = await import('/src/games/' + id + '/index.ts')
            const stage = document.getElementById('stage')!
            Object.assign(stage.style, { width: '1920px', height: '1080px' })
            const colors = ['red', 'blue', 'yellow', 'green', 'purple', 'orange', 'cyan', 'pink']
            const hex = ['#ea666f', '#5ca5e7', '#e6c34f', '#6cc69a', '#a68fe4', '#e5a567', '#65c7cf', '#d589ad']
            const players = Array.from({ length: n }, (_, i) => ({
              id: 'p' + i,
              name: 'P' + (i + 1),
              color: colors[i],
              hex: hex[i],
              avatar: '🐻',
              character: 'bear',
              emoji: '🐻',
            }))
            const rt = new GameRuntime({
              game,
              stage,
              players,
              practice: true,
              roundId: 'boss-' + n,
              sendToPlayers() {},
              onResult() {},
            })
            await rt.init()
            const g = rt.game
            g.start()
            if (id.startsWith('105')) {
              g.logic.advanceToStage(3, 2)
              g.logic.transitionLeft = 0
            }
            // Drive the real renderer at a fixed logical time for comparable poses.
            const scene = g.scene ?? g
            ;(window as any).capture = { rt, g, scene }
          },
          { id, n },
        )
        const canvas = page.locator('#stage canvas[data-render-engine="webgl"]').first()
        await expect(canvas).toHaveAttribute('data-art-style', style)
        if (style === 'detailed') {
          await expect(canvas).toHaveAttribute('data-boss-rig', /^(wyrm|lich|oni)$/, { timeout: 45000 })
          await expect(canvas).toHaveAttribute('data-detailed-scene', 'loaded', { timeout: 45000 })
        } else {
          expect(await canvas.getAttribute('data-boss-rig')).toBeNull()
        }
        const metrics = await page.evaluate(async (id) => {
          const { g, scene } = (window as any).capture
          const l = g.logic
          if (id.startsWith('104')) Object.assign(l.boss, { state: 'windup', t: 0, dur: 1 })
          if (id.startsWith('159')) Object.assign(l.boss, { phase: 'warning', attack: 'fire', until: 1, angle: 0.6 })
          const gl = scene.engine.renderer.getContext()
          const ext = gl.getExtension('WEBGL_debug_renderer_info')
          const frames: number[] = []
          let start = performance.now()
          for (let i = 0; i < 30; i++) {
            await new Promise(requestAnimationFrame)
            const now = (i + 1) / 40
            // Solo survival normally settles on the first tick. Inspect its live stage before settlement.
            if (id.startsWith('159') && l.ids.length === 1) {
              g.renderGame(0.025, now)
              g.updateVisuals(0.025, now)
              scene.engine.render()
              g.paint()
            } else g.update(0.025, now)
            const t = performance.now()
            if (i >= 6) frames.push(t - start)
            start = t
          }
          return {
            width: gl.drawingBufferWidth,
            height: gl.drawingBufferHeight,
            renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
            frameMs: frames,
            assets: scene.assets.getDiagnostics(),
            rig: scene.engine.canvas.dataset.bossRig ?? 'classic',
          }
        }, id)
        expect([metrics.width, metrics.height]).toEqual([1920, 1080])
        expect(metrics.assets.filter((a: any) => a.status === 'failed' || a.isFallback)).toEqual([])
        if (style === 'detailed') expect(metrics.assets.some((a: any) => a.id.includes('regalia'))).toBe(true)
        const name = id.slice(0, 3) + '-' + n + 'p-' + style
        await writeFile(info.outputPath(name + '.json'), JSON.stringify(metrics))
        await page.locator('#stage').screenshot({ path: info.outputPath(name + '.png') })
        if (n === 4 && style === 'detailed') {
          // Step through attacks as well as the wind-up screenshot. Optional frames are for local art review.
          const poses = new Set<string>()
          const capture = !!process.env.BOSS_CAPTURE
          for (let i = 0; i < 90; i++) {
            const frame = await page.evaluate(
              ({ i, id, capture }) => {
                const { g, scene } = (window as any).capture
                const l = g.logic
                const dt = 1 / 24
                if (id.startsWith('101') && i === 0) Object.assign(l.fires[0], { warnAt: 0.75, dir: 2 })
                if (id.startsWith('159') && i === 44)
                  Object.assign(l.boss, { phase: 'warning', attack: 'charge', until: 3.3, angle: 2.3 })
                if (id.startsWith('105') && i === 32) {
                  l.bossHp = l.bossMaxHp * 0.45
                  l.bossHitFlash = 1
                }
                g.update(dt, 0.75 + (i + 1) * dt)
                const data = scene.engine.canvas.dataset
                let jpeg = ''
                if (capture) {
                  const out: HTMLCanvasElement = ((window as any).out ??= document.createElement('canvas'))
                  out.width = 1280
                  out.height = 720
                  const ctx = out.getContext('2d')!
                  for (const layer of document.querySelectorAll<HTMLCanvasElement>('#stage canvas'))
                    ctx.drawImage(layer, 0, 0, 1280, 720)
                  jpeg = out.toDataURL('image/jpeg', 0.93).split(',')[1]
                }
                return { pose: data.dragonAnimation ?? data.bossAnimation, jpeg }
              },
              { i, id, capture },
            )
            poses.add(frame.pose)
            if (capture)
              await writeFile(
                info.outputPath('frame-' + String(i).padStart(3, '0') + '.jpg'),
                Buffer.from(frame.jpeg, 'base64'),
              )
          }
          const expected: Record<string, string[]> = {
            '101': ['warning', 'breath'],
            '104': ['charge', 'recover'],
            '105': ['cast', 'hit'],
            '159': ['fire', 'charge'],
          }
          expect([...poses]).toEqual(expect.arrayContaining(expected[id.slice(0, 3)]))
        }
        await page.evaluate(() => (window as any).capture.rt.destroy())
      }
    expect(errors).toEqual([])
  })
