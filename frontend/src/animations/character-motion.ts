import * as THREE from 'three'
import { HumanoidAnimator } from './core/animator'
import { bodyTypeOf, type BodyType } from './body-type'
import { CLIP_LEAD, LEGACY_CLIP, activeMotionGame, allClipsOf, pickClip, profileFor, resolveAction, shuffleClipOf, type ActionSpec, type MotionAction, type MotionProfile } from './actions'
import { clipMeta } from './catalog'
import { motionQuality } from './quality'
import { HandGrip } from './core/grip'
import { LimbPins } from './core/limb-pin'
import { characterActions, type Loadout } from './loadout'

/** Largest turn (radians) of the trunk toward an aim point; beyond it the game should turn the character. */
export const MAX_AIM_TWIST = 1.35

/**
 * Drives one GLB character with retargeted mocap from semantic actions. Returns false from
 * update() whenever it cannot (yet) animate the character, so the caller keeps the legacy
 * clips: no T-pose while packs load, and characters without a mappable skeleton keep working.
 */
export class CharacterMotion {
  readonly animator: HumanoidAnimator
  private profile: MotionProfile | null = null
  private action: MotionAction | null = null
  private spec: ActionSpec | null = null
  private clip: string | null = null
  private queue: { id: string; mode: 'once' }[] = []
  private started = false
  private gaitClip: string | null = null
  private finishedAt = -1
  private repeatIdx = 0
  private shuffleClip: string | null = null
  private time = 0
  private footBias = 0
  readonly body: BodyType
  /** Both hands, able to close round a prop; null when the skeleton is not humanoid. */
  readonly grips: { right: HandGrip; left: HandGrip } | null = null
  /** Joints of this very character, by humanoid bone name. */
  bones: Partial<Record<string, THREE.Object3D>> = {}
  /** How far the fingers are closed (0 open – 1 fist) while something is held. */
  fists: { right: number; left: number } | null = null
  /** Keeps hands, feet and pelvis on things in the scene (handlebar, pedals, a box being pushed). */
  limbs: LimbPins | null = null
  private closed = false
  /**
   * World point a two-handed gun is aimed at. The trunk turns until the line through both palms (the barrel) points
   * there, so gun, arms and shots agree while the legs keep doing what the clip does. null = leave the clip alone.
   */
  aim: THREE.Vector3 | null = null
  private aimWeight = 0
  private readonly aimed: { node: THREE.Object3D; q: THREE.Quaternion }[] = []
  private trunk: THREE.Object3D[] = []
  private loadout: Loadout | null = null
  private readonly onFinished = (e: { action: THREE.AnimationAction }) => { if (e.action === this.animator.currentAction) this.finishedAt = this.time }

  constructor(mixer: THREE.AnimationMixer, private readonly modelKey: string, readonly sceneRoot: THREE.Object3D, readonly seed: number) {
    this.animator = new HumanoidAnimator(mixer, modelKey, sceneRoot)
    this.body = bodyTypeOf(modelKey)
    const rig = this.animator.entry.rig
    if (rig) { // the cached rig points at the first character using this model; the grips need this one's bones
      const map = Object.fromEntries(Object.entries(rig.map).map(([b, n]) => [b, sceneRoot.getObjectByName(n!.name)]))
      this.bones = map as Partial<Record<string, THREE.Object3D>>
      this.trunk = [map.spine, map.upperChest ?? map.chest].filter((n): n is THREE.Object3D => !!n)
      if (map.rightHand && map.leftHand && map.rightLowerArm && map.leftLowerArm) this.grips = { right: new HandGrip({ ...rig, map }, 'right'), left: new HandGrip({ ...rig, map }, 'left') }
      this.limbs = new LimbPins(this.bones, rig, this.grips, sceneRoot)
    }
    mixer.addEventListener('finished', this.onFinished as any)
  }
  get usable() { return this.animator.usable }
  get reason() { return this.animator.reason }
  get active() { return this.started }
  get state() { return { action: this.action, clip: this.animator.currentId, profile: this.profile?.id ?? null } }

