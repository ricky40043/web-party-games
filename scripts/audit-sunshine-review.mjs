import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'))
const hash=b=>createHash('sha256').update(b).digest('hex')
const batches=['first-batch','next-thirty','third-batch','fourth-batch','fifth-batch','sixth-batch','seventh-batch']
const prior=batches.flatMap(b=>read('docs/vroid-'+b+'-report.json').accepted)
const portraits=batches.flatMap(b=>read('docs/vroid-'+b+'-render-report.json'))
const report=read('docs/sunshine-review-report.json'),renders=read('docs/sunshine-review-render-report.json')
assert.equal(prior.length,100);assert.equal(report.accepted.length,1);assert.equal(renders.length,1)
const row=report.accepted[0],r=renders[0],id='vroid-sunshine',base='frontend/public/character-models/'+id
assert.equal(row.id,id);assert.equal(r.id,id);assert.equal(row.sourceSHA,'4a34ca87bda2e368e2159597e4351c9906d9c6c67dd3c5154d844184a1cba0c2')
assert.equal(row.license,'https://vrm.dev/licenses/1.0/');assert.equal(row.creator,'DgDev91')
assert.ok(!prior.some(p=>p.id===id||p.sourceSHA===row.sourceSHA||p.sha256===row.sha256))
assert.ok(!portraits.some(p=>p.sha===r.sha))
const src=fs.readFileSync('frontend/src/downloaded-vroid.ts','utf8'),all=JSON.parse(src.slice(src.indexOf(' = [')+3))
assert.ok(all.length>=101);assert.deepEqual(all.slice(0,100).map(x=>x.id),prior.map(x=>x.id));assert.equal(all[100].id,id);assert.equal(new Set(all.map(x=>x.id)).size,all.length)
assert.deepEqual(read(base+'.json'),row)
const b=fs.readFileSync(base+'.glb'),p=fs.readFileSync(base+'.webp')
assert.equal(hash(b),row.sha256);assert.equal(hash(p),r.sha);assert.ok(b.length<=5*1024*1024&&p.length<=200*1024&&r.solid>500)
assert.equal(b.readUInt32LE(0),0x46546c67);assert.equal(b.readUInt32LE(8),b.length);assert.equal(b.readUInt32LE(16),0x4e4f534a)
const g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString())
assert.equal(g.asset.copyright,'Sunshine — DgDev91; VRM Public License 1.0')
assert.deepEqual(g.extras.originalVRMLicense,row.embedded);assert.equal(g.extras.sourceSHA256,row.sourceSHA)
assert.ok(g.skins?.length&&g.images?.length&&g.nodes.some(n=>Number.isInteger(n.skin)))
assert.ok(![...g.buffers,...g.images].some(x=>x.uri))
let triangles=0
for(const m of g.meshes)for(const p of m.primitives){assert.ok(p.mode===undefined||p.mode===4);const n=g.accessors[p.indices??p.attributes.POSITION].count;assert.ok(n>0&&n%3===0);triangles+=n/3}
assert.equal(triangles,row.triangles);assert.ok(triangles<=20000&&triangles>0)
for(const name of ['idle','run','jump','attack','swing','hit','fall','wave','victory','lose'])assert.ok(g.animations.find(a=>a.name===name&&a.channels.filter(c=>c.target.path==='rotation').length>=8))
const idle=g.animations.find(a=>a.name==='idle');for(const name of ['attack','hit','swing']){const clip=g.animations.find(a=>a.name===name);assert.deepEqual(clip.channels,idle.channels);assert.deepEqual(clip.samplers,idle.samplers)}
assert.ok(fs.readFileSync(base+'-license.html','utf8').includes('DgDev91'))
console.log(JSON.stringify({prior:100,new:1,unique:all.length,triangles,bytes:b.length,portraitBytes:p.length,neutralized:['attack','hit','swing']}))
