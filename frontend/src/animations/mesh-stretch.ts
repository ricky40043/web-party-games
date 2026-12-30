/**
 * Test support: how badly a character's surface is torn apart by a pose. Loads the real GLB (geometry, skin weights,
 * own clips; no textures) and skins it in plain JS, so it runs in Node without a browser.
 */
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { giveBonesTheirNames } from './core/humanoid'

export async function loadGlb(path: string): Promise<{ root: THREE.Object3D; clips: THREE.AnimationClip[] }> {
  const file = readFileSync(path), n = file.readUInt32LE(12)
  const json = JSON.parse(file.toString('utf8', 20, 20 + n))
  for (const k of ['images', 'textures', 'samplers', 'materials']) delete json[k]
  for (const m of json.meshes) for (const p of m.primitives) delete p.material
  for (const k of ['extensionsUsed', 'extensionsRequired']) if (json[k]) json[k] = json[k].filter((e: string) => /meshopt|quantization/.test(e))
  let text = Buffer.from(JSON.stringify(json)); text = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 0x20)])
  const head = Buffer.from(file.subarray(0, 20)), rest = file.subarray(20 + n)
  head.writeUInt32LE(text.length, 12); head.writeUInt32LE(20 + text.length + rest.length, 8)
  const out = Buffer.concat([head, text, rest])
  // GLTFLoader checks `instanceof ArrayBuffer`, which a Node Buffer's memory fails under jsdom.
  const data = new ArrayBuffer(out.length); new Uint8Array(data).set(out)
  await MeshoptDecoder.ready
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '')
  gltf.scene.traverse(o => { if ((o as THREE.Mesh).isMesh) o.userData.source = gltf.parser.associations.get(o) })
  giveBonesTheirNames(gltf.scene)
  gltf.scene.updateMatrixWorld(true)
  return { root: gltf.scene, clips: gltf.animations }
}

interface Part { mesh: THREE.SkinnedMesh; verts: Int32Array; tris: Int32Array; rest: Float32Array; at: Float32Array }
export interface Stretch { /** Share of the body surface (0–1) in triangles with an edge more than `limit` times its rest length. */ torn: number; /** Bounding box compared with the rest pose. */ height: number; width: number }

export class StretchMeter {
  private readonly parts: Part[] = []
  private readonly area: number
  private readonly size = new THREE.Vector3()
  constructor(readonly root: THREE.Object3D, readonly limit = 2, maxTriangles = 12000) {
    const meshes: THREE.SkinnedMesh[] = []
    root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh) })
    const total = meshes.reduce((s, m) => s + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0), step = Math.max(1, Math.ceil(total / maxTriangles))
    for (const mesh of meshes) {
      const g = mesh.geometry, count = (g.index?.count ?? g.attributes.position.count) / 3, slot = new Map<number, number>(), verts: number[] = [], tris: number[] = []
      for (let t = 0; t < count; t += step) for (let k = 0; k < 3; k++) {
        const v = g.index ? g.index.getX(t * 3 + k) : t * 3 + k
        let s = slot.get(v); if (s === undefined) { s = verts.length; slot.set(v, s); verts.push(v) }
        tris.push(s)
      }
      this.parts.push({ mesh, verts: Int32Array.from(verts), tris: Int32Array.from(tris), rest: new Float32Array(verts.length * 3), at: new Float32Array(verts.length * 3) })
    }
    this.skin(); this.box().getSize(this.size)
    let area = 0
    for (const p of this.parts) { p.rest.set(p.at); for (let t = 0; t < p.tris.length; t += 3) area += triArea(p.rest, p.tris, t) }
    this.area = area
  }
  private skin() {
    this.root.updateMatrixWorld(true)
    const v = new THREE.Vector3()
    for (const p of this.parts) {
      p.mesh.skeleton.update()
      for (let i = 0; i < p.verts.length; i++) {
        v.fromBufferAttribute(p.mesh.geometry.attributes.position as THREE.BufferAttribute, p.verts[i])
        p.mesh.applyBoneTransform(p.verts[i], v).applyMatrix4(p.mesh.matrixWorld).toArray(p.at, i * 3)
      }
    }
  }
  private box() { const b = new THREE.Box3(), v = new THREE.Vector3(); for (const p of this.parts) for (let i = 0; i < p.at.length; i += 3) b.expandByPoint(v.fromArray(p.at, i)); return b }
  /** Measures the pose the skeleton is in now. */
  measure(): Stretch {
    this.skin()
    let torn = 0
    for (const p of this.parts) for (let t = 0; t < p.tris.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = p.tris[t + k], b = p.tris[t + (k + 1) % 3]
      if (dist(p.at, a, b) > this.limit * dist(p.rest, a, b) + this.size.y * 0.01) { torn += triArea(p.at, p.tris, t); break }
    }
    const s = this.box().getSize(new THREE.Vector3())
    return { torn: torn / this.area, height: s.y / this.size.y, width: s.x / this.size.x }
  }
  /** Worst value of each over a clip, sampled at `samples` moments. */
  clip(clip: THREE.AnimationClip, samples = 6): Stretch {
    const mixer = new THREE.AnimationMixer(this.root), out: Stretch = { torn: 0, height: 1, width: 1 }
    mixer.clipAction(clip).play()
    for (let i = 0; i < samples; i++) {
      mixer.setTime(clip.duration * (i + 0.5) / samples)
      const m = this.measure(); out.torn = Math.max(out.torn, m.torn); out.height = Math.min(out.height, m.height); out.width = Math.max(out.width, m.width)
    }
    mixer.stopAllAction(); mixer.uncacheRoot(this.root)
    return out
  }
}
function dist(p: Float32Array, a: number, b: number) { return Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]) }
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3()
function triArea(p: Float32Array, tris: Int32Array, t: number) { A.fromArray(p, tris[t] * 3); B.fromArray(p, tris[t + 1] * 3); C.fromArray(p, tris[t + 2] * 3); return B.sub(A).cross(C.sub(A)).length() / 2 }
