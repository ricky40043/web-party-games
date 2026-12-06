import fs from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const [base,head,out]=process.argv.slice(2).map(x=>path.resolve(x))
fs.mkdirSync(out,{recursive:true})
const sha=b=>createHash('sha256').update(b).digest('hex')
const read=(root,p)=>fs.readFileSync(path.join(root,p))
const json=(root,p)=>JSON.parse(read(root,p))
const invPath='docs/character-model-inventory.json'
const manifestPath='frontend/src/sdk/three/approved-character-models.ts'
const gatePath='scripts/character-models.mjs'
const assetDir='frontend/public/character-models/'
const shaGit=root=>spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).stdout.trim()
function execute(root,name,args,tag){
 const result=spawnSync('node',args,{cwd:path.join(root,'frontend'),encoding:'utf8'})
 if(result.error||result.status===null)throw result.error||Error('node process terminated')
 const log={command:'node '+args.join(' '),cwd:'frontend',exitCode:result.status,stdout:result.stdout,stderr:result.stderr}
 fs.writeFileSync(path.join(out,tag+'-'+name+'.json'),JSON.stringify(log,null,2)+'\n')
 console.log(tag,name,JSON.stringify(log))
 return {exitCode:result.status,report:JSON.parse(result.stdout)}
}
function inventory(root,tag){
 const rows=json(root,invPath)
 const strict=execute(root,'full-release',['../scripts/character-models.mjs','--check','--require-all'],tag)
 const ordinary=execute(root,'audit',['../scripts/character-models.mjs','--check'],tag)
 const missing=rows.filter(x=>!fs.existsSync(path.join(root,assetDir+x.asset))).map(x=>({id:x.id,path:assetDir+x.asset,reason:'GLB absent (fs.existsSync=false); legacy inventory requires this file'}))
 const present=rows.filter(x=>fs.existsSync(path.join(root,assetDir+x.asset))).map(x=>({id:x.id,files:Object.fromEntries([x.asset,x.id+'.json',x.id+'.webp'].filter(p=>fs.existsSync(path.join(root,assetDir+p))).map(p=>[p,sha(read(root,assetDir+p))]))}))
 return {sha:shaGit(root),strict,ordinary,missing,present,gateSha256:sha(read(root,gatePath)),inventorySha256:sha(read(root,invPath)),manifestSha256:sha(read(root,manifestPath))}
}
const a=inventory(base,'main'),b=inventory(head,'pr')
const allAssets=root=>Object.fromEntries(fs.readdirSync(path.join(root,assetDir),{withFileTypes:true}).filter(e=>e.isFile()).map(e=>[e.name,sha(read(root,assetDir+e.name))]))
const oldFiles=allAssets(base),newFiles=allAssets(head)
const assetDiff={oldFileCount:Object.keys(oldFiles).length,headFileCount:Object.keys(newFiles).length,changedOldFiles:Object.keys(oldFiles).filter(p=>oldFiles[p]!==newFiles[p]),addedFiles:Object.keys(newFiles).filter(p=>!(p in oldFiles))}
fs.writeFileSync(path.join(out,'all-asset-diff.json'),JSON.stringify(assetDiff,null,2))
console.log('ALL_ASSET_DIFF '+JSON.stringify(assetDiff))
const oldIDs=new Set(a.missing.map(x=>x.id)),newIDs=new Set(b.missing.map(x=>x.id))
const added=b.missing.filter(x=>!oldIDs.has(x.id)),resolved=a.missing.filter(x=>!newIDs.has(x.id))
const oldPresent=new Map(a.present.map(x=>[x.id,JSON.stringify(x.files)]))
const changedExisting=b.present.filter(x=>oldPresent.has(x.id)&&oldPresent.get(x.id)!==JSON.stringify(x.files)).map(x=>x.id)
const summary={main:a,pr:b,diff:{newMissing:added,resolvedMissing:resolved,changedExisting,strictOutputEqual:JSON.stringify(a.strict)===JSON.stringify(b.strict),sameGate:a.gateSha256===b.gateSha256,sameInventory:a.inventorySha256===b.inventorySha256,sameApprovedManifest:a.manifestSha256===b.manifestSha256}}
fs.writeFileSync(path.join(out,'legacy-comparison.json'),JSON.stringify(summary,null,2)+'\n')
fs.writeFileSync(path.join(out,'missing-ids.tsv'),'id\tmain\tpr\treason\tpath\n'+a.missing.map(x=>[x.id,'missing',newIDs.has(x.id)?'missing':'present',x.reason,x.path].join('\t')).concat(added.map(x=>[x.id,'present','missing',x.reason,x.path].join('\t'))).join('\n')+'\n')
console.log('LEGACY_DIFF '+JSON.stringify({main:a.strict,pr:b.strict,...summary.diff,missingIDs:b.missing.map(x=>x.id)}))
const trial=spawnSync('node',['scripts/audit-vroid-sixth-batch.mjs'],{cwd:head,encoding:'utf8'})
fs.writeFileSync(path.join(out,'sixth-batch-audit.json'),JSON.stringify({exitCode:trial.status,stdout:trial.stdout,stderr:trial.stderr},null,2))
console.log('TRIAL_AUDIT '+JSON.stringify({exitCode:trial.status,stdout:trial.stdout,stderr:trial.stderr}))
const report=json(head,'docs/vroid-sixth-batch-report.json'),renders=json(head,'docs/vroid-sixth-batch-render-report.json')
const allPrior=[...json(head,'docs/vroid-first-batch-report.json').accepted,...json(head,'docs/vroid-next-thirty-report.json').accepted,...json(head,'docs/vroid-third-batch-report.json').accepted,...json(head,'docs/vroid-fourth-batch-report.json').accepted,...json(head,'docs/vroid-fifth-batch-report.json').accepted]
const priorRenders=[...json(head,'docs/vroid-first-batch-render-report.json'),...json(head,'docs/vroid-next-thirty-render-report.json'),...json(head,'docs/vroid-third-batch-render-report.json'),...json(head,'docs/vroid-fourth-batch-render-report.json'),...json(head,'docs/vroid-fifth-batch-render-report.json')]
const ids=new Set(allPrior.map(x=>x.id)),sourceHashes=new Set(allPrior.map(x=>x.sourceSHA)),modelHashes=new Set(allPrior.map(x=>x.sha256)),portraitHashes=new Set(priorRenders.map(x=>x.sha))
const results=[]
for(const row of report.accepted){
 const checks={}
 const item={id:row.id,checks}
 try{
  const meta=json(head,assetDir+row.id+'.json'),glb=read(head,assetDir+row.id+'.glb'),portrait=read(head,assetDir+row.id+'.webp'),render=renders.find(x=>x.id===row.id)
  assert.deepEqual(meta,row);checks.metadata=true
  assert.ok(!ids.has(row.id)&&!sourceHashes.has(row.sourceSHA)&&!modelHashes.has(sha(glb))&&!portraitHashes.has(sha(portrait)));checks.crossBatchUnique=true
  assert.equal(sha(glb),row.sha256);assert.equal(sha(portrait),render.sha);checks.hashes=true
  assert.equal(glb.length,row.bytes);assert.ok(glb.length<=5*1024*1024);assert.equal(glb.readUInt32LE(0),0x46546c67);assert.equal(glb.readUInt32LE(4),2);assert.equal(glb.readUInt32LE(8),glb.length);assert.equal(glb.readUInt32LE(16),0x4e4f534a);checks.containerAndSize=true
  const g=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString())
  assert.ok(g.skins?.length&&g.nodes.some(n=>Number.isInteger(n.skin)));checks.skin=true
  assert.ok(g.images?.length&&![...g.buffers,...g.images].some(x=>x.uri));assert.ok(!(g.extensionsRequired??[]).some(x=>/draco|meshopt|basisu/i.test(x)));checks.embeddedTextures=true
  let triangles=0;for(const m of g.meshes)for(const p of m.primitives){assert.ok(p.mode===undefined||p.mode===4);const n=g.accessors[p.indices??p.attributes.POSITION].count;assert.ok(n>0&&n%3===0);triangles+=n/3}
  assert.ok(triangles>0&&triangles<=20000);assert.equal(triangles,row.triangles);checks.triangles=true
  const required=['idle','run','jump','attack','swing','hit','fall','wave','victory','lose']
  for(const name of required)assert.ok(g.animations.find(a=>a.name===name&&a.channels.filter(c=>c.target.path==='rotation').length>=8&&a.samplers?.length))
  checks.tenClips=true
  assert.ok(portrait.length<=200*1024&&portrait.toString('ascii',0,4)==='RIFF'&&portrait.toString('ascii',8,12)==='WEBP'&&render.solid>500);checks.portrait=true
  assert.equal(row.kind,'broadside-cc0');assert.equal(meta.embedded.licenseName,'CC0');assert.equal(meta.license,'https://creativecommons.org/publicdomain/zero/1.0/');assert.equal(meta.sourceSHA,meta.sourceSHA256)
  assert.ok(/^[0-9a-f]{64}$/.test(meta.archiveSHA256));assert.ok(meta.rightsEvidence)
  assert.ok(json(head,'scripts/vroid-sixth-batch-sources.json').some(p=>p.page===row.source&&p.key===row.pack&&p.archive===row.archive&&p.characters.some(([n,id])=>n===row.name&&id===row.number)))
  checks.embeddedRights=true
  assert.equal(meta.reviewed,false);assert.ok(!json(head,invPath).some(x=>x.id===row.id));checks.separateTrialNotLegacyApproval=true
  const roster=read(head,'frontend/src/downloaded-vroid.ts').toString(),runtime=read(head,'frontend/src/sdk/three/playable-character-models.ts').toString(),server=read(head,'backend/internal/room/room.go').toString()
  assert.ok(roster.includes('"'+row.id+'"')&&runtime.includes('"'+row.id+'.glb"')&&runtime.includes('"'+row.id+'.webp"')&&server.includes('"'+row.id+'"'));checks.roster=true
  ids.add(row.id);sourceHashes.add(row.sourceSHA);modelHashes.add(sha(glb));portraitHashes.add(sha(portrait))
  Object.assign(item,{status:'pass',bytes:glb.length,triangles,clips:required.length,modelSHA256:sha(glb),portraitSHA256:sha(portrait),license:row.license,reviewed:meta.reviewed})
 }catch(e){Object.assign(item,{status:'fail',error:String(e.message)})}
 results.push(item);console.log('TRIAL_RESULT '+JSON.stringify(item))
}
fs.writeFileSync(path.join(out,'thirty-models.json'),JSON.stringify(results,null,2)+'\n')
assert.equal(a.sha,'c5f2434de2a41511426789a7acb0d2438c9ffe0f');assert.equal(b.sha,'c92e20944752f5ef334c7f31cc855df254130c93')
assert.equal(a.strict.exitCode,1);assert.equal(b.strict.exitCode,1)
assert.deepEqual(a.strict.report,{total:148,approved:9,missing:139,invalid:['missing 139 models']})
assert.deepEqual(b.strict,a.strict);assert.deepEqual(a.ordinary,{exitCode:0,report:{total:148,approved:9,missing:139,invalid:[]}});assert.deepEqual(b.ordinary,a.ordinary)
assert.equal(a.missing.length,139);assert.deepEqual(b.missing,a.missing);assert.deepEqual(b.present,a.present)
assert.ok(summary.diff.sameGate&&summary.diff.sameInventory&&summary.diff.sameApprovedManifest)
assert.deepEqual(assetDiff.changedOldFiles,[]);assert.equal(assetDiff.addedFiles.length,90);assert.equal(trial.status,0);assert.equal(results.length,30);assert.ok(results.every(x=>x.status==='pass'))
console.log('COMPARISON PASSED: unchanged legacy strict release failure (1 on both); thirty trial models independently pass. Original gate remains red.')
