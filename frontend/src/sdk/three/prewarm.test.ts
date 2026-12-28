import * as THREE from 'three'
import { expect, it, vi } from 'vitest'
import { Prewarmer, prewarmTick, registerPrewarm } from './prewarm'

function stage() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera()
  const compileAsync = vi.fn(async () => scene), initTexture = vi.fn()
  let bound: unknown = null
  const getRenderTarget = () => bound, setRenderTarget = (t: unknown) => { bound = t }
  return { scene, camera, compileAsync, initTexture, getRenderTarget, target: { renderer: { compileAsync, initTexture, getRenderTarget, setRenderTarget } as never, passes: () => [{ scene, camera }] } }
}
const textured = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: new THREE.Texture({ width: 4, height: 4 } as never) }))
const settle = () => new Promise((r) => setTimeout(r, 0))

it('隱藏的物件也先編譯並上傳貼圖，沒有新東西就不重做', async () => {
  const s = stage(), hidden = textured()
  hidden.visible = false; s.scene.add(hidden)
  let now = 0
  const warmer = new Prewarmer(s.target, () => now)
  warmer.tick(); await settle()
  expect(s.compileAsync).toHaveBeenCalledTimes(1)
  expect(s.initTexture).toHaveBeenCalledTimes(1)
  now = 1000; warmer.tick(); await settle()
  expect(s.compileAsync).toHaveBeenCalledTimes(1)
  s.scene.add(textured()); now = 2000; warmer.tick(); await settle()
  expect(s.compileAsync).toHaveBeenCalledTimes(2)
  expect(s.initTexture).toHaveBeenCalledTimes(2)
})

it('貼圖分批上傳，不在同一張畫面做完', () => {
  const s = stage()
  for (let i = 0; i < 5; i++) s.scene.add(textured())
  let now = 0
  s.initTexture.mockImplementation(() => { now += 4 })
  const warmer = new Prewarmer(s.target, () => now)
  warmer.tick()
  expect(s.initTexture).toHaveBeenCalledTimes(2)
  warmer.tick(); warmer.tick()
  expect(s.initTexture).toHaveBeenCalledTimes(5)
})

it('場景銷毀後不再處理', () => {
  const s = stage(); s.scene.add(textured())
  registerPrewarm(s.target)()
  prewarmTick()
  expect(s.compileAsync).not.toHaveBeenCalled()
})

it('依實際繪製的目標編譯，完成後還原', () => {
  const s = stage(), buffer = {} as THREE.WebGLRenderTarget, seen: unknown[] = []
  s.scene.add(textured())
  s.compileAsync.mockImplementation(async () => { seen.push(s.getRenderTarget()); return s.scene })
  new Prewarmer({ ...s.target, passes: () => [{ scene: s.scene, camera: s.camera, target: buffer }] }).tick()
  expect(seen).toEqual([buffer])
  expect(s.getRenderTarget()).toBeNull()
})
