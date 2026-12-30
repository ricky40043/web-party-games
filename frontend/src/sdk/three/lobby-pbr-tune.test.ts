import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  LOBBY_PBR_ANIMAL_SCALE,
  LOBBY_PBR_ENV_INTENSITY,
  LOBBY_PBR_MAX_METALNESS,
  LOBBY_PBR_MIN_ROUGHNESS,
  tuneLobbyAnimalMaterials,
} from './lobby-pbr-tune'

function makeMesh(mat: THREE.Material | THREE.Material[]) {
  return new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat)
}

describe('lobby-pbr-tune', () => {
  it('僅調整 12 隻原創動物的 MeshStandardMaterial 並維持冪等', () => {
    const ids = Object.keys(LOBBY_PBR_ANIMAL_SCALE)
    expect(ids).toHaveLength(12)
    expect(ids).toEqual(expect.arrayContaining(['bunny', 'pig', 'cat', 'panda', 'bear', 'penguin', 'owl', 'chick', 'otter', 'dino', 'frog', 'fox']))

    const root = new THREE.Group()
    const std = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.25 })
    std.envMapIntensity = 1
    const basic = new THREE.MeshBasicMaterial({ color: 0xffffff })
    root.add(makeMesh(std), makeMesh(basic))

    const changed = tuneLobbyAnimalMaterials(root, 'bunny')
    expect(changed).toBe(1)
    expect(std.envMapIntensity).toBeCloseTo(LOBBY_PBR_ENV_INTENSITY)
    expect(std.roughness).toBeGreaterThanOrEqual(LOBBY_PBR_MIN_ROUGHNESS)
    expect(std.metalness).toBeLessThanOrEqual(LOBBY_PBR_MAX_METALNESS)
    expect(std.color.r).toBeCloseTo(LOBBY_PBR_ANIMAL_SCALE.bunny, 4)
    expect(basic.color.r).toBe(1)

    // 重複呼叫不會疊乘變黑
    expect(tuneLobbyAnimalMaterials(root, 'bunny')).toBe(0)
    expect(std.color.r).toBeCloseTo(LOBBY_PBR_ANIMAL_SCALE.bunny, 4)
  })

  it('支援陣列材質且不影響 naruto / zoro 等非動物角色', () => {
    const narutoRoot = new THREE.Group()
    const matA = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })
    const matB = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.3 })
    narutoRoot.add(makeMesh([matA, matB]))

    expect(tuneLobbyAnimalMaterials(narutoRoot, 'naruto')).toBe(0)
    expect(tuneLobbyAnimalMaterials(narutoRoot, 'zoro')).toBe(0)
    expect(matA.color.r).toBe(1)
    expect(matA.roughness).toBe(0.5)

    // 若用於動物角色則陣列內每個 MeshStandardMaterial 皆會調整
    expect(tuneLobbyAnimalMaterials(narutoRoot, 'pig')).toBe(2)
    expect(matA.color.r).toBeCloseTo(LOBBY_PBR_ANIMAL_SCALE.pig, 4)
    expect(matB.roughness).toBeGreaterThanOrEqual(LOBBY_PBR_MIN_ROUGHNESS)
  })
})
