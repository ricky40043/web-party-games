import * as THREE from 'three'

/**
 * 12 隻原創動物採 Blender PBR（MeshStandardMaterial）受光材質；
 * 大廳固定打光強度達 4.2（HemisphereLight 2.0 + DirectionalLight 2.2）且疊加 HDRI 環境反射，
 * 會把淺色毛皮／衣服照到過曝泛白。這裡僅針對大廳實例壓低環境反射與線性反照率，
 * 不動其他不受光角色、預覽台、遊戲內與總頒獎台。
 */
export const LOBBY_PBR_ANIMAL_SCALE: Readonly<Record<string, number>> = {
  bunny: 0.38,
  pig: 0.4,
  cat: 0.44,
  panda: 0.44,
  chick: 0.46,
  bear: 0.56,
  penguin: 0.56,
  owl: 0.56,
  frog: 0.56,
  fox: 0.56,
  otter: 0.56,
  dino: 0.56,
}

export const LOBBY_PBR_ENV_INTENSITY = 0.08
export const LOBBY_PBR_MIN_ROUGHNESS = 0.9
export const LOBBY_PBR_MAX_METALNESS = 0.04

/**
 * 對大廳內的 12 隻原創動物 PBR 材質做冪等防過曝微調，回傳實際調整的材質數。
 * 跳過不受光的 MeshBasicMaterial、非動物角色與已調整過的材質（避免重複疊乘變黑）。
 */
export function tuneLobbyAnimalMaterials(root: THREE.Object3D, characterId: string): number {
  const scale = LOBBY_PBR_ANIMAL_SCALE[characterId]
  if (scale === undefined) return 0
  let count = 0
  const seen = new Set<THREE.Material>()
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const m of mats) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue
      if (seen.has(m) || m.userData?.lobbyPbrTuned) continue
      seen.add(m)
      m.envMapIntensity = LOBBY_PBR_ENV_INTENSITY
      m.roughness = Math.max(m.roughness ?? 0.5, LOBBY_PBR_MIN_ROUGHNESS)
      m.metalness = Math.min(m.metalness ?? 0, LOBBY_PBR_MAX_METALNESS)
      m.color.multiplyScalar(scale)
      m.userData = { ...m.userData, lobbyPbrTuned: true }
      m.needsUpdate = true
      count++
    }
  })
  return count
}
