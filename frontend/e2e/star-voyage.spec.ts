import {expect,test,type Locator,type Page} from '@playwright/test'
import {makeChart, wrap} from '../src/games/297-star-voyage/logic'
import {makeChart as laundryChart, target as laundryTarget, type Note as LaundryNote} from '../src/games/296-laundry-rhythm/logic'
import {CUSTOM_MP3_TRACKS, buildCustomTrackBeats} from '../src/sdk/custom-tracks'

/** Later notes that pass unplayed show MISS right away, so check every grade shown, not only the latest. */
async function feedbackLog(page:Page){
 await page.evaluate(()=>{
  const w=window as unknown as {feedbackLog:string[]}
  w.feedbackLog=[]
  new MutationObserver(()=>{
   for(const el of document.querySelectorAll('[data-testid="rhythm-input-feedback"]'))w.feedbackLog.push((el.getAttribute('data-grade')??'')+'|'+(el.textContent??'').trim())
  }).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-grade']})
 })
 return {
  entries:()=>page.evaluate(()=> (window as unknown as {feedbackLog:string[]}).feedbackLog),
  expectShown:async(pattern:RegExp)=>expect.poll(async()=>page.evaluate(()=> (window as unknown as {feedbackLog:string[]}).feedbackLog),{timeout:8000}).toEqual(expect.arrayContaining([expect.stringMatching(pattern)])),
  clear:()=>page.evaluate(()=>{(window as unknown as {feedbackLog:string[]}).feedbackLog=[]}),
 }
}

function resolveLaundryChart(trackText:string){
 const bpmMatch=trackText.match(/(\d+)\s*BPM/)
 expect(bpmMatch, `無法解析曲目 BPM: ${trackText}`).not.toBeNull()
 const bpm=Number(bpmMatch![1])
 const custom=CUSTOM_MP3_TRACKS.find(t=>trackText.includes(t.title))
 const beats=custom
  ? buildCustomTrackBeats(custom,40)
  : Array.from({length:Math.ceil(40*bpm/60)},(_,i)=>Math.round(i*60000/bpm)/1000)
 const chart=laundryChart(beats)
 const zeroOffsetFirst=laundryChart(Array.from({length:Math.ceil(40*bpm/60)},(_,i)=>Math.round(i*60000/bpm)/1000))[0]
 return {bpm,custom,chart,zeroOffsetFirst}
}

