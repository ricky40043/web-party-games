import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { characterGroup } from '@/players'
import type { PartyCharacter } from './characters'

/**
 * Hand-held weapons for games where a character shoots: ninja characters throw kunai, everyone else
 * fires a rifle in bursts. Visual only — game logic, hit tests and scoring are untouched.
 * Models: public/game-assets/weapons/*.glb (see THIRD_PARTY_ASSETS.md / asset-registry.json for authors and licences).
 */
export type WeaponKind = 'kunai' | 'rifle' | 'katana'

/** Fan-made Naruto characters use kunai; see players.ts for the series grouping. */
export const isNinja = (characterId: string) => characterGroup(characterId) === '火影忍者'
export const weaponFor = (characterId: string): WeaponKind => (isNinja(characterId) ? 'kunai' : 'rifle')

const SPEC: Record<WeaponKind, { file: string; length: number; grip: number; edge?: boolean }> = {
  // length in metres for a ~1.7 m character; grip = where the hand holds it, as a fraction from the butt end
  kunai: { file: 'game-assets/weapons/kunai.glb', length: 0.45, grip: 0.18 },
  rifle: { file: 'game-assets/weapons/akmn.glb', length: 1.0, grip: 0.36 },
  // edge: a curved blade whose handle is slimmer than its bow, so the tip is found by the guard and +Y becomes the cutting edge
  katana: { file: 'game-assets/weapons/katana.glb', length: 1.0, grip: 0.17, edge: true },
}

const templates = new Map<WeaponKind, Promise<THREE.Object3D | null>>()
let loader: GLTFLoader | null = null

/**
 * Normalises a weapon model so its tip points along +Z, its original up stays +Y, the grip sits at the
 * origin and its length matches SPEC. The long axis is found by PCA; the tip is the narrower end
 * (blade point / muzzle), the butt the wider one (kunai ring / rifle stock).
 */
