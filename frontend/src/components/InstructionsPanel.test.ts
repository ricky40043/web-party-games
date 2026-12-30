import { createApp, h, nextTick, ref } from 'vue'
import { expect, it } from 'vitest'
import { loadGame } from '@/games/registry'
import type { RoundView } from '@/stores/room'
import InstructionsPanel from './InstructionsPanel.vue'

it('電視說明跟隨本機選項，未傳本機設定時讀取本局選項', async () => {
  const game = await loadGame('119-trike-dash')
  const round: RoundView = {
    roundId: '', gameId: game.gameId, index: 0, total: 1, practice: false,
    phase: 'instructions', roster: null, duration: 30, practiceRun: 0, options: { finish: 260 },
  }
  const selected = ref<Record<string, number> | undefined>({ finish: 130 })
  const root = document.createElement('div')
  const app = createApp({
    render: () => h(InstructionsPanel, {
      game, round, gameOptions: selected.value, intro: false, practiceDefault: false,
    }),
  })
  app.mount(root)
  try {
    expect(root.textContent).toContain('130 公尺')
    expect(root.textContent).not.toContain('260 公尺')
    selected.value!.finish = 195
    await nextTick()
    expect(root.textContent).toContain('195 公尺')
    expect(root.textContent).not.toContain('130 公尺')
    selected.value = undefined
    await nextTick()
    expect(root.textContent).toContain('260 公尺')
    expect(root.textContent).not.toContain('195 公尺')
  } finally {
    app.unmount()
  }
})
