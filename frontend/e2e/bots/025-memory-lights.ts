import { roundOver, sleep, tap, type Bot } from '../helpers'

type Cue = { round: number; phase: string; index?: number; color: string | null }

const bot: Bot = async (page, player, host) => {
  const canvas = host.locator('canvas[data-render-engine="webgl"]').first()
  let round = 0
  let sequence: string[] = []
  let submitted = false
  while (!(await roundOver(page))) {
    const data = await canvas.getAttribute('data-preview-memory', { timeout: 1000 }).catch(() => null)
    if (!data) {
      await tap(page, ['btn-r', 'btn-g', 'btn-b', 'btn-y'][Math.floor(Math.random() * 4)]).catch(() => {})
      await sleep(300 + player * 60)
      continue
    }
    const cue = JSON.parse(data) as Cue
    if (cue.round !== round) {
      round = cue.round
      sequence = []
      submitted = false
    }
    if (cue.phase === 'show' && cue.color && cue.index !== undefined) sequence[cue.index] = cue.color
    if (cue.phase === 'input' && !submitted && sequence.length === round + 2) {
      await sleep(380 + player * 115)
      for (const color of sequence) {
        if (!color) break
        await tap(page, `btn-${color}`).catch(() => {})
        await sleep(210 + player * 20)
      }
      submitted = true
    }
    await sleep(75)
  }
}
export default bot
