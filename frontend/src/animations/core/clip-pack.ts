import { HUMANOID_BONES, type CanonicalClip } from './humanoid'

export interface PackedClip extends CanonicalClip { loop: boolean; speed: number }
interface PackJson { version: number; bones: string[]; clips: Record<string, { fps: number; frames: number; loop: boolean; speed: number; rot: string; hips: string }> }

const packs = new Map<string, Promise<Map<string, PackedClip>>>()

function b64ToInt16(b64: string) {
  const bin = atob(b64), out = new Int16Array(bin.length >> 1)
  for (let i = 0; i < out.length; i++) out[i] = (bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)) << 16 >> 16
  return out
}
export function decodePack(json: PackJson): Map<string, PackedClip> {
  if (json.version !== 1 || json.bones.join() !== HUMANOID_BONES.join()) throw new Error('incompatible animation pack')
  const out = new Map<string, PackedClip>()
  for (const [id, c] of Object.entries(json.clips)) {
    const r = b64ToInt16(c.rot), h = b64ToInt16(c.hips)
    const rot = new Float32Array(r.length), hips = new Float32Array(h.length)
    for (let i = 0; i < r.length; i += 4) {
      const x = r[i] / 32767, y = r[i + 1] / 32767, z = r[i + 2] / 32767, w = r[i + 3] / 32767, l = Math.hypot(x, y, z, w) || 1
      rot[i] = x / l; rot[i + 1] = y / l; rot[i + 2] = z / l; rot[i + 3] = w / l
    }
    for (let i = 0; i < h.length; i++) hips[i] = h[i] / 4096
    out.set(id, { id, fps: c.fps, frames: c.frames, rot, hips, loop: c.loop, speed: c.speed })
  }
  return out
}
/** Lazy, deduplicated, global. Packs are same-origin static files (never third-party). */
export function loadPack(name: string): Promise<Map<string, PackedClip>> {
  let p = packs.get(name)
  if (!p) {
    const base = (import.meta as any).env?.BASE_URL ?? '/'
    p = fetch(`${base}animations/packs/${name}.json`, { credentials: 'same-origin' })
      .then(r => { if (!r.ok) throw new Error(`animation pack ${name} unavailable`); return r.json() })
      .then(decodePack)
    p.catch(() => packs.delete(name))
    packs.set(name, p)
  }
  return p
}
