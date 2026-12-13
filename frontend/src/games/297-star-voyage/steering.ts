import { wrap } from './logic'

/** Clockwise screen roll is positive. Gravity supplies the absolute angle;
 * Z-axis gyro keeps it responsive, including when the phone is nearly flat. */
export class VoyageSteering {
  private zero: number | undefined
  private lastTime: number | undefined
  private roll = 0

  reset() {
    this.zero = undefined
    this.lastTime = undefined
    this.roll = 0
  }

  sample(event: Pick<DeviceMotionEvent, 'accelerationIncludingGravity' | 'rotationRate'>, now: number): number | null {
    const gravity = event.accelerationIncludingGravity
    const x = gravity?.x
    const y = gravity?.y
    const zRate = event.rotationRate?.alpha
    const raw = typeof x === 'number' && typeof y === 'number' && Number.isFinite(Math.hypot(x, y)) && Math.hypot(x, y) >= 3
      ? Math.atan2(x, -y) * 180 / Math.PI : null
    const rate = typeof zRate === 'number' && Number.isFinite(zRate) ? zRate : null
    if (raw === null && rate === null) return null
    const elapsed = this.lastTime === undefined ? 0 : now - this.lastTime
    const dt = elapsed > 0 && elapsed <= 120 ? elapsed / 1000 : 0
    this.lastTime = now
    const predicted = wrap(this.roll - (rate !== null && Math.abs(rate) >= 2 ? rate * dt : 0))
    if (raw === null) {
      this.roll = predicted
    } else {
      this.zero ??= wrap(raw - predicted)
      const absolute = wrap(raw - this.zero)
      const weight = dt ? 1 - Math.exp(-dt / (rate === null ? .027 : .065)) : 1
      this.roll = wrap(predicted + wrap(absolute - predicted) * weight)
    }
    return this.roll
  }
}
