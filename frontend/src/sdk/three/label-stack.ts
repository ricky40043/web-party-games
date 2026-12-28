import * as THREE from 'three'
import type { PartyCharacter } from './characters'

/**
 * Keeps the name plates of characters that stand together (a shared sled, boat or car) from covering each other:
 * the one lower on screen stays, the others slide up until they clear it.
 */
export class LabelStack {
  private readonly lift = new Map<string, number>()

  update(camera: THREE.Camera, chars: ReadonlyMap<string, PartyCharacter>, dt: number) {
    const plates: { id: string; ch: PartyCharacter; x: number; y: number; w: number; h: number; perUnit: number }[] = []
    for (const [id, ch] of chars) {
      const box = ch.labelBox()
      if (!box) continue
      const at = box.at.clone().project(camera)
      if (at.z > 1) continue
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
      plates.push({
        id, ch, x: at.x, y: at.y,
        w: Math.abs(box.at.clone().addScaledVector(right, box.w).project(camera).x - at.x),
        h: Math.abs(box.at.clone().addScaledVector(up, box.h).project(camera).y - at.y),
        perUnit: box.at.clone().setY(box.at.y + 1).project(camera).y - at.y,
      })
    }
    plates.sort((a, b) => a.y - b.y || a.id.localeCompare(b.id))
    const placed: typeof plates = []
    for (const p of plates) {
      const base = p.y
      for (const o of placed) if (Math.abs(o.x - p.x) < (o.w + p.w) * 0.47 && Math.abs(o.y - p.y) < (o.h + p.h) * 0.45) p.y = o.y + (o.h + p.h) * 0.45
      placed.push(p)
      placed.sort((a, b) => a.y - b.y)
      const want = p.perUnit > 0.001 ? (p.y - base) / p.perUnit : 0
      const now = this.lift.get(p.id) ?? want
      const next = now + (want - now) * Math.min(1, dt * 10)
      this.lift.set(p.id, next)
      p.ch.liftLabel(next)
    }
  }
}