async function sampleFreshLaundrySongMs(page:Page){
 const sampled=await page.evaluate(()=>new Promise<{songMs:number;prevSongMs:number;frameJumpMs:number;elapsedMs:number;stalled:boolean}>(done=>{
  const el=document.querySelector<HTMLElement>('[data-testid="laundry-ring"]')
  const prevSongMs=Number(el?.getAttribute('data-song-ms')??0)
  const start=performance.now()
  const step=()=>{
   const now=performance.now()
   const songMs=Number(document.querySelector<HTMLElement>('[data-testid="laundry-ring"]')?.getAttribute('data-song-ms')??0)
   const elapsedMs=Math.round(now-start)
   if((songMs>0&&songMs!==prevSongMs)||elapsedMs>=2500){
    done({songMs,prevSongMs,frameJumpMs:songMs-prevSongMs,elapsedMs,stalled:songMs===0||songMs===prevSongMs})
    return
   }
   requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
 }))
 return {...sampled,sampledWallMs:Date.now()}
}

type LaundryTimingAttempt={
 attempt:number
 noteId:number
 noteKind:LaundryNote['kind']
 noteT:number
 skippedByStall?:boolean
 songMs:number
 frameJumpMs:number
 remainingMs?:number
 afterSongMs?:number
 entries?:string[]
 matched?:string|null
}

async function hitLaundryNoteWithStallTolerance(
 page:Page,
 ring:Locator,
 chart:LaundryNote[],
 log:Awaited<ReturnType<typeof feedbackLog>>,
){
 const singleNotes:LaundryNote[]=[]
 const seenTimes=new Set<number>()
 for(const n of chart){
  if(n.kind!=='tap'&&n.kind!=='ex'&&n.kind!=='break')continue
  if(seenTimes.has(n.t))continue
  seenTimes.add(n.t)
  singleNotes.push(n)
 }
 expect(singleNotes.length).toBeGreaterThan(0)
 const box=(await ring.boundingBox())!
 const size=Math.min(box.width,box.height)
 const ox=box.x+(box.width-size)/2
 const oy=box.y+(box.height-size)/2
 const attemptedIds=new Set<number>()
 const attempts:LaundryTimingAttempt[]=[]

 for(let attempt=1;attempt<=8;attempt++){
  const anchor=await sampleFreshLaundrySongMs(page)
  const nowSongMs=anchor.songMs+(Date.now()-anchor.sampledWallMs)
  let note:LaundryNote|undefined
  if(attempt===1&&nowSongMs<=singleNotes[0].t-120){
   note=singleNotes[0]
  }else{
   note=singleNotes.find(n=>!attemptedIds.has(n.id)&&n.t>=nowSongMs+450)
  }
  if(!note)break
  attemptedIds.add(note.id)

  const pt=laundryTarget(note)
  await page.mouse.move(ox+size*pt.x/100,oy+size*pt.y/100)
  await log.clear()

  const estimatedNow=anchor.songMs+(Date.now()-anchor.sampledWallMs)
  const remaining=note.t-estimatedNow-18
  if(remaining<-110){
   attempts.push({attempt,noteId:note.id,noteKind:note.kind,noteT:note.t,skippedByStall:true,songMs:anchor.songMs,frameJumpMs:anchor.frameJumpMs,remainingMs:Math.round(remaining)})
   continue
  }
  if(remaining>0)await page.waitForTimeout(remaining)
  await page.mouse.down()
  await page.mouse.up()

  let matched:string|null=null
  let entries:string[]=[]
  const pollStart=Date.now()
  while(Date.now()-pollStart<2000){
   entries=await log.entries()
   matched=entries.find(e=>/^(perfect|great)\|/.test(e))??null
   if(matched)break
   await page.waitForTimeout(50)
  }
  const afterSongMs=Number((await ring.getAttribute('data-song-ms'))??0)
  attempts.push({attempt,noteId:note.id,noteKind:note.kind,noteT:note.t,songMs:anchor.songMs,frameJumpMs:anchor.frameJumpMs,remainingMs:Math.round(remaining),afterSongMs,entries,matched})
  if(matched)return {matched,attempts}
 }
 return {matched:null,attempts}
}

/** All phones get the same ten seconds, including when someone sends a late tap. */
async function passGate(page:import('@playwright/test').Page,calibrate=false){
 const gate=page.getByTestId('voyage-gate')
 await expect(gate).toBeVisible({timeout:20000})
 const start=Date.now()
 const size=page.viewportSize()
 if(size&&size.height>size.width)await page.setViewportSize({width:size.height,height:size.width})
 const pad=page.getByTestId('voyage-calibrate-pad')
 await expect(pad).toBeVisible()
 if(calibrate){
  await page.getByTestId('voyage-calibrate-motion').click()
  await page.evaluate(()=>{
   const w=window as unknown as {testBank:number}
   w.testBank=0
   function steer(){
    if(!document.querySelector('[data-testid="voyage-gate"]'))return
    const angle=(90+w.testBank)*Math.PI/180
    window.dispatchEvent(new DeviceMotionEvent('devicemotion',{accelerationIncludingGravity:{x:9.8*Math.sin(angle),y:-9.8*Math.cos(angle),z:0}}))
    requestAnimationFrame(steer)
   }
   steer()
  })
  for(let i=0;i<6;i++){
   await page.waitForFunction(i=>Number(document.querySelector<HTMLElement>('[data-testid="voyage-calibrate-pad"]')?.dataset.beat)>=i,i)
   await page.getByTestId('voyage-canvas').dispatchEvent('pointerdown',{clientX:180,clientY:180})
  }
  await expect(page.getByTestId('voyage-calibration-result')).toContainText(/已套用校正 [+-]?\d+ ms/)
  for(const [i,bank] of [-20,20,0].entries()){
   await page.evaluate(bank=>{(window as unknown as {testBank:number}).testBank=bank},bank)
   await expect(gate).toHaveAttribute('data-turns',String(i+1))
  }
  await expect(gate).toContainText('準備完成')
 }
 await expect(gate).toHaveCount(0,{timeout:12000})
 expect(Date.now()-start).toBeLessThan(12000)
}

test('star voyage catches on both sides by turning the phone with motion events', async ({page},info)=>{
 const sockets:string[]=[]
 page.on('websocket',ws=>sockets.push(ws.url()))
 await page.addInitScript(()=>{
  Object.defineProperty(DeviceMotionEvent,'requestPermission',{configurable:true,value:async()=> 'granted'})
  // Mobile emulation sends its own level-phone sensor events; only the scripted turns count here.
  window.addEventListener('devicemotion',e=>{if(e.isTrusted)e.stopImmediatePropagation()},true)
 })
 await page.goto('/practice')
 await page.getByTestId('practice-search').fill('297')
 await page.getByTestId('practice-pick-297-star-voyage').click()
 await page.getByTestId('practice-music-track').selectOption('18')
 await page.getByTestId('practice-start').click()
 const phone=page.getByTestId('voyage-phone'),canvas=page.getByTestId('voyage-canvas')
 await passGate(page,true)
 const unlocked=page.getByTestId('rhythm-unlock')
 if(await unlocked.isVisible())await unlocked.click()
 await expect(phone.getByTestId('voyage-phone-3d')).toHaveAttribute('data-asset-status','loaded')
 const title=phone.locator('.hud span').first()
 await expect(title).toHaveText(/A0|B0|C0|D0/)
 const bpm=Number((await title.textContent())!.match(/(\d+) BPM/)![1])
 const chart=makeChart(Array.from({length:Math.ceil(40*bpm/60)},(_,i)=>Math.round(i*60000/bpm)/1000))
 const first=chart.find(n=>n.kind==='catch')!
 const second=chart.find(n=>n.kind==='catch'&&n.t>first.t)!
 const bank=wrap(first.angle),away=wrap(second.angle)
 await page.evaluate(({bank,firstAt,avoidAt,away})=>{
  const audit:unknown[]=[{firstAt,avoidAt,bank,away}]
  ;(window as unknown as {voyageAudit:unknown[]}).voyageAudit=audit
  const canvas=document.querySelector<HTMLCanvasElement>('[data-testid="voyage-canvas"]')!
  function tilt(){
   const t=Number(canvas.dataset.songMs)
   const angle=(90+(t>=avoidAt-660?away:t>=firstAt-650?bank:0))*Math.PI/180
   window.dispatchEvent(new DeviceMotionEvent('devicemotion',{
    accelerationIncludingGravity:{x:9.8*Math.sin(angle),y:-9.8*Math.cos(angle),z:0}
   }))
   if(t>avoidAt-700&&t<avoidAt+300)audit.push([t,angle,canvas.dataset.roll])
   if(!Number.isFinite(t)||t<avoidAt+1200)requestAnimationFrame(tilt)
  }
  tilt()
 },{bank,firstAt:first.t,avoidAt:second.t,away})
 await expect(phone).toHaveAttribute('data-steering','motion')
 await expect(phone.getByTestId('voyage-steering-slider')).toHaveCount(0)
 await expect(canvas).toHaveAttribute('data-roll',String(bank),{timeout:8000})
 try {
  await expect(canvas).toHaveAttribute('data-roll',String(away),{timeout:9000})
  await expect(canvas).toHaveAttribute('data-caught','2',{timeout:7000})
 } finally {
  await info.attach('device-roll', {body:JSON.stringify(await page.evaluate(()=> (window as unknown as {voyageAudit:unknown[]}).voyageAudit)),contentType:'application/json'})
 }
 await expect.poll(async()=>Number((await phone.getByTestId('voyage-score').textContent())?.split(' ')[0]??0)).toBeGreaterThan(0)
 const host=page.getByTestId('voyage-host-3d')
 await expect(host).toHaveAttribute('data-render-engine','webgl')
 await expect(host).toHaveAttribute('data-asset-status','loaded')
 await expect(host).toHaveAttribute('data-asset-ids',/rhythm\.meteor/)
 await expect(page.getByTestId('voyage-host-hud')).toBeVisible()
 await page.screenshot({path:info.outputPath('voyage-phone-and-stage.png')})
 expect(sockets.filter(url=>new URL(url).pathname==='/ws')).toHaveLength(0)
})

test('the circular phone board scores a timed meteor tap, a complete hold, and a later meteor', async ({page}, info)=>{
 await page.setViewportSize({width:1280,height:800})
 await page.goto('/practice')
 await page.getByTestId('practice-search').fill('297')
 await page.getByTestId('practice-pick-297-star-voyage').click()
 await page.getByTestId('practice-music-track').selectOption('18')
 await page.getByTestId('practice-start').click()
 const phone=page.getByTestId('voyage-phone'),canvas=page.getByTestId('voyage-canvas')
 await passGate(page)
 await phone.getByTestId('voyage-touch-fallback').click()
 const unlock=page.getByTestId('rhythm-unlock')
 if(await unlock.isVisible())await unlock.click()
 await expect(phone.getByTestId('voyage-phone-3d')).toHaveAttribute('data-asset-status','loaded')
 const bpm=Number((await phone.locator('.hud span').first().textContent())!.match(/(\d+) BPM/)![1])
 const chart=makeChart(Array.from({length:Math.ceil(40*bpm/60)},(_,i)=>Math.round(i*60000/bpm)/1000))
 const tap=chart.find(n=>n.kind==='tap')!,hold=chart.find(n=>n.kind==='slide')!,later=chart.find(n=>n.kind==='tap'&&n.t>hold.end!)!
 const box=(await canvas.boundingBox())!
 // Touch notes count anywhere: use the thumb areas at the left and right edges.
 const where=(angle:number)=>({x:box.x+(Math.cos(angle*Math.PI/180)>=0?box.width-40:40),y:box.y+box.height/2})
 const at=async (song:number)=>page.waitForFunction(t=>Number(document.querySelector('[data-testid="voyage-canvas"]')?.getAttribute('data-song-ms'))>=t,song,{polling:'raf'})
 const log=await feedbackLog(page)
 const first=where(tap.angle)
 await page.mouse.move(first.x,first.y)
 await at(tap.t-40)
 await page.mouse.down()
 await page.mouse.up()
 await log.expectShown(/^perfect/)
 await log.clear()
 const holdPoint=where(hold.angle)
 await page.mouse.move(holdPoint.x,holdPoint.y)
 await at(hold.t-115)
 await page.mouse.down()
 await at(hold.t+80)
 await expect(canvas).toHaveAttribute('data-holding','1')
 await at(hold.end!+20)
 await log.expectShown(/^perfect/)
 await log.clear()
 await page.mouse.up()
 const shot=where(later.angle)
 await page.mouse.move(shot.x,shot.y)
 await at(later.t-42)
 await page.mouse.down()
 await page.mouse.up()
 await log.expectShown(/^(perfect|good)/)
 await page.screenshot({path:info.outputPath('voyage-circular-board.png')})
})

test('eight player host view renders without eight WebGL contexts',async({page},info)=>{
 await page.setViewportSize({width:1280,height:800})
 await page.goto('/practice')
 await page.getByTestId('practice-search').fill('297')
 await page.getByTestId('practice-pick-297-star-voyage').click()
 await page.getByTestId('practice-music-track').selectOption('18')
 await page.getByTestId('practice-count-8').click()
 await page.getByTestId('practice-start').click()
 await passGate(page)
 await page.getByTestId('voyage-touch-fallback').click()
 const slider=page.getByTestId('voyage-steering-slider'),unlock=page.getByTestId('rhythm-unlock')
 await expect.poll(async()=>await slider.isEnabled()||await unlock.isVisible(),{timeout:25000}).toBe(true)
 if(await unlock.isVisible())await unlock.click()
 await expect(slider).toBeEnabled()
 await slider.fill('36')
 await expect(page.getByTestId('voyage-canvas')).toHaveAttribute('data-roll','36')
 await expect(page.getByTestId('practice-player-8')).toBeVisible()
 await expect(page.getByTestId('practice-stage').locator('canvas[data-render-engine="webgl"]')).toHaveCount(1)
 await expect(page.getByTestId('voyage-host-3d')).toHaveAttribute('data-asset-status','loaded')
 await expect(page.getByTestId('voyage-host-hud')).toBeVisible()
 await page.screenshot({path:info.outputPath('voyage-eight-views.png')})
})

test('laundry eight-player stage and unobstructed phone ring load imported assets',async({page},info)=>{
 test.setTimeout(120000)
 await page.setViewportSize({width:1280,height:800})
 await page.goto('/practice')
 await page.getByTestId('practice-search').fill('296')
 await page.getByTestId('practice-pick-296-laundry-rhythm').click()
 await page.getByTestId('practice-count-8').click()
 await page.getByTestId('practice-start').click()
 const stage=page.getByTestId('practice-stage'),phone=page.getByTestId('laundry-phone'),ring=page.getByTestId('laundry-ring'),shake=page.getByTestId('laundry-shake')
 const unlock=page.getByTestId('rhythm-unlock')
 let skippedCal=false
 await expect.poll(async()=>{
  if(await shake.isEnabled().catch(()=>false))return true
  if(await unlock.isVisible().catch(()=>false)){
   await unlock.click({timeout:1500}).catch(()=>{})
   return false
  }
  if(!skippedCal){
   const clicked=await page.evaluate(()=>{
    const btn=document.querySelector<HTMLButtonElement>('[data-testid="laundry-cal-skip"],[data-testid="laundry-cal-reuse"]')
    if(!btn||btn.disabled)return false
    btn.click()
    return true
   }).catch(()=>false)
   if(clicked){skippedCal=true;return false}
  }
  return await shake.isEnabled().catch(()=>false)
 },{timeout:60000,intervals:[250]}).toBe(true)
 const log=await feedbackLog(page)
 // The badge may already be showing MISS for notes that passed; the input ripple confirms the press.
 await page.evaluate(()=>{
  const w=window as unknown as {__laundryRippleSeen?:boolean;__laundryRippleObserver?:MutationObserver}
  w.__laundryRippleObserver?.disconnect()
  w.__laundryRippleSeen=false
  const seen=()=>[...document.querySelectorAll<HTMLElement>('.ripple')].some(el=>el.style.getPropertyValue('--flash')==='#b0f2ff')
  const o=new MutationObserver(()=>{if(seen()){w.__laundryRippleSeen=true;o.disconnect()}})
  w.__laundryRippleObserver=o
  o.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['style','class']})
 })
 await shake.click({timeout:30000})
 await expect.poll(()=>page.evaluate(()=>{
  const w=window as unknown as {__laundryRippleSeen?:boolean}
  return Boolean(w.__laundryRippleSeen)||[...document.querySelectorAll<HTMLElement>('.ripple')].some(el=>el.style.getPropertyValue('--flash')==='#b0f2ff')
 }),{timeout:15000}).toBe(true)
 await log.clear()
 const trackText=(await phone.locator('.track').textContent())??''
 const {custom,chart,zeroOffsetFirst}=resolveLaundryChart(trackText)
 expect(chart.length).toBeGreaterThan(0)
 if(custom)expect(chart[0].t).toBeGreaterThan(zeroOffsetFirst.t)
 const hit=await hitLaundryNoteWithStallTolerance(page,ring,chart,log)
 await info.attach('laundry-timing-audit',{
  body:JSON.stringify({
   trackText:trackText.trim(),
   customId:custom?.id??null,
   firstNoteT:chart[0].t,
   zeroOffsetFirstT:zeroOffsetFirst.t,
   matched:hit.matched,
   attempts:hit.attempts,
  },null,2),
  contentType:'application/json',
 })
 expect(hit.matched??'',JSON.stringify(hit.attempts)).toMatch(/^(perfect|great)\|/)
 await expect.poll(async()=>Number(((await phone.locator('.stats b').nth(1).textContent())??'0').replace(/,/g,''))).toBeGreaterThan(0)
 const host=stage.getByTestId('laundry-host-3d')
 await expect(host).toHaveAttribute('data-render-engine','webgl')
 await expect(host).toHaveAttribute('data-asset-status','loaded')
 await expect(host).toHaveAttribute('data-asset-ids',/laundry\.room/)
 await expect(host).toHaveAttribute('data-asset-ids',/laundry\.hero-washer/)
 await expect(host).toHaveAttribute('data-asset-ids',/laundry\.photo/)
 await expect.poll(async()=>Number(await host.getAttribute('data-art-meshes'))).toBeGreaterThan(11)
 await expect(host).toHaveAttribute('data-stage-art','laundry-photo-glb-v6')
 await expect(host).toHaveAttribute('data-asset-ids',/material\.marble\.01/)
 await expect(host).toHaveAttribute('data-asset-ids',/hdri\.studio\.01/)
 await expect(host).toHaveAttribute('data-reflection','imported-hdri')
 await expect(host).toHaveAttribute('data-hero-height','4.76')
 await expect(host).toHaveAttribute('data-side-machines','4')
 await expect(host).toHaveAttribute('data-rhythm-rings','3')
 await expect(host).toHaveAttribute('data-visible-actors','8',{timeout:20000})
 const a=await ring.boundingBox(),b=await shake.boundingBox()
 // In a short wide practice panel the controls sit beside the ring, not over it.
 expect(a!.y+a!.height<=b!.y+1||a!.x+a!.width<=b!.x+1).toBe(true)
 expect(a!.width).toBeGreaterThanOrEqual(180)
 await page.waitForTimeout(1500)
 await stage.screenshot({path:info.outputPath('296-host.png')})
 await phone.screenshot({path:info.outputPath('296-phone.png')})
})