export function normalizeWeapon(model: THREE.Object3D, kind: WeaponKind): THREE.Group {
  model.updateMatrixWorld(true)
  const pts: THREE.Vector3[] = []
  const v = new THREE.Vector3()
  model.traverse(o => {
    const m = o as THREE.Mesh
    const pos = m.isMesh ? (m.geometry.getAttribute('position') as THREE.BufferAttribute | undefined) : undefined
    if (!pos) return
    const step = Math.max(1, Math.floor(pos.count / 4000))
    for (let i = 0; i < pos.count; i += step) pts.push(v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).clone())
  })
  const c = new THREE.Vector3(); for (const p of pts) c.add(p); c.multiplyScalar(1 / Math.max(1, pts.length))
  // covariance → major axis by power iteration
  const cov = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  for (const p of pts) { const d = [p.x - c.x, p.y - c.y, p.z - c.z]; for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) cov[r * 3 + k] += d[r] * d[k] }
  let axis = new THREE.Vector3(1, 1, 1).normalize()
  for (let it = 0; it < 40; it++) {
    axis = new THREE.Vector3(cov[0] * axis.x + cov[1] * axis.y + cov[2] * axis.z, cov[3] * axis.x + cov[4] * axis.y + cov[5] * axis.z, cov[6] * axis.x + cov[7] * axis.y + cov[8] * axis.z).normalize()
  }
  let tMin = Infinity, tMax = -Infinity
  for (const p of pts) { const t = v.subVectors(p, c).dot(axis); tMin = Math.min(tMin, t); tMax = Math.max(tMax, t) }
  const len = tMax - tMin || 1
  const spread = (near: number) => { // mean distance from the axis for points in the last 12% at one end
    let sum = 0, n = 0
    for (const p of pts) { const d = v.subVectors(p, c); const t = d.dot(axis); if (Math.abs(t - near) < len * 0.12) { sum += d.addScaledVector(axis, -t).length(); n++ } }
    return n ? sum / n : 0
  }
  const spec = SPEC[kind]
  let flip = spread(tMax) > spread(tMin)
  if (spec.edge) { // the guard (widest cross-section) sits nearer the butt
    let far = 0, at = 0
    for (const half of [-1, 1]) for (let k = 0.15; k <= 0.4; k += 0.01) {
      const t = half < 0 ? tMin + len * k : tMax - len * k, slab = pts.filter(p => Math.abs(v.subVectors(p, c).dot(axis) - t) < len * 0.01)
      const mid = new THREE.Vector3(); for (const p of slab) mid.add(p); mid.multiplyScalar(1 / Math.max(1, slab.length))
      const r = slab.reduce((m, p) => { const d = v.subVectors(p, mid); return Math.max(m, d.addScaledVector(axis, -d.dot(axis)).length()) }, 0)
      if (r > far) { far = r; at = half }
    }
    flip = at > 0
  }
  if (flip) { axis.negate(); [tMin, tMax] = [-tMax, -tMin] }
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(axis, -axis.y)
  if (up.lengthSq() < 1e-6) up.set(1, 0, 0).addScaledVector(axis, -axis.x)
  if (spec.edge) { // the bow of the blade: its middle bulges toward the cutting edge
    const mid = new THREE.Vector3(), ends = new THREE.Vector3(); let nm = 0, ne = 0
    for (const p of pts) { const k = (v.subVectors(p, c).dot(axis) - tMin) / len; if (k > 0.4 && k < 0.6) { mid.add(p); nm++ } else if (k < 0.08 || k > 0.92) { ends.add(p); ne++ } }
    mid.multiplyScalar(1 / Math.max(1, nm)).addScaledVector(ends, -1 / Math.max(1, ne)); mid.addScaledVector(axis, -mid.dot(axis))
    if (mid.lengthSq() > 1e-10) up.copy(mid)
  }
  up.normalize()
  const x = new THREE.Vector3().crossVectors(up, axis)
  const basis = new THREE.Matrix4().makeBasis(x, up, axis) // model → (x, up, tip) frame
  const toLocal = new THREE.Quaternion().setFromRotationMatrix(basis).invert()
  const scale = spec.length / len
  const grip = c.clone().addScaledVector(axis, tMin + len * spec.grip)
  const inner = new THREE.Group()
  inner.add(model)
  model.position.sub(grip) // grip to origin (model had identity parent)
  const outer = new THREE.Group()
  outer.add(inner)
  inner.quaternion.copy(toLocal)
  inner.position.set(0, 0, 0)
  // apply grip offset in rotated space
  const g = new THREE.Group(); g.add(outer); outer.scale.setScalar(scale)
  model.updateMatrixWorld(true)
  model.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.frustumCulled = false } })
  return g
}

export function loadWeapon(kind: WeaponKind): Promise<THREE.Object3D | null> {
  let t = templates.get(kind)
  if (!t) {
    loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    t = loader.loadAsync(import.meta.env.BASE_URL + SPEC[kind].file).then(g => normalizeWeapon(g.scene, kind)).catch(() => null)
    templates.set(kind, t)
  }
  return t.then(tpl => (tpl ? tpl.clone(true) : null))
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _off = new THREE.Vector3()
const RIFLE_HOLD = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, 0.55, 0, 'YXZ'))
const KUNAI_HOLD = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.25, 0, 0))
/** Rifle held at the right hand pointing where the body faces; kunai held point-forward. */
export class HeldWeapon {
  readonly kind: WeaponKind
  readonly root = new THREE.Group()
  private ready = false
  private disposed = false
  constructor(private readonly scene: THREE.Object3D, private readonly ch: PartyCharacter, kind?: WeaponKind) {
    this.kind = kind ?? weaponFor(ch.player.character)
    this.root.visible = false
    scene.add(this.root)
    void loadWeapon(this.kind).then(w => { if (!w || this.disposed) return; this.root.add(w); this.ready = true })
  }
  /** Call after the character has been updated this frame. */
  update(visible: boolean) {
    this.root.visible = visible && this.ready
    if (!this.root.visible) return
    const s = this.ch.root.getWorldScale(_off).y
    this.ch.handWorld(_p)
    this.ch.bodyWorldQuaternion(_q)
    this.root.quaternion.copy(_q)
    // Held so it reads from a high party camera even when the character faces the camera: the rifle angled
    // across the body (muzzle forward-left, slightly raised), the kunai point-up. Shots still fly to the target.
    this.root.quaternion.multiply(this.kind === 'rifle' ? RIFLE_HOLD : KUNAI_HOLD)
    this.root.position.copy(_p)
    this.root.scale.setScalar(s)
  }
  dispose() { this.disposed = true; this.scene.remove(this.root) }
}

