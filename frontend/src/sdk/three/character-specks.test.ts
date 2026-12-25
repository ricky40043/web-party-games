import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { removeCharacterSpecks } from './character-model'

// 貼圖上的黑色墨線若沒有 mipmap，在大螢幕的距離下會變成角色身上的小黑點。
function model() {
  const texture = new THREE.Texture()
  texture.minFilter = THREE.NearestFilter
  texture.magFilter = THREE.NearestFilter
  texture.generateMipmaps = false
  const skin = new THREE.MeshBasicMaterial({ map: texture, color: 0x000000 })
  const outline = new THREE.MeshBasicMaterial({ color: 0x000000 })
  const cloth = new THREE.MeshBasicMaterial({ color: 0x336699 })
  const root = new THREE.Group()
  root.add(new THREE.Mesh(new THREE.BufferGeometry(), [skin, outline]), new THREE.Mesh(new THREE.BufferGeometry(), cloth))
  return { root, texture, skin, outline, cloth }
}

describe('removeCharacterSpecks', () => {
  it('縮小時一律使用 mipmap，放大方式不變，描邊預設不動', () => {
    const m = model(), version = m.texture.version
    removeCharacterSpecks(m.root)
    expect(m.texture.minFilter).toBe(THREE.LinearMipmapLinearFilter)
    expect(m.texture.generateMipmaps).toBe(true)
    expect(m.texture.anisotropy).toBeGreaterThan(1)
    expect(m.texture.version).toBeGreaterThan(version)
    expect(m.texture.magFilter).toBe(THREE.NearestFilter)
    expect(m.outline.color.getHex()).toBe(0)
  })
  it('ink 只改沒有貼圖的純黑描邊殼', () => {
    const m = model()
    removeCharacterSpecks(m.root, 0xc4c0d4)
    expect(m.outline.color.getHex()).toBe(0xc4c0d4)
    expect(m.skin.color.getHex()).toBe(0)
    expect(m.cloth.color.getHex()).toBe(0x336699)
  })
})