test('voyage uses silent haptics even with vibration enabled, and stores a per-device audio offset',async({page})=>{
 await page.addInitScript(()=>{
  sessionStorage.setItem('wpg.phonePreferences',JSON.stringify({motion:true,vibration:true,confirmed:true}))
  Object.defineProperty(navigator,'vibrate',{value:()=>{document.documentElement.dataset.vibrated='yes';return true}})
 })
 await page.goto('/practice')
 await page.getByTestId('practice-search').fill('297')
 await page.getByTestId('practice-pick-297-star-voyage').click()
 await page.getByTestId('practice-music-track').selectOption('18')
 await page.getByTestId('practice-start').click()
 await passGate(page)
 await page.getByTestId('voyage-touch-fallback').click()
 const unlock=page.getByTestId('rhythm-unlock')
 if(await unlock.isVisible())await unlock.click()
 const canvas=page.getByTestId('voyage-canvas')
 await page.waitForFunction(()=>Number(document.querySelector<HTMLElement>('[data-testid="voyage-canvas"]')?.dataset.songMs)>500)
 const bpm=Number((await page.locator('.voyage-phone .hud span').first().textContent())!.match(/(\d+) BPM/)![1])
 const tap=makeChart(Array.from({length:80},(_,i)=>i*60/bpm))[0]
 await page.waitForFunction(t=>Number(document.querySelector<HTMLElement>('[data-testid="voyage-canvas"]')?.dataset.songMs)>=t-45,tap.t)
 await canvas.dispatchEvent('pointerdown',{pointerId:1,clientX:150,clientY:100})
 await expect(page.getByTestId('voyage-combo')).toContainText('1 COMBO')
 expect(await page.locator('html').getAttribute('data-vibrated')).toBeNull()
 await page.getByTestId('voyage-settings').click()
 await page.getByTestId('voyage-offset').fill('40')
 expect(await page.evaluate(()=>localStorage.getItem('wpg.voyage.delay'))).toBe('40')
})

