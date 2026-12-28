import * as THREE from 'three'

/** 遠近下限／上限：1 是舊的固定距離；窄面板遇到地圖對角才會用到大於 1。 */
export const NEAR = 0.5
export const FAR = 1.6
/** 車與目標要留在面板中央這個比例內，上下還要留給提示文字。 */
const FIT_X = 0.8
const FIT_Y = 0.72

export interface TaxiShot {
  x: number
  z: number
  k: number
}

/** 寬面板用斜視角，窄面板俯角較大（街道填滿高度、屋頂少擋路）。 */
export function placeTaxiCamera(camera: THREE.PerspectiveCamera, shot: TaxiShot) {
  const tall = camera.aspect < 1.4
  camera.position.set(shot.x, (tall ? 24 : 13.6) * shot.k, shot.z + (tall ? 9.8 : 9.6) * shot.k)
  camera.lookAt(shot.x, 0.2, shot.z + 0.1)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

/** 對準車與目前目標的中點，選擇兩者（含車頂角色）都在畫面內的最近距離。 */
export function fitTaxiShot(camera: THREE.PerspectiveCamera, cab: { x: number; z: number }, target: { x: number; z: number }): TaxiShot {
  const shot = { x: (cab.x + target.x) / 2, z: (cab.z + target.z) / 2, k: NEAR }
  const p = new THREE.Vector3()
  for (; shot.k < FAR; shot.k += 0.05) {
    placeTaxiCamera(camera, shot)
    if (
      [cab, target].every((o) =>
        [0, 2.6].every((y) => {
          p.set(o.x, y, o.z).project(camera)
          return Math.abs(p.x) <= FIT_X && Math.abs(p.y) <= FIT_Y
        }),
      )
    )
      return shot
  }
  shot.k = FAR
  return shot
}
