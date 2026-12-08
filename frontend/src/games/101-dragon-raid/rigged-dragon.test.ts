import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DRAGON_CLIPS, DRAGON_MODEL_URL } from './rigged-dragon'

describe('actual Quaternius dragon asset', () => {
  it('contains the pinned original GLB, real skins and every required animation', () => {
    const data = readFileSync(resolve(process.cwd(), 'public', DRAGON_MODEL_URL.slice(1)))
    expect(data.length).toBe(324860)
    expect(data.readUInt32LE(0)).toBe(0x46546c67)
    expect(data.readUInt32LE(8)).toBe(data.length)
    expect(createHash('sha1').update('blob ' + data.length + '\0').update(data).digest('hex')).toBe('499df45a338da67a6a36600d168368f017fedfe0')
    const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8'))
    expect(gltf.skins.length).toBeGreaterThan(0)
    expect(gltf.animations.length).toBe(5)
    for (const clip of Object.values(DRAGON_CLIPS)) expect(gltf.animations.map((a: { name: string }) => a.name)).toContain(clip)
    for (const dep of [...(gltf.buffers ?? []), ...(gltf.images ?? [])]) expect(!dep.uri || dep.uri.startsWith('data:')).toBe(true)
  })
})
