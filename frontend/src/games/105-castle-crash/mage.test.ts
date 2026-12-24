import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { it, expect } from 'vitest'
import registry from '@/sdk/three/asset-registry.json'
import { CastleCrashLogic } from './logic'
import { spellPose } from './lich'

it('城堡魔王內含貼圖、骨架及對應三種動作', () => {
  const asset = registry.find((item) => item.id === 'boss.skeleton.mage.01')!.variants.detailed
  const data = readFileSync('public' + asset.url)
  expect(data.length).toBe(asset.bytes)
  expect(createHash('sha256').update(data).digest('hex')).toBe(asset.sha256)
  const model = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
  expect(model.skins[0].joints.length).toBeGreaterThan(1)
  expect(model.images[0].bufferView).toBeDefined()
  expect(model.animations.map((a: { name: string }) => a.name).sort()).toEqual([
    'Hit_A',
    'Idle_Combat',
    'Spellcast_Shoot',
  ])
})

it('施法讀取火球的實際倒數，受擊優先，狂暴仍按原時間發射', () => {
  const logic = new CastleCrashLogic(['a', 'b'], 120, () => 0.4)
  logic.stage = 3
  logic.bossHp = logic.bossMaxHp / 2
  expect(spellPose(logic.volleyIn, 0, Infinity).cast).toBe(0)
  for (let i = 1; i <= 9; i++) logic.step(0.1, i / 10)
  expect(logic.fireballs).toHaveLength(0)
  expect(spellPose(logic.volleyIn, 0, Infinity).cast).toBeGreaterThan(0.9)
  const hit = spellPose(logic.volleyIn, 0.95, Infinity)
  expect(hit.hit).toBeGreaterThan(hit.cast)
  expect(hit.hit + hit.cast + hit.idle).toBeCloseTo(1)
  for (let i = 10; i <= 12; i++) logic.step(0.1, i / 10)
  expect(logic.fireballs).toHaveLength(4)
  expect(spellPose(logic.volleyIn, 0, 0.1).cast).toBeGreaterThan(0.9)
  expect(spellPose(logic.volleyIn, 0, 0.62).idle).toBe(1)
})
