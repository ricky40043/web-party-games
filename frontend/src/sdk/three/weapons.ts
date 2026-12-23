import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { THROW_RELEASE, isNinja } from '@/animations/loadout'
import type { PartyCharacter } from './characters'

/**
 * Hand-held weapons for games where a character shoots: ninja characters throw kunai, everyone else
 * fires a rifle in bursts. Visual only — game logic, hit tests and scoring are untouched.
 * Models: public/game-assets/weapons/*.glb (see THIRD_PARTY_ASSETS.md / asset-registry.json for authors and licences).
 */
export type WeaponKind = 'kunai' | 'rifle' | 'katana'

export { isNinja }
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
    t = loader.loadAsync(import.meta.env.BASE_URL + SPEC[kind].file).then(g => {
      // A fully metallic blade is black in scenes without an environment map; keep some diffuse steel.
      if (SPEC[kind].edge) g.scene.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.isMeshStandardMaterial) { m.metalness = 0.35; m.metalnessMap = null } })
      return normalizeWeapon(g.scene, kind)
    }).catch(() => null)
    templates.set(kind, t)
  }
  return t.then(tpl => (tpl ? tpl.clone(true) : null))
}

const _q = new THREE.Quaternion(), _off = new THREE.Vector3()
const RIFLE_HOLD = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, 0.55, 0, 'YXZ'))
const KUNAI_HOLD = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.25, 0, 0))
const _l = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)
/**
 * A weapon in a character's hands. It sits in the closed fist and follows the wrist; a rifle also points at the
 * supporting left hand. Models without a humanoid skeleton fall back to a fixed hold in front of the body.
 */
export class HeldWeapon {
  readonly root = new THREE.Group()
  private readonly models = new Map<WeaponKind, THREE.Object3D>()
  private disposed = false
  private _kind: WeaponKind
  /** `kinds`: everything this character may draw during the round, so switching never waits for a download. */
  constructor(private readonly scene: THREE.Object3D, private readonly ch: PartyCharacter, kind?: WeaponKind, kinds: WeaponKind[] = []) {
    this._kind = kind ?? weaponFor(ch.player.character)
    this.root.visible = false
    scene.add(this.root)
    ch.setLoadout(this._kind === 'rifle' ? 'rifle' : isNinja(ch.player.character) ? 'ninja' : 'thrower')
    for (const k of new Set([this._kind, ...kinds])) void loadWeapon(k).then(w => {
      if (!w || this.disposed) return
      w.visible = k === this._kind; this.models.set(k, w); this.root.add(w)
    })
  }
  get kind() { return this._kind }
  /** Swaps the drawn weapon (a ninja's kunai for the blade, say). */
  draw(kind: WeaponKind) { if (kind !== this._kind) { this._kind = kind; for (const [k, m] of this.models) m.visible = k === kind } }
  /** Call before the character's update: aims the rifle at `target`, or level ahead while standing ready. */
  aim(target: THREE.Vector3 | null) {
    if (this._kind !== 'rifle') { this.ch.setAim(null); return }
    if (!target && READY.has(this.ch.currentAction)) {
      this.ch.root.getWorldPosition(_l); this.ch.bodyWorldQuaternion(_q)
      const s = this.ch.root.getWorldScale(_off).y
      target = new THREE.Vector3(0, 0, 9).applyQuaternion(_q).add(_l); target.y = _l.y + 1.45 * s
    }
    this.ch.setAim(target)
  }
  /** Call after the character has been updated this frame. */
  update(visible: boolean) {
    this.root.visible = visible && this.models.has(this._kind)
    const rifle = this._kind === 'rifle'
    this.ch.setFists(this.root.visible ? { right: rifle ? 0.8 : 1, left: rifle ? 0.55 : 0.85 } : null)
    if (!this.root.visible) return
    this.root.scale.setScalar(this.ch.root.getWorldScale(_off).y * WORN_SCALE[this._kind])
    const g = this.ch.grips
    if (g) {
      this.ch.root.updateWorldMatrix(true, true)
      g.right.position(this.root.position)
      if (!rifle) { g.right.orientation(this.root.quaternion); return }
      const a = this.ch.currentAction
      if (TWO_HANDED.has(a)) { this.root.up.copy(UP); this.root.lookAt(g.left.position(_l)); return }
    } else this.ch.handWorld(this.root.position)
    this.ch.bodyWorldQuaternion(_q)
    this.root.quaternion.copy(_q).multiply(rifle ? RIFLE_HOLD : KUNAI_HOLD)
  }
  /** World position of the weapon's tip: the muzzle a shot leaves from. */
  tip(out: THREE.Vector3) {
    const s = SPEC[this._kind]
    this.root.updateWorldMatrix(true, false)
    return this.root.localToWorld(out.set(0, 0, s.length * (1 - s.grip)))
  }
  dispose() { this.disposed = true; this.ch.setLoadout(null); this.ch.setFists(null); this.ch.setAim(null); this.scene.remove(this.root) }
}
/** Characters are ~2.35 units tall before scaling while weapon lengths are for a 1.7 m body. */
const WORN_SCALE: Record<WeaponKind, number> = { kunai: 1.4, rifle: 1.35, katana: 1.55 }
/** Standing actions that level the rifle ahead when there is no target. */
const READY: ReadonlySet<string> = new Set(['idle', 'aim', 'attack', 'shoot', 'runshoot'])
/** Actions whose loadout clip keeps both hands on the rifle. */
const TWO_HANDED: ReadonlySet<string> = new Set(['idle', 'aim', 'run', 'attack', 'shoot', 'runshoot'])

