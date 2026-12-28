import * as THREE from 'three'
import { expect, it } from 'vitest'
import type { PartyCharacter } from './characters'
import { LabelStack } from './label-stack'

const camera = new THREE.PerspectiveCamera(43, 16 / 9, 0.1, 200)
camera.position.set(0, 14, 18); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true)

function seat(x: number, z: number) {
  const at = new THREE.Vector3(x, 2.75, z)
  const c = { up: 0, labelBox: () => ({ at: at.clone(), w: 2.4, h: 0.68 }), liftLabel(by: number) { c.up = by } }
  return { c, y: () => at.clone().setY(at.y + c.up).project(camera).y, h: at.clone().add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(0.68)).project(camera).y - at.clone().project(camera).y }
}

it('同車的人名牌錯開，分開站的人不動', () => {
  const seats = [seat(0, 0), seat(0.3, 0.2), seat(-0.2, 0.4), seat(8, 0)]
  new LabelStack().update(camera, new Map(seats.map((s, i) => [`p${i}`, s.c as unknown as PartyCharacter])), 0.016)
  const ys = seats.slice(0, 3).map((s) => s.y()).sort((a, b) => a - b)
  for (let i = 1; i < 3; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThan(seats[0].h * 0.85)
  expect(seats[3].c.up).toBe(0)
})
