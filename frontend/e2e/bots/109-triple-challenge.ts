import { roundOver, sleep, tap, type Bot } from '../helpers'

type Cue =
  | { kind: 'reaction'; round: number; phase: string; color: string | null }
  | { kind: 'memory'; round: number; phase: string; symbols: number[] | null }
  | { kind: 'estimate'; round: number; phase: string; dots: number | null }

const bot: Bot = async (page, index, host) => {
  const canvas = host.locator('[data-preview-stage]').first()
  let round = ''
  let answered = false
  let memorized: number[] = []
  let observedDots: number | null = null

  while (!(await roundOver(page))) {
    const data = await canvas.getAttribute('data-preview-cue', { timeout: 1000 }).catch(() => null)
    const cue = data ? JSON.parse(data) as Cue | null : null
    if (cue) {
      const key = `${cue.kind}-${cue.round}`
      if (key !== round) {
        round = key
        answered = false
        memorized = []
        observedDots = null
      }
      if (cue.kind === 'reaction' && cue.color && !answered) {
        await sleep(115 + 110 * index)
        await tap(page, `btn-${cue.color}`).catch(() => {})
        answered = true
      } else if (cue.kind === 'memory') {
        if (cue.symbols) memorized = cue.symbols
        if (cue.phase === 'input' && memorized.length && !answered) {
          await sleep(250 + 180 * index)
          for (const symbol of memorized) {
            await tap(page, `btn-s${symbol}`).catch(() => {})
            await sleep(220 + 35 * index)
          }
          answered = true
        }
      } else if (cue.kind === 'estimate' && cue.phase === 'ask' && !answered) {
        observedDots ??= cue.dots
        if (observedDots !== null) {
          await sleep(1000 + index * 350)
          const options = await page.locator('[data-testid^="btn-o"]').allTextContents()
          const estimate = observedDots + [0, 1, -2, 5][index % 4]
          const nearest = options.map((label, i) => ({ i, distance: Math.abs(Number(label.trim()) - estimate) }))
            .sort((a, b) => a.distance - b.distance)[0]
          if (nearest) {
            await tap(page, `btn-o${nearest.i}`).catch(() => {})
            answered = true
          }
        }
      }
    } else if (!data) {
      // 平常的多遊戲 E2E 不啟用畫面觀察資料，仍使用手機按鈕測試輸入和結算。
      const first = page.locator('[data-testid^="btn-"]:not(.opacity-35)').first()
      if (await first.count()) await first.dispatchEvent('pointerdown', { pointerId: 1 }, { timeout: 1000 }).catch(() => {})
    }
    await sleep(100)
  }
}

export default bot
