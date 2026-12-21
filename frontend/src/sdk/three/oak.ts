import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// The registered oak has 198 static parts sharing two materials. Bake once
// in the root's coordinates so all instances can share the two buffers.
export function batchOak(root: THREE.Group) {
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>()
  let supported = true
  root.traverse(node => {
    const obj = node as THREE.Mesh
    if (!obj.isMesh) return
    if (Array.isArray(obj.material) || (obj as THREE.SkinnedMesh).isSkinnedMesh || obj.morphTargetInfluences) {
      supported = false
      return
    }
    const list = parts.get(obj.material) ?? []
    list.push(obj.geometry.clone().applyMatrix4(inverse.clone().multiply(obj.matrixWorld)))
    parts.set(obj.material, list)
  })
  if (!supported || !parts.size) return
  const meshes: THREE.Mesh[] = []
  for (const [material, list] of parts) {
    const geometry = mergeGeometries(list)
    if (!geometry) return
    meshes.push(new THREE.Mesh(geometry, material))
  }
  root.clear().add(...meshes)
}

export function attachOaks(trees: THREE.Object3D[], batch: THREE.Group) {
  // Keep the original parent for scrolling, podium visibility and local scale.
  const models = batch.children.slice()
  trees.forEach((tree, i) => {
    if (!models[i]) return
    tree.children.forEach(child => { if ((child as THREE.Mesh).isMesh) child.visible = false })
    tree.add(models[i])
  })
}
