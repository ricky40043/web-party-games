import fs from 'node:fs/promises'
import path from 'node:path'
import {chromium} from 'playwright'
const dir=path.resolve('../artifacts/vroid-male-pilot')
await fs.mkdir(dir,{recursive:true})
const browser=await chromium.launch({headless:true})
const context=await browser.newContext({acceptDownloads:true})
const page=await context.newPage()
const source='https://karindou.itch.io/vroid'
let denied=null,download=null
function observe(p){
 p.on('download',d=>{download=d})
 p.on('response',r=>{const u=new URL(r.url());if((u.hostname.endsWith('itch.io')||u.hostname.endsWith('itch.zone'))&&[401,403,429].includes(r.status())&&['document','xhr','fetch'].includes(r.request().resourceType()))denied={status:r.status(),host:u.hostname}})
}
observe(page);context.on('page',p=>{if(p!==page)observe(p)})
try{
 const r=await page.goto(source,{waitUntil:'domcontentloaded',timeout:60000})
 if(!r?.ok())throw Error('publisher HTTP '+r?.status())
 const body=await page.locator('body').innerText()
 await fs.writeFile(path.join(dir,'publisher-page.txt'),body)
 if(!/All models are licensed as CC0/i.test(body)||!body.includes('VRoid Studio')||!body.includes('VULPEK')||!body.includes('He studies astromancy')||!body.includes('VRM Files V.03'))throw Error('publisher identity or rights changed')
 const button=page.getByRole('button',{name:'Download',exact:true}).first(),link=page.getByRole('link',{name:'Download',exact:true}).first()
 if(await button.isVisible())await button.click({timeout:15000})
 else if(await link.isVisible())await link.click({timeout:15000})
 else throw Error('ordinary free download control absent')
 for(let i=0;i<30&&!download;i++){
  if(denied)throw Error('access denied; stop '+JSON.stringify(denied))
  for(const p of context.pages()){
   const skip=p.getByText(/No thanks, just take me to the downloads/i).first()
   if(await skip.isVisible()){await skip.click({timeout:10000});break}
   const label=p.getByText('VRM Files V.03',{exact:true}).first(),btn=p.getByRole('button',{name:'Download',exact:true}).first(),lnk=p.getByRole('link',{name:'Download',exact:true}).first()
   if(p.url()!==source&&await label.isVisible()){
    if(await btn.isVisible())await btn.click({timeout:10000});else if(await lnk.isVisible())await lnk.click({timeout:10000});break
   }
  }
  await page.waitForTimeout(1000)
 }
 if(denied||!download)throw Error('public download not available; do not bypass')
 if(!/\.zip$/i.test(download.suggestedFilename()))throw Error('unexpected archive format '+download.suggestedFilename())
 await download.saveAs(path.join(dir,'source.zip'))
 const size=(await fs.stat(path.join(dir,'source.zip'))).size
 if(size<100000||size>100*1024*1024)throw Error('unexpected archive size')
 await fs.writeFile(path.join(dir,'download.json'),JSON.stringify({filename:download.suggestedFilename(),size,source},null,2))
}finally{await fs.writeFile(path.join(dir,'acquisition.json'),JSON.stringify({source,denied,downloadStarted:!!download},null,2));await browser.close()}
