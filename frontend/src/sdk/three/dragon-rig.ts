import { fitStaticProp } from './static-props'
import * as THREE from 'three'
import type { AssetManager } from './asset-system'
import { attachRegalia, bossMaterials } from './boss-regalia'

export const DRAGON_CLIPS = {
  idle: 'Idle',
  warning: 'Roar',
  breath: 'Attack',
  hit: 'Idle',
  death: 'Idle',
  fly: 'Fly',
  inhale: 'Fly',
  brace: 'Fly',
  fire: 'Fly',
  charge: 'Fly',
  dive: 'Fly',
  rest: 'Idle',
  takeoff: 'Fly',
} as const
type Pose = keyof typeof DRAGON_CLIPS
type Variant = 'temple' | 'crimson' | 'night'

/** Authored clip first, local articulation second. Never feed a posed joint back into the mixer. */
export class DragonRig {
  readonly root = new THREE.Group()
  readonly mouth = new THREE.Object3D()
  readonly clipCount: number
  private readonly mixer: THREE.AnimationMixer
  private readonly actions = new Map<string, THREE.AnimationAction>()
  private readonly joints = new Map<string, { bone: THREE.Object3D; base: THREE.Quaternion }>()
  private readonly gems: THREE.MeshStandardMaterial[] = []
  private action?: THREE.AnimationAction
  private pose?: Pose
  private elapsed = 0
  private clock = 0
  private heat = 0
  private bend = 0
  private turn = 0
  private sweep = 0
  private lift = 0
  private jaw = 0

  static async load(assets: AssetManager, variant: Variant) {
    const [model, kit] = await Promise.all([
      assets.loadGltf('boss.dragon.shadow.01'),
      assets.loadGltf('boss.wyrm.regalia.01'),
    ])
    return new DragonRig(model.scene, model.animations, variant, kit.scene)
  }

  constructor(
    private model: THREE.Group,
    clips: THREE.AnimationClip[],
    variant: Variant,
    kit?: THREE.Group,
  ) {
    this.clipCount = clips.length
    this.mixer = new THREE.AnimationMixer(model)
    for (const name of new Set(Object.values(DRAGON_CLIPS))) {
      const clip = THREE.AnimationClip.findByName(clips, name)
      if (!clip) throw new Error('Missing dragon clip ' + name)
      const action = this.mixer.clipAction(clip)
      if (name === 'Roar' || name === 'Attack') {
        action.setLoop(THREE.LoopOnce, 1)
        action.clampWhenFinished = true
      }
      this.actions.set(name, action)
    }
    model.traverse((o) => {
      if (o instanceof THREE.Bone) this.joints.set(o.name, { bone: o, base: o.quaternion.clone() })
    })
    const required = [
      'Head',
      'Jaw',
      'Wing_Arm_L',
      'Wing_Arm_R',
      ...Array.from({ length: 4 }, (_, i) => 'Neck' + (i + 1)),
      ...Array.from({ length: 7 }, (_, i) => 'Tail' + (i + 1)),
    ]
    for (const name of required) {
      if (!this.joints.has(name)) throw new Error('Missing dragon joint ' + name)
    }
    this.mouth.position.set(0, 0.015, 0.536)
    this.joints.get('Jaw')!.bone.add(this.mouth)
    if (variant === 'temple') {
      model.scale.setScalar(1.23)
      model.position.z = 0.55
      const rim = new THREE.PointLight(0x91bdff, 107, 10)
      rim.position.set(-2, 6, -2.2)
      this.root.add(model, rim)
    } else {
      // Keep the original flight scale and anchor independent of the crown and tail blade.
      const group = fitStaticProp(model, variant === 'night' ? 3.6 : 5.2)
      if (variant === 'night') {
        group.position.set(-1, -0.45, 0)
        group.rotation.y = Math.PI / 2
      } else group.position.set(0, -1.1, -1.95)
      this.root.add(group)
    }
    if (kit) attachRegalia(model, kit)
    const accent = { temple: 0xc288ff, crimson: 0xff8d23, night: 0x47e9ff }[variant]
    for (const m of bossMaterials(model)) {
      if (['Pulse', 'Eye_Violet', 'Glow_Violet'].includes(m.name)) {
        m.color.setHex(accent)
        m.emissive.setHex(accent)
        this.gems.push(m)
      }
      if (variant === 'crimson' && ['Scales', 'Plates', 'Membrane_Torn'].includes(m.name)) {
        m.color.setRGB(2.8, 0.41, 0.27)
        m.emissive.setHex(m.name === 'Membrane_Torn' ? 0xb63a12 : 0x8c1616)
        m.emissiveIntensity = 0.41
      }
      if (variant !== 'crimson' && m.name === 'Membrane_Torn') {
        m.emissive.setHex(0x322166)
        m.emissiveIntensity = variant === 'temple' ? 0.36 : 0.55
      }
    }
  }

