import type { ControllerState, GameContext } from '@/sdk'

/**
 * 手機狀態節流：同一人至少間隔 GAP_MS 才送一次，期間的更新合併成最後一筆。
 * 在 update() 裡每幀呼叫 flush()。
 */
const GAP_MS = 320

export class PhoneNotifier {
  private pending = new Map<string, ControllerState>()
  private last = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  queue(id: string, state: ControllerState) {
    this.pending.set(id, { ...(this.pending.get(id) ?? {}), ...state })
  }

  flush() {
    const now = this.ctx.now()
    for (const [id, st] of this.pending) {
      if (now - (this.last.get(id) ?? -Infinity) < GAP_MS) continue
      this.pending.delete(id)
      this.last.set(id, now)
      this.ctx.sendToPlayers(st, [id])
    }
  }
}
