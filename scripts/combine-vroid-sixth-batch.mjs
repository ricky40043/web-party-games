import fs from 'node:fs/promises'
const root='artifacts/vroid-sixth-batch'
const prev=JSON.parse(await fs.readFile('docs/vroid-fifth-batch-report.json','utf8')).accepted
const seen=new Set(prev.map(x=>x.id)),hashes=new Set(prev.map(x=>x.sourceSHA))
const all=await Promise.all(['pink','cyber','bunny'].map(async key=>JSON.parse(await fs.readFile(root+'/'+key+'/sources.json','utf8'))))
const pink=all[0].filter(x=>!seen.has(x.id))
const other=all[1].flatMap((x,i)=>[x,all[2][i]])
const rows=[]
for(const x of [...pink,...other]){
 if(seen.has(x.id)||hashes.has(x.sourceSHA256))throw Error('duplicate candidate '+x.id)
 seen.add(x.id);hashes.add(x.sourceSHA256);rows.push(x)
}
if(rows.length!==38)throw Error('expected 38 unique candidates')
await fs.writeFile(root+'/sources.json',JSON.stringify(rows,null,2))
for(const x of rows)await fs.copyFile(root+'/'+x.pack+'/'+x.id+'.vrm',root+'/'+x.id+'.vrm')
console.log('CANDIDATES '+rows.length+' distinct new source models')
