import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// The original user-supplied GLB is stored as byte-exact parts to accommodate
// the GitHub upload transport. No mesh, texture or animation re-encoding.
export const DRAGON_ASSET_ID = 'vinish-shadow-dragon'
export const DRAGON_PART_URLS = Array.from({ length: 7 }, (_, i) => '/game-assets/shadow-dragon/part-' + i + '.bin')
export const DRAGON_BYTES = 3825128
export const DRAGON_SHA256 = 'd07a7f1cb81e7bc0a3093ebb7b6f380225565151bcce502c21ccbc87bcefb321'
export const DRAGON_CLIPS = { idle: 'Idle', warning: 'Roar', breath: 'Attack', hit: 'Idle', death: 'Idle' } as const
type Mode = keyof typeof DRAGON_CLIPS

async function loadDragonBytes(): Promise<ArrayBuffer> {
  const parts = await Promise.all(DRAGON_PART_URLS.map(async url => {
    const response = await fetch(url)
    if (!response.ok) throw new Error('dragon asset part unavailable: ' + url)
    return new Uint8Array(await response.arrayBuffer())
  }))
  const result = new Uint8Array(DRAGON_BYTES)
  let offset = 0
  for (const [i, part] of parts.entries()) {
    const expected = i < 6 ? 600000 : 225128
    if (part.length !== expected) throw new Error('wrong dragon part length')
    result.set(part, offset)
    offset += part.length
  }
  if (offset !== DRAGON_BYTES) throw new Error('wrong dragon byte count')
  const view = new DataView(result.buffer)
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(8, true) !== DRAGON_BYTES) throw new Error('invalid dragon GLB')
  // In secure browser contexts also verify the original SHA before parsing.
  if (globalThis.crypto?.subtle) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', result.buffer))
    const hex = Array.from(digest, x => x.toString(16).padStart(2, '0')).join('')
    if (hex !== DRAGON_SHA256) throw new Error('dragon SHA256 mismatch')
  }
  return result.buffer
}

function disposeModel(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const skeletons = new Set<THREE.Skeleton>()
  const textures = new Set<THREE.Texture>()
  root.traverse(obj => {
    if (obj instanceof THREE.SkinnedMesh) skeletons.add(obj.skeleton)
    if (obj instanceof THREE.Mesh) {
      geometries.add(obj.geometry)
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(m)
    }
  })
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value)
    material.dispose()
  }
  textures.forEach(t => t.dispose())
  skeletons.forEach(s => s.dispose())
  geometries.forEach(g => g.dispose())
}

/** Visual rig only. All attack ranges, timing and hit detection remain in DragonLogic. */
export class RiggedDragon {
  readonly root = new THREE.Group()
  readonly clipCount: number
  private mixer: THREE.AnimationMixer
  private action?: THREE.AnimationAction
  private clipName?: string
  private mode?: Mode
  private modeTime = 0
  private readonly clips: Map<string, THREE.AnimationClip>
  private disposed = false

  private constructor(private model: THREE.Group, clips: THREE.AnimationClip[]) {
    this.clipCount = clips.length
    this.clips = new Map(clips.map(c => [c.name, c]))
    // Source is Y-up / +Z forward. Uniform scaling retains original proportions.
    // The head, wings and tail are near the original gameplay weak-point circles.
    model.scale.setScalar(1.23)
    model.position.set(0, 0, 0.55)
    model.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return
      obj.castShadow = true
      obj.receiveShadow = true
      if (obj instanceof THREE.SkinnedMesh) obj.frustumCulled = false
      // Keep the creator's original black/violet PBR materials and textures.
    })
    this.root.add(model)
    this.mixer = new THREE.AnimationMixer(model)
    this.update(0, 'idle')
  }

  static async load() {
    const gltf = await new GLTFLoader().parseAsync(await loadDragonBytes(), '')
    try {
      let skinned = false
      gltf.scene.traverse(obj => { if (obj instanceof THREE.SkinnedMesh) skinned = true })
      const clips = new Set(gltf.animations.map(c => c.name))
      if (!skinned || !['Idle','Walk','Fly','Roar','Attack'].every(name => clips.has(name))) throw new Error('shadow dragon rig or clip missing')
      return new RiggedDragon(gltf.scene, gltf.animations)
    } catch (error) {
      disposeModel(gltf.scene)
      throw error
    }
  }

  update(dt: number, mode: Mode) {
    if (this.disposed) return
    const delta = Math.min(Math.max(dt, 0), 0.1)
    if (this.mode !== mode) { this.mode = mode; this.modeTime = 0 }
    this.modeTime += delta
    const name = DRAGON_CLIPS[mode]
    if (this.clipName !== name) {
      const next = this.mixer.clipAction(this.clips.get(name)!)
      next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1)
      next.setLoop(THREE.LoopRepeat, Infinity)
      next.clampWhenFinished = false
      next.play()
      if (this.action) next.crossFadeFrom(this.action, 0.12, false)
      this.action = next
      this.clipName = name
    }
    // Original asset has no Hit or Death clips. Recoil and collapse are
    // visual procedural transforms, not invented source animations.
    const collapse = mode === 'death' ? Math.min(1, this.modeTime / 1.1) : 0
    const recoil = mode === 'hit' ? Math.sin(this.modeTime * 42) * Math.max(0, 1 - this.modeTime / .35) : 0
    this.root.position.set(recoil * .13, -collapse * .55, 0)
    this.root.rotation.z = collapse * 1.12 + recoil * .025
    this.mixer.update(mode === 'death' ? delta * (1 - collapse) : delta)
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
