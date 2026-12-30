import * as THREE from 'three'
import { bakeClip, buildHumanoidRig, detectBoneMap, giveBonesTheirNames, missingRequired, type HumanoidBone, type HumanoidRig } from './humanoid'
import { BONE_OVERRIDES } from './bone-overrides'
import { loadPack, type PackedClip } from './clip-pack'
import { clipMeta } from '../catalog'
import { SkirtFollow } from './skirt'
import { REACH, restPose, restrainClip, type RestPose } from './restraint'

/** Per-model (not per-player) retarget cache: same GLB → same rig description and baked clips. */
interface ModelEntry { rig: HumanoidRig | null; reason: string; /** Turns a baked clip into one this body can take (see restraint.ts). */ fit?: (clip: THREE.AnimationClip) => THREE.AnimationClip; clips: Map<string, Promise<THREE.AnimationClip | null>> }
const models = new Map<string, ModelEntry>()
const MAX_MODELS = 48
/**
 * Mascot-proportioned models (huge head, short limbs) that do map to a humanoid skeleton but look
 * stretched and lumpy under human motion capture. They keep their own baked animation.
 */
export const KEEP_OWN_ANIMATION: ReadonlySet<string> = new Set(['pikachu'])

/** Radians a chibi's face is raised: its head is as big as its body, so an adult's glance at the floor hides the face. */
const HEAD_LIFT: Readonly<Record<string, number>> = { goku: 0.38 }

export function rigFor(modelKey: string, sceneRoot: THREE.Object3D, explicit?: Partial<Record<HumanoidBone, string>>): ModelEntry {
  let e = models.get(modelKey)
  if (e) { models.delete(modelKey); models.set(modelKey, e); return e }
  const map = detectBoneMap(sceneRoot, explicit ?? BONE_OVERRIDES[modelKey])
  const miss = missingRequired(map)
  let rig: HumanoidRig | null = null, reason = '', rest: RestPose | null = null
  if (KEEP_OWN_ANIMATION.has(modelKey)) reason = 'Q 版吉祥物比例，套用人類動捕會變形，保留原本動畫'
  else if (miss.length) reason = `缺少人形骨架：${miss.join(', ')}`
  else {
    try {
      rest = restPose(map)
      rig = buildHumanoidRig(sceneRoot, map, HEAD_LIFT[modelKey])
      if (!Number.isFinite(rig.hipHeight) || rig.hipHeight <= 0) { rig = null; reason = '無法量測髖部高度' }
    } catch (err) { reason = `T-pose 推導失敗：${(err as Error).message}` }
  }
  const reach = REACH[modelKey]
  e = { rig, reason, clips: new Map(), ...(rig && rest && reach ? { fit: c => restrainClip(c, sceneRoot, map, rest!, reach) } : {}) }
  models.set(modelKey, e)
  while (models.size > MAX_MODELS) models.delete(models.keys().next().value!)
  return e
}

export function bakedClip(entry: ModelEntry, clipId: string): Promise<THREE.AnimationClip | null> {
  let p = entry.clips.get(clipId)
  if (!p) {
    const meta = clipMeta(clipId)
    p = !entry.rig || !meta ? Promise.resolve(null) : loadPack(meta.pack).then(pack => {
      const c = pack.get(clipId) as PackedClip | undefined
      if (!c) return null
      const baked = bakeClip(c, entry.rig!, `mocap:${clipId}`)
      return entry.fit?.(baked) ?? baked
    }).catch(() => { entry.clips.delete(clipId); return null }) // a lost download may be asked for again
    entry.clips.set(clipId, p)
  }
  return p
}

/** Pause before a clip that failed to load is fetched again. */
const RETRY_MS = 2000

export interface PlayOptions { fade?: number; mode?: 'loop' | 'once' | 'hold'; timeScale?: number }

/**
 * Plays retargeted canonical clips on one character instance. Shares the model's mixer so
 * crossfades between legacy and mocap actions are seamless.
 */
