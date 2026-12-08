import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export const DRAGON_MODEL_URL = '/game-assets/quaternius-dragon/dragon.glb'
export const DRAGON_CLIPS = {
  idle: 'Idle',
  warning: 'Idle',
  breath: 'DragonArmature|DragonArmature|Dragon_Attack2',
  hit: 'DragonArmature|DragonArmature|Dragon_Hit',
  death: 'Death_A',
} as const
type Mode = keyof typeof DRAGON_CLIPS

function disposeModel(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const skeletons = new Set<THREE.Skeleton>()
  root.traverse(obj => {
    if (obj instanceof THREE.SkinnedMesh) skeletons.add(obj.skeleton)
    if (obj instanceof THREE.Mesh) {
      geometries.add(obj.geometry)
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(m)
    }
  })
  skeletons.forEach(s => s.dispose())
  geometries.forEach(g => g.dispose())
  materials.forEach(m => m.dispose())
}

/** Visual rig only. All attack ranges, timing and hit detection remain in DragonLogic. */
export class RiggedDragon {
  readonly root = new THREE.Group()
  readonly clipCount: number
  private mixer: THREE.AnimationMixer
  private action?: THREE.AnimationAction
  private clipName?: string
  private readonly clips: Map<string, THREE.AnimationClip>
  private disposed = false

  private constructor(private model: THREE.Group, clips: THREE.AnimationClip[]) {
    this.clipCount = clips.length
    this.clips = new Map(clips.map(c => [c.name, c]))
    // Pinned source is Y-up and faces +Z. The nose and tail are placed near
    // the original gameplay weak points, not used as collision geometry.
    model.scale.set(2.8, 1.65, 2.7)
    model.position.set(0, -0.21, -1.1)
    model.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return
      obj.castShadow = true
      obj.receiveShadow = true
      if (obj instanceof THREE.SkinnedMesh) obj.frustumCulled = false
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue
        if (m.name === 'Main') m.color.setHex(0x9b3a42)
        if (m.name === 'Wings') m.color.setHex(0xd45038)
        if (m.name === 'Belly') m.color.setHex(0xd6a15c)
        if (m.name === 'Claws') m.color.setHex(0x6f5450)
        if (m.name === 'Eyes') { m.color.setHex(0xffcb66); m.emissive.setHex(0xff691a); m.emissiveIntensity = 0.55 }
      }
    })
    this.root.add(model)
    this.mixer = new THREE.AnimationMixer(model)
    this.update(0, 'idle')
  }

  static async load() {
    const gltf = await new GLTFLoader().loadAsync(DRAGON_MODEL_URL)
    try {
      let skinned = false
      gltf.scene.traverse(obj => { if (obj instanceof THREE.SkinnedMesh) skinned = true })
      const clips = new Set(gltf.animations.map(c => c.name))
      if (!skinned || !Object.values(DRAGON_CLIPS).every(name => clips.has(name))) throw new Error('dragon rig or required clip missing')
      return new RiggedDragon(gltf.scene, gltf.animations)
    } catch (error) {
      disposeModel(gltf.scene)
      throw error
    }
  }

  update(dt: number, mode: Mode) {
    if (this.disposed) return
    const name = DRAGON_CLIPS[mode]
    if (this.clipName !== name) {
      const next = this.mixer.clipAction(this.clips.get(name)!)
      const once = mode === 'death'
      next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1)
      next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity)
      next.clampWhenFinished = once
      next.play()
      if (this.action) next.crossFadeFrom(this.action, 0.12, false)
      this.action = next
      this.clipName = name
    }
    this.mixer.update(Math.min(Math.max(dt, 0), 0.1))
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.model)
    this.root.removeFromParent()
    disposeModel(this.model)
  }
}
