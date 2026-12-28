import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { SideRaceCamera } from './side-race-camera'
import type { CameraTarget } from './group-camera'

const ASPECT = 16 / 9
const runners = (xs: number[], lane: number): CameraTarget[] =>
  xs.map((x, i) => ({ id: `p${i}`, x, y: 0, z: (i - (xs.length - 1) / 2) * lane, height: 2.6, radius: 1 }))
const perspective = (fov = 43) => new THREE.PerspectiveCamera(fov, ASPECT, 0.1, 500)
const screen = (camera: THREE.Camera, x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(camera)
const height = (camera: THREE.Camera, t: CameraTarget) => screen(camera, t.x, t.height!, t.z).y - screen(camera, t.x, 0, t.z).y

describe('SideRaceCamera', () => {
  for (const count of [1, 2, 4, 8]) for (const spread of [0, 6, 30]) {
    it(`${count} 人、前後差 ${spread} 時全員都在 HUD 之間`, () => {
      const race = new SideRaceCamera({ finishX: 64 }), camera = perspective()
      const targets = runners(Array.from({ length: count }, (_, i) => 10 + (spread * i) / Math.max(1, count - 1)), 2.8)
      race.update(camera, targets, 0.016, { snap: true })
      for (const t of targets) for (const y of [0, t.height!]) {
        const p = screen(camera, t.x, y, t.z)
        expect(Math.abs(p.x)).toBeLessThanOrEqual(0.93)
        expect(p.y).toBeGreaterThanOrEqual(-0.75)
        expect(p.y).toBeLessThanOrEqual(0.67)
      }
    })
  }

  it('4 人與 8 人集中時，角色都明顯比原本整條賽道的鏡頭高', () => {
    for (const [count, gain] of [[4, 1.3], [8, 1.1]] as const) {
      const targets = runners(Array.from({ length: count }, (_, i) => 20 + (i % 3)), 2.8)
      const race = new SideRaceCamera({ finishX: 64, lead: 5 }), now = perspective()
      race.update(now, targets, 0.016, { snap: true })
      // 015 before: distance grew with the number of lanes even when the boats were side by side.
      const w = count * 2.8 + 2.4, zoom = w * 0.64, before = perspective(44)
      before.position.set(21 - 6 - zoom * 0.32, 6.2 + w * 0.22 + zoom * 0.36, 10 + w * 0.46 + zoom * 0.66)
      before.lookAt(24.4, 1, 0); before.updateMatrixWorld(true)
      const mean = (c: THREE.Camera) => targets.reduce((n, t) => n + height(c, t), 0) / count
      expect(mean(now) / mean(before)).toBeGreaterThan(gain)
    }
  })

  it('並排時相鄰選手左右錯開，名牌不會正好壓在後一道的人身上', () => {
    const race = new SideRaceCamera({ finishX: 64 }), camera = perspective(), targets = runners([20, 20, 20, 20], 2.8)
    race.update(camera, targets, 0.016, { snap: true })
    for (let i = 1; i < 4; i++) {
      const a = screen(camera, 20, 1, targets[i - 1].z), b = screen(camera, 20, 1, targets[i].z)
      const plate = screen(camera, 20 + 1.5, 1, targets[i].z).x - b.x
      expect(Math.abs(a.x - b.x)).toBeGreaterThan(plate * 0.7)
    }
  })

  it('領先者前方留有跑道，靠近終點時終點線入鏡', () => {
    const race = new SideRaceCamera({ finishX: 64, lead: 5 }), camera = perspective()
    race.update(camera, runners([20, 21], 2.8), 0.016, { snap: true })
    expect(screen(camera, 26, 0, 0).x).toBeLessThanOrEqual(0.95)
    race.update(camera, runners([57, 58], 2.8), 0.016, { snap: true })
    expect(screen(camera, 64, 0, 0).x).toBeLessThanOrEqual(0.93)
  })

  it('全速前進時沒有人被平滑跟隨甩出畫面', () => {
    const race = new SideRaceCamera({ finishX: 64 }), camera = perspective()
    for (let i = 0; i < 240; i++) {
      const lead = i / 60 * 12, targets = runners([lead, lead * 0.6, lead * 0.8, 0], 2.8)
      race.update(camera, targets, 1 / 60, { snap: i === 0 })
      for (const t of targets) expect(Math.abs(screen(camera, t.x, 1, t.z).x)).toBeLessThan(1)
    }
  })
})
