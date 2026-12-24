import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { SELECTABLE_CHARACTERS } from '@/players'
import { MAX_BYTES, REQUIRED_CLIPS } from './character-model'
import { PLAYABLE_CHARACTER_MODELS } from './playable-character-models'

// 可選角色的實際檔案必須載得進來、畫得出來。曾經有 5 個檔案超過載入上限、
// 2 個頂點透明度全是 0，玩家選了之後畫面上只剩名牌。
const DIR = 'public/character-models/'
const TRIANGLE_CORNERS = 3

function open(file: string) {
  const size = statSync(DIR + file).size, fd = openSync(DIR + file, 'r')
  const read = (at: number, length: number) => { const b = Buffer.alloc(length); readSync(fd, b, 0, length, at); return b }
  const head = read(0, 20), json = head.readUInt32LE(12)
  return { size, magic: head.readUInt32LE(0), gltf: JSON.parse(read(20, json).toString('utf8')), read: (at: number, n: number) => read(28 + json + at, n), close: () => closeSync(fd) }
}

/** 這個材質畫出來的三角形，頂點與材質的不透明度最高是多少 */
function opacity(model: ReturnType<typeof open>, primitive: any) {
  const { gltf } = model, material = gltf.materials?.[primitive.material]
  if ((material?.alphaMode ?? 'OPAQUE') === 'OPAQUE') return 1
  const base = material.pbrMetallicRoughness?.baseColorFactor?.[3] ?? 1
  const color = gltf.accessors[primitive.attributes.COLOR_0]
  if (!color || color.type !== 'VEC4') return base
  const bytes = ({ 5121: 1, 5123: 2, 5126: 4 } as Record<number, number>)[color.componentType]
  const view = gltf.bufferViews[color.bufferView], stride = view.byteStride ?? bytes * 4
  const data = model.read((view.byteOffset ?? 0) + (color.byteOffset ?? 0), stride * (color.count - 1) + bytes * 4)
  let max = 0
  for (let i = 0; i < color.count; i++) {
    const at = i * stride + bytes * 3
    max = Math.max(max, bytes === 4 ? data.readFloatLE(at) : bytes === 2 ? data.readUInt16LE(at) / 65535 : data[at] / 255)
  }
  return base * max
}

describe('every selectable character can really be seen', () => {
  it.each([...SELECTABLE_CHARACTERS])('%s', id => {
    const entry = PLAYABLE_CHARACTER_MODELS[id], model = open(entry.file)
    try {
      expect(model.magic).toBe(0x46546c67)
      expect(model.size, '超過載入上限，遊戲會拒收').toBeLessThanOrEqual(MAX_BYTES)
      const { gltf } = model
      expect(gltf.skins?.length).toBeGreaterThan(0)
      expect(gltf.animations.map((a: any) => a.name)).toEqual(expect.arrayContaining([...REQUIRED_CLIPS]))
      let total = 0, solid = 0
      for (const mesh of gltf.meshes) for (const p of mesh.primitives) {
        const n = gltf.accessors[p.indices ?? p.attributes.POSITION].count / TRIANGLE_CORNERS
        total += n
        if (opacity(model, p) > 0.5) solid += n
      }
      expect(total).toBeGreaterThan(200)
      expect(solid / total, '大部分面是透明的').toBeGreaterThan(0.25)
      // 全透明的 512px WebP 只有幾百 bytes
      expect(statSync(DIR + entry.portrait).size, '頭像是空白的').toBeGreaterThan(1500)
    } finally {
      model.close()
    }
  })

  it('修過的模型與登記的雜湊一致', () => {
    for (const id of ['drive-vrm-992298973531826124', 'drive-vrm-1714716549723617137', 'drive-vrm-1881038370999093848', 'drive-vrm-6932322303204853225']) {
      const meta = JSON.parse(readFileSync(`${DIR}${id}.json`, 'utf8')), glb = readFileSync(`${DIR}${id}.glb`)
      expect([createHash('sha256').update(glb).digest('hex'), glb.length]).toEqual([meta.sha256, meta.bytes])
    }
  })
})
