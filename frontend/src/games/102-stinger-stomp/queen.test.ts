import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import * as THREE from 'three'
import { expect, it } from 'vitest'
import { resolveAssetVariant } from '@/sdk/three/asset-system'
import { StingerStompLogic } from './logic'
import { SunQueen } from './queen'

function model(id: string) {
  const variant = resolveAssetVariant(id, 'classic')!
  expect(variant.type).toBe('glb')
  const buf = readFileSync('public' + variant.url)
  expect(buf.length).toBe(variant.bytes)
  expect(createHash('sha256').update(buf).digest('hex')).toBe(variant.sha256)
  const data = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)))
  const root = new THREE.Group()
  for (const { name } of data.nodes) {
    const node = new THREE.Group()
    node.name = name
    root.add(node)
  }
  return root
}
it('蜂巢宮殿包含花園、蜂蠟地板與徽章', () => {
  const root = model('scenery.honey.palace.01')
  for (const name of ['Seal', 'Court', 'Gallery', 'Gardens']) expect(root.getObjectByName(name)).toBeTruthy()
})
it('蜂后振翅和受擊按遊戲時間推進，翻滾後回正，不修改戰鬥狀態', () => {
  const root = model('boss.sun.queen.01')
  const rig = new SunQueen(root)
  const logic = new StingerStompLogic(['a'], 90, () => 0.25)
  const b = logic.boss
  const wing = root.getObjectByName('Forewing1')!
  const point = () => wing.localToWorld(new THREE.Vector3(4, 1.6, -0.71))
  rig.update(0.03, 0, b, false)
  const p = point()
  rig.update(0.03, 0.03, b, false)
  expect(point().distanceTo(p)).toBeGreaterThan(0.1)
  b.state = 'rest'
  b.t = 0.4
  b.hp--
  const before = JSON.stringify(b)
  rig.update(0.2, 0.23, b, false)
  expect(Math.abs(root.rotation.z)).toBeGreaterThan(1)
  rig.update(0.6, 0.83, b, false)
  expect(Math.abs(root.rotation.z)).toBeLessThan(0.1)
  expect(JSON.stringify(b)).toEqual(before)
})
it('模型缺翼時拒絕啟用，保留備援', () => {
  const root = model('boss.sun.queen.01')
  root.getObjectByName('Forewing1')!.removeFromParent()
  expect(() => new SunQueen(root)).toThrow(/Forewing1/)
})
