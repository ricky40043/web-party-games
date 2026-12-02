import type { ControllerState, GameContext } from '@/sdk'

/** 每位玩家的控制器更新節流（同一人 ≥ gap ms 一次，期間的更新合併成最後一筆） */
export class PlayerSender {
  private last = new Map<string, number>()
  private pending = new Map<string, ControllerState>()

  constructor(
    private ctx: GameContext,
    private gap = 320,
  ) {}

  send(id: string, state: ControllerState) {
    const queued = this.pending.get(id)
    if (queued) {
      Object.assign(queued, state)
      return
    }
    const nowMs = this.ctx.now()
    const last = this.last.get(id) ?? -Infinity
    if (nowMs - last >= this.gap) {
      this.last.set(id, nowMs)
      this.ctx.sendToPlayers(state, [id])
      return
    }
    this.pending.set(id, { ...state })
    this.ctx.setTimeout(
      () => {
        const s = this.pending.get(id)
        this.pending.delete(id)
        if (!s) return
        this.last.set(id, this.ctx.now())
        this.ctx.sendToPlayers(s, [id])
      },
      Math.max(0, this.gap - (nowMs - last)),
    )
  }
}
