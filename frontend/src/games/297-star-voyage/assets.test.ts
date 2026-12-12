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
