import { describe, expect, it } from 'vitest'

const sources = import.meta.glob('./*/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('畫在 canvas 上的牌面與數字', () => {
  it('貼圖都標示 sRGB，顏色才不會被洗淡到看不清', () => {
    const missing = Object.entries(sources)
      .filter(([file, code]) => !file.endsWith('.test.ts') && code.includes('CanvasTexture(') && !code.includes('SRGBColorSpace'))
      .map(([file]) => file)
    expect(missing).toEqual([])
  })
})
