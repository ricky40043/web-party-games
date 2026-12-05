import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { hasApprovedModel, normalizeCharacterModel, AnimatedCharacterModel, REQUIRED_CLIPS } from './character-model'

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
