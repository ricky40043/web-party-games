import { expect, it } from 'vitest'
import * as THREE from 'three'
import { batchOak, attachOaks } from './oak'

it('batches by material without moving the canopy', () => {
  const root = new THREE.Group(), branch = new THREE.Group()
  root.position.x = 6
  root.add(branch)
  branch.position.y = 2
  const mesh = new THREE.Mesh(new THREE.BoxGeometry())
  branch.add(mesh, mesh.clone(), new THREE.Mesh(new THREE.BoxGeometry()))
  const before = new THREE.Box3().setFromObject(root)
  batchOak(root)
  expect(root.children).toHaveLength(2)
  expect(new THREE.Box3().setFromObject(root)).toEqual(before)
})
it('keeps fallback trees when a model is missing and follows moving parents', () => {
  const trees = [new THREE.Group(), new THREE.Group()]
  trees.forEach(tree => tree.add(new THREE.Mesh()))
  const oak = new THREE.Group()
  attachOaks(trees, new THREE.Group().add(oak))
  trees[0].position.z = 5
  expect(oak.getWorldPosition(new THREE.Vector3()).z).toBe(5)
  expect(trees[0].children[0].visible).toBe(false)
  expect(trees[1].children[0].visible).toBe(true)
})
