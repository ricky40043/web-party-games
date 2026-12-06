import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
const rows=JSON.parse(await fs.readFile('artifacts/sunshine-review/sources.json','utf8'))
const dir=path.resolve('artifacts/sunshine-review'), out=path.resolve('frontend/public/character-models')
await fs.mkdir(dir,{recursive:true})
const clips=['idle','run','jump','attack','swing','hit','fall','wave','victory','lose']
const report={requested:1,candidates:rows.length,accepted:[],rejected:[]}
const previous=[...JSON.parse(await fs.readFile('docs/vroid-first-batch-report.json','utf8')).accepted,...JSON.parse(await fs.readFile('docs/vroid-next-thirty-report.json','utf8')).accepted,...JSON.parse(await fs.readFile('docs/vroid-third-batch-report.json','utf8')).accepted,...JSON.parse(await fs.readFile('docs/vroid-fourth-batch-report.json','utf8')).accepted,...JSON.parse(await fs.readFile('docs/vroid-fifth-batch-report.json','utf8')).accepted,...JSON.parse(await fs.readFile('docs/vroid-sixth-batch-report.json','utf8')).accepted,...JSON.parse(await fs.readFile('docs/vroid-seventh-batch-report.json','utf8')).accepted]
const sourceHashes=new Set(previous.map(x=>x.sourceSHA)), modelHashes=new Set(previous.map(x=>x.sha256)), priorIds=new Set(previous.map(x=>x.id))
if(previous.length!==100)throw Error('unexpected prior roster');for(const file of await fs.readdir(out)){if(file.endsWith('.glb'))modelHashes.add(createHash('sha256').update(await fs.readFile(path.join(out,file))).digest('hex'))}
const save=()=>fs.writeFile(path.join(dir,'report.json'),JSON.stringify(report,null,2)+'\n')
const hash=(b,a='sha256')=>createHash(a).update(b).digest('hex')
const run=(cmd,args)=>{const p=spawnSync(cmd,args,{stdio:'inherit',timeout:180000});if(p.status!==0)throw Error(cmd+' failed '+p.status)}
const cli=(...args)=>run('npx',['--yes','--package=@gltf-transform/cli@4.5.0','gltf-transform',...args])
function glb(b){if(b.length<20||b.readUInt32LE(0)!==0x46546c67||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length||b.readUInt32LE(16)!==0x4e4f534a||20+b.readUInt32LE(12)>b.length)throw Error('bad GLB');return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString('utf8'))}
function validate(b){
 const g=glb(b)
 if(b.length>5*1024*1024||!g.skins?.length||!g.nodes?.some(n=>Number.isInteger(n.skin))||!g.images?.length||[...(g.buffers||[]),...g.images].some(x=>x.uri))throw Error('size/skin/texture gate')
 if((g.extensionsRequired||[]).some(x=>/draco|meshopt|basisu/i.test(x)))throw Error('compression not supported')
 let triangles=0;for(const m of g.meshes||[])for(const p of m.primitives||[]){const n=g.accessors?.[p.indices??p.attributes?.POSITION]?.count;if((p.mode!==undefined&&p.mode!==4)||!Number.isInteger(n)||n<3||n%3)throw Error('triangle primitive');triangles+=n/3}
 if(triangles<1||triangles>20000)throw Error('triangle budget '+triangles)
 for(const name of clips){const a=g.animations?.find(x=>x.name===name);if(!a||a.channels.filter(c=>c.target.path==='rotation').length<8)throw Error('clip '+name)}
 return triangles
}
function rights(g,row){
 const v=g.extensions?.VRMC_vrm, m=v?.meta
 if(row.id!=='vroid-sunshine'||row.sourceSHA256!=='4a34ca87bda2e368e2159597e4351c9906d9c6c67dd3c5154d844184a1cba0c2'||v?.specVersion!=='1.0'||!m||m.name!=='Sunshine'||m.authors?.length!==1||m.authors[0]!=='DgDev91'||m.licenseUrl!=='https://vrm.dev/licenses/1.0/'||m.avatarPermission!=='everyone'||m.commercialUsage!=='corporation'||m.allowRedistribution!==true||m.modification!=='allowModificationRedistribution'||m.creditNotation!=='required'||m.allowExcessivelyViolentUsage!==false||m.allowExcessivelySexualUsage!==false||m.allowPoliticalOrReligiousUsage!==false||m.allowAntisocialOrHateUsage!==false||m.otherLicenseUrl)throw Error('unexpected embedded rights')
 return {version:1,front:'+Z',embedded:m,rightsEvidence:'Pinned unmodified VRM Public License 1.0 metadata; credit mandatory. Game allowlist 001 only; no lobby slap. Not CC0.'}
}
function preserveLicense(bytes,embedded){
 const g=glb(bytes),jlen=bytes.readUInt32LE(12),tail=bytes.subarray(20+jlen)
 const idle=g.animations.find(a=>a.name==='idle')
 for(const name of ['attack','hit','swing']){
  const i=g.animations.findIndex(a=>a.name===name);g.animations[i]={...structuredClone(idle),name}
 }
 g.asset.copyright='Sunshine — DgDev91; VRM Public License 1.0'
 g.extras={...g.extras,originalVRMLicense:embedded,adapterLicense:'https://vrm.dev/licenses/1.0/',source:'https://github.com/DGdev91/SharpCompanion/tree/main/vrm_samples',sourceSHA256:'4a34ca87bda2e368e2159597e4351c9906d9c6c67dd3c5154d844184a1cba0c2',modifications:'Standard glTF conversion, mesh and texture optimization, project-authored shared humanoid animations; attack/hit/swing slots neutralized. VRM-specific physics/MToon not preserved.'}
 const j=Buffer.from(JSON.stringify(g)),pad=Buffer.alloc((4-j.length%4)%4,32),header=Buffer.alloc(20)
 header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(20+j.length+pad.length+tail.length,8);header.writeUInt32LE(j.length+pad.length,12);header.writeUInt32LE(0x4e4f534a,16)
 return Buffer.concat([header,j,pad,tail])
}

