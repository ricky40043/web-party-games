// 移除角色 GLB 的表情變形（morph targets）：遊戲沒有表情動畫，它們卻常占檔案的九成，
// 讓檔案超過載入上限（MAX_BYTES）而整個角色看不見。網格、骨架、貼圖、動作原樣保留。
// 加上 --drop-colors 時，另外移除頂點顏色並把貼圖不透明的材質改成不透明：
// 有些匯入檔把頂點編號誤存成頂點顏色，透明度全是 0，整個角色會變透明。
// 用法：node scripts/repair-character-glb.mjs [--drop-colors] <角色 id>...
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../frontend/public/character-models')

export function repair(b, dropColors = false) {
  const n = b.readUInt32LE(12), g = JSON.parse(b.subarray(20, 20 + n).toString('utf8')), bin = b.subarray(28 + n, 28 + n + b.readUInt32LE(20 + n))
  if (g.animations?.some(a => a.channels.some(c => c.target.path === 'weights'))) throw Error('動作有用到表情變形，不能移除')
  for (const m of g.meshes) {
    delete m.weights
    if (m.extras) delete m.extras.targetNames
    for (const p of m.primitives) {
      delete p.targets
      if (dropColors) delete p.attributes.COLOR_0
    }
  }
  for (const node of g.nodes) delete node.weights
  if (dropColors) for (const m of g.materials) {
    const pbr = m.pbrMetallicRoughness ?? {}
    if (m.alphaMode !== 'BLEND' || (pbr.baseColorFactor?.[3] ?? 1) < 1) continue // 原本就設成看不見的零件不動
    const t = g.textures[pbr.baseColorTexture?.index], image = g.images[t?.extensions?.EXT_texture_webp?.source ?? t?.source]
    const v = image && g.bufferViews[image.bufferView], webp = v && bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)
    const alpha = webp?.toString('latin1', 12, 16) === 'VP8X' && (webp[20] & 0x10) !== 0
    if (alpha) { m.alphaMode = 'MASK'; m.alphaCutoff = 0.5 } else delete m.alphaMode
  }
  // 只留還有人用的 accessor / bufferView，並重新編號
  const accessors = new Map(), views = new Map(), chunks = []
  let size = 0
  const view = i => {
    if (!views.has(i)) {
      const v = g.bufferViews[i], data = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), pad = (4 - data.length % 4) % 4
      views.set(i, { id: views.size, def: { ...v, buffer: 0, byteOffset: size } })
      chunks.push(data, Buffer.alloc(pad)); size += data.length + pad
    }
    return views.get(i).id
  }
  const accessor = i => {
    if (!accessors.has(i)) {
      const a = { ...g.accessors[i] }
      if (a.sparse) throw Error('不支援 sparse accessor')
      if (a.bufferView !== undefined) a.bufferView = view(a.bufferView)
      accessors.set(i, { id: accessors.size, def: a })
    }
    return accessors.get(i).id
  }
  for (const m of g.meshes) for (const p of m.primitives) {
    if (p.extensions) throw Error('不支援的網格擴充')
    for (const k in p.attributes) p.attributes[k] = accessor(p.attributes[k])
    if (p.indices !== undefined) p.indices = accessor(p.indices)
  }
  for (const s of g.skins) if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices = accessor(s.inverseBindMatrices)
  for (const a of g.animations) for (const s of a.samplers) { s.input = accessor(s.input); s.output = accessor(s.output) }
  for (const i of g.images ?? []) if (i.bufferView !== undefined) i.bufferView = view(i.bufferView)
  g.accessors = [...accessors.values()].map(x => x.def)
  g.bufferViews = [...views.values()].map(x => x.def)
  g.buffers = [{ byteLength: size }]
  let json = Buffer.from(JSON.stringify(g))
  json = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)])
  const u32 = (...v) => { const o = Buffer.alloc(v.length * 4); v.forEach((x, i) => o.writeUInt32LE(x, i * 4)); return o }
  return Buffer.concat([u32(0x46546c67, 2, 28 + json.length + size, json.length, 0x4e4f534a), json, u32(size, 0x004e4942), ...chunks])
}

const args = process.argv.slice(2), dropColors = args.includes('--drop-colors')
for (const id of args.filter(a => !a.startsWith('--'))) {
  const file = path.join(dir, id + '.glb'), before = fs.readFileSync(file), after = repair(before, dropColors)
  fs.writeFileSync(file, after)
  const meta = path.join(dir, id + '.json')
  if (fs.existsSync(meta)) {
    const m = JSON.parse(fs.readFileSync(meta, 'utf8'))
    fs.writeFileSync(meta, JSON.stringify({ ...m, sha256: crypto.createHash('sha256').update(after).digest('hex'), bytes: after.length }, null, 2) + '\n')
  }
  console.log(id, (before.length / 1048576).toFixed(1), '→', (after.length / 1048576).toFixed(1), 'MB')
}
