import fs from 'node:fs'
import path from 'node:path'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { AssetManager } from './asset-system'

const ID = 'nature.rock.volcanic_face.01'
const DIR = path.resolve(__dirname, '../../../public/game-assets/nature/rock_face_01')

/** 直接讀正式素材的頂點與三角形（不載貼圖） */
function rawRock(): THREE.Group {
  const g = JSON.parse(fs.readFileSync(path.join(DIR, 'rock_face_01_2k.gltf'), 'utf8'))
  const file = fs.readFileSync(path.join(DIR, 'rock_face_01.bin'))
  const bin = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer
  const prim = g.meshes[0].primitives[0]
  const start = (i: number) => (g.bufferViews[g.accessors[i].bufferView].byteOffset ?? 0) + (g.accessors[i].byteOffset ?? 0)
  const pos = prim.attributes.POSITION, idx = prim.indices
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, start(pos), g.accessors[pos].count * 3), 3))
  const Index = g.accessors[idx].componentType === 5123 ? Uint16Array : Uint32Array
  geometry.setIndex(new THREE.BufferAttribute(new Index(bin, start(idx), g.accessors[idx].count), 1))
  return new THREE.Group().add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial()))
}

async function place(height = 15) {
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue({ scene: rawRock(), animations: [] } as unknown as GLTF)
  const batch = await new AssetManager('detailed').placeModel(ID, [{ x: 0, y: 0, z: 0, height }])
  batch.updateMatrixWorld(true)
  const mesh = batch.getObjectByProperty('isMesh', true) as THREE.Mesh
  const p = mesh.geometry.getAttribute('position'), points: THREE.Vector3[] = []
  for (let i = 0; i < p.count; i++) points.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld))
  return { batch, points }
}

/** 從某個水平方向看過去，某段高度的左右範圍 */
function span(points: THREE.Vector3[], angle: number, from: number, to: number) {
  const us = points.filter(p => p.y >= from && p.y <= to).map(p => p.x * Math.cos(angle) - p.z * Math.sin(angle))
  return { min: Math.min(...us), max: Math.max(...us), width: Math.max(...us) - Math.min(...us) }
}

describe('岩壁模型四面合圍，任何角度都是寬面著地', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('每 15 度看一圈：底部不比上半部窄，且頂端落在底部範圍內', async () => {
    const { points } = await place()
    for (let deg = 0; deg < 360; deg += 15) {
      const a = deg * Math.PI / 180
      const foot = span(points, a, 0, 4), upper = span(points, a, 7.5, 15)
      expect(foot.width, `${deg} 度底寬`).toBeGreaterThan(18)
      expect(foot.width, `${deg} 度`).toBeGreaterThanOrEqual(upper.width * 0.98)
      expect(upper.min, `${deg} 度`).toBeGreaterThan(foot.min - 1)
      expect(upper.max, `${deg} 度`).toBeLessThan(foot.max + 1)
    }
  })

  it('正面位置與高度不變，只往後長，不會擠進場內；每塊仍只有一個網格', async () => {
    const { batch, points } = await place()
    const box = new THREE.Box3().setFromPoints(points)
    const raw = new THREE.Box3().setFromObject(rawRock()), size = raw.getSize(new THREE.Vector3())
    const scale = 15 / size.y
    expect(box.min.y).toBeCloseTo(0, 3)
    expect(box.max.y).toBeCloseTo(15, 3)
    expect(box.max.z).toBeCloseTo(size.z / 2 * scale, 3)
    expect(box.min.z).toBeLessThan(-size.z / 2 * scale)
    let meshes = 0
    batch.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes++ })
    expect(meshes).toBe(1)
  })

  it('加厚不會讓三角形變好幾倍，慢電腦才畫得動', async () => {
    const { batch } = await place()
    const mesh = batch.getObjectByProperty('isMesh', true) as THREE.Mesh
    const raw = rawRock().children[0] as THREE.Mesh
    const ratio = mesh.geometry.getIndex()!.count / raw.geometry.getIndex()!.count
    expect(ratio).toBeGreaterThan(1.05)
    expect(ratio).toBeLessThan(1.4)
  })
})
