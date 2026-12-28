import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { isGrassHill, pickSurfaces, isLavaSurface, isRoundProp, isWaterSurface, makeWaterMaterial } from './detailed-enhancer'

describe('水上遊戲的水面', () => {
  it('藍色場地是水，草地、木板與其他遊戲的藍地板不是', () => {
    expect(isWaterSurface('274-buoy-paddle-slalom', new THREE.Color(0x6aafc5))).toBe(true)
    expect(isWaterSurface('139-fish-escape', new THREE.Color(0x167da9))).toBe(true)
    expect(isWaterSurface('274-buoy-paddle-slalom', new THREE.Color(0x92af86))).toBe(false)
    expect(isWaterSurface('190-crab-hammers', new THREE.Color(0xc79660))).toBe(false)
    expect(isWaterSurface('279-tower-coins', new THREE.Color(0x6aafc5))).toBe(false)
  })
  it('只有真的有岩漿的遊戲才出現岩漿，泥土牆、跑道與紅隊半場不是', () => {
    expect(isLavaSurface('062-hot-floor', new THREE.Color(0xb82500))).toBe(true)
    expect(isLavaSurface('286-lava-block-path', new THREE.Color(0xd47e57))).toBe(true)
    expect(isLavaSurface('212-sync-dungeon', new THREE.Color(0xd86b45))).toBe(true)
    expect(isLavaSurface('070-burning-bridge', new THREE.Color(0x7c4a1e))).toBe(false)
    expect(isLavaSurface('003-mining-race', new THREE.Color(0x9a5b2c))).toBe(false)
    expect(isLavaSurface('155-bomb-rails', new THREE.Color(0xff4d6d))).toBe(false)
  })
  it('雲與岩塊保持原樣，不貼地磚；平台與牆面照舊升級', () => {
    expect(isRoundProp(new THREE.DodecahedronGeometry(1, 1))).toBe(true)
    expect(isRoundProp(new THREE.SphereGeometry(1))).toBe(true)
    expect(isRoundProp(new THREE.BoxGeometry(5, 1, 5))).toBe(false)
    expect(isRoundProp(new THREE.CylinderGeometry(4, 4, 1))).toBe(false)
  })
  it('水色一律是藍綠色，不會太白或太黑', () => {
    for (const c of [0x167da9, 0x8bb6c9, 0x0a3346]) {
      const hsl = { h: 0, s: 0, l: 0 }
      makeWaterMaterial(new THREE.Color(c), [2, 2]).color.getHSL(hsl, THREE.SRGBColorSpace)
      expect(hsl.l).toBeGreaterThan(0.3); expect(hsl.l).toBeLessThan(0.45)
    }
  })

  it('gives sunken green hills grass but leaves tree crowns, clouds and rocks alone', () => {
    const ball = (color: number, r: number, y: number) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshStandardMaterial({ color }))
      m.position.y = y
      return m
    }
    expect(isGrassHill(ball(0x4caf50, 14, -9))).toBe(true)
    expect(isGrassHill(ball(0x4caf50, 6, 12))).toBe(false)
    expect(isGrassHill(ball(0xf8fafc, 14, -9))).toBe(false)
    expect(isGrassHill(ball(0x9a4b2c, 14, -9))).toBe(false)
  })
  it('never stops halfway through a set of matching surfaces', () => {
    const tile = (color: number) => new THREE.Mesh(new THREE.BoxGeometry(6, 1, 6), new THREE.MeshStandardMaterial({ color }))
    const all = [...Array.from({ length: 16 }, () => tile(0x111111)), ...Array.from({ length: 6 }, () => tile(0x2255ff)), tile(0xffffff)]
    const picked = pickSurfaces(all)
    expect(picked.filter((m) => (m.material as THREE.MeshStandardMaterial).color.getHex() === 0x2255ff)).toHaveLength(6)
    expect(picked).toHaveLength(22)
  })
})
