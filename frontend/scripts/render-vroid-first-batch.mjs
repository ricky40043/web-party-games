import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {chromium} from 'playwright'
import {createServer} from 'vite'
const dir=path.resolve('../artifacts/vroid-first-batch'),r=JSON.parse(await fs.readFile(path.join(dir,'report.json'),'utf8'))
const server=await createServer({server:{host:'127.0.0.1',port:0}})
let browser;const result=[],seen=new Set()
try{
 await server.listen();browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 const page=await browser.newPage()
 await page.goto(new URL('e2e/anime-150-harness.html',server.resolvedUrls.local[0]).href)
 await page.waitForFunction(()=>typeof window.anime150Render==='function')
 for(const x of r.accepted){
  const {data,solid}=await page.evaluate(id=>window.anime150Render(id),x.id)
  if(!data.startsWith('data:image/webp;base64,'))throw Error('WebP unavailable')
  const b=Buffer.from(data.split(',')[1],'base64'),sha=createHash('sha256').update(b).digest('hex')
  if(b.length>200*1024||seen.has(sha))throw Error('portrait budget/duplicate')
  seen.add(sha);await fs.writeFile('public/character-models/'+x.id+'.webp',b);result.push({id:x.id,solid,sha})
  await fs.writeFile(path.join(dir,'render-report.json'),JSON.stringify(result,null,2))
  console.log('ACTUAL RENDER '+x.id)
 }
}finally{await browser?.close();await server.close()}