  update(dt: number, pose: Pose, progress = 1, aim = 0) {
    const delta = Math.max(0, dt)
    if (this.pose !== pose) {
      this.elapsed = 0
      this.pose = pose
    }
    this.elapsed += delta
    this.clock += delta
    for (const { bone, base } of this.joints.values()) bone.quaternion.copy(base)
    const next = this.actions.get(DRAGON_CLIPS[pose])!
    if (this.action !== next) {
      next.reset().setEffectiveWeight(1).play()
      if (this.action) next.crossFadeFrom(this.action, 0.13, false)
      this.action = next
    }
    const p = THREE.MathUtils.smoothstep(progress, 0, 1)
    const wind = pose === 'inhale' || pose === 'warning' ? p : 0
    const spit = pose === 'fire' || pose === 'breath' ? 1 : 0
    const tuck = pose === 'brace' ? p * 0.62 : pose === 'charge' || pose === 'dive' ? 1 : 0
    const down = pose === 'death' ? THREE.MathUtils.smoothstep(this.elapsed, 0, 1.08) : 0
    const recoil = pose === 'hit' ? Math.sin(Math.min(1, this.elapsed / 0.35) * Math.PI) : 0
    const rest = pose === 'rest' ? 1 : 0
    const speed =
      pose === 'breath'
        ? next.getClip().duration / 0.8
        : pose === 'takeoff'
          ? 1.65
          : pose === 'rest'
            ? 0.52
            : 1 - 0.7 * tuck
    next.setEffectiveTimeScale(speed * (1 - down))
    this.mixer.update(delta)
    for (const { bone, base } of this.joints.values()) base.copy(bone.quaternion)
    this.heat = THREE.MathUtils.damp(this.heat, Math.max(wind, spit, tuck), 15, delta)
    for (const m of this.gems) m.emissiveIntensity = 1.1 + this.heat * (1.9 + 0.36 * Math.sin(this.clock * 17))
    const damp = THREE.MathUtils.damp
    this.bend = damp(
      this.bend,
      -0.23 * wind + 0.26 * spit + 0.24 * tuck + 0.62 * rest + 0.94 * down - 0.31 * recoil,
      19,
      delta,
    )
    this.turn = damp(this.turn, aim, 12, delta)
    this.lift = damp(this.lift, 0.16 * wind - 0.44 * tuck - 0.32 * rest - 0.48 * down + 0.19 * recoil, 18, delta)
    this.sweep = damp(this.sweep, 0.37 * tuck + 0.26 * rest, 18, delta)
    this.jaw = damp(this.jaw, 0.12 * wind + 0.37 * spit + 0.13 * rest, 28, delta)
    for (let i = 1; i <= 4; i++) {
      const neck = this.joints.get('Neck' + i)!.bone
      neck.rotateX(this.bend * 0.25)
      neck.rotateY(this.turn * 0.21)
    }
    this.joints.get('Head')!.bone.rotateX(this.bend * 0.31)
    this.joints.get('Jaw')!.bone.rotateX(this.jaw)
    for (const d of [-1, 1]) {
      const wing = this.joints.get(d === 1 ? 'Wing_Arm_L' : 'Wing_Arm_R')!.bone
      wing.rotateZ(d * this.lift)
      wing.rotateY(d * this.sweep)
    }
    for (let i = 1; i <= 7; i++) {
      this.joints.get('Tail' + i)!.bone.rotateY(0.043 * Math.sin(this.clock * 3 - i * 0.59) * (1 - tuck) * (1 - down))
    }
    this.root.position.y = damp(this.root.position.y, -0.53 * down - 0.34 * rest - 0.1 * recoil, 18, delta)
    this.root.rotation.z = 0.51 * down + 0.075 * recoil
  }

  dispose() {
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.model)
    this.root.removeFromParent()
  }
}
