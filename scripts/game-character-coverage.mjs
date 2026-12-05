import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const base=path.join(root,'frontend/src/games'),sdk=path.join(root,'frontend/src/sdk')
const catalog=JSON.parse(fs.readFileSync(path.join(root,'backend/internal/catalog/games.json'),'utf8')).games
const read=p=>fs.readFileSync(p,'utf8')
const ctor=/new\s+(?:three\.)?PartyCharacter\s*\(/
const show=/\b(?:three\.)?buildShowStage\s*\(/
const stage=read(path.join(sdk,'three/stage.ts'))
const sharedShow=ctor.test(stage)
const sharedExpansion=ctor.test(read(path.join(sdk,'expansion-round.ts')))&&/\bextends\s+ExpansionRound\b/.test(read(path.join(sdk,'batch-176-stage.ts')))
function reachable(entry,folder){
 const seen=new Set(),files=[]
 function visit(p){
  if(seen.has(p)||!fs.existsSync(p)||!p.startsWith(folder+path.sep))return
  seen.add(p);const source=read(p);files.push({p,source})
  for(const m of source.matchAll(/(?:\bfrom\s*|\bimport\s*)['"](\.\/?[^'"]+)['"]/g)){
   const dest=path.resolve(path.dirname(p),m[1])
   for(const candidate of [dest,dest+'.ts',path.join(dest,'index.ts')]){
    if(candidate.endsWith('.ts')&&fs.existsSync(candidate)){visit(candidate);break}
   }
  }
 }
 visit(entry);return files
}
const report=[]
for(const row of catalog.filter(g=>['done','in-progress'].includes(g.implementationStatus))){
 const folder=path.join(base,row.gameId),entry=path.join(folder,'index.ts')
 if(!fs.existsSync(entry)){report.push({id:row.gameId,status:'missing-module',evidence:[]});continue}
 const files=reachable(entry,folder),s=files[0].source
 const evidence=files.filter(f=>ctor.test(f.source)||sharedShow&&show.test(f.source)).map(f=>path.relative(root,f.p))
 const status=ctor.test(s)?'direct-sdk-constructor':sharedExpansion&&/\bextends\s+(?:BatchStage|ExpansionRound)\b/.test(s)&&/\bthis\.(?:character|characters)\s*\(/.test(s)?'known-shared-stage':evidence.length?'indirect-shared-scene':'manual-review-required'
 report.push({id:row.gameId,status,evidence:status==='known-shared-stage'?[path.relative(root,entry),'frontend/src/sdk/expansion-round.ts']:evidence})
}
const counts=Object.fromEntries([...new Set(report.map(x=>x.status))].map(k=>[k,report.filter(x=>x.status===k).length]))
const out=process.argv[2]??'artifacts/game-character-coverage.json'
fs.mkdirSync(path.dirname(out),{recursive:true})
fs.writeFileSync(out,JSON.stringify({total:report.length,counts,report,note:'Static local import reachability and common SDK constructor evidence, not proof of actual per-game visual render.'},null,2)+'\n')
console.log(JSON.stringify({total:report.length,counts}))
if(process.argv.includes('--require-all')&&(counts['manual-review-required']||counts['missing-module']))process.exitCode=1
