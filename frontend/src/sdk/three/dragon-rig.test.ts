import { it, expect } from 'vitest'
import * as THREE from 'three'
import { DragonRig } from './dragon-rig'

function fixture() {
  const model = new THREE.Group()
  const clips = ['Fly', 'Idle', 'Attack', 'Roar'].map((n) => new THREE.AnimationClip(n, 1, []))
  return { model, clips }
}

it('缺少翼骨會在切換模型前拒絕載入', () => {
  const { model, clips } = fixture()
  for (const name of ['Head', 'Jaw']) {
    const joint = new THREE.Bone()
    joint.name = name
    model.add(joint)
  }
  expect(() => new DragonRig(model, clips, 'night')).toThrow('Wing_Arm_L')
})

it('同一飛行姿勢不會累積旋轉，噴火與衝刺有不同的下顎與收翼動作', () => {
  const { model, clips } = fixture()
  for (const name of [
    'Head',
    'Jaw',
    'Neck1',
    'Neck2',
    'Neck3',
    'Neck4',
    'Tail1',
    'Tail2',
    'Tail3',
    'Tail4',
    'Tail5',
    'Tail6',
    'Tail7',
    'Wing_Arm_L',
    'Wing_Arm_R',
  ]) {
    const bone = new THREE.Bone()
    bone.name = name
    model.add(bone)
  }
  model.add(new THREE.Mesh(new THREE.BoxGeometry()))
  const rig = new DragonRig(model, clips, 'night')
  const jaw = model.getObjectByName('Jaw')!,
    wing = model.getObjectByName('Wing_Arm_L')!
  rig.update(0.05, 'fire')
  const open = jaw.rotation.x
  for (let i = 0; i < 100; i++) rig.update(0, 'fire')
  expect(jaw.rotation.x).toBeCloseTo(open)
  const spread = wing.rotation.z
  for (let i = 0; i < 10; i++) rig.update(0.05, 'charge')
  expect(jaw.rotation.x).toBeLessThan(open)
  expect(wing.rotation.z).not.toBeCloseTo(spread)
  const tucked = wing.rotation.z
  rig.update(0, 'fly')
  expect(wing.rotation.z).toBeCloseTo(tucked)
  for (let i = 0; i < 12; i++) rig.update(0.05, 'fly')
  expect(wing.rotation.z).toBeCloseTo(0)
  rig.dispose()
})
