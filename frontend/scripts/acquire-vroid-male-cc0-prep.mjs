import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {chromium} from 'playwright'
const dir=path.resolve('../artifacts/vroid-male-50-prep')
await fs.mkdir(dir,{recursive:true})
const packs=[['albert','https://booth.pm/en/items/2306138','Albert_v01.zip'],['gsan','https://booth.pm/en/items/2237531','Gsan_v01.zip'],['chunen','https://booth.pm/en/items/2235027','Chunen_v03_Hige.zip']]
const browser=await chromium.launch({headless:true})
const results=[]
try{
 for(const [key,url,filename] of packs){
  const ctx=await browser.newContext({acceptDownloads:true})
  const page=await ctx.newPage()
  const result={key,url,filename,status:'blocked'}
  let denied=false
  page.on('response',r=>{if([401,403,429].includes(r.status())&&['document','xhr','fetch'].includes(r.request().resourceType()))denied=true})
  try{
   const res=await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000})
   if(!res?.ok())throw Error('publisher HTTP '+res?.status())
   const body=await page.locator('body').innerText()
   await fs.writeFile(path.join(dir,key+'-publisher.txt'),body)
   if(denied||!body.includes(filename)||!/cc0/i.test(body)||!/0 JPY|¥\s*0|￥\s*0/.test(body))throw Error('free publisher CC0 evidence mismatch or denial')
   const link=page.getByRole('link',{name:new RegExp('Free Download.*'+filename.replaceAll('.','\\.'))}).first()
   if(!await link.isVisible())throw Error('normal free download control missing')
   const download=page.waitForEvent('download',{timeout:15000}).catch(()=>null)
   await link.click({timeout:10000})
   const d=await download
   if(denied||!d)throw Error('no download / sign-in or access restriction; stop')
   if(d.suggestedFilename()!==filename)throw Error('filename mismatch')
   const target=path.join(dir,key+'.zip')
   await d.saveAs(target)
   const bytes=await fs.readFile(target)
   if(bytes.length<100000||bytes.length>120*1024*1024||bytes[0]!==0x50||bytes[1]!==0x4b){await fs.rm(target,{force:true});throw Error('archive format/budget')}
   result.status='downloaded_unreviewed';result.bytes=bytes.length;result.sha256=createHash('sha256').update(bytes).digest('hex')
  }catch(e){result.error=String(e.message);await page.screenshot({path:path.join(dir,key+'-blocked.png')}).catch(()=>{})}
  finally{results.push(result);await fs.writeFile(path.join(dir,'report.json'),JSON.stringify(results,null,2));await ctx.close()}
 }
}finally{await browser.close()}
console.log(JSON.stringify(results,null,2))
if(!results.some(x=>x.status==='downloaded_unreviewed'))throw Error('no real CC0 archive acquired; do not count any candidate')