await save()
for(const row of rows){
 if(report.accepted.length>=1)break
 if(priorIds.has(row.id)||sourceHashes.has(row.sourceSHA256))throw Error('refusing existing model '+row.id)
 for(const ext of ['.glb','.webp','.json'])if(await fs.stat(path.join(out,row.id+ext)).then(()=>true,()=>false))throw Error('refusing to overwrite '+row.id+ext)
 const d=path.join(dir,row.id);await fs.mkdir(d,{recursive:true})
 const raw=path.join(d,'source.vrm'),animated=path.join(d,'animated.glb'),weld=path.join(d,'weld.glb'),simplified=path.join(d,'simplified.glb'),final=path.join(out,row.id+'.glb')
 try{
  const b=await fs.readFile(path.join(dir,row.id+'.vrm'))
  if(b.length!==row.size||hash(b)!==row.sourceSHA256)throw Error('archive member hash mismatch')
  const license=rights(glb(b),row)
  const sourceSHA=hash(b);if(sourceHashes.has(sourceSHA))throw Error('duplicate source');await fs.writeFile(raw,b)
  run('python3',['scripts/vroid-next-thirty-motion.py',raw,animated,sourceSHA])
  cli('weld',animated,weld)
  let f,triangles,last
  for(const [ratio,error] of [['0.55','0.025'],['0.42','0.035'],['0.32','0.045']]){
   await fs.rm(simplified,{force:true});cli('simplify',weld,simplified,'--ratio',ratio,'--error',error)
   for(const size of ['512','256']){
    await fs.rm(final,{force:true});cli('resize',simplified,final,'--width',size,'--height',size)
    f=preserveLicense(await fs.readFile(final),license.embedded)
    try{triangles=validate(f);await fs.writeFile(final,f);break}catch(e){last=e;if(!/triangle budget|size\/skin\/texture gate/.test(e.message))throw e}
   }
   if(triangles)break
  }
  if(!triangles)throw last||Error('optimization failed')
  const sha256=hash(f)
  if(modelHashes.has(sha256))throw Error('duplicate output')
  sourceHashes.add(sourceSHA);modelHashes.add(sha256)
  const entry={...row,sourceSHA,sha256,bytes:f.length,triangles,clips,front:license.front,vrmVersion:license.version,embedded:license.embedded,rightsEvidence:license.rightsEvidence,reviewed:false}
  report.accepted.push(entry)
  await fs.writeFile(path.join(out,row.id+'.json'),JSON.stringify(entry,null,2)+'\n')
  console.log('ACTUAL GLB '+row.id+' '+f.length+' '+triangles)
 }catch(e){await fs.rm(final,{force:true});report.rejected.push({id:row.id,error:String(e.message)});console.error(row.id,e.message);if(/HTTP (401|403|429)/.test(e.message)){await save();throw e}}
 finally{await fs.rm(d,{recursive:true,force:true});await save()}
}
if(report.accepted.length!==1)throw Error('exactly one real Sunshine model required')
