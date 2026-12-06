import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {chromium} from 'playwright'
import {createServer} from 'vite'
const dir=path.resolve(process.argv[2]),server=await createServer({server:{host:'127.0.0.1',port:0}})
const report=[],seen=new Set()
let browser
try{
 await server.listen();browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 const page=await browser.newPage()
 await page.goto(new URL('e2e/anime-150-harness.html',server.resolvedUrls.local[0]).href)
 await page.waitForFunction(()=>typeof window.anime150Render==='function')
 const ids=await page.evaluate(()=>window.anime150Ids)
 if(ids.length!==150)throw Error('expected 150 visible IDs')
 for(const id of ids){
  const {data,solid}=await page.evaluate(id=>window.anime150Render(id),id)
  if(!data.startsWith('data:image/webp;base64,'))throw Error('WebP unavailable')
  const b=Buffer.from(data.split(',')[1],'base64'),sha=createHash('sha256').update(b).digest('hex')
  if(seen.has(sha)||b.length>200*1024)throw Error('duplicate/oversize portrait '+id)
  seen.add(sha)
  await fs.writeFile(path.join(dir,'models',id+'.webp'),b)
  await fs.writeFile('public/character-models/'+id+'.webp',b)
  report.push({id,solid,sha});await fs.writeFile(path.join(dir,'render-report.json'),JSON.stringify(report,null,2))
  console.log('RENDER '+report.length+'/150 '+id)
 }
}finally{await browser?.close();await server.close()}
