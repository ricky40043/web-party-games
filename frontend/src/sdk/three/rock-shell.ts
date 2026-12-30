import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const ROCK_SHELL_ID = 'nature.rock.volcanic_face.01'

/**
 * 這個岩壁是只有正面的掃描：底部在前、頂部往後倒，沒有側面與背面。
 * 從側面看（例如頒獎鏡頭）會變成上寬下尖、斜插在地上的薄片。
 * 把同一片轉四個方向合圍成底寬頂窄的山體，合併成一個網格，不增加繪製次數。
 * 正面維持原本的擺放位置（userData.anchorZ 供 fitStaticProp 對齊），新增的部分只往後長。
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
  const sides = [0, 1, 2, 3].map(i => i ? face.clone().rotateY(i * Math.PI / 2) : face)
  const geometry = mergeGeometries(sides)
  if (!geometry) return
  geometry.computeBoundingBox()
  const closed = new THREE.Mesh(geometry, source.material)
  closed.name = source.name
  root.clear().add(closed)
  sides.forEach(side => side.dispose())
  source.geometry.dispose()
  root.userData.anchorZ = center.z - axisZ
}
