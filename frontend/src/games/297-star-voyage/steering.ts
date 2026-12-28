import { wrap } from './logic'

type Sensor = Pick<DeviceMotionEvent, 'accelerationIncludingGravity' | 'rotationRate'> & Partial<Pick<DeviceMotionEvent, 'acceleration'>>

/** Screen roll is clockwise positive. Integrate angular velocity, using gravity
 * only as a slow drift reference when gyro data is available. */
export class VoyageSteering {
  private zero?: number
  private lastTime?: number
  private roll = 0
  private speed = 0
  private lastRaw?: number
  private recoverUntil = 0
  private stallCount = 0

  reset() {
    this.zero = this.lastTime = this.lastRaw = undefined
    this.roll = this.speed = this.recoverUntil = this.stallCount = 0
  }

  sample(event: Sensor, now: number): number | null {
    if (!Number.isFinite(now)) return null
    if (this.lastTime !== undefined && now <= this.lastTime) return this.roll
    const g = event.accelerationIncludingGravity
    const linear = event.acceleration
    const x = (g?.x ?? NaN) - (linear?.x ?? 0)
    const y = (g?.y ?? NaN) - (linear?.y ?? 0)
    const magnitude = Math.hypot(x, y)
    const raw = magnitude >= 3 && magnitude < 13 ? Math.atan2(x, -y) * 180 / Math.PI : null
    const z = event.rotationRate?.alpha
    const gyro = typeof z === 'number' && Number.isFinite(z)
    if (raw === null && !gyro) return null
    const dt = this.lastTime === undefined ? 0 : (now - this.lastTime) / 1000
    this.lastTime = now
    this.speed = gyro && Math.abs(z) > 1.6 ? -z : 0
    if (!dt || dt > .15) {
      // Never move the calibrated neutral when the browser stalls mid-turn.
      // Ignore the stale rate and reacquire the absolute roll over several frames.
      if (raw !== null) this.zero ??= wrap(raw - this.roll)
      if (dt > .15) {
        this.stallCount++
        this.recoverUntil = now + 220
        if (this.stallCount >= 2 && raw !== null && this.zero !== undefined) {
          const error = wrap(raw - this.zero - this.roll)
          const spike = this.lastRaw !== undefined && Math.abs(wrap(raw - this.lastRaw)) > 10
          if (!spike && Math.abs(error) > .12) {
            this.roll = wrap(this.roll + error * (1 - Math.exp(-Math.min(dt, 0.25) / .032)))
          }
        }
      }
      this.speed = 0
      this.lastRaw = raw ?? undefined
      return this.roll
    }
    this.stallCount = 0
    const predicted = wrap(this.roll + this.speed * dt)
    let correction = 0
    if (raw !== null) {
      this.zero ??= wrap(raw - predicted)
      const error = wrap(raw - this.zero - predicted)
      // A single acceleration spike during a tap must not move the field.
      const spike = this.lastRaw !== undefined && Math.abs(wrap(raw - this.lastRaw) - this.speed * dt) > 10
      this.lastRaw = raw
      const tau = now < this.recoverUntil ? .032 : gyro ? .32 : Math.abs(error) < 2 ? .06 : .021
      if (!spike && Math.abs(error) > (gyro ? .35 : .12)) {
        correction = error * (1 - Math.exp(-dt / tau))
      }
    }
    this.roll = wrap(predicted + correction)
    return this.roll
  }

  // Drift correction after a suspended tab is not a physical rotation.
  get recovering() {
    return this.lastTime !== undefined && this.lastTime < this.recoverUntil
  }

  /** Bridge the short gap between a sensor report and the next display frame.
   * Never extrapolate for judgement or after missing samples. */
  display(now: number) {
    const age = now - (this.lastTime ?? now)
    return wrap(this.roll + this.speed * Math.max(0, Math.min(16, age, 45 - age)) / 1000)
  }
}