test('landscape practice gives the entire viewport to the phone and pause restores the controls',async({page})=>{
 await page.goto('/practice?game=297-star-voyage')
 await expect(page.getByTestId('practice-pick-297-star-voyage')).toBeVisible()
 await page.getByTestId('practice-start').click()
 await passGate(page)
 await page.getByTestId('voyage-touch-fallback').click()
 const unlock=page.getByTestId('rhythm-unlock')
 if(await unlock.isVisible())await unlock.click()
 await page.setViewportSize({width:844,height:390})
 await expect(page.getByTestId('voyage-practice-pause')).toBeVisible()
 await expect.poll(async()=>Math.round((await page.getByTestId('voyage-canvas').boundingBox())!.height)).toBe(390)
 await page.getByTestId('voyage-practice-pause').click()
 await expect(page.getByTestId('practice-select')).toBeVisible()
 await page.getByRole('button',{name:'繼續試玩'}).click()
 await expect(page.getByTestId('voyage-practice-pause')).toBeVisible()
})

test('portrait lock keeps 297 horizontal and maps the tap to the rotated ring',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await page.goto('/practice?game=297-star-voyage')
 await page.getByTestId('practice-start').click()
 const pad=page.getByTestId('voyage-calibrate-pad')
 const ring=page.getByTestId('voyage-canvas')
 await expect(pad).toBeVisible({timeout:30000})
 const size=()=>ring.evaluate(c=>[c.clientWidth,c.clientHeight])
 await expect.poll(size).toEqual([844,390])
 await page.waitForFunction(()=>Number(document.querySelector<HTMLElement>('[data-testid=voyage-calibrate-pad]')?.dataset.beat)>=0)
 await page.mouse.click(195,680)
 await expect(pad).toContainText('1 / 5')
 await page.setViewportSize({width:844,height:390})
 await expect.poll(size).toEqual([844,390])
 await expect(ring).toHaveCSS('touch-action','none')
 await expect(pad).toContainText('1 / 5')
 await page.setViewportSize({width:390,height:844})
 await expect(page.getByTestId('voyage-gate')).toHaveCount(0,{timeout:12000})
 await page.getByTestId('voyage-touch-fallback').click()
 await expect.poll(size).toEqual([844,390])
 await page.getByTestId('voyage-practice-pause').click()
 await expect(page.getByTestId('practice-select')).toBeVisible()
})
