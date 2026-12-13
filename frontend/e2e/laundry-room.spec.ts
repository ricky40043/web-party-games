import {expect,test,type BrowserContext,type Page} from '@playwright/test'
import {startWithPlaylist} from './helpers'
test('laundry real room host and independent portrait phone',async({browser},info)=>{
 const contexts:BrowserContext[]=[]
 try{
  const hostContext=await browser.newContext({viewport:{width:1600,height:900}})
  contexts.push(hostContext)
  const host=await hostContext.newPage()
  await host.goto('/')
  await host.getByTestId('create-room').click({timeout:45000})
  const roomId=(await host.getByTestId('room-id').textContent())!.trim()
  const players:Page[]=[]
  for(let i=0;i<2;i++){
   const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'})
   contexts.push(context)
   // This test covers real controller/WS with the supported portrait fallback on phones.
   // Headless SwiftShader stalls the unrelated 3D join preview; host remains real WebGL.
   await context.addInitScript(()=>{
    sessionStorage.setItem('wpg.phonePreferences',JSON.stringify({motion:false,vibration:false,confirmed:true}))
    const original=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,type:string,...args:unknown[]){
     if(type.startsWith('webgl'))return null
     return Reflect.apply(original,this,[type,...args])
    } as typeof original
   })
   const phone=await context.newPage()
   await phone.goto('/join/'+roomId)
   await phone.getByRole('button',{name:'先用觸控'}).click({timeout:3000}).catch(()=>{})
   await phone.getByTestId('join-name').fill('Laundry QA '+(i+1))
   const join=phone.getByTestId('join-btn')
   await expect(join).toBeEnabled({timeout:45000})
   await join.click({timeout:45000})
   await expect(phone).toHaveURL(/\/play\//,{timeout:45000})
   await expect(phone.getByTestId('ready')).toBeVisible({timeout:45000})
   players.push(phone)
  }
  const party={host,players,roomId,contexts}
  await expect(host.getByTestId('lobby-players').locator('> div')).toHaveCount(2)
  await startWithPlaylist(party,['296-laundry-rhythm'])
  await expect(players[0].getByTestId('laundry-ring')).toBeVisible()
  await host.getByTestId('begin-round').click()
  const canvas=host.getByTestId('laundry-host-3d')
  await expect(canvas).toHaveAttribute('data-render-engine','webgl',{timeout:45000})
  await expect(canvas).toHaveAttribute('data-asset-status','loaded',{timeout:45000})
  for(const id of ['laundry.room','laundry.hero-washer','laundry.photo'])await expect(canvas).toHaveAttribute('data-asset-ids',new RegExp(id.replace(/\./g,'\\.')))
  const phone=players[0],ring=phone.getByTestId('laundry-ring'),shake=phone.getByTestId('laundry-shake')
  const unlock=phone.getByTestId('rhythm-unlock')
  await expect.poll(async()=>await shake.isEnabled()||await unlock.isVisible(),{timeout:45000}).toBe(true)
  if(await unlock.isVisible())await unlock.click()
  await expect(shake).toBeEnabled({timeout:45000})
  await expect(ring).toBeVisible()
  const a=await ring.boundingBox(),b=await shake.boundingBox()
  expect(a!.y+a!.height).toBeLessThanOrEqual(b!.y+1)
  expect(a!.width).toBeGreaterThanOrEqual(280)
  await expect(canvas).toHaveAttribute('data-visible-actors','2',{timeout:20000})
  await expect(canvas).toHaveAttribute('data-hero-height','4.76')
  await expect(canvas).toHaveAttribute('data-side-machines','4')
  await host.screenshot({path:info.outputPath('296-real-host.png')})
  await phone.screenshot({path:info.outputPath('296-real-phone.png')})
  await expect(host.getByTestId('round-results')).toBeVisible({timeout:65000})
 }finally{await Promise.allSettled(contexts.map(c=>c.close()))}
})
