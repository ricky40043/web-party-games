import * as THREE from 'three'
import { expect, it } from 'vitest'
import type { PartyCharacter } from './characters'
import { LabelStack } from './label-stack'

const camera = new THREE.PerspectiveCamera(43, 16 / 9, 0.1, 200)
camera.position.set(0, 14, 18); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true)

function seat(x: number, z: number) {
  const at = new THREE.Vector3(x, 2.75, z)
  const c = {
    up: 0,
    dx: 0,
    dz: 0,
    zoom: 1,
    zoomLabel(z: number) { c.zoom = z },
    labelBox: () => ({ at: at.clone(), w: 2.4, h: 0.68 }),
    liftLabel(by: number) { c.up = by },
    shiftLabel(dx: number, dz = 0) { c.dx = dx; c.dz = dz },
  }
  return {
    c,
    at,
    proj: (cam: THREE.PerspectiveCamera) => at.clone().add(new THREE.Vector3(c.dx, c.up, c.dz)).project(cam),
    y: (cam: THREE.PerspectiveCamera = camera) => at.clone().setY(at.y + c.up).project(cam).y,
    h: at.clone().add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(0.68)).project(camera).y - at.clone().project(camera).y,
  }
}

function plateScreenRect(cam: THREE.PerspectiveCamera, s: ReturnType<typeof seat>) {
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
  const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1)
  const center = s.proj(cam)
  const base = s.at.clone().project(cam)
  const w = Math.abs(s.at.clone().addScaledVector(right, 2.4).project(cam).x - base.x) * s.c.zoom
  const h = Math.abs(s.at.clone().addScaledVector(up, 0.68).project(cam).y - base.y) * s.c.zoom
  return { x: center.x, y: center.y, w, h }
}

it('同車的人名牌錯開，分開站的人不動', () => {
  const seats = [seat(0, 0), seat(0.3, 0.2), seat(-0.2, 0.4), seat(8, 0)]
  new LabelStack().update(camera, new Map(seats.map((s, i) => [`p${i}`, s.c as unknown as PartyCharacter])), 0.016)
  const ys = seats.slice(0, 3).map((s) => s.y()).sort((a, b) => a - b)
  for (let i = 1; i < 3; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThan(seats[0].h * 0.85)
  expect(seats[3].c.up).toBe(0)
})

it('場地離得遠時名牌放大到看得清楚，近的維持原尺寸', () => {
  const near = seat(0, 0), chars = new Map([['p0', near.c as unknown as PartyCharacter]])
  new LabelStack().update(camera, chars, 0.016)
  expect(near.c.zoom).toBe(1)
  const far = camera.clone(); far.position.set(0, 34, 44); far.lookAt(0, 0, 0); far.updateMatrixWorld(true)
  new LabelStack().update(far, chars, 0.016)
  expect(near.c.zoom).toBeGreaterThan(1.2)
  expect(near.c.zoom).toBeLessThanOrEqual(2.4)
  // The larger plate grows upwards, away from the head below it.
  expect(near.c.up).toBeGreaterThan(0)
})

it('6～8 人密集聚集時縮小名牌且不向下壓低', () => {
  const nearSeats = Array.from({ length: 8 }, (_, i) => seat(Math.cos(i * Math.PI / 4) * 1.1, Math.sin(i * Math.PI / 4) * 1.1))
  new LabelStack().update(camera, new Map(nearSeats.map((s, i) => [`p${i}`, s.c as unknown as PartyCharacter])), 0.016)
  for (const s of nearSeats) {
    expect(s.c.zoom).toBeLessThan(0.85)
    expect(s.c.up).toBeGreaterThanOrEqual(0)
  }

  const far = camera.clone(); far.position.set(0, 34, 44); far.lookAt(0, 0, 0); far.updateMatrixWorld(true)
  const solo = seat(0, 0)
  new LabelStack().update(far, new Map([['solo', solo.c as unknown as PartyCharacter]]), 0.016)
  const farSeats = Array.from({ length: 8 }, (_, i) => seat(Math.cos(i * Math.PI / 4) * 1.1, Math.sin(i * Math.PI / 4) * 1.1))
  new LabelStack().update(far, new Map(farSeats.map((s, i) => [`p${i}`, s.c as unknown as PartyCharacter])), 0.016)
  for (const s of farSeats) {
    expect(s.c.zoom).toBeLessThan(solo.c.zoom)
    expect(s.c.up).toBeGreaterThanOrEqual(0)
  }
})

it('8 人密集靠近時零重疊且不覆蓋他人臉部中心', () => {
  const seats = Array.from({ length: 8 }, (_, i) => seat(Math.cos(i * Math.PI / 4) * 0.9, Math.sin(i * Math.PI / 4) * 0.9))
  const map = new Map(seats.map((s, i) => [`p${i}`, s.c as unknown as PartyCharacter]))
  new LabelStack().update(camera, map, 0.016)
  const rects = seats.map((s) => plateScreenRect(camera, s))
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j]
      const overlapX = Math.abs(a.x - b.x) < (a.w + b.w) * 0.495
      const overlapY = Math.abs(a.y - b.y) < (a.h + b.h) * 0.495
      expect(overlapX && overlapY, `p${i} vs p${j} overlapped`).toBe(false)
    }
    expect(seats[i].c.up).toBeGreaterThanOrEqual(0)
  }
})

it('6～8 人聚集時會左右錯開避讓，散開後平滑復原', () => {
  const stack = new LabelStack()
  const seats = Array.from({ length: 8 }, (_, i) => seat((i % 2 - 0.5) * 0.6, Math.floor(i / 2) * 0.5 - 0.75))
  const map = new Map(seats.map((s, i) => [`p${i}`, s.c as unknown as PartyCharacter]))
  stack.update(camera, map, 0.016)
  expect(seats.some((s) => Math.abs(s.c.dx) > 0.01)).toBe(true)

  // 拉開距離讓 8 人各自獨立，連續更新後 horizontal shift 與 zoom 應回到 0 / 1
  seats.forEach((s, i) => {
    s.at.set((i - 3.5) * 5.0, 2.75, 0)
  })
  for (let step = 0; step < 30; step++) stack.update(camera, map, 0.1)
  for (const s of seats) {
    expect(Math.abs(s.c.dx)).toBeLessThan(0.05)
    expect(s.c.zoom).toBeCloseTo(1, 1)
  }
})

it('8 人排排站時名牌不會移到別人頭上', () => {
  for (const gap of [0.6, 0.9, 1.3, 1.8]) {
    const seats = Array.from({ length: 8 }, (_, i) => seat((i - 3.5) * gap, (i % 2) * 0.3))
    new LabelStack().update(camera, new Map(seats.map((s, i) => [`p${i}`, s.c as unknown as PartyCharacter])), 0.016)
    const heads = seats.map((s) => s.at.clone().setY(1.75).project(camera).x)
    seats.forEach((s, i) => {
      const x = s.proj(camera).x
      const nearest = heads.reduce((best, h, j) => (Math.abs(h - x) < Math.abs(heads[best] - x) ? j : best), 0)
      expect(nearest, `間距 ${gap}：p${i} 的名牌`).toBe(i)
    })
  }
})
