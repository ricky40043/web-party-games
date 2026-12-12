import { describe,it,expect } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import provenance from '../../../public/game-assets/laundry-296/provenance.json'
const base=resolve(process.cwd(),'public/game-assets/laundry-296')
describe('laundry imported art',()=>{
 for(const a of Object.values(provenance))it(a.file+' matches provenance',()=>{
  const bytes=readFileSync(resolve(base,a.file))
  expect(bytes.length).toBe(a.bytes)
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(a.sha256)
  if(a.file.endsWith('.glb')){
   expect(bytes.toString('ascii',0,4)).toBe('glTF')
   expect(bytes.readUInt32LE(4)).toBe(2)
   expect(bytes.readUInt32LE(8)).toBe(bytes.length)
  }else{
   expect(bytes[0]).toBe(0xff);expect(bytes[1]).toBe(0xd8)
   expect(bytes.length).toBeLessThan(250000)
  }
 })
 it('keeps photo attribution and modifications',()=>{
  expect(provenance.photo.author).toBe('Nesnad')
  expect(provenance.photo.license).toBe('CC-BY-4.0')
  expect(provenance.photo.changes).toContain('blurred')
 })
})
