// CI-only overlay: same candidate replaces all roster IDs in this disposable checkout.
// No production approval or portrait changes are committed.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
if(process.env.GITHUB_ACTIONS!=='true'&&process.env.PARTY_DISPOSABLE_CHECKOUT!=='yes')throw Error('requires disposable checkout')
const input=process.argv[2]
const b=fs.readFileSync(input)
if(b.length<20||b.length>5*1024*1024||b.readUInt32LE(0)!==0x46546c67||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length||b.readUInt32LE(16)!==0x4e4f534a||20+b.readUInt32LE(12)>b.length)throw Error('invalid GLB or size budget')
const g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString('utf8'))
if(!g.skins?.length||!g.nodes?.some(n=>Number.isInteger(n.skin))||!g.images?.length||[...(g.buffers??[]),...g.images].some(x=>x.uri))throw Error('invalid skin or textures')
if((g.extensionsRequired??[]).some(e=>/draco|meshopt|basisu/i.test(e)))throw Error('unsupported compression')
let triangles=0
for(const mesh of g.meshes??[])for(const p of mesh.primitives??[]){
 const n=g.accessors?.[p.indices??p.attributes?.POSITION]?.count
 if((p.mode!==undefined&&p.mode!==4)||!Number.isInteger(n)||n<3||n%3)throw Error('invalid primitive')
 triangles+=n/3
}
if(triangles<1||triangles>20000)throw Error('triangle budget: '+triangles)
const clips=['idle','run','jump','attack','swing','hit','fall','wave','victory','lose']
for(const name of clips){
 const a=g.animations?.find(a=>a.name===name)
 if(!a||a.channels.filter(c=>c.target.path==='rotation').length<8)throw Error('missing skeletal clip '+name)
}
const rows=JSON.parse(fs.readFileSync(path.join(root,'docs/character-model-inventory.json'),'utf8'))
if(rows.length!==148||new Set(rows.map(r=>r.id)).size!==148)throw Error('roster changed, review overlay')
const file='qa-vroid-vivi.glb'
const manifest=path.join(root,'frontend/src/sdk/three/approved-character-models.ts')
const old=fs.readFileSync(manifest,'utf8')
const prefix=old.slice(0,old.indexOf('export const APPROVED_CHARACTER_MODELS'))
if(!prefix)throw Error('manifest header changed')
const entries=Object.fromEntries(rows.map(r=>[r.id,{file,front:'-Z'}]))
fs.writeFileSync(path.join(root,'frontend/public/character-models',file),b,{flag:'wx'})
fs.writeFileSync(manifest,prefix+'// QA OVERLAY ONLY: all IDs use same unreviewed pilot.\nexport const APPROVED_CHARACTER_MODELS: Readonly<Record<string, ApprovedCharacterModel>> = '+JSON.stringify(entries,null,2)+'\n')
console.log(JSON.stringify({rosterAliases:rows.length,bytes:b.length,triangles,clips,sha256:createHash('sha256').update(b).digest('hex'),reviewed:false}))
