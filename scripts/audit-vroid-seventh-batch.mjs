import fs from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const report=JSON.parse(fs.readFileSync('docs/vroid-seventh-batch-report.json','utf8'))
const renders=JSON.parse(fs.readFileSync('docs/vroid-seventh-batch-render-report.json','utf8'))
const rows=report.accepted,ids=rows.map(r=>r.id), hashes=new Set([...JSON.parse(fs.readFileSync('docs/vroid-first-batch-report.json')).accepted,...JSON.parse(fs.readFileSync('docs/vroid-next-thirty-report.json')).accepted,...JSON.parse(fs.readFileSync('docs/vroid-third-batch-report.json')).accepted,...JSON.parse(fs.readFileSync('docs/vroid-fourth-batch-report.json')).accepted,...JSON.parse(fs.readFileSync('docs/vroid-fifth-batch-report.json')).accepted,...JSON.parse(fs.readFileSync('docs/vroid-sixth-batch-report.json')).accepted].map(x=>x.sha256)),pHashes=new Set([...JSON.parse(fs.readFileSync('docs/vroid-first-batch-render-report.json')),...JSON.parse(fs.readFileSync('docs/vroid-next-thirty-render-report.json')),...JSON.parse(fs.readFileSync('docs/vroid-third-batch-render-report.json')),...JSON.parse(fs.readFileSync('docs/vroid-fourth-batch-render-report.json')),...JSON.parse(fs.readFileSync('docs/vroid-fifth-batch-render-report.json')),...JSON.parse(fs.readFileSync('docs/vroid-sixth-batch-render-report.json'))].map(x=>x.sha))
assert.equal(rows.length,15);assert.equal(new Set(ids).size,rows.length);assert.equal(renders.length,rows.length)
const priorRows=[...JSON.parse(fs.readFileSync('docs/vroid-first-batch-report.json')).accepted,...JSON.parse(fs.readFileSync('docs/vroid-next-thirty-report.json')).accepted,...JSON.parse(fs.readFileSync('docs/vroid-third-batch-report.json')).accepted,...JSON.parse(fs.readFileSync('docs/vroid-fourth-batch-report.json')).accepted,...JSON.parse(fs.readFileSync('docs/vroid-fifth-batch-report.json')).accepted,...JSON.parse(fs.readFileSync('docs/vroid-sixth-batch-report.json')).accepted]
const priorIds=new Set(priorRows.map(x=>x.id)),sourceHashes=new Set(priorRows.map(x=>x.sourceSHA))
assert.equal(priorRows.length,85);assert.equal(priorIds.size,85)
for(const x of rows){assert.ok(!priorIds.has(x.id)&&!sourceHashes.has(x.sourceSHA));priorIds.add(x.id);sourceHashes.add(x.sourceSHA)}
const roster=fs.readFileSync('frontend/src/downloaded-vroid.ts','utf8');const all=JSON.parse(roster.slice(roster.indexOf(' = [')+3));assert.ok(all.length>=100);assert.equal(new Set(all.map(x=>x.id)).size,all.length);assert.deepEqual(all.slice(0,85).map(x=>x.id),priorRows.map(x=>x.id));assert.deepEqual(all.slice(85,100).map(x=>x.id),ids)
const required=['idle','run','jump','attack','swing','hit','fall','wave','victory','lose']
const sha=b=>createHash('sha256').update(b).digest('hex')
for(const row of rows){
 const base='frontend/public/character-models/'+row.id,meta=JSON.parse(fs.readFileSync(base+'.json','utf8'))
 assert.equal(meta.source,row.source);assert.equal(meta.reviewed,false);assert.equal(meta.sha256,row.sha256)
 assert.ok(JSON.parse(fs.readFileSync('scripts/vroid-seventh-batch-sources.json')).some(p=>p.page===row.source&&p.key===row.pack&&p.archive===row.archive&&p.characters.some(([n,id])=>n===row.name&&id===row.number)));assert.equal(row.license,'https://creativecommons.org/publicdomain/zero/1.0/');assert.ok(row.embedded&&row.rightsEvidence&&row.archiveSHA256&&row.sourceSHA===row.sourceSHA256);assert.deepEqual(meta,row)

 const b=fs.readFileSync(base+'.glb'),h=sha(b);assert.equal(h,row.sha256);assert.ok(!hashes.has(h));hashes.add(h)
 assert.equal(b.length,row.bytes);assert.ok(b.length<=5*1024*1024);assert.equal(b.readUInt32LE(0),0x46546c67);assert.equal(b.readUInt32LE(4),2);assert.equal(b.readUInt32LE(8),b.length);assert.equal(b.readUInt32LE(16),0x4e4f534a)
 const g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString())
 assert.ok(g.skins?.length&&g.nodes.some(n=>Number.isInteger(n.skin))&&g.images?.length)
 assert.ok(![...g.buffers,...g.images].some(x=>x.uri));assert.ok(!(g.extensionsRequired??[]).some(e=>/draco|meshopt|basisu/i.test(e)))
 let triangles=0
 for(const m of g.meshes)for(const p of m.primitives){assert.ok(p.mode===undefined||p.mode===4);const n=g.accessors[p.indices??p.attributes.POSITION].count;assert.ok(n>0&&n%3===0);triangles+=n/3}
 assert.equal(triangles,row.triangles);assert.ok(triangles<=20000&&triangles>0)
 for(const name of required)assert.ok(g.animations.find(a=>a.name===name&&a.channels.filter(c=>c.target.path==='rotation').length>=8))
 const p=fs.readFileSync(base+'.webp'),ph=sha(p),render=renders.find(x=>x.id===row.id)
 assert.equal(ph,render.sha);assert.ok(!pHashes.has(ph));pHashes.add(ph);assert.ok(render.solid>500)
 assert.ok(p.length<=200*1024&&p.toString('ascii',0,4)==='RIFF'&&p.toString('ascii',8,12)==='WEBP')
}
console.log(JSON.stringify({actualGLBs:rows.length,uniqueGLBs:hashes.size-85,uniqueRenderedPortraits:pHashes.size-85,clipsPerModel:required.length,humanVisualReview:false}))
