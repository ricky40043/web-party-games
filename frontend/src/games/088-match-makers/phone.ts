import type { ControllerState, GameContext } from '@/sdk'

/**
 * 手機狀態節流：同一人最多每 300ms 送一次，太快的更新先合併暫存，等 flush 時再送。
 * 時間用遊戲秒。
 */
export class PhoneSync {
  private last = new Map<string, number>()
  private pending = new Map<string, ControllerState>()

  constructor(
    private ctx: GameContext,
    private gap = 0.3,
  ) {}

  send(id: string, state: ControllerState, now: number) {
    const merged = { ...(this.pending.get(id) ?? {}), ...state }
    if (now - (this.last.get(id) ?? -9) >= this.gap) {
      this.pending.delete(id)
      this.last.set(id, now)
      this.ctx.sendToPlayers(merged, [id])
    } else {
      this.pending.set(id, merged)
    }
  }

  flush(now: number) {
    for (const [id, st] of [...this.pending]) {
      if (now - (this.last.get(id) ?? -9) < this.gap) continue
      this.pending.delete(id)
      this.last.set(id, now)
      this.ctx.sendToPlayers(st, [id])
    }
  }
}
