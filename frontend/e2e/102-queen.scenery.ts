import { writeFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'

const id = '102-stinger-stomp'
test('102 雙版本與八人近戰名牌', async ({ page }, info) => {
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
            name: ['阿奇', '小藍', '奶油', '抹茶', '芋圓', '橙子', '薄荷', '小桃'][i],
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
          const scene = g.scene ?? g
          ;(window as any).capture = { rt, g, scene }
        },
        { id, n },
      )
      const canvas = page.locator('#stage canvas[data-render-engine="webgl"]').first()
      await expect(canvas).toHaveAttribute('data-art-style', style)
      if (style === 'detailed') {
        await expect(canvas).toHaveAttribute('data-boss-rig', 'wyrm', { timeout: 45000 })
        await expect(canvas).toHaveAttribute('data-detailed-scene', 'loaded', { timeout: 45000 })
      } else {
        await expect(canvas).toHaveAttribute('data-boss-rig', 'queen', { timeout: 45000 })
        await expect(canvas).toHaveAttribute('data-palace', 'loaded')
      }
      const metrics = await page.evaluate(async () => {
        const { g, scene } = (window as any).capture
        const gl = scene.engine.renderer.getContext()
        const ext = gl.getExtension('WEBGL_debug_renderer_info')
        const frames: number[] = []
        let start = performance.now()
        for (let i = 0; i < 30; i++) {
          await new Promise(requestAnimationFrame)
          const now = (i + 1) / 40
          g.update(0.025, now)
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
      })
      expect([metrics.width, metrics.height]).toEqual([1920, 1080])
      expect(metrics.assets.filter((a: any) => a.status === 'failed' || a.isFallback)).toEqual([])
      if (style === 'detailed') expect(metrics.assets.some((a: any) => a.id.includes('regalia'))).toBe(true)
      const name = id.slice(0, 3) + '-' + n + 'p-' + style
      await writeFile(info.outputPath(name + '.json'), JSON.stringify(metrics))
      await page.locator('#stage').screenshot({ path: info.outputPath(name + '.png') })

      if (style === 'classic' && n === 8) {
        const capture = !!process.env.BOSS_CAPTURE
        const poses = new Set<string>()
        let crowded = 0,
          hp = 61
        for (let frame = 0; frame < 336; frame++) {
          const result = await page.evaluate(
            ({ frame, capture }) => {
              const { g, scene } = (window as any).capture
              const b = g.logic.boss
              let i = 0
              for (const h of g.logic.heroes.values()) {
                const angle = Math.PI / 2 + (i * Math.PI) / 4
                const attacking = b.state === 'rest' || b.state === 'dive' || b.state === 'warn'
                const radius = attacking ? (i % 3 === 0 ? 180 : 108) : 310 + 50 * Math.cos(frame / 16 + i)
                const dx = (attacking ? b.tx : 960) + radius * Math.cos(angle) - h.x
                const dy = (attacking ? b.ty : 595) + radius * Math.sin(angle) - h.y
                const norm = Math.max(100, Math.hypot(dx, dy))
                g.onPlayerInput({ playerId: h.id, inputType: 'axis', inputData: { x: dx / norm, y: -dy / norm } })
                if (
                  (b.state === 'warn' && b.t > 0.74 + 0.03 * i) ||
                  (b.state === 'rest' && b.t < 1.35 && i % 3 !== 0) ||
                  (b.state === 'hover' && b.t > 1 && b.t < 1.15 && i % 2 === 0)
                )
                  g.onPlayerInput({ playerId: h.id, inputType: 'press', inputData: { id: 'a' } })
                i++
              }
              g.update(1 / 24, 0.75 + (frame + 1) / 24)
              if ([...scene.heroes.values()].some((ch: any) => ch.labelSprite?.visible))
                throw new Error('3D nameplate was not replaced')
              const plates = g.labels.plates
              const boss = scene.queenBounds
              const intersect = (a: any, b: any) =>
                Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h
              if (
                plates.length !== 8 ||
                plates.some(
                  (p: any, j: number) => intersect(p, boss) || plates.slice(0, j).some((q: any) => intersect(p, q)),
                )
              )
                throw new Error('nameplate overlap at ' + frame + JSON.stringify({ plates, boss }))
              let jpeg = ''
              if (capture) {
                const out: HTMLCanvasElement = ((window as any).out ??= document.createElement('canvas'))
                out.width = 1920
                out.height = 1080
                const ctx = out.getContext('2d')!
                for (const layer of document.querySelectorAll<HTMLCanvasElement>('#stage canvas'))
                  ctx.drawImage(layer, 0, 0, 1920, 1080)
                jpeg = out.toDataURL('image/jpeg', 0.94).split(',')[1]
              }
              return {
                pose: scene.engine.canvas.dataset.bossAnimation,
                compact: plates.filter((p: any) => p.w === 44).length,
                hp: b.hp,
                jpeg,
              }
            },
            { frame, capture },
          )
          poses.add(result.pose)
          crowded = Math.max(crowded, result.compact)
          hp = result.hp
          if (capture)
            await writeFile(
              info.outputPath('battle-' + String(frame).padStart(3, '0') + '.jpg'),
              Buffer.from(result.jpeg, 'base64'),
            )
        }
        console.log({ crowded, hp, poses: [...poses] })
        expect(hp).toBeLessThan(61)
        expect(crowded).toBeGreaterThanOrEqual(3)
        expect([...poses]).toEqual(expect.arrayContaining(['dive', 'rest', 'roll', 'takeoff']))
      }
      await page.evaluate(() => (window as any).capture.rt.destroy())
    }
  expect(errors).toEqual([])
})
