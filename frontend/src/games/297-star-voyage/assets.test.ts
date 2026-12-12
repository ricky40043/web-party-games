import {describe,it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
describe('vendored rhythm assets',()=>{
 it('contains original licensed bytes for all imported objects and pictures',()=>{
  const m=JSON.parse(readFileSync(resolve(process.cwd(),'public/game-assets/rhythm-kenney/provenance.json'),'utf8'))
  expect(m.assets).toHaveLength(15)
  for(const a of m.assets){const b=readFileSync(resolve(process.cwd(),'public',a.url.slice(1)));expect(b.length).toBe(a.bytes);expect(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')).toBe(a.gitBlobSha);expect(a.license).toBe('CC0-1.0')}
 })
})

describe('297 photographic panorama',()=>{
 it('contains pinned real photographic JPEG and attribution',()=>{
  const dir=resolve(process.cwd(),'public/game-assets/voyage-297')
  const p=JSON.parse(readFileSync(resolve(dir,'provenance.json'),'utf8'))
  const b=readFileSync(resolve(dir,p.file));expect(b.length).toBe(p.bytes);expect(b[0]).toBe(255);expect(b[1]).toBe(216)
  expect(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')).toBe(p.gitBlobSha)
  expect(p.credit).toBe('ESO/S. Brunier');expect(p.license).toBe('CC-BY-4.0')
 })
})

describe('297 NASA asteroid',()=>{
 it('contains the pinned detailed Bennu GLB with self-contained dependencies',()=>{
  const p=JSON.parse(readFileSync(resolve(process.cwd(),'public/game-assets/voyage-297/bennu-provenance.json'),'utf8'))
  const b=readFileSync(resolve(process.cwd(),'public/game-assets/voyage-297/bennu.glb'))
  expect(b.length).toBe(329596);expect(b.readUInt32LE(0)).toBe(0x46546c67);expect(b.readUInt32LE(4)).toBe(2);expect(b.readUInt32LE(8)).toBe(b.length)
  expect(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')).toBe(p.gitBlobSha)
  expect(p.gitBlobSha).toBe('f79542a6d5b4b5b8e4301dcca7605c4005a8d2c6')
  const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString('utf8'))
  const tris=j.meshes.flatMap((m:{primitives:any[]})=>m.primitives).reduce((n:number,v:any)=>n+j.accessors[v.indices??v.attributes.POSITION].count/3,0)
  expect(tris).toBe(18240)
  for(const item of [...(j.images??[]),...(j.buffers??[])])expect(!item.uri||item.uri.startsWith('data:')).toBe(true)
 })
})

describe('297 real PBR surfaces',()=>{
 it('reuses the existing licensed source bytes unchanged',()=>{
  const assets=[["nature/boulder_01/boulder_01_1k.gltf","d9a76340e587790f2e4287564c7e95e72545d185"],["nature/boulder_01/boulder_01.bin","b7e374c653f5a87c36570a75f854f62e077974e4"],["nature/boulder_01/textures/boulder_01_arm_1k.jpg","0e00a7870e4823215516750616a7f17850e711a6"],["nature/boulder_01/textures/boulder_01_diff_1k.jpg","1a55b27906174331617289b6db54d9e852640e75"],["nature/boulder_01/textures/boulder_01_nor_gl_1k.jpg","18f12d5e43fed3d48882eca22181ba9476e818b3"],["materials/metal_064/map.jpg","1a78a2f4e23389d75ceaffa0f75d2caf7f618e99"],["materials/metal_064/normalMap.jpg","3075effb43f036a0567aa9b9ba9e6c126fccd560"],["materials/metal_064/roughnessMap.jpg","bce5a12d57ec83e192b5aaa4397c92fcc2669e11"]]
  for(const [path,sha] of assets){const b=readFileSync(resolve(process.cwd(),'public/game-assets',path));expect(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')).toBe(sha)}
  const j=JSON.parse(readFileSync(resolve(process.cwd(),'public/game-assets/nature/boulder_01/boulder_01_1k.gltf'),'utf8'))
  expect(j.accessors[j.meshes[0].primitives[0].indices].count/3).toBe(66122)
  expect(j.materials[0].normalTexture).toBeDefined();expect(j.materials[0].pbrMetallicRoughness.baseColorTexture).toBeDefined()
 })
})

describe('297 Insurgent ship',()=>{
 it('ships the pinned textured Quaternius model, not a placeholder',()=>{
  const dir=resolve(process.cwd(),'public/game-assets/voyage-297')
  const p=JSON.parse(readFileSync(resolve(dir,'insurgent-provenance.json'),'utf8'))
  const b=readFileSync(resolve(dir,'insurgent.glb'))
  expect(b.length).toBe(2460520);expect(b.readUInt32LE(0)).toBe(0x46546c67);expect(b.readUInt32LE(4)).toBe(2);expect(b.readUInt32LE(8)).toBe(b.length)
  expect(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')).toBe('9e6d97204c7722e43cf1006fd780d1868dd72dc9')
  expect(p.gitBlobSha).toBe('9e6d97204c7722e43cf1006fd780d1868dd72dc9');expect(p.license).toBe('CC0-1.0')
  const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString('utf8'))
  expect(j.meshes.flatMap((m:{primitives:any[]})=>m.primitives).reduce((n:number,v:any)=>n+j.accessors[v.indices??v.attributes.POSITION].count/3,0)).toBe(8292)
  expect(j.materials.some((m:any)=>m.pbrMetallicRoughness?.baseColorTexture)).toBe(true)
  for(const item of [...(j.images??[]),...(j.buffers??[])])expect(!item.uri||item.uri.startsWith('data:')).toBe(true)
 })
})
