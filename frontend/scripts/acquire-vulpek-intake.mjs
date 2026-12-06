import fs from 'node:fs/promises'
import path from 'node:path'
import {chromium} from 'playwright'
const dir=path.resolve('../artifacts/vulpek-intake');await fs.mkdir(dir,{recursive:true})
const url='https://karindou.itch.io/vroid',browser=await chromium.launch({headless:true}),ctx=await browser.newContext({acceptDownloads:true}),page=await ctx.newPage()
let denied=null,download=null;const errors=[]
function watch(p){p.on('response',r=>{const u=new URL(r.url());if((u.hostname.endsWith('itch.io')||u.hostname.endsWith('itch.zone'))&&[401,403,429].includes(r.status())&&['document','xhr','fetch'].includes(r.request().resourceType()))denied={status:r.status(),url:u.origin+u.pathname}});p.on('download',d=>{download=d})}
watch(page);ctx.on('page',p=>{if(p!==page)watch(p)})
try{
 const res=await page.goto(url,{waitUntil:'domcontentloaded',timeout:60000})
 if(!res?.ok()||denied)throw Error('publisher access failure')
 const body=await page.locator('body').innerText();await fs.writeFile(path.join(dir,'publisher.txt'),body)
 const text=body.replace(/\s+/g,' '),rights=await page.locator('a[href*="creativecommons.org/publicdomain/zero/1.0"]').count()
 // Check the public publisher's actual visible CC0 statement and link rather than assuming the browser text has exact line breaks.
 const checks={license:/All models are licensed as\s*CC0\b/i.test(text)&&rights>0,tool:/VRoid Studio/i.test(text)&&/Blender/i.test(text),male:/VULPEK\b/i.test(text)&&/He studies astromancy/i.test(text),archive:/VRM Files V\.03/i.test(text)}
 console.log('publisher checks',JSON.stringify(checks));if(!Object.values(checks).every(Boolean))throw Error('publisher identity/licence mismatch; stop')
 const clickDownload=async p=>{const b=p.getByRole('button',{name:'Download',exact:true}).first(),a=p.getByRole('link',{name:'Download',exact:true}).first();if(await b.isVisible())await b.click({timeout:10000});else if(await a.isVisible())await a.click({timeout:10000});else throw Error('ordinary free Download absent')}
 await clickDownload(page)
 for(let i=0;i<35&&!download;i++){
  if(denied)throw Error('publisher access denied; stop')
  for(const p of ctx.pages()){
   const skip=p.getByText(/No thanks, just take me to the downloads/i).first()
   if(await skip.isVisible()){await skip.click({timeout:10000});break}
   if(p.url()!==url&&await p.getByText('VRM Files V.03',{exact:true}).first().isVisible()){await clickDownload(p);break}
  }
  await page.waitForTimeout(1000)
 }
 if(denied||!download)throw Error('ordinary public download unavailable; stop')
 if(!/\.zip$/i.test(download.suggestedFilename()))throw Error('archive extension mismatch')
 await download.saveAs(path.join(dir,'source.zip'))
 const bytes=(await fs.stat(path.join(dir,'source.zip'))).size;if(bytes<100000||bytes>100*1024*1024)throw Error('archive size mismatch')
 console.log('ACTUAL PUBLIC ZIP',bytes,download.suggestedFilename())
}catch(e){errors.push(String(e.message));throw e}
finally{await fs.writeFile(path.join(dir,'acquisition.json'),JSON.stringify({url,denied,errors,downloadStarted:!!download},null,2));await browser.close()}
