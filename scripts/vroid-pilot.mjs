import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const source = {
  name: 'VRoid beta AvatarSample_2 / Vivi',
  license: 'CC0',
  rights: 'https://vroid.pixiv.help/hc/en-us/articles/360014900273',
  upstream: 'https://github.com/madjin/vrm-samples/blob/e16eb187100149a315ad92c3c9968f1d5baa6c7d/vroid/beta/Vivi.vrm',
  url: 'https://raw.githubusercontent.com/madjin/vrm-samples/e16eb187100149a315ad92c3c9968f1d5baa6c7d/vroid/beta/Vivi.vrm',
  gitBlob: 'bed294ca40452e8703b530f93db4c5fc015e307d',
  size: 18089136
}
function report(b) {
  if(b.length<20||b.readUInt32LE(0)!==0x46546c67||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length||b.readUInt32LE(16)!==0x4e4f534a||20+b.readUInt32LE(12)>b.length)throw Error('invalid VRM')
  const g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString('utf8').trim())
  const vrm=g.extensions?.VRM
  if(!vrm?.humanoid?.humanBones?.length||!g.skins?.length||!g.nodes?.some(n=>Number.isInteger(n.skin)))throw Error('not a skinned VRM0 humanoid')
  if(!g.images?.length||[...(g.buffers??[]),...g.images].some(x=>x.uri))throw Error('nonembedded assets')
  const bones=new Set(vrm.humanoid.humanBones.map(b=>b.bone))
  for(const n of ['hips','head','leftUpperArm','rightUpperArm','leftUpperLeg','rightUpperLeg'])if(!bones.has(n))throw Error('missing '+n)
  let triangles=0
  for(const mesh of g.meshes??[])for(const p of mesh.primitives??[]){
    const n=g.accessors?.[p.indices??p.attributes?.POSITION]?.count
    if((p.mode!==undefined&&p.mode!==4)||!Number.isInteger(n)||n<3||n%3)throw Error('invalid triangle primitive')
    triangles+=n/3
  }
  if(!triangles)throw Error('empty mesh')
  const clips=(g.animations??[]).map(a=>a.name)
  const required=['idle','run','jump','attack','swing','hit','fall','wave','victory','lose']
  return {triangles,bytes:b.length,bones:[...bones],embeddedLicense:vrm.meta?.licenseName??null,images:g.images.length,clips,missingClips:required.filter(n=>!clips.includes(n)),withinExistingBudget:b.length<=5*1024*1024&&triangles<=20000,sha256:createHash('sha256').update(b).digest('hex'),reviewed:false}
}
if(process.argv[2]==='--self-test'){
  assert.throws(()=>report(Buffer.alloc(20)),/invalid VRM/)
  console.log('invalid-container rejection passed')
}else{
  const dir=path.resolve(process.argv[2]??'artifacts/vroid-pilot')
  await fs.mkdir(dir,{recursive:true})
  const file=path.join(dir,'Vivi.vrm')
  let bytes
  try{bytes=await fs.readFile(file)}catch(e){
    if(e.code!=='ENOENT')throw e
    const response=await fetch(source.url,{signal:AbortSignal.timeout(90000),redirect:'error'})
    if(!response.ok)throw Error('HTTP '+response.status)
    const parts=[];let total=0
    for await(const chunk of response.body){total+=chunk.length;if(total>source.size)throw Error('size exceeds pinned blob');parts.push(chunk)}
    bytes=Buffer.concat(parts)
  }
  const sha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')
  if(bytes.length!==source.size||sha!==source.gitBlob)throw Error('source blob does not match pinned Git object')
  const stats=report(bytes)
  try{await fs.writeFile(file,bytes,{flag:'wx'})}catch(e){if(e.code!=='EEXIST')throw e}
  await fs.writeFile(path.join(dir,'report.json'),JSON.stringify({source,...stats,status:'raw source only; no runtime approval'},null,2)+'\n')
  console.log(JSON.stringify({source,...stats},null,2))
}
