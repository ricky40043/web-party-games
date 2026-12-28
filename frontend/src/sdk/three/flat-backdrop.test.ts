import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FlatBackdrop } from './flat-backdrop'
import { GAME_DETAILED_PROFILES } from './detailed-themes'

const games = resolve(__dirname, '../../games')

describe('正交鏡頭遊戲的背景', () => {
  it('載入前不啟用，鏡頭看向遠方且地平線在畫面內', () => {
    const flat = new FlatBackdrop()
    expect(flat.ready).toBe(false)
    const pitch = Math.atan2(6.2 - 3.4, 24) * (180 / Math.PI)
    expect(Math.abs(pitch)).toBeLessThan(flat.camera.fov / 2)
  })
  it('正交鏡頭遊戲若把環境圖當天空，一定要改用 renderFlat，否則背景會全白', () => {
    for (const id of readdirSync(games)) {
      let scene = ''
      try { scene = readFileSync(resolve(games, id, 'scene3d.ts'), 'utf8') } catch { continue }
      if (!scene.includes('OrthographicCamera') || GAME_DETAILED_PROFILES[id]?.hdriBackground === false) continue
      // 092 與 109 自己有滿版背板，看不到天空
      if (['092-produce-pick', '109-triple-challenge'].includes(id)) continue
      expect(scene.includes('renderFlat('), id).toBe(true)
    }
  })
})