/** Where shots leave from: a point, or a function read as each round fires so it follows a moving barrel. */
export type Muzzle = THREE.Vector3 | ((out: THREE.Vector3) => THREE.Vector3)
const muzzleAt = (m: Muzzle, out: THREE.Vector3) => (typeof m === 'function' ? m(out) : out.copy(m))

/** Star-shaped burst for muzzle flashes, drawn once (null where there is no 2D canvas, e.g. unit tests). */
function flashTexture(): THREE.Texture | null {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d'); if (!g) return null
  g.translate(32, 32)
  g.fillStyle = 'rgba(255,200,90,.9)'; g.beginPath()
  for (let i = 0; i < 14; i++) { const r = i % 2 ? 9 : i % 4 ? 22 : 31, a = (i * Math.PI) / 7; g.lineTo(Math.cos(a) * r, Math.sin(a) * r) }
  g.fill()
  const glow = g.createRadialGradient(0, 0, 0, 0, 0, 14); glow.addColorStop(0, '#fff'); glow.addColorStop(1, 'rgba(255,240,200,0)')
  g.fillStyle = glow; g.fillRect(-32, -32, 64, 64)
  return new THREE.CanvasTexture(c)
}

const TRAIL_LIFE = 0.11, TRAIL_ROWS = 24
/** A thin fading streak behind a blade's outer edge, so a cut reads from the high party camera. */
class BladeTrail {
  readonly mesh: THREE.Mesh
  private readonly pts: { a: THREE.Vector3; b: THREE.Vector3; age: number }[] = []
  constructor(readonly weapon: HeldWeapon) {
    const geo = new THREE.BufferGeometry(), n = TRAIL_ROWS * 2
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    const idx: number[] = []; for (let i = 0; i < TRAIL_ROWS - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    geo.setIndex(idx)
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }))
    this.mesh.frustumCulled = false
  }
  update(dt: number) {
    for (const p of this.pts) p.age += dt
    while (this.pts.length && this.pts[this.pts.length - 1].age > TRAIL_LIFE) this.pts.pop()
    if (this.weapon.kind === 'katana' && this.weapon.root.visible) {
      const b = this.weapon.tip(new THREE.Vector3())
      this.pts.unshift({ a: this.weapon.root.position.clone().lerp(b, 0.72), b, age: 0 })
    }
    // A blade that hardly moves leaves no streak.
    this.mesh.visible = this.pts.length > 2 && this.pts[0].b.distanceTo(this.pts[this.pts.length - 1].b) > 0.35
    if (!this.mesh.visible) return
    // Few samples per swing at 30–60 fps: a spline through them keeps the arc round.
    const inner = new THREE.CatmullRomCurve3(this.pts.map(p => p.a)), outer = new THREE.CatmullRomCurve3(this.pts.map(p => p.b))
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, col = this.mesh.geometry.getAttribute('color') as THREE.BufferAttribute
    const p = new THREE.Vector3()
    for (let i = 0; i < TRAIL_ROWS; i++) {
      const t = i / (TRAIL_ROWS - 1), k = (1 - t) ** 2
      inner.getPoint(t, p); pos.setXYZ(i * 2, p.x, p.y, p.z); col.setXYZ(i * 2, 0, 0, 0)
      outer.getPoint(t, p); pos.setXYZ(i * 2 + 1, p.x, p.y, p.z); col.setXYZ(i * 2 + 1, k * 0.8, k * 0.95, k)
    }
    pos.needsUpdate = col.needsUpdate = true
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose() }
}

