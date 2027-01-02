import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import catalog from './static-props.json'

export const STATIC_PROPS = new Map(catalog.map(entry => [entry.id, entry]))

/** Normalize a visual prop only; physics coordinates remain owned by the game. */
export function fitStaticProp(model: THREE.Object3D, height: number): THREE.Group {
  const group = new THREE.Group()
  group.add(model)
  const bounds = new THREE.Box3().setFromObject(model)
  const size = bounds.getSize(new THREE.Vector3())
  if (bounds.isEmpty() || !Number.isFinite(size.y) || size.y <= 0 || !Number.isFinite(height) || height <= 0) throw new Error('invalid prop bounds')
  const center = bounds.getCenter(new THREE.Vector3())
  // 模型補了背面後，仍以原本正面那一片的中心對齊
  if (typeof model.userData.anchorZ === 'number') center.z = model.position.z + model.userData.anchorZ
  model.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z))
  group.scale.setScalar(height / size.y)
  return group
}

function disposeModels(roots: Iterable<THREE.Object3D>) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  for (const root of roots) root.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return
    geometries.add(obj.geometry)
    for (const material of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(material)
  })
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value)
    material.dispose()
  }
  textures.forEach(texture => texture.dispose())
  geometries.forEach(geometry => geometry.dispose())
}

/** Per-scene static GLB library; concurrent requests share one template.
 * Clones share immutable GPU resources. Remove the owned root before engine disposal. */
export class StaticPropLibrary {
  readonly root = new THREE.Group()
  private readonly pending = new Map<string, Promise<THREE.Group>>()
  private readonly templates = new Set<THREE.Group>()
  private disposed = false

  private load(id: string): Promise<THREE.Group> {
    if (this.disposed) return Promise.reject(new Error('prop library disposed'))
    const entry = STATIC_PROPS.get(id)
    if (!entry) return Promise.reject(new Error('unknown prop: ' + id))
    const existing = this.pending.get(id)
    if (existing) return existing
    const job = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(entry.url).then(gltf => {
      if (this.disposed) { disposeModels([gltf.scene]); throw new Error('prop library disposed') }
      this.templates.add(gltf.scene)
      return gltf.scene
    }).catch(error => {
      this.pending.delete(id)
      throw error
    })
    this.pending.set(id, job)
    return job
  }

  async place(id: string, placements: readonly { x: number; z: number; height: number; y?: number; rotation?: number }[]) {
    const template = await this.load(id)
    if (this.disposed) throw new Error('prop library disposed')
    const batch = new THREE.Group()
    for (const p of placements) {
      const prop = fitStaticProp(template.clone(true), p.height)
      prop.position.set(p.x, p.y ?? 0, p.z)
      prop.rotation.y = p.rotation ?? 0
      prop.traverse(obj => { if (obj instanceof THREE.Mesh) { obj.castShadow = true; obj.receiveShadow = true } })
      batch.add(prop)
    }
    this.root.add(batch)
    return batch
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.root.removeFromParent()
    this.root.clear()
    disposeModels(this.templates)
    this.templates.clear()
    this.pending.clear()
  }
}
