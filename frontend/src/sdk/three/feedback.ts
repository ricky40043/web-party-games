import * as THREE from 'three'
import { hostQuality } from './quality'
import type { ParticleSystem } from './particles'

/**
 * 共用操作打擊感回饋系統：
 * - Hit Stop（短暫視覺停頓，不影響邏輯與遊戲計時）
 * - Camera Shake（平滑衰減鏡頭震動）
 * - 畫質自適應粒子觸發（依目前畫質檔位自動縮放粒子數量）
 */
export class GameFeedback {
  private shakeIntensity = 0
  private shakeDecay = 8
  private hitStopRemaining = 0
  private shakeOffset = new THREE.Vector3()

  /** 觸發鏡頭震動（intensity 建議 0.12～0.55） */
  shake(intensity = 0.25, decay = 8) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity)
    this.shakeDecay = decay
  }

  /** 觸發短暫視覺 Hit Stop（秒，建議 0.04～0.08），絕不暫停實際計時 */
  hitStop(seconds = 0.05) {
    this.hitStopRemaining = Math.max(this.hitStopRemaining, Math.min(0.12, seconds))
  }

  /** 推進回饋計時，回傳是否處於視覺頓幀中 */
  step(dt: number): boolean {
    if (this.shakeIntensity > 0.001) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - this.shakeDecay * dt * this.shakeIntensity - dt * 0.25)
    } else {
      this.shakeIntensity = 0
    }
    if (this.hitStopRemaining > 0) {
      this.hitStopRemaining = Math.max(0, this.hitStopRemaining - dt)
      return true
    }
    return false
  }

  /** 套用鏡頭震動偏移（呼叫於 camera.position 設定之後） */
  applyCameraShake(camera: THREE.Camera, now: number) {
    if (this.shakeIntensity <= 0.001) {
      this.shakeOffset.set(0, 0, 0)
      return
    }
    const s = this.shakeIntensity
    this.shakeOffset.set(Math.sin(now * 67) * s, Math.cos(now * 53) * s * 0.7, Math.sin(now * 41) * s * 0.4)
    camera.position.add(this.shakeOffset)
  }

  /** 依目前畫質檔位縮放粒子數量的安全觸發器 */
  scaledCount(baseCount: number): number {
    return Math.max(1, Math.round(baseCount * hostQuality.profile.particleScale))
  }

  burstImpact(particles: ParticleSystem, x: number, y: number, z: number, color = 0xffd23f, power = 1) {
    particles.spawnSparks(x, y, z, color, this.scaledCount(10 * power))
    particles.spawnDust(x, y, z, this.scaledCount(4 * power))
    this.shake(0.18 * power)
  }
}
