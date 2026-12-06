import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {chromium} from 'playwright'
import {createServer} from 'vite'
const dir=path.resolve('../artifacts/sunshine-review'),r=JSON.parse(await fs.readFile(path.join(dir,'report.json'),'utf8'))
const server=await createServer({server:{host:'127.0.0.1',port:0}})
let browser;const result=[],seen=new Set()
try{
 await server.listen();browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 const page=await browser.newPage()
 await page.goto(new URL('e2e/anime-150-harness.html',server.resolvedUrls.local[0]).href)
 await page.waitForFunction(()=>typeof window.anime150Render==='function')
 const prior=[...JSON.parse(await fs.readFile('../docs/vroid-first-batch-render-report.json','utf8')),...JSON.parse(await fs.readFile('../docs/vroid-next-thirty-render-report.json','utf8')),...JSON.parse(await fs.readFile('../docs/vroid-third-batch-render-report.json','utf8')),...JSON.parse(await fs.readFile('../docs/vroid-fourth-batch-render-report.json','utf8')),...JSON.parse(await fs.readFile('../docs/vroid-fifth-batch-render-report.json','utf8')),...JSON.parse(await fs.readFile('../docs/vroid-sixth-batch-render-report.json','utf8')),...JSON.parse(await fs.readFile('../docs/vroid-seventh-batch-render-report.json','utf8'))];for(const p of prior)seen.add(p.sha)
 for(const file of await fs.readdir('public/character-models'))if(file.endsWith('.webp'))seen.add(createHash('sha256').update(await fs.readFile('public/character-models/'+file)).digest('hex'))
 const survivors=[]
 for(const x of r.accepted){
  try{
  const {data,solid}=await page.evaluate(id=>window.anime150Render(id),x.id)
  if(!data.startsWith('data:image/webp;base64,'))throw Error('WebP unavailable')
  const b=Buffer.from(data.split(',')[1],'base64'),sha=createHash('sha256').update(b).digest('hex')
  if(b.length>200*1024||solid<=500||seen.has(sha))throw Error('portrait budget/duplicate')
  seen.add(sha);await fs.writeFile('public/character-models/'+x.id+'.webp',b);result.push({id:x.id,solid,sha})
  await fs.writeFile(path.join(dir,'render-report.json'),JSON.stringify(result,null,2))
  console.log('ACTUAL RENDER '+x.id);survivors.push(x)
  }catch(e){
   r.rejected.push({id:x.id,error:'render: '+String(e.message)})
   for(const ext of ['glb','json','webp'])await fs.rm('public/character-models/'+x.id+'.'+ext,{force:true})
   console.error('REJECTED RENDER '+x.id,e.message)
  }
 }
 r.accepted=survivors;await fs.writeFile(path.join(dir,'report.json'),JSON.stringify(r,null,2))
 if(survivors.length!==1)throw Error('exactly one real WebGL render required')
}finally{await browser?.close();await server.close()}