  /** What the character carries; swaps the game's idle / run / attack for ones that fit it. */
  setLoadout(loadout: Loadout | null) { if (loadout !== this.loadout) { this.loadout = loadout; this.base = null } }
  /** Plays another motion profile than the game's: this character has a role of its own (the pilot, the one on the wall). */
  setRole(profile: string | null) { this.role = profile }
  private role: string | null = null
  private base: MotionProfile | null = null

  private ensureProfile() {
    const game = activeMotionGame()
    const b = profileFor(this.role ?? game)
    if (b !== this.base) {
      this.base = b
      const own = characterActions(this.modelKey, game, this.loadout, !!b.actions.run)
      const p = this.profile = own ? { id: b.id, actions: { ...b.actions, ...own } } : b
      // Lazy: only this game's clips (plus core locomotion) are fetched.
      const ids = new Set<string>()
      for (const a of ['idle', 'run', 'jump', 'hit', 'fall', 'victory', 'lose', 'wave', 'emote'] as MotionAction[]) for (const c of allClipsOf(resolveAction(a, p))) ids.add(c)
      for (const s of Object.values(p.actions)) if (s) for (const c of allClipsOf(s)) ids.add(c)
      this.animator.preload(ids)
      this.action = null
    }
  }

  /** @returns true when mocap drove the skeleton this frame. */
  update(action: MotionAction, animSpeed: number, dt: number, groundSpeed: number): boolean {
    if (!this.animator.usable || motionQuality.get() === 'legacy') { if (this.started) this.stop(); return false }
    this.time += dt
    this.ensureProfile()
    if (action !== this.action) this.enter(action)
    const spec = this.spec!
    // Profile keeps the original clip for this action (e.g. rowing: no free rowing mocap exists).
    if (spec.clips[0] === LEGACY_CLIP) { if (this.started) this.stop(); this.action = action; return false }
    // Pending transition clips (enter / exit) play once, then the main clip.
    if (this.queue.length) {
      const head = this.queue[0]
      if (this.clip !== head.id) { if (this.play(head.id, 'once', 0.12)) this.clip = head.id; else this.queue.shift() }
      else if (this.finishedAt >= 0 || this.nearEnd(0.12)) { this.queue.shift(); this.clip = null; this.finishedAt = -1 }
    }
    if (!this.queue.length) {
      let want = this.gaitFor(spec, groundSpeed) ?? (spec.shuffle ? this.shuffleClip : pickClip(spec, this.seed + this.repeatIdx, this.body))
      if (want && !this.animator.has(want)) { // still downloading: ask for it, meanwhile play another of the same pool
        this.animator.preload([want])
        const pool = spec.byBody?.[this.body] ?? spec.clips
        want = (this.clip && pool.includes(this.clip) ? this.clip : pool.find(c => this.animator.has(c))) ?? want
      }
      if (spec.mode === 'repeat' && this.clip && this.finishedAt >= 0) {
        // Re-trigger while the game holds the state; rotate through the pool for variety.
        this.repeatIdx++; want = pickClip(spec, this.seed + this.repeatIdx, this.body); this.finishedAt = -1
        if (want && this.play(want, 'once', 0.1, true)) this.clip = want
      } else if (spec.mode === 'once' && this.clip && this.finishedAt >= 0 && this.action !== 'idle') {
        // One-shot done: settle into the profile's idle.
        const idle = pickClip(resolveAction('idle', this.profile!), this.seed, this.body)
        if (idle && this.play(idle, 'loop', 0.25)) this.clip = idle
      } else if (want && want !== this.clip && !(spec.mode === 'once' && this.clip && this.finishedAt < 0 && allClipsOf(spec).includes(this.clip))) {
        const mode = spec.mode === 'loop' ? 'loop' : spec.mode === 'hold' ? 'hold' : 'once'
        if (this.play(want, mode, spec.fade ?? 0.2)) { this.clip = want; this.finishedAt = -1 }
      }
    }
    if (!this.started) return false
    // Speed: locomotion follows the real ground speed (no foot sliding); others honour the game's multiplier.
    const meta = this.clip ? clipMeta(this.clip) : undefined
    const rate = spec.rate ?? 1
    if (meta?.locomotion) this.animator.syncSpeed(groundSpeed, THREE.MathUtils.clamp(animSpeed, 0.6, 2.2) * rate)
    else this.animator.currentAction?.setEffectiveTimeScale(THREE.MathUtils.clamp(animSpeed, 0.6, 1.8) * rate)
    // The mixer skips bones whose value did not change, so last frame's aim must be taken off first.
    for (const a of this.aimed) a.node.quaternion.copy(a.q)
    this.aimed.length = 0
    this.limbs?.restore()
    this.animator.mixer.update(Math.max(0, Math.min(0.1, dt)))
    this.applyAim(dt)
    const pinned = !!this.limbs?.active
    if (pinned && this.footBias) { this.sceneRoot.position.y -= this.footBias; this.footBias = 0 }
    this.limbs?.apply(dt)
    this.animator.skirt?.apply()
    this.closeHands()
    if (pinned) return true // the pins decide where the body is; lifting it would pull the hands off
    if (motionQuality.get() === 'enhanced') this.groundFeet(dt)
    else if (this.footBias) { this.sceneRoot.position.y -= this.footBias; this.footBias = 0 }
    return true
  }

