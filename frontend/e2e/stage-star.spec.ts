import { expect, test } from '@playwright/test'
import { createParty, startWithPlaylist } from './helpers'
import bot from './bots/298-stage-star'

/**
 * 298 舞台搶鏡王（測試版）隔離驗收：主畫面＋N 支手機實際玩完三幕、出現結算。
 *   BASE=http://localhost:8095 PLAYERS=4 npx playwright test e2e/stage-star.spec.ts
 */
const N = Number(process.env.PLAYERS ?? 4)
/** 舞台大小（百分比，50～200）；不給就用預設 */
const SIZE = process.env.STAGE_SIZE
/** 道具模型延後幾毫秒才載到，驗收慢網路時的道具外觀 */
const MODEL_DELAY = Number(process.env.MODEL_DELAY ?? 0)
// 大廳 3D 在無 GPU 的機器上用軟體繪圖，主執行緒常忙到點擊要等好幾秒
test.use({ actionTimeout: 20_000 })

test(`298 舞台搶鏡王 ${N} 人實玩到結算`, async ({ browser }, info) => {
  test.setTimeout(420_000)
  const party = await createParty(browser, N)
  const { host, players } = party
  if (MODEL_DELAY)
    await host.route('**/stage-star-298/*.glb', async (r) => {
      await new Promise((done) => setTimeout(done, MODEL_DELAY))
      await r.continue().catch(() => {})
    })
  try {
    await startWithPlaylist(party, ['298-stage-star'])
    // 進階設定收在右上角齒輪裡
    const gear = host.getByTestId('quality-toggle')
    await gear.click()
    const slider = host.getByTestId('game-option-stageSize')
    await expect(host.getByTestId('stage-size-value')).toHaveText(/^1(\.0)? 倍$/)
    if (SIZE) await slider.fill(SIZE)
    await host.screenshot({ path: info.outputPath(`298-${N}p-options.png`) })
    await gear.click()
    await host.getByTestId('begin-round').click()
    const canvas = host.getByTestId('stage-star-3d')
    await expect(canvas).toHaveAttribute('data-render-engine', 'webgl', { timeout: 45_000 })
    const shots: Promise<unknown>[] = []
    const snap = (name: string, at: number) =>
      shots.push(
        new Promise((r) => setTimeout(r, at)).then(() =>
          host.screenshot({ path: info.outputPath(`298-${N}p-${name}.png`) }).catch(() => {}),
        ),
      )
    snap('act1', 14_000)
    snap('break', 36_500)
    snap('act3-boss', 75_000)
    snap('podium', 104_000)
    let lastState: string | null = null
    let watching = true
    let models: string | null = null
    const shotKinds = new Set<string>()
    const watch = (async () => {
      while (watching) {
        lastState = (await canvas.getAttribute('data-stage-star', { timeout: 1000 }).catch(() => null)) ?? lastState
        models = (await canvas.getAttribute('data-item-models', { timeout: 1000 }).catch(() => null)) ?? models
        // 每種道具第一次出現、第一次有人頂著炸彈時各拍一張，供人工看模型與大小
        const st = lastState ? JSON.parse(lastState) : null
        const seen = [...(st?.items ?? []).map((i: { k: string }) => i.k), ...(st?.players.some((p: { b: number }) => p.b > 0) ? ['carry'] : []), ...(st?.players.some((p: { q: number }) => p.q) ? ['quake'] : [])]
        for (const k of seen) {
          if (shotKinds.has(k)) continue
          shotKinds.add(k)
          if (k !== 'quake') await new Promise((r) => setTimeout(r, 500))
          await host.screenshot({ path: info.outputPath(`298-${N}p-item-${k}.png`) }).catch(() => {})
        }
        await new Promise((r) => setTimeout(r, 200))
      }
    })()
    snap('item', 50_000)
    await Promise.all([...players.map((p, i) => bot(p, i, host)), ...shots])
    watching = false
    await watch
    await expect(host.getByTestId('round-results')).toBeVisible({ timeout: 60_000 })
    expect(await host.getByTestId('round-results').locator('li').count()).toBe(N)
    console.log('[298 最後狀態]', lastState)
    // 道具要真的被撿到發動過
    expect(JSON.parse(lastState ?? '{}').picks ?? 0).toBeGreaterThan(0)
    // 四種道具模型都載到了
    expect(models).toBe('4')
    // 持燈者有唱歌（每個音符都呼叫合成歌聲）
    expect(JSON.parse(lastState ?? '{}').sung ?? 0).toBeGreaterThan(20)
    await players[0].screenshot({ path: info.outputPath(`298-${N}p-phone.png`) })
  } finally {
    for (const c of party.contexts) await c.close()
  }
})
