import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { it, expect } from 'vitest'
import registry from '@/sdk/three/asset-registry.json'

it('城堡魔王內含貼圖、骨架及對應三種動作', () => {
  const asset = registry.find(item => item.id === 'boss.skeleton.mage.01')!.variants.detailed
  const data = readFileSync('public' + asset.url)
  expect(data.length).toBe(asset.bytes)
  expect(createHash('sha256').update(data).digest('hex')).toBe(asset.sha256)
  const model = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
  expect(model.skins[0].joints.length).toBeGreaterThan(1)
  expect(model.images[0].bufferView).toBeDefined()
  expect(model.animations.map((a: { name: string }) => a.name).sort()).toEqual(['Hit_A', 'Idle_Combat', 'Spellcast_Shoot'])
})
