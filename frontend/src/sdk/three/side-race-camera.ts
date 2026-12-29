import * as THREE from 'three'
import { GroupCameraController, type CameraTarget, type GroupCameraConfig } from './group-camera'

/** Screen area (NDC) that no HUD covers. */
export interface SafeArea { left: number; right: number; bottom: number; top: number }

const SAFE: SafeArea = { left: -0.92, right: 0.92, bottom: -0.74, top: 0.66 }

export interface SideRaceOptions extends Partial<GroupCameraConfig> {
  safe?: Partial<SafeArea>
  /** Metres of course kept in view ahead (+X) of the leader. */
  lead?: number
  /** Where the course ends; it comes into view once the leader is this close. */
  finishX?: number
  finishWithin?: number
}

/**
 * Camera for races along +X. It stands as close as it can while every racer stays inside the area the HUD
 * leaves free, instead of framing the whole course; `drawRaceStrip` shows how far the finish is.
 * It looks from behind and to the side: straight from the side, racers who are level stand in one column and each
 * one's name plate covers the racer in the next lane.
 */
export class SideRaceCamera extends GroupCameraController {
  private readonly safe: SafeArea
  private readonly right: THREE.Vector3
  private readonly up: THREE.Vector3
  private readonly back: THREE.Vector3

  constructor(private readonly race: SideRaceOptions = {}) {
    const { safe, lead: _lead, finishX: _finishX, finishWithin: _within, ...config } = race
    super({ preset: 'racing-chase', direction: [-0.62, 0.62, 0.72], fov: 43, minDistance: 10, maxDistance: 90, panTau: 0.16, ...config, lookAtOffset: [0, 0, 0] })
    this.safe = { ...SAFE, ...safe }
    this.back = new THREE.Vector3(...this.config.direction).normalize()
    this.right = new THREE.Vector3(0, 1, 0).cross(this.back).normalize()
    this.up = this.back.clone().cross(this.right)
  }

  override computeFraming(targets: readonly CameraTarget[], aspect: number) {
    const active = targets.filter((t) => t.active !== false)
    if (!active.length) return super.computeFraming(targets, aspect)
    const points: THREE.Vector3[] = []
    const leader = active.reduce((a, b) => (b.x > a.x ? b : a))
    for (const t of active) {
      const r = t.radius ?? 0.9, y = t.y ?? 0
      for (const x of [t.x - r, t.x + r]) for (const h of [y, y + (t.height ?? 1.8)]) points.push(new THREE.Vector3(x, h, t.z))
    }
    const { lead = 4, finishX, finishWithin = 9 } = this.race
    let ahead = leader.x + lead
    if (finishX !== undefined) ahead = leader.x > finishX - finishWithin ? Math.max(leader.x, finishX + 1) : Math.min(ahead, finishX + 1)
    points.push(new THREE.Vector3(ahead, leader.y ?? 0, leader.z))

    const mid = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3())
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.config.fov / 2))
    const tanH = tanV * (Number.isFinite(aspect) && aspect > 0.3 ? aspect : 16 / 9)
    const local = points.map((p) => p.sub(mid)).map((p) => ({ x: p.dot(this.right), y: p.dot(this.up), near: p.dot(this.back) }))
    /** The sideways and vertical aim that keeps every point inside the safe area at this distance. */
    const aim = (distance: number) => {
      let x0 = -Infinity, x1 = Infinity, y0 = -Infinity, y1 = Infinity
      for (const p of local) {
        const depth = distance - p.near
        if (depth <= 0.5) return null
        x0 = Math.max(x0, p.x - this.safe.right * depth * tanH); x1 = Math.min(x1, p.x - this.safe.left * depth * tanH)
        y0 = Math.max(y0, p.y - this.safe.top * depth * tanV); y1 = Math.min(y1, p.y - this.safe.bottom * depth * tanV)
      }
      return { fits: x0 <= x1 && y0 <= y1, x: (x0 + x1) / 2, y: (y0 + y1) / 2 }
    }
    let near = this.config.minDistance, far = this.config.maxDistance
    if (aim(near)?.fits) far = near
    else for (let i = 0; i < 18; i++) {
      const d = (near + far) / 2
      if (aim(d)?.fits) far = d
      else near = d
    }
    const best = aim(far)
    return {
      center: mid.addScaledVector(this.right, best?.x ?? 0).addScaledVector(this.up, best?.y ?? 0),
      requiredDistance: far,
      activeCount: active.length,
    }
  }
}
