import fs from 'node:fs/promises'
const root='artifacts/vroid-seventh-batch'
const prev=[...JSON.parse(await fs.readFile('docs/vroid-first-batch-report.json','utf8')).accepted,...JSON.parse(await fs.readFile('docs/vroid-next-thirty-report.json','utf8')).accepted,...JSON.parse(await fs.readFile('docs/vroid-third-batch-report.json','utf8')).accepted,...JSON.parse(await fs.readFile('docs/vroid-fourth-batch-report.json','utf8')).accepted,...JSON.parse(await fs.readFile('docs/vroid-fifth-batch-report.json','utf8')).accepted,...JSON.parse(await fs.readFile('docs/vroid-sixth-batch-report.json','utf8')).accepted]
if(prev.length!==85||new Set(prev.map(x=>x.id)).size!==85)throw Error('prior roster must have 85 unique IDs')
const old=new Map(prev.map(x=>[x.id,x])), hashes=new Set(prev.map(x=>x.sourceSHA)), seen=new Set(old.keys())
const packs=await Promise.all(['cyber','bunny','skull'].map(async k=>JSON.parse(await fs.readFile(root+'/'+k+'/sources.json','utf8'))))
const rows=[]
for(const x of [...packs[0].flatMap((x,i)=>[x,packs[1][i]]),...packs[2]]){
 if(old.has(x.id)){if(old.get(x.id).sourceSHA!==x.sourceSHA256)throw Error('existing source changed '+x.id);continue}
 if(seen.has(x.id)||hashes.has(x.sourceSHA256))throw Error('duplicate candidate '+x.id)
 seen.add(x.id);hashes.add(x.sourceSHA256);rows.push(x)
}
if(rows.length!==24)throw Error('expected 24 new unique candidates')
await fs.writeFile(root+'/sources.json',JSON.stringify(rows,null,2))
for(const x of rows)await fs.copyFile(root+'/'+x.pack+'/'+x.id+'.vrm',root+'/'+x.id+'.vrm')
console.log('CANDIDATES '+rows.length)
