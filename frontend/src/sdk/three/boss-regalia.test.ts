import * as THREE from 'three'
import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { attachRegalia } from './boss-regalia'

function nodes(data: Buffer): string[] {
  return JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12))).nodes.map((n: { name: string }) => n.name)
}

it.each(['wyrm', 'lich'])('每個 %s 配件都能掛在原模型節點，且不遮蔽動畫目標', (name) => {
  const base =
    name === 'wyrm'
      ? Buffer.concat(
          Array.from({ length: 7 }, (_, i) => readFileSync('public/game-assets/shadow-dragon/part-' + i + '.bin')),
        )
      : readFileSync('public/game-assets/boss/mage.glb')
  const model = new THREE.Group(),
    kit = new THREE.Group()
  for (const n of nodes(base)) {
    const bone = new THREE.Bone()
    bone.name = THREE.PropertyBinding.sanitizeNodeName(n)
    model.add(bone)
  }
  const parts = nodes(readFileSync('public/game-assets/boss/' + name + '-regalia.glb')).map((n) => {
    const part = new THREE.Group()
    part.name = n
    kit.add(part)
    return part
  })
  expect(parts.length).toBe(name === 'wyrm' ? 12 : 4)
  attachRegalia(model, kit)
  expect(kit.children).toHaveLength(0)
  for (const part of parts) {
    expect(part.parent).toBeInstanceOf(THREE.Bone)
    expect(part.name).not.toBe(part.parent!.name)
  }
})

it('掛點缺失時保留完整模型', () => {
  const model = new THREE.Group(),
    kit = new THREE.Group()
  const head = new THREE.Bone()
  head.name = 'Head'
  model.add(head)
  kit.add(head.clone(), new THREE.Group())
  expect(() => attachRegalia(model, kit)).toThrow()
  expect(kit.children).toHaveLength(2)
})
