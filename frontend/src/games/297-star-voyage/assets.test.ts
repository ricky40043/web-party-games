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