type Flight = { obj: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; age: number; dur: number; arc: number; spin: boolean }
/** Thrown kunai, rifle tracers and muzzle flashes. */
export class WeaponFx {
  private flights: Flight[] = []
  private flashes: { obj: THREE.Object3D; age: number }[] = []
  private readonly tracerGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.55, 5).rotateX(Math.PI / 2)
  private readonly tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe9a3, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
  private readonly flashGeo = new THREE.SphereGeometry(0.05, 8, 6)
  private readonly flashMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
  constructor(private readonly scene: THREE.Object3D) {}

  /** A spinning kunai flying from → to (world) over `dur` seconds with a slight arc. */
  kunai(from: THREE.Vector3, to: THREE.Vector3, dur = 0.32, scale = 2.4) {
    const holder = new THREE.Group(); holder.position.copy(from); this.scene.add(holder)
    void loadWeapon('kunai').then(k => { if (k) { k.scale.setScalar(scale); holder.add(k) } })
    this.flights.push({ obj: holder, from: from.clone(), to: to.clone(), age: 0, dur, arc: 0.35, spin: true })
  }
  /** A burst of `count` tracers fired from → to, `gap` seconds apart, each with a muzzle flash. */
  burst(from: THREE.Vector3, to: THREE.Vector3, count = 5, gap = 0.06, spread = 0.12) {
    for (let i = 0; i < count; i++) {
      const delay = i * gap
      const jitter = new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread)
      const t = new THREE.Mesh(this.tracerGeo, this.tracerMat); t.visible = false; this.scene.add(t)
      this.flights.push({ obj: t, from: from.clone(), to: to.clone().add(jitter), age: -delay, dur: 0.16, arc: 0, spin: false })
      const f = new THREE.Mesh(this.flashGeo, this.flashMat); f.position.copy(from); f.visible = false; this.scene.add(f)
      this.flashes.push({ obj: f, age: -delay })
    }
  }
  update(dt: number) {
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const a = this.flights[i]; a.age += dt
      if (a.age < 0) continue
      a.obj.visible = true
      const k = Math.min(1, a.age / a.dur)
      a.obj.position.lerpVectors(a.from, a.to, k); a.obj.position.y += Math.sin(k * Math.PI) * a.arc
      _off.lerpVectors(a.from, a.to, Math.min(1, k + 0.05)); _off.y += Math.sin(Math.min(1, k + 0.05) * Math.PI) * a.arc
      a.obj.lookAt(_off)
      if (a.spin) a.obj.rotateZ(a.age * 26)
      if (k >= 1) { this.scene.remove(a.obj); this.flights.splice(i, 1) }
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]; f.age += dt
      if (f.age < 0) continue
      f.obj.visible = true; f.obj.scale.setScalar(1 + f.age * 10)
      if (f.age > 0.06) { this.scene.remove(f.obj); this.flashes.splice(i, 1) }
    }
  }
  dispose() {
    for (const a of this.flights) this.scene.remove(a.obj)
    for (const f of this.flashes) this.scene.remove(f.obj)
    this.flights = []; this.flashes = []
    this.tracerGeo.dispose(); this.tracerMat.dispose(); this.flashGeo.dispose(); this.flashMat.dispose()
  }
}
