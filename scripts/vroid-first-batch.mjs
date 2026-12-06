import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
const rows=JSON.parse(await fs.readFile('scripts/vroid-first-batch-sources.json','utf8'))
const dir=path.resolve('artifacts/vroid-first-batch'), out=path.resolve('frontend/public/character-models')
await fs.mkdir(dir,{recursive:true})
const clips=['idle','run','jump','attack','swing','hit','fall','wave','victory','lose']
const report={accepted:[],rejected:[]}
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
await save()
for(const row of rows){
 const d=path.join(dir,row.id);await fs.mkdir(d,{recursive:true})
 const raw=path.join(d,'source.vrm'),animated=path.join(d,'animated.glb'),weld=path.join(d,'weld.glb'),simplified=path.join(d,'simplified.glb'),final=path.join(out,row.id+'.glb')
 try{
  const res=await fetch(row.source,{redirect:'error',signal:AbortSignal.timeout(90000)})
  if(!res.ok)throw Error('HTTP '+res.status)
  const chunks=[];let n=0;for await(const c of res.body){n+=c.length;if(n>row.size)throw Error('size limit');chunks.push(c)}
  const b=Buffer.concat(chunks)
  if(b.length!==row.size||hash(Buffer.concat([Buffer.from('blob '+b.length+'\0'),b]),'sha1')!==row.blob)throw Error('source Git hash mismatch')
  if(glb(b).extensions?.VRM?.meta?.licenseName!=='CC0')throw Error('embedded CC0 not verified')
  const sourceSHA=hash(b);await fs.writeFile(raw,b)
  run('python3',['scripts/anime-150-motion.py',raw,animated,sourceSHA])
  cli('weld',animated,weld)
  cli('simplify',weld,simplified,'--ratio','0.55','--error','0.025')
  cli('resize',simplified,final,'--width','512','--height','512')
  let f=await fs.readFile(final)
  if(f.length>5*1024*1024){await fs.rm(final);cli('resize',simplified,final,'--width','256','--height','256');f=await fs.readFile(final)}
  const triangles=validate(f),sha256=hash(f)
  if(report.accepted.some(x=>x.sha256===sha256))throw Error('duplicate output')
  const entry={...row,sourceSHA,sha256,bytes:f.length,triangles,clips,front:'-Z',reviewed:false}
  report.accepted.push(entry)
  await fs.writeFile(path.join(out,row.id+'.json'),JSON.stringify(entry,null,2)+'\n')
  console.log('ACTUAL GLB '+row.id+' '+f.length+' '+triangles)
 }catch(e){await fs.rm(final,{force:true});report.rejected.push({id:row.id,error:String(e.message)});console.error(row.id,e.message)}
 finally{await fs.rm(d,{recursive:true,force:true});await save()}
}
if(!report.accepted.length)throw Error('no real model converted')
