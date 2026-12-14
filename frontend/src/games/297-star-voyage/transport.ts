import { rhythmPosition, type RhythmClockSample } from '@/sdk/rhythm-clock'

/** The host sends audible clock samples every 1.5 s. Interpolate on the local
 * monotonic clock so small corrections cannot skip or repeat a visual frame. */
export class VoyageTransport {
  private last?: number
  private position = 0
  private scale = 1
  private paused = true
  private delay = 0

  frame(clock: RhythmClockSample, serverNow: number, now: number, delay = 0, localSeconds?: number) {
    // A local controller shares the audio device. If playback stalls it
    // must wait for audio instead of advancing on the wall clock.
    const target = localSeconds === undefined ? rhythmPosition(clock,serverNow) : localSeconds * 1000
    const dt = now - (this.last ?? now)
    const predicted = this.position + dt / clock.timeScale
    const error = target - predicted
    const reset = this.paused || clock.paused || this.scale !== clock.timeScale ||
      dt < 0 || dt > 250 || Math.abs(error) > 100
    const slew = dt * .04 / clock.timeScale
    const next = reset || localSeconds !== undefined ? target : predicted + Math.max(-slew, Math.min(slew,error))
    this.position = this.paused || clock.paused ? next : Math.max(this.position,next)
    this.last = now
    this.paused = clock.paused
    this.scale = clock.timeScale
    this.delay = delay
    return this.event(now)
  }

  event(stamp: number) {
    const elapsed = this.paused ? 0 : stamp - (this.last ?? stamp)
    return Math.max(0, this.position + (elapsed - this.delay) / this.scale)
  }
}
