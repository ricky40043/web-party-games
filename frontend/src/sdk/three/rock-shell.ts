import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const ROCK_SHELL_ID = 'nature.rock.volcanic_face.01'

/**
 * 這個岩壁是只有正面的掃描：底部在前、頂部往後倒，沒有側面與背面。
 * 從側面看（例如頒獎鏡頭）會變成上寬下尖、斜插在地上的薄片。
 * 把同一片轉四個方向合圍成底寬頂窄的山體，合併成一個網格，不增加繪製次數。
 * 新增的三面用簡化網格：四面都用原始掃描會讓三角形變四倍，沒有顯示卡的電腦會明顯變慢。
 * 正面維持原本的精細度與擺放位置（userData.anchorZ 供 fitStaticProp 對齊），新增的部分只往後長。
 */
export function closeRockShell(root: THREE.Group) {
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  const meshes: THREE.Mesh[] = []
  root.traverse(node => { if ((node as THREE.Mesh).isMesh) meshes.push(node as THREE.Mesh) })
  const source = meshes[0]
  if (!source || meshes.length !== 1 || Array.isArray(source.material)) return
  const face = source.geometry.clone().applyMatrix4(inverse.multiply(source.matrixWorld))
  face.computeBoundingBox()
  const box = face.boundingBox!
  const center = box.getCenter(new THREE.Vector3())
  // 軸心離正面半個寬度，四片的底邊剛好在轉角相接
  const half = (box.max.x - box.min.x) / 2
  const axisZ = box.max.z - half
  face.translate(-center.x, 0, -axisZ)
  const lite = simplify(face)
  const sides = [0, 1, 2, 3].map(i => i ? lite.clone().rotateY(i * Math.PI / 2) : face)
  const geometry = mergeGeometries(sides)
  if (!geometry) return
  geometry.computeBoundingBox()
  const closed = new THREE.Mesh(geometry, source.material)
  closed.name = source.name
  root.clear().add(closed)
  sides.forEach(side => side.dispose())
  lite.dispose()
  source.geometry.dispose()
  root.userData.anchorZ = center.z - axisZ
}

/** 把靠近的頂點併成一點。同一格共用位置所以不會裂開；貼圖座標按區塊分開平均，接縫處才不會糊成一片。 */
function simplify(source: THREE.BufferGeometry, cells = 30): THREE.BufferGeometry {
  const pos = source.getAttribute('position'), index = source.getIndex()
  const box = new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute), size = box.getSize(new THREE.Vector3())
  const min = box.min, cell = Math.max(size.x, size.y, size.z) / cells
  const uv = source.getAttribute('uv') as THREE.BufferAttribute | undefined
  type Sum = { n: number; v: number[]; id: number; spot: Sum }
  const spots = new Map<string, Sum>(), corners = new Map<string, Sum>()
  const names = Object.keys(source.attributes).filter(name => name !== 'position')
  const width = names.reduce((n, name) => n + source.getAttribute(name).itemSize, 0)
  const at = (map: Map<string, Sum>, key: string, length: number, spot?: Sum) => {
    let sum = map.get(key)
    if (!sum) {
      sum = { n: 0, v: new Array(length).fill(0), id: map.size } as unknown as Sum
      sum.spot = spot ?? sum
      map.set(key, sum)
    }
    return sum
  }
  const remap: Sum[] = []
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)]
    const key = `${Math.floor((p[0] - min.x) / cell)},${Math.floor((p[1] - min.y) / cell)},${Math.floor((p[2] - min.z) / cell)}`
    const spot = at(spots, key, 3)
    spot.n++
    p.forEach((value, k) => { spot.v[k] += value })
    const patch = uv ? `${Math.floor(uv.getX(i) * 8)},${Math.floor(uv.getY(i) * 8)}` : ''
    const corner = at(corners, `${key}|${patch}`, width, spot)
    corner.n++
    let k = 0
    for (const name of names) {
      const attribute = source.getAttribute(name)
      for (let j = 0; j < attribute.itemSize; j++) corner.v[k++] += attribute.getComponent(i, j)
    }
    remap.push(corner)
  }
  const list = [...corners.values()]
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(c => c.spot.v.map(value => value / c.spot.n)), 3))
  let offset = 0
  for (const name of names) {
    const { itemSize } = source.getAttribute(name), from = offset
    out.setAttribute(name, new THREE.Float32BufferAttribute(list.flatMap(c => c.v.slice(from, from + itemSize).map(value => value / c.n)), itemSize))
    offset += itemSize
  }
  if (names.includes('normal')) out.normalizeNormals()
  const triangles: number[] = [], count = index?.count ?? pos.count
  for (let i = 0; i < count; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => remap[index ? index.getX(i + k) : i + k])
    if (a.spot !== b.spot && b.spot !== c.spot && a.spot !== c.spot) triangles.push(a.id, b.id, c.id)
  }
  out.setIndex(triangles)
  return out
}
