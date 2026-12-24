import { fitStaticProp } from '@/sdk/three/static-props'
import * as THREE from 'three'
import { attachRegalia, bossMaterials } from '@/sdk/three/boss-regalia'
import type { AssetManager } from '@/sdk/three/asset-system'
import type { CastleCrashLogic } from './logic'

const release = 0.42
const ease = THREE.MathUtils.smoothstep

export function spellPose(remaining: number, flash: number, sinceVolley: number) {
  const time = remaining < release ? release - remaining : release + sinceVolley
  const hit = ease(flash, 0, 0.65)
  const cast = ease(time, 0, 0.14) * (1 - ease(time, 0.64, 0.91)) * (1 - hit)
  return { hit, cast, idle: 1 - hit - cast, time }
}

export class Lich {
  private lastRemaining = Infinity
  private sinceVolley = Infinity
  private idle: THREE.AnimationAction
  private hit: THREE.AnimationAction
  private cast: THREE.AnimationAction
  private lights: THREE.MeshStandardMaterial[]

  static async load(assets: AssetManager) {
    const [{ scene, animations }, kit] = await Promise.all([
      assets.loadGltf('boss.skeleton.mage.01'),
      assets.loadGltf('boss.lich.regalia.01'),
    ])
    // Keep the fallback independent until all joints and clips are available.
    const group = fitStaticProp(scene, 4.55)
    attachRegalia(group, kit.scene)
    const hat = group.getObjectByName('Skeleton_Mage_Hat')
    if (hat) hat.visible = false
    return new Lich(group, new THREE.AnimationMixer(scene), animations)
  }

  private constructor(
    readonly group: THREE.Group,
    private mixer: THREE.AnimationMixer,
    clips: THREE.AnimationClip[],
  ) {
    const action = (name: string) => {
      const clip = THREE.AnimationClip.findByName(clips, name)
      if (!clip) throw new Error('Missing mage animation ' + name)
      return mixer.clipAction(clip).play()
    }
    this.idle = action('Idle_Combat')
    this.cast = action('Spellcast_Shoot')
    this.hit = action('Hit_A')
    this.cast.paused = this.hit.paused = true
    this.lights = bossMaterials(group).filter((m) => m.name === 'Pulse' || m.name === 'Glow')
  }

  update(dt: number, now: number, logic: CastleCrashLogic) {
    const enraged = logic.bossHp <= logic.bossMaxHp * 0.5
    const remaining = logic.volleyIn
    this.sinceVolley = remaining > this.lastRemaining ? 0 : this.sinceVolley + dt
    this.lastRemaining = remaining
    const pose = spellPose(remaining, logic.bossHitFlash, this.sinceVolley)
    this.idle.setEffectiveWeight(pose.idle).setEffectiveTimeScale(enraged ? 1.35 : 1)
    this.cast.setEffectiveWeight(pose.cast)
    this.cast.time = Math.min(this.cast.getClip().duration, pose.time)
    this.hit.setEffectiveWeight(pose.hit)
    this.hit.time = (1 - logic.bossHitFlash) * this.hit.getClip().duration
    this.mixer.update(dt)
    const sway = Math.sin(now * (enraged ? 4.2 : 3))
    this.group.position.y = 0.14 + 0.083 * sway + 0.15 * pose.cast - 0.14 * pose.hit
    const lean = -0.064 * Math.sign(logic.bossVx) * (1 - pose.cast) + 0.12 * pose.hit
    this.group.rotation.z = THREE.MathUtils.damp(this.group.rotation.z, lean, 19, dt)
    this.group.rotation.x = 0.12 * ease(this.sinceVolley, 0.03, 0.16) * pose.cast - 0.21 * pose.hit
    for (const m of this.lights) {
      m.emissive.setHex(enraged ? 0xff3711 : 0x48ebff)
      m.color.copy(m.emissive)
      m.emissiveIntensity = 1.35 + 0.21 * sway + 2.8 * pose.cast + pose.hit
    }
    return pose.hit > 0.1 ? 'hit' : pose.cast > 0.1 ? 'cast' : 'idle'
  }

  dispose() {
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.mixer.getRoot())
    this.group.removeFromParent()
  }
}
