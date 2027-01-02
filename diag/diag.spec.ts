import { expect, test, type Page } from '@playwright/test'
import { startWithPlaylist } from './diag-helpers'
const pose=(page:Page,i:number)=>page.getByTestId(/^lobby-pose-/).nth(i)
/** A first visit asks how to control the phone, over the join page; answer it like a player would. */
const chooseTouch=(page:Page)=>page.getByRole('button',{name:'先用觸控'}).click({timeout:20000})
async function numberAttr(page:Page,i:number,name:string){return Number(await pose(page,i).getAttribute('data-'+name))}
test('3D preview, two portal arrivals, mutual high five, reconnect and return to lobby',async({browser})=>{
  const hostContext=await browser.newContext({viewport:{width:1600,height:900}})
  const contexts=[hostContext]
  try{
    const host=await hostContext.newPage()
    const E:string[]=[];host.on('pageerror',e=>E.push(e.message));host.on('console',m=>m.type()==='error'&&E.push(m.text().slice(0,200)))
    await host.addInitScript(()=>{const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t:any,x:number,y:number,...a:any[]){if(/^\d+$/.test(String(t))&&y<80)(window as any).barT=+t;return (f as any).call(this,t,x,y,...a)}})
    await host.goto('/')
    await host.getByTestId('create-room').click()
    const roomId=(await host.getByTestId('room-id').textContent())!.trim()
    await expect(host.getByTestId('lobby-scene').locator('canvas')).toBeVisible()
    // 「正在穿越漩渦」字幕只在穿越的約兩秒內出現；CI 慢時等手機流程跑完才檢查會錯過，所以先開始監看
    await host.evaluate(()=>{const w=window as any;w.__arrivalSeen=false;new MutationObserver(()=>{if(document.querySelector('[data-testid=lobby-arrival-caption]'))w.__arrivalSeen=true}).observe(document.body,{childList:true,subtree:true})})
    const players:Page[]=[]
    for(const [i,character] of ['naruto','law'].entries()){
      const ctx=await browser.newContext({viewport:{width:i?393:390,height:i?852:844},hasTouch:true,isMobile:true})
      contexts.push(ctx)
      const page=await ctx.newPage();players.push(page)
      await page.goto('/join/'+roomId)
      await chooseTouch(page)
      // the join page opens with a random 3D character already chosen and shown
      await expect(page.getByTestId('join-hero').locator('canvas')).toBeVisible()
      await page.getByTestId('join-character-search').fill(character,{timeout:30000})
      const before=await page.getByTestId('join-character-'+character).getAttribute('aria-pressed')
      await page.getByTestId('join-character-'+character).click({timeout:20000})
      await expect(page.getByTestId('character-preview')).toBeVisible()
      await expect(page.getByTestId('preview-scene').locator('canvas')).toBeVisible()
      await expect(page.getByTestId('join-character-'+character)).toHaveAttribute('aria-pressed',before!)
      await page.getByTestId('cancel-character').click()
      await expect(page.getByTestId('character-preview')).toHaveCount(0)
      await expect(page.getByTestId('join-character-'+character)).toHaveAttribute('aria-pressed',before!)
      await page.getByTestId('join-character-'+character).click({timeout:20000})
      const canvas=page.getByTestId('preview-scene').locator('canvas')
      await expect(canvas).toBeVisible()
      const box=(await canvas.boundingBox())!
      await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
      await page.mouse.down();await page.mouse.move(box.x+box.width/2+60,box.y+box.height/2);await page.mouse.up()
      await page.getByTestId('confirm-character').click({timeout:20000})
      await expect(page.getByTestId('character-preview')).toHaveCount(0)
      await expect(page).toHaveURL(url=>url.pathname.startsWith('/play/'))
    }
    await expect.poll(()=>host.evaluate(()=>(window as any).__arrivalSeen)).toBe(true)
    await host.screenshot({path:'test-results/3d-lobby/host-vortex.png'})
    await expect(host.getByTestId(/^lobby-pose-/)).toHaveCount(2)
    const entries=await Promise.all([numberAttr(host,0,'entry'),numberAttr(host,1,'entry')])
    expect(entries.every(x=>x>0)).toBe(true)
    expect(await numberAttr(host,0,'x')).not.toBe(await numberAttr(host,1,'x'))
    for(const page of players){
      await expect(page.getByTestId('lobby-scene')).toHaveCount(0)
      const pad=page.getByTestId('lobby-direction-pad')
      await expect(pad.getByRole('button')).toHaveCount(0)
      await expect(pad.getByTestId('lobby-joystick-thumb')).toBeVisible()
      const bounds=(await pad.boundingBox())!
      expect(bounds.width).toBeGreaterThanOrEqual(130)
      expect(bounds.height).toBeGreaterThanOrEqual(130)
      await expect(page.getByTestId('lobby-highfive')).toBeEnabled({timeout:12000})
      await expect(page.getByTestId('lobby-wave')).toBeEnabled()
      await expect(page.getByTestId('lobby-slap')).toHaveCount(0)
    }
    await host.screenshot({path:'test-results/3d-lobby/host-plaza.png'})
    await players[0].screenshot({path:'test-results/3d-lobby/phone-plaza.png',fullPage:true})
    // Order by the authoritative spawn slot, not connection race.
    const left=(await numberAttr(host,0,'x'))<0?0:1,right=1-left
    const leftSkin=await pose(host,left).getAttribute('data-character')
    const a=players[leftSkin==='naruto'?0:1],b=players[leftSkin==='naruto'?1:0]
    const feedback=a.getByTestId('lobby-controller-feedback')
    await a.getByTestId('lobby-highfive').tap()
    await expect(feedback).toContainText('附近沒有隊友')
    expect(await numberAttr(host,left,'action')).toBe(0)
    expect(await numberAttr(host,right,'action')).toBe(0)
    const pad=a.getByTestId('lobby-direction-pad')
    const thumb=a.getByTestId('lobby-joystick-thumb')
    await pad.scrollIntoViewIfNeeded()
    const j=(await pad.boundingBox())!
    const x=Math.round(j.x+j.width/2),z=Math.round(j.y+j.height/2)
    const cdp=await a.context().newCDPSession(a)
    const touch=async(type:'touchStart'|'touchMove'|'touchEnd'|'touchCancel',px=x,pz=z)=>
      cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x:px,y:pz}]})
    const firstX=await numberAttr(host,left,'x'),firstZ=await numberAttr(host,left,'z')
    await touch('touchStart')
    try {
      await touch('touchMove',x,z-32)
      await expect.poll(()=>numberAttr(host,left,'z')).toBeLessThan(firstZ-.4)
      expect(Math.abs(await numberAttr(host,left,'x')-firstX)).toBeLessThan(.04)
      await touch('touchMove',x,z+36)
      await expect.poll(()=>numberAttr(host,left,'z')).toBeGreaterThanOrEqual(firstZ-.12)
      await touch('touchMove',x+48,z)
      await expect.poll(()=>numberAttr(host,left,'x'),{timeout:10000}).toBeGreaterThan(1.55)
      // Steer toward the actual peer: the server checks Euclidean distance.
      await expect.poll(async()=>{
        const [ax,az,bx,bz]=await Promise.all([
          numberAttr(host,left,'x'),numberAttr(host,left,'z'),
          numberAttr(host,right,'x'),numberAttr(host,right,'z'),
        ])
        const dx=bx-ax,dz=bz-az,dist=Math.hypot(dx,dz)
        if(dist>=1.0)await touch('touchMove',Math.round(x+40*dx/dist),Math.round(z+40*dz/dist))
        return dist
      },{timeout:10000,intervals:[100,100,150]}).toBeLessThan(1.0)
    }finally{await touch('touchEnd')}
    await expect(thumb).toHaveAttribute('style',/left: 50%; top: 50%/)
    await a.waitForTimeout(180) // Allow the last already-sent frame to arrive at the host.
    const stopped=await numberAttr(host,left,'x')
    // No new movement for several client tick intervals after lifting the finger.
    await expect.poll(async()=>{await a.waitForTimeout(240);return numberAttr(host,left,'x')}).toBe(stopped)
    const [ax,az,bx,bz]=await Promise.all([numberAttr(host,left,'x'),numberAttr(host,left,'z'),numberAttr(host,right,'x'),numberAttr(host,right,'z')])
    expect(Math.hypot(bx-ax,bz-az)).toBeLessThan(1.85)
    await a.getByTestId('lobby-highfive').tap()
    await expect(feedback).toHaveText('擊掌成功！')
    await expect(b.getByTestId('lobby-controller-feedback')).toHaveText('擊掌成功！')
    await expect(host.getByTestId('lobby-highfive-caption')).toContainText('擊掌成功！')
    await expect(pose(host,left)).toHaveAttribute('data-action-type','highfive')
    await expect(pose(host,right)).toHaveAttribute('data-action-type','highfive')
    expect(await numberAttr(host,left,'hit')).toBe(0)
    expect(await numberAttr(host,right,'hit')).toBe(0)
    const action=await numberAttr(host,left,'action')
    expect(await numberAttr(host,right,'action')).toBe(action)
    // Press twice in the same browser turn so renderer load cannot make this
    // assertion accidentally test a legitimate new attempt after cooldown.
    await a.getByTestId('lobby-highfive').evaluate(button=>{
      (button as HTMLButtonElement).click();(button as HTMLButtonElement).click()
    })
    const laterAction=await numberAttr(host,left,'action')
    if(laterAction!==action) expect(await numberAttr(host,right,'action')).toBe(laterAction)
    await expect.poll(async()=>{
      await b.getByTestId('lobby-wave').click()
      return pose(host,right).getAttribute('data-action-type')
    }).toBe('wave')
    const saved=await numberAttr(host,left,'x')
    await a.reload()
    await expect(a.getByTestId('lobby-controls')).toBeVisible()
    await expect(a.getByTestId('lobby-scene')).toHaveCount(0)
    expect(await numberAttr(host,left,'x')).toBe(saved)
    expect(await numberAttr(host,left,'entry')).toBe(entries[left])
    await startWithPlaylist({host,players,contexts,roomId},['001-mash-sprint'])
    await expect(host.getByTestId('lobby-scene')).toHaveCount(0)
    await host.getByTestId('quality-toggle').click()
    await host.getByTestId('game-time-scale').fill('0.5')
    await host.getByTestId('quality-toggle').click()
    await host.evaluate(()=>{const w=window as any;w.F=[];const q=()=>{w.F.push(performance.now());requestAnimationFrame(q)};q();w.PT=[];w.SM=[];setInterval(()=>w.SM.push([Math.round((performance.now()-w.F[0])/1000),w.barT,w.F.length]),2000);const o=new PerformanceObserver(l=>l.getEntries().forEach(e=>w.PT.push([Math.round(e.startTime),Math.round(e.duration)])));o.observe({type:'longtask'})})
    const T0=Date.now();await host.getByTestId('begin-round').click();await host.getByTestId('countdown').waitFor({timeout:120000});const T1=Date.now();await host.getByTestId('countdown').waitFor({state:'hidden',timeout:120000});const T2=Date.now()
    const done=host.getByTestId('round-results').waitFor({timeout:200000}).then(()=>Date.now(),()=>0);let T3=0
    while(!(T3=await Promise.race([done,new Promise<number>(r=>setTimeout(()=>r(0),500))]))&&Date.now()-T0<45000);
    if(!T3){const x=await host.evaluate(()=>{const w=window as any,c=document.querySelector('[data-testid="game-layer"] canvas') as any;return {bar:w.barT,last5s:w.F.filter((t:number)=>performance.now()-t<5000).length/5,data:c?{...c.dataset}:null}});console.log('T45',process.env.TAG,JSON.stringify(x));await host.screenshot({path:'diag-out/at45s.png',timeout:60000}).catch(()=>{});T3=await done}
    const st:any=await host.evaluate(()=>{const w=window as any;return {n:w.F.length,sp:(w.F.at(-1)-w.F[0])/1000,long:w.PT.sort((a:any,b:any)=>b[1]-a[1]).slice(0,10),samples:w.SM}})
    await host.screenshot({path:'diag-out/end.png',timeout:60000}).catch(()=>{})
    console.log('T',process.env.TAG,JSON.stringify({load:(T1-T0)/1000,count:(T2-T1)/1000,play:(T3-T2)/1000,total:(T3-T0)/1000,...st,err:E}))
    await host.getByTestId('next-round').click()
    await host.getByTestId('to-lobby').click()
    await expect(host.getByTestId(/^lobby-pose-/)).toHaveCount(2)
    await expect(a.getByTestId('lobby-controls')).toBeVisible()
    expect(await numberAttr(host,left,'x')).toBe(saved)
  }finally{await Promise.allSettled(contexts.map(c=>c.close()))}
})
test('no WebGL: preview and lobby stay operable',async({browser})=>{
  const host=await browser.newPage({viewport:{width:1280,height:800}})
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'})
  try{
    await host.goto('/');await host.getByTestId('create-room').click()
    const roomId=(await host.getByTestId('room-id').textContent())!.trim()
    await context.addInitScript(()=>{
      const original=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,type:string,...args:unknown[]){
        if(type.startsWith('webgl'))return null
        return Reflect.apply(original,this,[type,...args])
      } as typeof original
    })
    const page=await context.newPage();await page.goto('/join/'+roomId)
    await chooseTouch(page)
    await page.getByTestId('join-character-search').fill('naruto',{timeout:30000})
    await page.getByTestId('join-character-naruto').click({timeout:20000})
    await expect(page.getByTestId('preview-fallback')).toBeVisible()
    await page.getByTestId('confirm-character').click({timeout:20000})
    await expect(page.getByTestId('character-preview')).toHaveCount(0)
    await expect(page).toHaveURL(url=>url.pathname.startsWith('/play/'))
    await expect(page.getByTestId('lobby-scene')).toHaveCount(0)
    await expect(page.getByTestId('lobby-direction-pad')).toBeVisible()
    if(await page.getByTestId('lobby-skip').isVisible())await page.getByTestId('lobby-skip').click()
    await expect(page.getByTestId('lobby-wave')).toBeEnabled()
    await page.getByTestId('lobby-wave').click()
    await expect.poll(()=>numberAttr(host,0,'action')).toBeGreaterThan(0)
  }finally{await context.close();await host.close()}
})
