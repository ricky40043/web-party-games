import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DRAGON_CLIPS, DRAGON_PART_URLS, DRAGON_BYTES, DRAGON_SHA256 } from './rigged-dragon'

describe('user supplied Shadow Dragon GLB', () => {
  it('reconstructs the exact Drive source with real rig, textures and clips', () => {
    const parts = DRAGON_PART_URLS.map(url => readFileSync(resolve(process.cwd(), 'public', url.slice(1))))
    expect(parts.map(b => b.length)).toEqual([600000,600000,600000,600000,600000,600000,225128])
    const data = Buffer.concat(parts)
    expect(data.length).toBe(DRAGON_BYTES)
    expect(data.readUInt32LE(0)).toBe(0x46546c67)
    expect(data.readUInt32LE(4)).toBe(2)
    expect(data.readUInt32LE(8)).toBe(data.length)
    expect(createHash('sha256').update(data).digest('hex')).toBe(DRAGON_SHA256)
    const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8'))
    expect(gltf.asset.extras.author).toBe('vinish.dev')
    expect(gltf.asset.extras.license).toBe('CC BY 4.0')
    expect(gltf.skins.length).toBe(1)
    expect(gltf.images.length).toBe(9)
    expect(gltf.animations.map((a: {name: string}) => a.name)).toEqual(['Idle','Walk','Fly','Roar','Attack'])
    for (const clip of Object.values(DRAGON_CLIPS)) expect(gltf.animations.map((a: {name: string}) => a.name)).toContain(clip)
    for (const dep of [...(gltf.buffers ?? []), ...(gltf.images ?? [])]) expect(!dep.uri || dep.uri.startsWith('data:')).toBe(true)
  })
})
