// Staging only: does not publish assets, change runtime or delete legacy characters.
import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
function candidateLinks(html,group){
 const rows=[];
 for(const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
  const label=m[2].replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim(), id=label.match(/#\s*(\d+)\s*CC0\b/i);
  const p=m[1].replace(/^https:\/\/broadside2037\.com(?=\/)/,"");
  if(!id||!/^\/(?:free-)?vrchat-avatars\/[a-z0-9-]+-\d+\/?$/i.test(p)||!p.replace(/\/$/,"").endsWith("-"+id[1]))continue;
  const name=label.slice(0,id.index).trim();
  if(name)rows.push({id:"anime-broadside-"+id[1],name,group,source:"https://broadside2037.com"+p,license:"CC0",reviewed:false});
 }return rows;
}
function checkPage(html,row){
 const plain=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<[^>]*>/g," ").replace(/\s+/g," ");
 const id=row.id.match(/^anime-broadside-(\d+)$/)?.[1];
 if(!id||!/^https:\/\/broadside2037\.com\/(?:free-)?vrchat-avatars\/[a-z0-9-]+-\d+\/?$/i.test(row.source)||!row.source.replace(/\/$/,"").endsWith("-"+id))throw Error("source/id mismatch");
 if(!/CC0:\s*free to use for anything/i.test(plain)||!/DOWNLOAD THIS FREE VRM/i.test(plain))throw Error("missing individual CC0/download evidence");
 return "https://broadside2037.com/api/vrm/"+id+"?download=1";
}
function inspect(b){
 if(b.length<20||b.length>30*1024*1024||b.readUInt32LE(0)!==0x46546c67||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length||b.readUInt32LE(16)!==0x4e4f534a||20+b.readUInt32LE(12)>b.length)throw Error('invalid VRM container')
 const g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString('utf8').trim())
 const bones=g.extensions?.VRM?.humanoid?.humanBones||g.extensions?.VRMC_vrm?.humanoid?.humanBones
 if(!bones||!Object.keys(bones).length||!g.skins?.length||!g.nodes?.some(n=>Number.isInteger(n.skin)))throw Error('no humanoid skeleton')
 if(!g.images?.length||[...(g.buffers||[]),...g.images].some(x=>x.uri))throw Error('missing embedded textures or external URI')
 let triangles=0
 for(const mesh of g.meshes||[])for(const p of mesh.primitives||[]){
  const n=g.accessors?.[p.indices??p.attributes?.POSITION]?.count
  if((p.mode!==undefined&&p.mode!==4)||!Number.isInteger(n)||n<3||n%3)throw Error('invalid triangle primitive')
  triangles+=n/3
 }
 if(triangles<1||triangles>20000)throw Error('triangle budget exceeded')
 const embeddedLicense=g.extensions?.VRM?.meta?.licenseName??g.extensions?.VRMC_vrm?.meta?.licenseUrl??null
 if(!['CC0','https://creativecommons.org/publicdomain/zero/1.0/'].includes(embeddedLicense))throw Error('embedded license not CC0; resolve manually')
 return {triangles,bytes:b.length,embeddedLicense,animations:(g.animations||[]).map(a=>a.name)}
}
const origin='https://broadside2037.com'
const groups=['cute','blue-hair','pink-hair','green-hair','blonde-hair','purple-hair','red-hair','ginger-hair','brown-hair']
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function get(url,max){
 const u=new URL(url);if(u.origin!==origin)throw Error('unexpected origin')
 const r=await fetch(u,{signal:AbortSignal.timeout(45000),redirect:'error',headers:{'User-Agent':'WebPartyGames-AssetReview/1.0'}})
 if(!r.ok)throw Error('HTTP '+r.status)
 if(Number(r.headers.get('content-length')||0)>max)throw Error('response exceeds budget')
 const chunks=[];let n=0
 for await(const c of r.body){n+=c.length;if(n>max)throw Error('response exceeds budget');chunks.push(c)}
 return Buffer.concat(chunks)
}
const [mode,folder='artifacts/anime-150',arg]=process.argv.slice(2),dir=path.resolve(folder)
if(mode==='--self-test'){
 const rows=candidateLinks("<a href=\"/vrchat-avatars/anime-red-hair-slicks-4778\"><span>Slicks</span> #4778 <b>CC0</b></a><a href=\"/vrchat-avatars/paid-1\">Paid #1 Commercial</a><a href=\"https://evil.example/vrchat-avatars/fake-2\">Fake #2 CC0</a>",'cute')
 assert.equal(rows.length,1);assert.equal(rows[0].id,'anime-broadside-4778')
 assert.match(checkPage('CC0: free to use for anything DOWNLOAD THIS FREE VRM',rows[0]),/4778\?download=1$/)
 assert.throws(()=>checkPage('Commercial DOWNLOAD THIS FREE VRM',rows[0]))
 assert.throws(()=>inspect(Buffer.alloc(20)))
 console.log('5 fixture assertions passed')
}else if(mode==='discover'){
 await fs.mkdir(dir,{recursive:true});const lists=[]
 for(const group of groups){lists.push(candidateLinks((await get(origin+'/vrchat-avatars/'+group,8*1024*1024)).toString('utf8'),group));await sleep(750)}
 const unique=new Map()
 for(const row of lists.shift()||[])unique.set(row.id,row)
 for(let i=0;i<Math.max(0,...lists.map(l=>l.length));i++)for(const l of lists)if(l[i]&&!unique.has(l[i].id))unique.set(l[i].id,l[i])
 if(unique.size<150)throw Error('only '+unique.size+' candidates; do not fabricate remainder')
 await fs.writeFile(path.join(dir,'candidates.json'),JSON.stringify([...unique.values()].slice(0,150),null,2)+'\n',{flag:'wx'})
 console.log('150 unreviewed candidates; inspect before download')
}else if(mode==='download'){
 const rows=JSON.parse(await fs.readFile(path.join(dir,'candidates.json'),'utf8'))
 if(rows.length!==150||new Set(rows.map(r=>r.id)).size!==150)throw Error('expected 150 unique candidates')
 const limit=arg===undefined?5:Number(arg)
 if(!Number.isInteger(limit)||limit<1||limit>150)throw Error('limit 1..150')
 const out=path.join(dir,'raw');await fs.mkdir(out,{recursive:true})
 const report=[],hashes=new Set()
 for(const row of rows.slice(0,limit)){
  try{
   if(!/^anime-broadside-\d+$/.test(row.id)||row.license!=='CC0')throw Error('invalid candidate')
   const url=checkPage((await get(row.source,8*1024*1024)).toString('utf8'),row)
   const file=path.join(out,row.id+'.vrm')
   let b;try{b=await fs.readFile(file)}catch(e){if(e.code!=='ENOENT')throw e;b=await get(url,30*1024*1024)}
   const stats=inspect(b),sha256=createHash('sha256').update(b).digest('hex')
   if(hashes.has(sha256))throw Error('duplicate asset bytes')
   hashes.add(sha256)
   try{await fs.writeFile(file,b,{flag:'wx'})}catch(e){if(e.code!=='EEXIST')throw e}
   report.push({...row,download:url,sha256,...stats,stage:'raw-validated',reviewed:false})
  }catch(e){report.push({...row,stage:'blocked',error:String(e.message)});break}
  await sleep(1000)
 }
 await fs.writeFile(path.join(dir,'download-report.json'),JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify({requested:limit,validated:report.filter(x=>x.stage==='raw-validated').length,blocked:report.filter(x=>x.stage==='blocked').length}))
 if(report.length!==limit||report.some(x=>x.stage==='blocked'))process.exitCode=1
}else throw Error('usage: node scripts/anime-150-intake.mjs --self-test | discover [folder] | download [folder] [limit]')
