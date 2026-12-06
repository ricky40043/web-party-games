// Actual acquisition + conversion of independent CC0 VRM0 files. No alias clones.
// Sequential downloads, honor provider errors and never bypass rate limits.
import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
const dir=path.resolve(process.argv[2]||'artifacts/anime150'), origin='https://broadside2037.com'
const target=150, maxRaw=30*1024*1024, maxGLB=5*1024*1024
const groups=[['cute','萌系'],['blue-hair','藍髮'],['pink-hair','粉髮'],['green-hair','綠髮'],['blonde-hair','金髮'],['purple-hair','紫髮'],['red-hair','紅髮'],['ginger-hair','橙髮'],['brown-hair','棕髮']]
const clips=['idle','run','jump','attack','swing','hit','fall','wave','victory','lose']
const hash=b=>createHash('sha256').update(b).digest('hex')
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const models=path.join(dir,'models'), scratch=path.join(dir,'scratch')
await fs.mkdir(models,{recursive:true});await fs.mkdir(scratch,{recursive:true})
const report={target,source:origin+'/licence',accepted:[],rejected:[],discovery:[],state:'running'}
const save=()=>fs.writeFile(path.join(dir,'report.json'),JSON.stringify(report,null,2)+'\n')
await save()
async function get(url,max){
 let u=new URL(url)
 for(let i=0;i<3;i++){
  if(u.protocol!=='https:'||u.origin!==origin)throw Error('unexpected download host: '+u.origin)
  const r=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(60000),headers:{'User-Agent':'WebPartyGames-AssetReview/1.0'}})
  if(r.status>=300&&r.status<400&&r.headers.get('location')){u=new URL(r.headers.get('location'),u);continue}
  if(!r.ok)throw Error('HTTP '+r.status+' '+u.pathname)
  if(Number(r.headers.get('content-length')||0)>max)throw Error('response size exceeded')
  const a=[];let n=0
  for await(const c of r.body){n+=c.length;if(n>max)throw Error('response size exceeded');a.push(c)}
  return Buffer.concat(a)
 }
 throw Error('redirect limit')
}
const plain=s=>s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/\s+/g,' ').trim()
function links(html,group){
 const rows=[]
 for(const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
  const label=plain(m[2]), id=label.match(/#\s*(\d+)\s*CC0\b/i)
  const p=m[1].replace(/^https:\/\/broadside2037\.com(?=\/)/,'')
  if(!id||!/^\/(?:free-)?vrchat-avatars\/[a-z0-9-]+-\d+\/?$/i.test(p)||!p.replace(/\/$/,'').endsWith('-'+id[1]))continue
  // Reject helmets/face coverings and animal heads for this human anime batch.
  if(/helmet|balaclava|mask|skull|furry|wolf|bunny|rabbit|cat-|alien|demon/i.test(p))continue
  const name=label.slice(0,id.index).trim()
  if(name)rows.push({id:'anime-broadside-'+id[1],number:id[1],name,group,source:origin+p.replace(/^\/free-vrchat-avatars\//,'/vrchat-avatars/'),license:'CC0'})
 }
 return rows
}
function parse(b){
 if(b.length<20||b.readUInt32LE(0)!==0x46546c67||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length||b.readUInt32LE(16)!==0x4e4f534a||20+b.readUInt32LE(12)>b.length)throw Error('invalid GLB')
 return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString('utf8'))
}
function check(g){
 if(!g.skins?.length||!g.nodes?.some(n=>Number.isInteger(n.skin))||!g.images?.length||[...(g.buffers??[]),...g.images].some(x=>x.uri))throw Error('missing skin or embedded textures')
 let triangles=0
 for(const m of g.meshes??[])for(const p of m.primitives??[]){const n=g.accessors?.[p.indices??p.attributes?.POSITION]?.count;if((p.mode!==undefined&&p.mode!==4)||!Number.isInteger(n)||n<3||n%3)throw Error('invalid triangle primitive');triangles+=n/3}
 if(triangles<1||triangles>20000)throw Error('triangle budget '+triangles)
 return triangles
}
function run(cmd,args){const p=spawnSync(cmd,args,{stdio:'inherit',timeout:120000});if(p.status!==0)throw Error(cmd+' exit '+p.status+' '+(p.error?.message||''))}
const rawHashes=new Set(),modelHashes=new Set()
try{
 const lists=[]
 for(const [slug,group] of groups){
  const html=(await get(origin+'/vrchat-avatars/'+slug,8*1024*1024)).toString('utf8')
  const rows=links(html,group);lists.push(rows);report.discovery.push({slug,count:rows.length});await save();await sleep(1000)
 }
 const unique=new Map()
 for(let i=0;i<Math.max(...lists.map(l=>l.length));i++)for(const l of lists)if(l[i]&&!unique.has(l[i].id))unique.set(l[i].id,l[i])
 if(unique.size<target)throw Error('only '+unique.size+' qualifying CC0 links')
 await fs.writeFile(path.join(dir,'candidates.json'),JSON.stringify([...unique.values()],null,2))
 for(const row of unique.values()){
  if(report.accepted.length===target)break
  let raw,animated,final
  try{
   const html=(await get(row.source,8*1024*1024)).toString('utf8'), text=plain(html)
   if(!/CC0:\s*free to use for anything/i.test(text)||!/DOWNLOAD THIS FREE VRM/i.test(text))throw Error('no individual CC0 evidence')
   // Restrict to human anime head. The trait listing is part of the source page.
   if(!/Avatar traits\s+Head\s+Anime\s*[·•]/i.test(text))throw Error('not verified anime head')
   const url=origin+'/api/vrm/'+row.number+'?download=1'
   const b=await get(url,maxRaw),sourceHash=hash(b),g=parse(b),vrm=g.extensions?.VRM
   if(vrm?.meta?.licenseName!=='CC0'||!vrm?.humanoid?.humanBones?.length)throw Error('embedded VRM0 CC0/rig missing')
   if(rawHashes.has(sourceHash))throw Error('duplicate raw bytes')
   check(g);raw=path.join(scratch,row.id+'.vrm');animated=path.join(scratch,row.id+'.glb');final=path.join(models,row.id+'.glb')
   await fs.writeFile(raw,b)
   run('python3',['scripts/anime-150-motion.py',raw,animated,sourceHash])
   const a=await fs.readFile(animated)
   if(a.length>maxGLB){
    run('npx',['--yes','--package=@gltf-transform/cli@4.5.0','gltf-transform','resize',animated,final,'--width','512','--height','512'])
   }else await fs.copyFile(animated,final)
   const out=await fs.readFile(final),fg=parse(out),triangles=check(fg),sha256=hash(out)
   if(out.length>maxGLB||modelHashes.has(sha256))throw Error('optimized size or duplicate model')
   if((fg.extensionsRequired??[]).some(x=>/draco|meshopt|basisu/i.test(x)))throw Error('unsupported compression')
   for(const name of clips){const c=fg.animations?.find(x=>x.name===name);if(!c||c.channels.filter(x=>x.target.path==='rotation').length<8)throw Error('missing skeletal animation '+name)}
   rawHashes.add(sourceHash);modelHashes.add(sha256)
   const accepted={...row,download:url,sourceHash,sha256,bytes:out.length,triangles,front:'-Z',clips,reviewed:false}
   report.accepted.push(accepted);await fs.writeFile(path.join(models,row.id+'.json'),JSON.stringify(accepted,null,2)+'\n')
   console.log('ACTUAL GLB '+report.accepted.length+'/'+target+' '+row.id+' '+out.length+' bytes')
  }catch(e){
   if(final)await fs.rm(final,{force:true})
   report.rejected.push({id:row.id,source:row.source,error:String(e.message)})
   // Stop on access denial/rate limiting or service failure, not retry with another identity.
   if(/HTTP (401|403|429|5\d\d)|unexpected download host|fetch failed|timeout/i.test(String(e.message)))throw e
   if(report.accepted.length===0&&report.rejected.length>=5)throw Error('first five candidates failed; review source/rig before mass download')
  }finally{
   if(raw)await fs.rm(raw,{force:true});if(animated)await fs.rm(animated,{force:true})
   await save();await sleep(1500)
  }
 }
 if(report.accepted.length!==target)throw Error('only '+report.accepted.length+' actual valid GLBs')
 report.state='converted';await save()
}catch(e){report.state='blocked';report.error=String(e.message);await save();console.error(e);process.exitCode=1}
