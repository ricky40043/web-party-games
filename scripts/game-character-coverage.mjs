import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const base=path.join(root,'frontend/src/games')
const sdk=path.join(root,'frontend/src/sdk')
const catalog=JSON.parse(fs.readFileSync(path.join(root,'backend/internal/catalog/games.json'),'utf8')).games
const read=p=>fs.readFileSync(p,'utf8')
const report=[]
for(const row of catalog.filter(g=>['done','in-progress'].includes(g.implementationStatus))){
  const p=path.join(base,row.gameId,'index.ts')
  if(!fs.existsSync(p)){report.push({id:row.gameId,status:'missing-module'});continue}
  const s=read(p)
  const direct=/new\s+(?:three\.)?PartyCharacter\s*\(/.test(s)
  // Known shared expansion API; follow BatchStage -> ExpansionRound -> PartyCharacter.
  const shared=/\bextends\s+(?:BatchStage|ExpansionRound)\b/.test(s)
    && /\bthis\.(?:character|characters)\s*\(/.test(s)
    && /new\s+three\.PartyCharacter\s*\(/.test(read(path.join(sdk,'expansion-round.ts')))
    && /\bextends\s+ExpansionRound\b/.test(read(path.join(sdk,'batch-176-stage.ts')))
  report.push({id:row.gameId,status:direct?'direct-sdk-constructor':shared?'known-shared-stage':'manual-review-required'})
}
const counts=Object.fromEntries([...new Set(report.map(x=>x.status))].map(k=>[k,report.filter(x=>x.status===k).length]))
const out=process.argv[2]??'artifacts/game-character-coverage.json'
fs.mkdirSync(path.dirname(out),{recursive:true})
fs.writeFileSync(out,JSON.stringify({total:report.length,counts,report,note:'Static candidates, not proof every game renders selected characters. Manual review includes indirect paths and games without player figures.'},null,2)+'\n')
console.log(JSON.stringify({total:report.length,counts}))
