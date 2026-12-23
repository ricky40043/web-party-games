import * as THREE from 'three'

/** Parts are authored relative to their joints. GLTFLoader strips dots from hand.l / hand.r. */
export function attachRegalia(model: THREE.Object3D, kit: THREE.Group) {
  const mounts = kit.children.map((part) => {
    const name = part.name.replace('hand_', 'hand')
    const bone = model.getObjectByName(name)
    if (!(bone instanceof THREE.Bone)) throw new Error('Missing boss joint: ' + name)
    return { part, bone }
  })
  for (const { part, bone } of mounts) {
    part.name = 'Regalia_' + part.name
    bone.add(part)
  }
}

export function bossMaterials(root: THREE.Object3D) {
  const materials = new Set<THREE.MeshStandardMaterial>()
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    o.castShadow = o.receiveShadow = true
    if (o instanceof THREE.SkinnedMesh) o.frustumCulled = false
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m instanceof THREE.MeshStandardMaterial) materials.add(m)
    }
  })
  return [...materials]
}
