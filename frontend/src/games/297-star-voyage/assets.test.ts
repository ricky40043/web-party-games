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