  private applyAim(dt: number) {
    this.aimWeight += ((this.aim ? 1 : 0) - this.aimWeight) * Math.min(1, dt * 28)
    if (!this.aim || !this.grips || !this.trunk.length || this.aimWeight < 0.02) return
    for (const node of this.trunk) this.aimed.push({ node, q: node.quaternion.clone() })
    const r = new THREE.Vector3(), l = new THREE.Vector3(), full = new THREE.Quaternion(), step = new THREE.Quaternion(), w = new THREE.Quaternion(), none = new THREE.Quaternion()
    this.sceneRoot.updateWorldMatrix(true, true)
    let left = MAX_AIM_TWIST // for all passes together
    for (let pass = 0; pass < 3 && left > 0.01; pass++) { // turning the trunk also moves the hands, so close in on it
      this.grips.right.position(r); this.grips.left.position(l)
      full.setFromUnitVectors(l.sub(r).normalize(), r.negate().add(this.aim).normalize())
      const angle = full.angleTo(none); if (angle < 0.01) break
      if (pass && this.aimWeight < 0.95) break
      const turn = Math.min(left, angle); left -= turn
      step.identity().slerp(full, turn / angle * (pass ? 1 : this.aimWeight) / this.trunk.length)
      for (const node of this.trunk) {
        node.getWorldQuaternion(w).premultiply(step)
        node.quaternion.copy(node.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(w))
        node.updateWorldMatrix(false, true)
      }
    }
  }

  private closeHands() {
    const l = this.limbs?.fist('left'), r = this.limbs?.fist('right')
    const f = this.fists ?? (l !== undefined || r !== undefined ? { right: r ?? 0, left: l ?? 0 } : null) ?? (this.clip === 'run-ninja-back' ? { right: 1, left: 1 } : null)
    if (!this.grips || (!f && !this.closed)) return
    this.closed = !!f
    this.grips.right.close(f?.right ?? 0); this.grips.left.close(f?.left ?? 0)
  }

  private enter(action: MotionAction) {
    const prev = this.spec
    this.action = action
    this.spec = resolveAction(action, this.profile!)
    this.queue = []
    this.repeatIdx = 0
    if (this.spec.shuffle) this.shuffleClip = shuffleClipOf(this.spec, this.body, this.shuffleClip)
    this.gaitClip = null
    const cut = this.cut; this.cut = false
    if (!cut && prev?.exit && this.started && clipMeta(prev.exit) && action !== 'fall' && action !== 'hit') this.queue.push({ id: prev.exit, mode: 'once' })
    if (this.spec.enter && clipMeta(this.spec.enter)) this.queue.push({ id: this.spec.enter, mode: 'once' })
    this.finishedAt = -1
    this.clip = this.queue.length ? null : this.clip
    if (!this.queue.length) this.clip = null
  }

