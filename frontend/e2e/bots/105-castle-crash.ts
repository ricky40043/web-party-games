import { roundOver, sleep, tap, type Bot } from '../helpers'

type Point = { x: number; y: number }
type Targets = { players: Point[]; keys: Point[]; bombs: Point[] }

// 從舞台讀取畫面上的角色及道具位置，所有操作仍由手機控制器送出。
const bot: Bot = async (page, index, host) => {
  const stick = page.getByTestId('joystick')
  const opts = { timeout: 1000 }
  const box = await stick.boundingBox(opts)
  if (!box) throw new Error('找不到攻城搖桿')
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const pointer = { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 }
  let phase = ''
  let enteredAt = Date.now()

  while (!(await roundOver(page))) {
    const state = await host.locator('[data-preview-stage]').first().evaluate(canvas => ({
      phase: (canvas as HTMLElement).dataset.previewStage ?? '',
      targets: (canvas as HTMLElement).dataset.previewTargets,
    }), undefined, opts).catch(() => null)
    if (!state) break
    if (phase !== state.phase) {
      phase = state.phase
      enteredAt = Date.now()
    }
    const targets = state.targets ? JSON.parse(state.targets) as Targets : undefined
    const player = targets?.players[index]
    let x = 0
    let y = 0
    let action = false
    if (player && targets) {
      let goal: Point | undefined
      if (phase === '1') {
        goal = { x: 1190 + (index % 2) * 140, y: 480 + Math.floor(index / 2) * 125 }
        action = Date.now() - enteredAt > 2200 + (index % 2) * 140
      } else if (phase === '2') {
        const keys = [...targets.keys].sort((a, b) => a.y - b.y)
        if (keys.length) goal = keys[index % keys.length]
        action = Date.now() - enteredAt > 1800 && goal !== undefined && Math.hypot(goal.x - player.x, goal.y - player.y) > 220
      } else if (phase === '3') {
        const bombs = [...targets.bombs].sort((a, b) => a.x - b.x)
        goal = bombs.length ? bombs[index % bombs.length] : { x: 420 + (index % 4) * 350, y: 700 }
        action = bombs.length > 0 && Math.hypot(goal.x - player.x, goal.y - player.y) < 100
      }
      if (goal) {
        const dx = goal.x - player.x
        const dy = goal.y - player.y
        const scale = Math.max(100, Math.hypot(dx, dy))
        x = dx / scale
        y = dy / scale
      }
    } else if (phase === '1') {
      // 一般 E2E 未啟用擷取資訊時，仍可測試原有的破門操作。
      x = 1
      y = Math.sin(index) * 0.1
      action = true
    }
    if (phase !== 'transition') {
      await stick.dispatchEvent('pointerdown', {
        ...pointer, clientX: center.x + x * box.width / 2, clientY: center.y + y * box.height / 2,
      }, opts).catch(() => {})
      if (action) await tap(page, 'btn-action').catch(() => {})
    }
    await sleep(170 + index * 5)
  }
  await stick.dispatchEvent('pointerup', { ...pointer, clientX: center.x, clientY: center.y }, opts).catch(() => {})
}

export default bot