export class HumanoidAnimator {
  readonly entry: ModelEntry
  private actions = new Map<string, THREE.AnimationAction>()
  private current: { id: string; action: THREE.AnimationAction; meta: ReturnType<typeof clipMeta> } | null = null
  private pending = new Set<string>()
  private worldHip = 0
  /** Keeps thigh-parented skirt bones hanging from the pelvis (no cloth physics in game). */
  readonly skirt: SkirtFollow | null
  constructor(readonly mixer: THREE.AnimationMixer, readonly modelKey: string, readonly sceneRoot: THREE.Object3D, explicit?: Partial<Record<HumanoidBone, string>>) {
    giveBonesTheirNames(sceneRoot)
    this.entry = rigFor(modelKey, sceneRoot, explicit)
    this.skirt = this.entry.rig ? new SkirtFollow(sceneRoot, this.entry.rig.map) : null
  }
  get usable() { return !!this.entry.rig }
  get reason() { return this.entry.reason }
  get currentId() { return this.current?.id ?? null }
  get currentAction() { return this.current?.action ?? null }
  /** true when the clip is baked and ready to play synchronously */
  has(id: string) { return this.actions.has(id) }
  preload(ids: Iterable<string>) {
    for (const id of ids) {
      if (this.actions.has(id) || this.pending.has(id)) continue
      this.pending.add(id)
      void bakedClip(this.entry, id).then(clip => {
        if (clip) { this.pending.delete(id); this.actions.set(id, this.mixer.clipAction(clip)) }
        else setTimeout(() => this.pending.delete(id), RETRY_MS) // whoever still wants it asks again then
      })
    }
  }
  play(id: string, o: PlayOptions = {}) {
    const action = this.actions.get(id)
    if (!action) { this.preload([id]); return false }
    const meta = clipMeta(id)
    const mode = o.mode ?? (meta?.loop ? 'loop' : 'once')
    if (this.current?.action === action && action.isRunning()) { if (o.timeScale) action.setEffectiveTimeScale(o.timeScale); return true }
    action.reset()
    action.setLoop(mode === 'loop' ? THREE.LoopRepeat : THREE.LoopOnce, mode === 'loop' ? Infinity : 1)
    action.clampWhenFinished = mode !== 'loop'
    action.setEffectiveTimeScale(o.timeScale ?? 1).setEffectiveWeight(1)
    const fade = o.fade ?? 0.18
    if (this.current && this.current.action !== action) {
      // Phase-match locomotion cycles so feet don't jump when switching walk → run.
      if (meta?.locomotion && this.current.meta?.locomotion && this.current.action.getClip().duration > 0) {
        const phase = (this.current.action.time / this.current.action.getClip().duration) % 1
        action.time = phase * action.getClip().duration
      }
      action.crossFadeFrom(this.current.action, fade, true)
    } else this.fadeOutOthers(action, fade)
    action.play()
    this.current = { id, action, meta }
    return true
  }
  /** Stops all mocap actions (e.g. handing control back to legacy clips). */
  fadeOutOthers(keep: THREE.AnimationAction | null, fade: number) {
    for (const a of this.mixer['_actions'] as THREE.AnimationAction[]) if (a !== keep && a.isRunning()) a.fadeOut(fade)
  }
  release(fade = 0.15) { if (this.current) { this.current.action.fadeOut(fade); this.current = null } }
  /** World-space hip height, measured lazily (characters are scaled after load). */
  hipHeightWorld() {
    if (!this.worldHip && this.entry.rig) { const s = new THREE.Vector3(); this.sceneRoot.getWorldScale(s); this.worldHip = this.entry.rig.hipHeight * s.y }
    return this.worldHip || 1
  }
  /**
   * Locomotion speed sync: playback rate = actual ground speed / clip's own stride speed.
   * Returns the applied timeScale. Falls back to `fallback` when the clip has no speed.
   */
  syncSpeed(groundSpeed: number, fallback: number) {
    const c = this.current; if (!c) return fallback
    let ts = fallback
    if (c.meta?.locomotion && c.meta.speed > 0 && groundSpeed > 0.05) ts = THREE.MathUtils.clamp(groundSpeed / (c.meta.speed * this.hipHeightWorld()), 0.55, 2.2)
    c.action.setEffectiveTimeScale(ts)
    return ts
  }
  dispose() { for (const a of this.actions.values()) { a.stop(); this.mixer.uncacheAction(a.getClip(), this.sceneRoot) } this.actions.clear(); this.current = null }
}
