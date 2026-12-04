export type SwipeDir = 'up' | 'down' | 'left' | 'right'

/** CSS 像素，避免點擊與手指輕微晃動被視為方向指令。 */
export function directionFromDelta(dx: number, dy: number, threshold = 24): SwipeDir | null {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return null
  return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')
}

/** 手機端鎖定方向；只發既有離散 press，不補送錯過的步數。 */
export class SwipeRunner {
  direction: SwipeDir | null = null
  private lastSent = -Infinity

  constructor(private readonly repeatMs = 330) {}

  choose(dir: SwipeDir, now: number): SwipeDir | null {
    this.direction = dir
    return this.tick(now)
  }

  tick(now: number): SwipeDir | null {
    if (!this.direction || !Number.isFinite(now) || now - this.lastSent < this.repeatMs) return null
    this.lastSent = now
    return this.direction
  }

  stop() {
    this.direction = null
    // 保留最後發送時間，避免停止又滑動時繞過遊戲原有冷卻。
  }
}
