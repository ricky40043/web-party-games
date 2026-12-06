import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
const rows=JSON.parse(await fs.readFile('scripts/vroid-fourth-batch-sources.json','utf8'))
const dir=path.resolve('artifacts/vroid-fourth-batch'), out=path.resolve('frontend/public/character-models')
await fs.mkdir(dir,{recursive:true})
const clips=['idle','run','jump','attack','swing','hit','fall','wave','victory','lose']
const report={requested:10,candidates:rows.length,accepted:[],rejected:[]}
const previous=[...JSON.parse(await fs.readFile('docs/vroid-first-batch-report.json','utf8')).accepted,...JSON.parse(await fs.readFile('docs/vroid-next-thirty-report.json','utf8')).accepted,...JSON.parse(await fs.readFile('docs/vroid-third-batch-report.json','utf8')).accepted]
const sourceHashes=new Set(previous.map(x=>x.sourceSHA)), modelHashes=new Set(previous.map(x=>x.sha256))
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
 const v0=g.extensions?.VRM?.meta,v1=g.extensions?.VRMC_vrm?.meta
 if(row.kind==='official-preset'){
  const a=String(v0?.author??'')
  if(!v0||!/VRoid|pixiv/i.test(a)||String(v0.title??'').replace(/[^a-zA-Z0-9]/g,'').toLowerCase()!==row.officialTitle.replace(/[^a-zA-Z0-9]/g,'').toLowerCase())throw Error('official preset identity mismatch: '+a+' / '+v0?.title)
  // The prior batch failed because the old pinned VRM lacks otherLicenseUrl.
  // Direct model-specific publisher terms (not the mirror license) supply
  // that missing evidence. Any contradictory embedded restriction is rejected.
  if(v0.licenseName!=='Other'||v0.allowedUserName!=='Everyone'||v0.commercialUssageName!=='Allow')throw Error('preset embedded rights conflict: '+JSON.stringify(v0))
  const url=String(v0.otherLicenseUrl??'').trim()
  if(url){
   const u=new URL(url)
   if(!['hub.vroid.com','vroid.pixiv.help','vroid.com'].includes(u.hostname))throw Error('preset embedded license URL mismatch')
   if(u.hostname==='hub.vroid.com'){
    const q=u.searchParams
    if(q.get('redistribution')!=='allow'||q.get('modification')!=='allow'||q.get('allowed_to_use_user')!=='everyone'||q.get('corporate_commercial_use')!=='allow')throw Error('preset embedded rights conflict')
   }
  }
  if(!row.officialModel||row.license!=='https://vroid.pixiv.help/hc/en-us/articles/4402394424089')throw Error('missing publisher terms')
  return {version:0,front:'-Z',embedded:{author:a,title:v0.title,licenseName:v0.licenseName,otherLicenseUrl:url,allowedUserName:v0.allowedUserName,commercialUssageName:v0.commercialUssageName},rightsEvidence:row.rightsEvidence}
 }
 if(row.kind==='vrm-public'){
  if(!v1||!v1.authors?.length||!v1.authors.some(a=>String(a).toLowerCase().includes(row.creator.split(',')[0].split(' Inc.')[0].toLowerCase())))throw Error('official VRM author mismatch: '+JSON.stringify(v1?.authors))
  if(v1.allowRedistribution!==true||v1.modification!=='allowModificationRedistribution'||v1.commercialUsage!=='corporation'||v1.avatarPermission!=='everyone')throw Error('VRM public individual rights not explicitly compatible: '+JSON.stringify(v1))
  if(!/^https:\/\/vrm\.dev\/(en\/)?licenses\/1\.0\/?(index)?$/.test(v1.licenseUrl??''))throw Error('VRM license URL mismatch')
  return {version:1,front:'+Z',embedded:v1,rightsEvidence:'Official source README and VRM Public License metadata; retain author and license; do not relicense CC0'}
 }
 throw Error('unsupported candidate rights')
}

await save()
for(const row of rows){
 if(report.accepted.length>=10)break
 const d=path.join(dir,row.id);await fs.mkdir(d,{recursive:true})
 const raw=path.join(d,'source.vrm'),animated=path.join(d,'animated.glb'),weld=path.join(d,'weld.glb'),simplified=path.join(d,'simplified.glb'),final=path.join(out,row.id+'.glb')
 try{
  const res=await fetch(row.source,{redirect:'error',signal:AbortSignal.timeout(90000)})
  if(!res.ok)throw Error('HTTP '+res.status)
  const chunks=[];let n=0;for await(const c of res.body){n+=c.length;if(n>row.size)throw Error('size limit');chunks.push(c)}
  const b=Buffer.concat(chunks)
  if(b.length!==row.size||hash(Buffer.concat([Buffer.from('blob '+b.length+'\0'),b]),'sha1')!==row.blob)throw Error('source Git hash mismatch')
  const license=rights(glb(b),row)
  const sourceSHA=hash(b);if(sourceHashes.has(sourceSHA))throw Error('duplicate source');await fs.writeFile(raw,b)
  run('python3',['scripts/vroid-next-thirty-motion.py',raw,animated,sourceSHA])
  cli('weld',animated,weld)
  let f,triangles,last
  for(const [ratio,error] of [['0.55','0.025'],['0.42','0.035'],['0.32','0.045']]){
   await fs.rm(simplified,{force:true});cli('simplify',weld,simplified,'--ratio',ratio,'--error',error)
   for(const size of ['512','256']){
    await fs.rm(final,{force:true});cli('resize',simplified,final,'--width',size,'--height',size)
    f=await fs.readFile(final)
    try{triangles=validate(f);break}catch(e){last=e;if(!/triangle budget|size\/skin\/texture gate/.test(e.message))throw e}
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
if(!report.accepted.length)throw Error('no real model converted')