type Flight = { obj: THREE.Object3D; at?: Muzzle; from: THREE.Vector3; to: THREE.Vector3; age: number; dur: number; arc: number; spin: boolean }
/** Thrown kunai, rifle tracers and muzzle flashes. */
export class WeaponFx {
  private flights: Flight[] = []
  private flashes: { obj: THREE.Sprite; age: number; at?: Muzzle }[] = []
  private readonly trails: BladeTrail[] = []
  private readonly tracerGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.55, 5).rotateX(Math.PI / 2)
  private readonly tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe9a3, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
  private readonly flashMat = new THREE.SpriteMaterial({ map: flashTexture(), color: 0xffd27a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  constructor(private readonly scene: THREE.Object3D) {}

  /** A spinning kunai flying from → to (world) over `dur` seconds with a slight arc. */
  kunai(from: THREE.Vector3, to: THREE.Vector3, dur = 0.32, scale = 1.4) {
    const holder = new THREE.Group(); holder.position.copy(from); this.scene.add(holder)
    void loadWeapon('kunai').then(k => { if (k) { k.scale.setScalar(scale); holder.add(k) } })
    this.flights.push({ obj: holder, from: from.clone(), to: to.clone(), age: 0, dur, arc: 0.35, spin: true })
  }
  /** A burst of `count` tracers fired from → to, `gap` seconds apart, each with a muzzle flash. */
  burst(at: Muzzle, to: THREE.Vector3, count = 5, gap = 0.06, spread = 0.12) {
    const from = muzzleAt(at, new THREE.Vector3())
    for (let i = 0; i < count; i++) {
      const delay = i * gap
      const jitter = new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread)
      const t = new THREE.Mesh(this.tracerGeo, this.tracerMat); t.visible = false; this.scene.add(t)
      this.flights.push({ obj: t, at, from: from.clone(), to: to.clone().add(jitter), age: -delay, dur: 0.16, arc: 0, spin: false })
    }
    this.flash(at, count, gap)
  }
  /** Draws a slash trail behind this weapon whenever its blade is out. */
  trail(weapon: HeldWeapon) { const t = new BladeTrail(weapon); this.trails.push(t); this.scene.add(t.mesh) }
  /** `count` muzzle flashes at a moving point, `gap` seconds apart. */
  flash(at: Muzzle, count = 5, gap = 0.06) {
    for (let i = 0; i < count; i++) { const f = new THREE.Sprite(this.flashMat); f.visible = false; this.scene.add(f); this.flashes.push({ obj: f, age: -i * gap, at }) }
  }
  update(dt: number) {
    for (const t of this.trails) t.update(dt)
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const a = this.flights[i]; a.age += dt
      if (a.age < 0) continue
      if (a.at) { muzzleAt(a.at, a.from); a.at = undefined }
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
      f.obj.visible = true
      if (f.at) { muzzleAt(f.at, f.obj.position); f.obj.scale.setScalar(0.45 + Math.random() * 0.3) }
      if (f.age > 0.045) { this.scene.remove(f.obj); this.flashes.splice(i, 1) }
    }
  }
  dispose() {
    for (const a of this.flights) this.scene.remove(a.obj)
    for (const f of this.flashes) this.scene.remove(f.obj)
    for (const t of this.trails) t.dispose()
    this.flights = []; this.flashes = []; this.trails.length = 0
    this.tracerGeo.dispose(); this.tracerMat.dispose(); this.flashMat.map?.dispose(); this.flashMat.dispose()
  }
}

/** How long the firing or throwing motion shows after a shot. */
const SHOT_SHOWN = 0.5
type Armed = { weapon: HeldWeapon; at: number; to: THREE.Vector3; thrown: boolean }
/**
 * Everything a game needs to let its characters shoot: ninja throw kunai, the rest fire a short burst.
 * Per frame: `action()` picks the motion, `aim()` before the characters update, `update(dt)` after.
 */
export class Arsenal {
  private readonly armed = new Map<PartyCharacter, Armed>()
  private readonly fx: WeaponFx
  private readonly scene: THREE.Object3D
  private now = 0
  constructor(scene: THREE.Object3D) { this.scene = scene; this.fx = new WeaponFx(scene) }
  arm(ch: PartyCharacter, kind?: WeaponKind) { this.armed.set(ch, { weapon: new HeldWeapon(this.scene, ch, kind), at: -9, to: new THREE.Vector3(), thrown: true }) }
  /** Shoots at a world position. */
  fire(ch: PartyCharacter, to: THREE.Vector3, rounds = 4) {
    const a = this.armed.get(ch); if (!a) return
    a.at = this.now; a.to.copy(to)
    if (a.weapon.kind === 'rifle') this.fx.burst(out => a.weapon.tip(out), a.to, rounds, 0.07)
    else { a.thrown = false; if (ch.currentAction === 'throw') ch.restartAction() }
  }
  /** The motion of the shot being shown, or null once it is over. */
  action(ch: PartyCharacter): 'shoot' | 'throw' | null {
    const a = this.armed.get(ch)
    return a && this.now - a.at < SHOT_SHOWN ? (a.weapon.kind === 'rifle' ? 'shoot' : 'throw') : null
  }
  aim() { for (const [ch, a] of this.armed) a.weapon.aim(this.action(ch) ? a.to : null) }
  update(dt: number, shown: (ch: PartyCharacter) => boolean = () => true) {
    this.now += dt
    for (const [ch, a] of this.armed) {
      if (!a.thrown && this.now - a.at >= THROW_RELEASE) {
        a.thrown = true
        this.fx.kunai(ch.grips?.right.position(new THREE.Vector3()) ?? ch.handWorld(new THREE.Vector3()), a.to)
      }
      // The hand is empty from the release until the next kunai is drawn.
      a.weapon.update(shown(ch) && (!a.thrown || a.weapon.kind === 'rifle' || this.now - a.at > SHOT_SHOWN))
    }
    this.fx.update(dt)
  }
  /** Puts every weapon away (podium, end of round). */
  disarm() { for (const a of this.armed.values()) a.weapon.dispose(); this.armed.clear() }
  dispose() { this.disarm(); this.fx.dispose() }
}
