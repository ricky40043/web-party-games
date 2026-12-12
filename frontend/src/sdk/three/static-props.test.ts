import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { STATIC_PROPS, fitStaticProp } from './static-props'

describe('static art asset pilot', () => {
  it('ships every declared original GLB with matching Git blob hash and embedded dependencies', () => {
    expect(STATIC_PROPS.size).toBeGreaterThanOrEqual(21)
    for (const id of ['washer','dryer','cabinet','sink','lamp','rug','plant','bench','ship','meteor','crystal']) expect(STATIC_PROPS.has('rhythm.'+id)).toBe(true)
    for (const entry of STATIC_PROPS.values()) {
      const data = readFileSync(resolve(process.cwd(), 'public', entry.url.slice(1)))
      expect(data.length).toBe(entry.bytes)
      expect(data.readUInt32LE(0)).toBe(0x46546c67)
      expect(data.readUInt32LE(4)).toBe(2)
      expect(data.readUInt32LE(8)).toBe(data.length)
      expect(data.readUInt32LE(16)).toBe(0x4e4f534a)
      const json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8'))
      expect(json.meshes.length).toBeGreaterThan(0)
      for (const item of [...(json.images ?? []), ...(json.buffers ?? [])]) {
        expect(!item.uri || item.uri.startsWith('data:')).toBe(true)
      }
      const hash = createHash('sha1').update('blob ' + data.length + '\0').update(data).digest('hex')
      expect(hash).toBe(entry.gitBlobSha)
      expect(entry.license).toBe('CC0-1.0')
    }
  })
  it('centers the model at the ground and fits its visual height independently of gameplay', () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 2), new THREE.MeshBasicMaterial())
    mesh.position.set(3, 8, -2)
    const source = new THREE.Group(); source.add(mesh)
    const fitted = fitStaticProp(source, 6)
    const bounds = new THREE.Box3().setFromObject(fitted)
    expect(bounds.min.y).toBeCloseTo(0)
    expect(bounds.max.y).toBeCloseTo(6)
    expect(bounds.getCenter(new THREE.Vector3()).x).toBeCloseTo(0)
    expect(bounds.getCenter(new THREE.Vector3()).z).toBeCloseTo(0)
    mesh.geometry.dispose(); mesh.material.dispose()
  })
})
