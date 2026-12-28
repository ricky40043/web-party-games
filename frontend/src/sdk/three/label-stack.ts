import * as THREE from 'three'
import type { PartyCharacter } from './characters'

/** Smallest plate height, as a share of the whole picture (27 px on a 1080p screen), and how far it may grow for it. */
const READABLE = 0.025, MAX_ZOOM = 2.4


/**
 * Keeps the name plates of characters that stand together (a shared sled, boat or car) from covering each other:
 * the one lower on screen stays, the others slide up until they clear it. On a board seen from far away the plates
 * are drawn larger than their world size, so the names can still be read.
 */
export class LabelStack {
  private readonly lift = new Map<string, number>()

  update(camera: THREE.Camera, chars: ReadonlyMap<string, PartyCharacter>, dt: number) {
    const plates: { id: string; ch: PartyCharacter; x: number; y: number; w: number; h: number; grown: number; perUnit: number }[] = []
    for (const [id, ch] of chars) {
      const box = ch.labelBox()
      if (!box) continue
      const at = box.at.clone().project(camera)
      if (at.z > 1) continue
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
      const w = Math.abs(box.at.clone().addScaledVector(right, box.w).project(camera).x - at.x)
      const h = Math.abs(box.at.clone().addScaledVector(up, box.h).project(camera).y - at.y)
      const zoom = Math.min(MAX_ZOOM, Math.max(1, (READABLE * 2) / Math.max(h, 1e-4)))
      ch.zoomLabel(zoom)
      plates.push({
        id, ch, x: at.x, y: at.y, w: w * zoom, h: h * zoom, grown: (h * (zoom - 1)) / 2,
        perUnit: box.at.clone().setY(box.at.y + 1).project(camera).y - at.y,
      })
    }
    plates.sort((a, b) => a.y - b.y || a.id.localeCompare(b.id))
    const placed: typeof plates = []
    for (const p of plates) {
      const base = p.y
      p.y += p.grown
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
