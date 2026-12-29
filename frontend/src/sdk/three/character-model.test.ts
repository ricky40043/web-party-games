import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import {
  AnimatedCharacterModel,
  REQUIRED_CLIPS,
  UNLIT_OVERRIDE_BRIGHTNESS,
  UNLIT_OVERRIDE_CHARACTERS,
  applyUnlitCharacterOverride,
  hasApprovedModel,
  normalizeCharacterModel,
  removeCharacterSpecks,
} from './character-model'

describe('production character asset pipeline',()=>{
  it('does not claim an unapproved model exists',()=>{expect(hasApprovedModel('__not_a_character__')).toBe(false);expect(hasApprovedModel('constructor')).toBe(false)})
  it('normalizes height, orientation and floor contact',()=>{
    const model=new THREE.Group()
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(1,4,1),new THREE.MeshBasicMaterial())
    mesh.position.set(3,4,5);model.add(mesh)
    const root=normalizeCharacterModel(model,'+X')
    const bounds=new THREE.Box3().setFromObject(root)
    expect(bounds.min.y).toBeCloseTo(0)
    expect(bounds.max.y).toBeCloseTo(2.35)
    expect(bounds.getCenter(new THREE.Vector3()).x).toBeCloseTo(0)
    expect(bounds.getCenter(new THREE.Vector3()).z).toBeCloseTo(0)
  })
  it('uses real clip state and rejects missing animations',()=>{
    const model=new THREE.Group(),root=new THREE.Group();root.add(model)
    const clips=REQUIRED_CLIPS.map(name=>new THREE.AnimationClip(name,1,[new THREE.NumberKeyframeTrack('.position[y]',[0,1],[0,1])]))
    const actor=new AnimatedCharacterModel(root,model,clips)
    for(const name of REQUIRED_CLIPS)expect(()=>actor.update(name,1,.016)).not.toThrow()
    actor.dispose()
    expect(()=>new AnimatedCharacterModel(root,model,clips.slice(0,1))).toThrow('missing animation')
  })
})

describe('applyUnlitCharacterOverride', () => {
  const TARGET_IDS = ['luffy', 'anya', 'conan', 'usagi', 'tanjiro', 'cc-sakura', 'rimuru']

  it('精確限定只套用在這 7 位角色', () => {
    expect([...UNLIT_OVERRIDE_CHARACTERS].sort()).toEqual([...TARGET_IDS].sort())
  })

  it('將 7 位角色的 PBR 材質轉成保留貼圖與屬性的 MeshBasicMaterial，並相容 removeCharacterSpecks', () => {
    for (const id of TARGET_IDS) {
      const tex = new THREE.Texture()
      tex.minFilter = THREE.NearestFilter
      tex.generateMipmaps = false
      const alphaMap = new THREE.Texture()
      const sharedStd = new THREE.MeshStandardMaterial({
        name: `${id}_mat`,
        color: 0xf4e2d1,
        map: tex,
        alphaMap,
        transparent: true,
        opacity: 0.9,
        alphaTest: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: true,
        vertexColors: true,
        fog: false,
        toneMapped: false,
      })
      const existingBasic = new THREE.MeshBasicMaterial({ name: 'already_basic', color: 0x336699 })
      const disposeStd = vi.spyOn(sharedStd, 'dispose')
      const disposeTex = vi.spyOn(tex, 'dispose')
      const disposeBasic = vi.spyOn(existingBasic, 'dispose')

      const meshA = new THREE.Mesh(new THREE.BufferGeometry(), sharedStd)
      const meshB = new THREE.Mesh(new THREE.BufferGeometry(), [sharedStd, existingBasic])
      const root = new THREE.Group()
      root.add(meshA, meshB)

      expect(applyUnlitCharacterOverride(id, root)).toBe(true)

      const converted = meshA.material as unknown as THREE.MeshBasicMaterial
      const expectedColor = new THREE.Color(0xf4e2d1).multiplyScalar(UNLIT_OVERRIDE_BRIGHTNESS[id])
      expect(converted).toBeInstanceOf(THREE.MeshBasicMaterial)
      expect(converted.name).toBe(`${id}_mat`)
      expect(converted.color.r).toBeCloseTo(expectedColor.r, 5)
      expect(converted.color.g).toBeCloseTo(expectedColor.g, 5)
      expect(converted.color.b).toBeCloseTo(expectedColor.b, 5)
      expect(converted.map).toBe(tex)
      expect(converted.alphaMap).toBe(alphaMap)
      expect(converted.transparent).toBe(true)
      expect(converted.opacity).toBeCloseTo(0.9)
      expect(converted.alphaTest).toBeCloseTo(0.25)
      expect(converted.side).toBe(THREE.DoubleSide)
      expect(converted.depthWrite).toBe(false)
      expect(converted.depthTest).toBe(true)
      expect(converted.vertexColors).toBe(true)
      expect(converted.fog).toBe(false)
      expect(converted.toneMapped).toBe(false)

      // 多 mesh 共用同一舊材質時，轉換後仍共用同一實例
      const meshBMats = meshB.material as THREE.Material[]
      expect(meshBMats[0]).toBe(converted)
      expect(meshBMats[1]).toBe(existingBasic)
      expect(disposeStd).toHaveBeenCalledTimes(1)
      expect(disposeTex).not.toHaveBeenCalled()
      expect(disposeBasic).not.toHaveBeenCalled()

      // 轉換後再執行 removeCharacterSpecks 仍正確開啟 mipmap
      removeCharacterSpecks(root)
      expect(tex.minFilter).toBe(THREE.LinearMipmapLinearFilter)
      expect(tex.generateMipmaps).toBe(true)
      expect(tex.anisotropy).toBeGreaterThan(1)
    }
  })

  it('不影響其他受光或一般角色', () => {
    for (const id of ['sanji', 'pikachu', 'drive-vrm-4748169743500498410', 'naruto', 'vroid-vivi']) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff })
      const disposeSpy = vi.spyOn(mat, 'dispose')
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat)
      const root = new THREE.Group()
      root.add(mesh)

      expect(applyUnlitCharacterOverride(id, root)).toBe(false)
      expect(mesh.material).toBe(mat)
      expect(disposeSpy).not.toHaveBeenCalled()
    }
  })

  it('逐角色套用線性亮度倍率並維持 toneMapped，炭治郎不被調暗', () => {
    for (const id of TARGET_IDS) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff })
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat)
      const root = new THREE.Group()
      root.add(mesh)

      expect(applyUnlitCharacterOverride(id, root)).toBe(true)
      const converted = mesh.material as unknown as THREE.MeshBasicMaterial
      const factor = UNLIT_OVERRIDE_BRIGHTNESS[id]
      expect(converted.color.r).toBeCloseTo(factor, 5)
      expect(converted.color.g).toBeCloseTo(factor, 5)
      expect(converted.color.b).toBeCloseTo(factor, 5)
      expect(converted.toneMapped).toBe(true)
    }
    expect(UNLIT_OVERRIDE_BRIGHTNESS.tanjiro).toBe(1)
  })
})
