import { test, expect } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { createParty, startWithPlaylist, stopBots, sleep, type Bot } from '../helpers'

// 正式驗收工具。截圖及效能資料只寫入暫存目錄，不提交至 Git。
const dir = resolve(process.env.VERIFY_OUTPUT || '/tmp/party-3d-verification')
const tag = process.env.VERIFY_TAG || 'after'
if (!/^[a-zA-Z0-9_-]+$/.test(tag)) throw new Error('VERIFY_TAG 格式錯誤')
const selected = (process.env.VERIFY_ONLY || '081,076,014').split(',').map(s => s.trim())
const ids = ['081-light-wave', '076-ice-skate-coins', '014-pancake-flip'].filter(id => selected.includes(id.slice(0, 3)))
if (!ids.length) throw new Error('VERIFY_ONLY 未選到任何支援的遊戲')
mkdirSync(dir, { recursive: true })

for (const id of ids) {
  test(`八人驗收 ${id}`, async ({ browser }) => {
    const party = await createParty(browser, 8)
    const { host, players } = party
    try {
      await startWithPlaylist(party, [id])
      await host.bringToFront()
      await host.getByTestId('begin-round').click()
      const countdown = host.getByTestId('countdown')
      await expect(countdown).toBeVisible({ timeout: 15_000 })
      const canvas = host.locator('[data-testid="game-layer"] canvas[data-render-engine="webgl"]').first()
      await expect(canvas).toBeVisible({ timeout: 15_000 })
      if (id.startsWith('081')) {
        await host.screenshot({ path: join(dir, `${tag}-081-countdown.png`) })
      }
      await expect(countdown).toBeHidden({ timeout: 15_000 })
      const start = Date.now()
      if (id.startsWith('081')) {
        // 前十秒不送控制指令，以免正常淘汰被誤判為模型遮擋。
        for (const second of [3, 10]) {
          await sleep(Math.max(0, start + second * 1000 - Date.now()))
          await expect(canvas).toBeVisible()
          await host.screenshot({ path: join(dir, `${tag}-081-${second}s.png`) })
        }
      } else if (id.startsWith('014')) {
        await sleep(1500)
        await host.screenshot({ path: join(dir, `${tag}-014-hud.png`) })
      } else {
        const bot = (await import(`../bots/${id}.ts`)).default as Bot
        const bots = Promise.allSettled(players.map((p, i) => bot(p, i, host)))
        void bots
        await sleep(1000)
        await host.bringToFront()
        const measurement = await host.evaluate(async () => {
          const c = document.querySelector<HTMLCanvasElement>('[data-testid="game-layer"] canvas[data-render-engine="webgl"]')
          if (!c) throw new Error('找不到 WebGL canvas')
          const gl = c.getContext('webgl2') || c.getContext('webgl')
          const ext = gl?.getExtension('WEBGL_debug_renderer_info')
          const renderer = ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '未知'
          if (renderer === '未知' || /swiftshader|llvmpipe|software/i.test(renderer)) throw new Error(`無法確認硬體 GPU：${renderer}`)
          if (document.visibilityState !== 'visible') throw new Error('主持人頁面不在前景')
          const trials: { frames: number; ms: number; fps: number }[] = []
          for (let trial = 0; trial < 3; trial++) {
            trials.push(await new Promise<{ frames: number; ms: number; fps: number }>((resolve, reject) => {
              let t0: number | undefined
              let frames = 0
              function frame(t: number) {
                if (document.visibilityState !== 'visible' || !c?.isConnected || document.querySelector('[data-testid="next-round"]')) {
                  reject(new Error('測量期間頁面離開遊戲或不在前景'))
                  return
                }
                if (t0 === undefined) t0 = t
                else frames++
                const elapsed = t - t0
                if (elapsed >= 6000) resolve({ frames, ms: elapsed, fps: frames * 1000 / elapsed })
                else requestAnimationFrame(frame)
              }
              requestAnimationFrame(frame)
            }))
          }
          const sorted = trials.map(t => t.fps).sort((a, b) => a - b)
          return { renderer, devicePixelRatio: window.devicePixelRatio, canvas: { width: c.width, height: c.height }, trials, medianFps: sorted[1] }
        })
        writeFileSync(join(dir, `${tag}-076-fps.json`), JSON.stringify(measurement, null, 2) + '\n')
        console.log(JSON.stringify(measurement, null, 2))
        await host.screenshot({ path: join(dir, `${tag}-076-8players.png`) })
      }
    } finally {
      stopBots(players)
      await Promise.all(party.contexts.map(c => c.close().catch(() => {})))
    }
  })
}