  /**
   * Starts the current action over: a `shuffle` action draws a new clip (pressing 'dance' again
   * switches to another dance), others replay from the start.
   */
  restart() {
    if (!this.action || !this.profile) return
    const action = this.action
    this.enter(action)
  }
  private cut = false
  /** The next action starts straight away, without getting up or landing first (the character was moved elsewhere). */
  cutNext() { this.cut = true }
  /** Length in seconds of the clip this character plays for `action` (the drawn one for shuffle actions). */
  clipSeconds(action: MotionAction): number | null {
    this.ensureProfile()
    const spec = resolveAction(action, this.profile!)
    const id = spec.shuffle && action === this.action ? this.shuffleClip : pickClip(spec, this.seed, this.body)
    return id ? clipMeta(id)?.duration ?? null : null
  }

  private gaitFor(spec: ActionSpec, v: number): string | null {
    const g = spec.gait
    if (!g) return null
    // Character not translating (treadmill-style games): keep the action's main clip.
    if (v < 0.05) return this.gaitClip ?? pickClip(spec, this.seed, this.body)
    const h = 0.25 // hysteresis
    const cur = this.gaitClip
    let next = v < g.walkMax ? g.walk : v < g.runMax ? g.run : (g.sprint ?? g.run)
    if (cur === g.walk && v < g.walkMax + h) next = g.walk
    if (cur === g.run && v > g.walkMax - h && v < g.runMax + h) next = g.run
    this.gaitClip = next
    return next
  }

  private play(id: string, mode: 'loop' | 'once' | 'hold', fade: number, restart = false) {
    if (!this.animator.has(id)) { this.animator.preload([id]); return false }
    if (restart && this.animator.currentId === id) {
      const a = this.animator.currentAction!
      a.reset().play()
      if (mode !== 'loop') a.time = CLIP_LEAD[id] ?? 0
      this.started = true
      return true
    }
    const ok = this.animator.play(id, { mode, fade: this.started ? fade : 0 })
    if (ok) {
      if (mode !== 'loop' && CLIP_LEAD[id]) this.animator.currentAction!.time = CLIP_LEAD[id]
      if (!this.started) { this.started = true }
      this.finishedAt = -1
    }
    return ok
  }
  private nearEnd(sec: number) { const a = this.animator.currentAction; return !!a && a.loop === THREE.LoopOnce && a.time >= a.getClip().duration - sec }

  /** Enhanced: keeps both feet above the ground plane of the character's root (no sinking). */
  private groundFeet(dt: number) {
    const rig = this.animator.entry.rig
    if (!rig?.map.leftFoot || !rig.map.rightFoot) return
    const root = this.sceneRoot
    const lf = root.getObjectByName(rig.map.leftFoot.name), rf = root.getObjectByName(rig.map.rightFoot.name)
    if (!lf || !rf || !root.parent) return
    root.parent.updateWorldMatrix(true, false); root.updateMatrixWorld(true)
    const inv = new THREE.Matrix4().copy(root.parent.matrixWorld).invert()
    const p = new THREE.Vector3()
    const ly = p.setFromMatrixPosition(lf.matrixWorld).applyMatrix4(inv).y
    const ry = p.setFromMatrixPosition(rf.matrixWorld).applyMatrix4(inv).y
    const s = new THREE.Vector3(); root.getWorldScale(s); const ps = new THREE.Vector3(); root.parent.getWorldScale(ps)
    const ankle = rig.ankleY * s.y / Math.max(1e-6, ps.y)
    const base = root.position.y - this.footBias
    const lowest = Math.min(ly, ry) - this.footBias
    const want = Math.max(0, ankle - (lowest - base) - base) // lift only when a foot would sink below its rest ankle height
    this.footBias += (Math.min(want, ankle * 2) - this.footBias) * Math.min(1, dt * 12)
    root.position.y = base + this.footBias
  }

  stop() { this.animator.release(0.15); this.started = false; this.clip = null; this.action = null; if (this.footBias) { this.sceneRoot.position.y -= this.footBias; this.footBias = 0 } }
  dispose() { this.animator.mixer.removeEventListener('finished', this.onFinished as any); this.animator.dispose() }
}
