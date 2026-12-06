// Use only the independently published itch.io public free download UI.
import fs from 'node:fs/promises'
import path from 'node:path'
import {chromium} from 'playwright'
const cfg=JSON.parse(await fs.readFile('../scripts/vroid-seventh-batch-sources.json','utf8')).find(x=>x.key===process.argv[2])
if(!cfg)throw Error('unknown pack')
const dir=path.resolve('../artifacts/vroid-seventh-batch',cfg.key)
await fs.mkdir(dir,{recursive:true})
const browser=await chromium.launch({headless:true})
const context=await browser.newContext({acceptDownloads:true})
const page=await context.newPage()
let denied=null,downloaded=null
const observed=[]
function observe(p){
 p.on('response',r=>{
  const status=r.status(),u=new URL(r.url())
  if(u.hostname.endsWith('itch.io')||u.hostname.endsWith('itch.zone')){
   if(status>=400)observed.push({status,host:u.hostname,path:u.pathname})
   if([401,403,429].includes(status)&&['document','xhr','fetch'].includes(r.request().resourceType()))denied={status,host:u.hostname,path:u.pathname}
  }
 })
 p.on('download',d=>{downloaded=d})
}
observe(page);context.on('page',p=>{if(p!==page)observe(p)})
try{
 const response=await page.goto(cfg.page,{waitUntil:'domcontentloaded',timeout:60000})
 if(!response?.ok())throw Error('publisher page HTTP '+response?.status())
 const text=await page.locator('body').innerText()
 await fs.writeFile(path.join(dir,'publisher-page.txt'),text)
 if(!/CC0 1\.0/i.test(text)||!text.includes(cfg.archive)||!cfg.characters.every(([name,id])=>text.includes(name+' #'+id)))throw Error('publisher page identity/licence mismatch')
 const button=page.getByRole('button',{name:'Download',exact:true}).first()
 const link=page.getByRole('link',{name:'Download',exact:true}).first()
 if(await button.isVisible())await button.click({timeout:15000})
 else if(await link.isVisible())await link.click({timeout:15000})
 else throw Error('public Download control absent')
 // Standard public UI only, no bypass, no login, no payment.
 for(let i=0;i<45&&!downloaded;i++){
  if(denied)throw Error('publisher denied access '+JSON.stringify(denied))
  for(const p of context.pages()){
   const skip=p.getByText(/No thanks, just take me to the downloads/i).first()
   if(await skip.isVisible()){await skip.click({timeout:10000});break}
   const archive=p.getByText(cfg.archive,{exact:true}).first()
   const direct=p.getByRole('link',{name:'Download',exact:true}).first()
   if(p.url()!==cfg.page&&await archive.isVisible()&&await direct.isVisible()){
    await direct.click({timeout:10000});break
   }
  }
  await page.waitForTimeout(1000)
 }
 if(denied)throw Error('publisher denied access '+JSON.stringify(denied))
 if(!downloaded)throw Error('normal free download did not start; no retry or bypass')
 if(downloaded.suggestedFilename()!==cfg.archive)throw Error('unexpected archive name '+downloaded.suggestedFilename())
 await downloaded.saveAs(path.join(dir,'source.zip'))
 const st=await fs.stat(path.join(dir,'source.zip'))
 if(st.size<1000000||st.size>150*1024*1024)throw Error('unexpected ZIP size '+st.size)
 console.log('ACTUAL DOWNLOAD '+st.size+' bytes')
}finally{
 await fs.writeFile(path.join(dir,'acquisition.json'),JSON.stringify({page:cfg.page,denied,observed,downloadStarted:!!downloaded},null,2))
 await browser.close()
}
