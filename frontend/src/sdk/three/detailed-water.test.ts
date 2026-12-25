import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { isCloud, isWaterSurface, makeWaterMaterial } from './detailed-enhancer'

describe('水上遊戲的水面', () => {
  it('藍色場地是水，草地、木板與其他遊戲的藍地板不是', () => {
    expect(isWaterSurface('274-buoy-paddle-slalom', new THREE.Color(0x6aafc5))).toBe(true)
    expect(isWaterSurface('139-fish-escape', new THREE.Color(0x167da9))).toBe(true)
    expect(isWaterSurface('274-buoy-paddle-slalom', new THREE.Color(0x92af86))).toBe(false)
    expect(isWaterSurface('190-crab-hammers', new THREE.Color(0xc79660))).toBe(false)
    expect(isWaterSurface('279-tower-coins', new THREE.Color(0x6aafc5))).toBe(false)
  })
  it('雲保持原樣，不貼石頭材質；白色平台與深色岩石照舊升級', () => {
    expect(isCloud(new THREE.DodecahedronGeometry(1, 1), new THREE.Color(0xe0e7ff))).toBe(true)
    expect(isCloud(new THREE.BoxGeometry(5, 1, 5), new THREE.Color(0xffffff))).toBe(false)
    expect(isCloud(new THREE.DodecahedronGeometry(1), new THREE.Color(0x8b6b5c))).toBe(false)
  })
  it('水色一律是藍綠色，不會太白或太黑', () => {
    for (const c of [0x167da9, 0x8bb6c9, 0x0a3346]) {
      const hsl = { h: 0, s: 0, l: 0 }
      makeWaterMaterial(new THREE.Color(c), [2, 2]).color.getHSL(hsl, THREE.SRGBColorSpace)
      expect(hsl.l).toBeGreaterThan(0.3); expect(hsl.l).toBeLessThan(0.45)
    }
  })
})
