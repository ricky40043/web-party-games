import { test, expect, type Page } from '@playwright/test'

test.use({ video: 'on', trace: 'retain-on-failure' })
async function select(page: Page, prefix = 'join-character', exclude = '') {
  const item = page.locator('button[data-testid^="'+prefix+'-"]:has([data-character])').filter({hasNot:page.locator('.series-copy')}).filter({hasNot:page.locator('[data-character="'+(exclude||'__none__')+'"]')}).first()
  // categories start folded on the join page: unfold the first one to reveal its characters
  if (!(await item.count())) await page.locator('[data-testid^="'+prefix+'-group-"]').first().click()
  const id = (await item.locator('[data-character]').getAttribute('data-character'))!
  await item.click()
  await expect(page.getByTestId('confirm-character')).toBeVisible()
  return id
}
test('mobile portal and authoritative host exit', async ({browser}, info) => {
  test.setTimeout(120000)
  const hostContext = await browser.newContext({viewport:{width:1600,height:900},recordVideo:{dir:info.outputPath('host-video')}})
  const phoneContext = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,recordVideo:{dir:info.outputPath('phone-video')}})
  const peerContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  await phoneContext.addInitScript(() => {
    const original=WebSocket.prototype.send
    const requests:{ws:WebSocket;body:string}[]=[]
    ;(window as unknown as {swapQA:typeof requests}).swapQA=requests
    WebSocket.prototype.send=function(data){
      if(typeof data==='string' && JSON.parse(data).type==='SET_APPEARANCE' && JSON.parse(data).data.character)requests.push({ws:this,body:data})
      return original.call(this,data)
    }
  })
  const host=await hostContext.newPage(), phone=await phoneContext.newPage()
  const joins:string[]=[]
  phone.on('websocket',ws=>ws.on('framesent',frame=>{if(String(frame.payload).includes('"JOIN_ROOM"')) joins.push(String(frame.payload))}))
  try {
    await host.goto('/')
    await host.getByTestId('create-room').click()
    const room=(await host.getByTestId('room-id').innerText()).trim()
    await phone.goto('/join/'+room)
    await phone.getByTestId('join-name').fill('Portal QA')
    await phone.getByTestId('join-character-search').fill('pikachu')
    const id=await select(phone)
    expect(id).toBe('pikachu')
    await expect(phone.getByTestId('character-model-quality')).toHaveText('高品質模型')
    const confirmAt=Date.now()
    await phone.getByTestId('confirm-character').tap()
    const portal=phone.getByTestId('portal-in')
    await expect(portal).toHaveAttribute('data-character',id)
    await expect(portal).toHaveAttribute('data-duration-ms','2000')
    await expect(phone.locator('.portal-css')).toHaveCount(0)
    await expect(phone.getByTestId('portal-video')).toHaveCSS('opacity','1')
    expect(await phone.getByTestId('portal-video').evaluate(v => (v as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2)
    await expect(portal.getByTestId('portal-queue-join')).toBeDisabled()
    await expect(portal.locator('[data-character]')).toHaveAttribute('data-character',id)
    const image=portal.getByTestId('portal-character-image')
    await expect(image).toHaveAttribute('data-source','preview')
    const alpha=await image.evaluate(async el=>{
      const img=el as HTMLImageElement;await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext('2d')!;ctx.drawImage(img,0,0);const d=ctx.getImageData(0,0,c.width,c.height).data;let clear=0,solid=0;for(let i=3;i<d.length;i+=4){if(d[i]===0)clear++;if(d[i]>200)solid++}return {clear,solid}
    })
    expect(alpha.clear).toBeGreaterThan(0);expect(alpha.solid).toBeGreaterThan(0)
    await expect(portal.locator('canvas')).toHaveCount(0)
    await phone.screenshot({path:info.outputPath('phone-absorption.png')})
    expect(joins).toHaveLength(0)
    await expect(host.locator('[data-testid^="lobby-pose-"]')).toHaveCount(0)
    await expect.poll(()=>joins.length).toBe(1)
    expect(Date.now()-confirmAt).toBeGreaterThanOrEqual(1950)
    await expect(portal).toHaveCount(0)
    await expect(host.getByTestId('lobby-scene')).toHaveAttribute('data-renderer','webgl')
    await expect(host.getByTestId('lobby-arrival-caption')).toBeVisible()
    await host.screenshot({path:info.outputPath('host-emergence.png')})
    let actor=host.locator('[data-testid^="lobby-pose-"]')
    await expect(actor).toHaveAttribute('data-character',id)
    await expect(phone).toHaveURL(url => url.pathname.startsWith('/play/'))
    expect(joins).toHaveLength(1)
    await expect(host.getByTestId('lobby-arrival-caption')).toHaveCount(0)
    await host.screenshot({path:info.outputPath('host-landed.png')})
    await expect(phone.getByTestId('lobby-scene')).toHaveCount(0)
    await phone.reload()
    await expect(phone).toHaveURL(url => url.pathname.startsWith('/play/'))
    await expect(host.getByTestId('lobby-arrival-caption')).toHaveCount(0)
    await expect(actor).toHaveAttribute('data-character',id)
    await expect(phone.getByTestId('lobby-character-search')).toBeVisible()
    const playerTestId=(await actor.getAttribute('data-testid'))!
    actor=host.getByTestId(playerTestId)
    await expect(actor).toHaveAttribute('data-arrival-phase','landed')
    await expect(actor).toHaveAttribute('data-actor-visible','true')
    const peer=await peerContext.newPage()
    await peer.goto('/join/'+room)
    await peer.getByTestId('join-character-search').fill('zoro')
    expect(await select(peer)).toBe('zoro')
    await peer.getByTestId('confirm-character').tap()
    await expect(peer).toHaveURL(url=>url.pathname.startsWith('/play/'))
    const peerActor=host.locator('[data-testid^="lobby-pose-"]').filter({hasText:/./}).and(host.locator('[data-character="zoro"]'))
    await expect(peerActor).toHaveAttribute('data-arrival-phase','landed',{timeout:20000})
    const peerState=await peerActor.evaluate(el=>['data-testid','data-x','data-z','data-appearance-version','data-arrival-count','data-character'].map(key=>el.getAttribute(key)))
    let releaseHost!:()=>void
    const hostGate=new Promise<void>(resolve=>{releaseHost=resolve})
    await host.route('**/character-models/goku.glb',async route=>{await hostGate;await route.continue()})
    const originalX=await actor.getAttribute('data-x'), originalZ=await actor.getAttribute('data-z')
    const initialCount=Number(await actor.getAttribute('data-arrival-count'))
    let previousEntry=Number(await actor.getAttribute('data-entry-start'))
    let version=Number(await actor.getAttribute('data-appearance-version'))
    for (const [i,changed] of ['sanji','goku'].entries()) {
      await phone.getByTestId('lobby-character-search').fill(changed)
      expect(await select(phone,'lobby-character')).toBe(changed)
      await expect(phone.getByTestId('confirm-character')).toBeEnabled({timeout:20000})
      await phone.getByTestId('confirm-character').tap()
      const transfer=phone.getByTestId('portal-in')
      await expect(transfer).toHaveAttribute('data-character',changed)
      await expect(phone.getByTestId('portal-video')).toHaveCSS('opacity','1')
      await expect(phone.getByTestId('portal-character-image')).toHaveAttribute('data-character',changed)
      await expect(phone.getByTestId('portal-character-image')).toHaveAttribute('data-source','preview')
      await expect(phone.locator('.portal-css')).toHaveCount(0)
      await phone.screenshot({path:info.outputPath('swap-'+i+'-phone.png')})
      await expect(actor).toHaveAttribute('data-appearance-version',String(++version))
      await expect(actor).toHaveAttribute('data-testid',playerTestId)
      await expect(actor).toHaveAttribute('data-character',changed)
      expect(Number(await actor.getAttribute('data-entry-start'))).toBeGreaterThan(previousEntry)
      previousEntry=Number(await actor.getAttribute('data-entry-start'))
      if(i===1){
        // The phone already loaded the model, but the host has a cold cache.
        // Hold the host request beyond the server entry window.
        await expect(actor).toHaveAttribute('data-arrival-phase','loading')
        await expect(actor).toHaveAttribute('data-portal-active','false')
        await expect(actor).toHaveAttribute('data-actor-visible','false')
        await host.waitForTimeout(3700)
        await expect(actor).toHaveAttribute('data-arrival-phase','loading')
        releaseHost()
      }
      await expect(actor).toHaveAttribute('data-model-quality','glb',{timeout:20000})
      await expect(actor).toHaveAttribute('data-rendered-character',changed)
      await expect(actor).toHaveAttribute('data-portal-active','true')
      await expect(actor).toHaveAttribute('data-actor-visible','true')
      await expect(actor).toHaveAttribute('data-arrival-count',String(initialCount+i+1))
      await host.screenshot({path:info.outputPath('swap-'+i+'-host-emergence.png')})
      await expect(actor).toHaveAttribute('data-arrival-phase','landed',{timeout:12000})
      await expect(actor).toHaveAttribute('data-x',originalX!)
      await expect(actor).toHaveAttribute('data-z',originalZ!)
      await expect(actor).toHaveAttribute('data-actor-visible','true')
      expect(await peerActor.evaluate(el=>['data-testid','data-x','data-z','data-appearance-version','data-arrival-count','data-character'].map(key=>el.getAttribute(key)))).toEqual(peerState)
      await host.screenshot({path:info.outputPath('swap-'+i+'-host-landed.png')})
    }
    // Replay the first wire request after the second was accepted; the stale version must not revert.
    await phone.evaluate(()=>{const requests=(window as unknown as {swapQA:{ws:WebSocket;body:string}[]}).swapQA; if(requests.length!==2)throw new Error('expected exactly two confirmed swaps');requests[0].ws.send(requests[0].body)})
    await expect(actor).toHaveAttribute('data-character','goku')
    // Same character / browse / cancel never sends a new confirmed arrival.
    await phone.getByTestId('lobby-character-search').fill('goku')
    await select(phone,'lobby-character')
    await phone.getByTestId('confirm-character').tap()
    await expect(phone.getByTestId('character-preview')).toHaveCount(0)
    await expect(phone.getByTestId('portal-in')).toHaveCount(0)
    await phone.getByTestId('lobby-character-search').fill('sanji')
    await select(phone,'lobby-character')
    await phone.getByTestId('cancel-character').tap()
    await expect(actor).toHaveAttribute('data-appearance-version',String(version))
    await expect(actor).toHaveAttribute('data-arrival-count',String(initialCount+2))
    await phone.route('**/character-models/naruto.glb',route=>route.fulfill({status:404,body:''}))
    await phone.getByTestId('lobby-character-search').fill('naruto')
    await select(phone,'lobby-character')
    await expect(phone.getByTestId('confirm-character')).toBeDisabled()
    await expect(phone.getByTestId('preview-fallback')).toBeVisible({timeout:20000})
    await expect(phone.getByTestId('confirm-character')).toBeDisabled()
    await phone.getByTestId('cancel-character').tap()
    await expect(actor).toHaveAttribute('data-character','goku')
    await expect(actor).toHaveAttribute('data-appearance-version',String(version))
    await phone.reload()
    await expect(phone.getByTestId('lobby-character-search')).toBeVisible()
    await expect(actor).toHaveAttribute('data-arrival-count',String(initialCount+2))
    await expect(host.getByTestId('lobby-arrival-caption')).toHaveCount(0)
    expect(joins).toHaveLength(1)
  } finally { await peerContext.close(); await phoneContext.close(); await hostContext.close() }
})
test('cancel, missing video, reduced motion and rejected join', async ({page})=>{
  await page.setViewportSize({width:390,height:844})
  const sent:string[]=[]; const received:string[]=[]
  page.on('websocket',ws=>{ws.on('framesent',f=>sent.push(String(f.payload)));ws.on('framereceived',f=>received.push(String(f.payload)))})
  // 手動輸入不存在的房號：留在加入頁顯示錯誤（從連結帶入不存在的房號則會回首頁，見下一個測試）
  await page.goto('/join')
  await page.getByTestId('join-code').fill('0000')
  await expect(page.getByTestId('join-room-missing')).toBeVisible()
  await page.getByTestId('join-name').fill('Portal QA')
  const initial=await page.getByTestId('join-hero').getAttribute('data-character')
  const id=await select(page, 'join-character', initial ?? '')
  await page.getByTestId('confirm-character').click()
  await page.getByTestId('portal-in').getByRole('button',{name:'取消'}).click()
  // cancelling the portal keeps the character the page opened with
  await expect(page.getByTestId('join-hero')).toHaveAttribute('data-character', initial!)
  await page.route('**/portal/portal-in-bg.mp4',route=>route.fulfill({status:404,body:''}))
  await select(page)
  await page.getByTestId('confirm-character').click()
  await expect(page.locator('.portal-css')).toHaveCount(0)
  await expect(page.getByTestId('portal-in')).toHaveCount(0)
  await expect(page.getByTestId('join-character-'+id)).toHaveAttribute('aria-pressed','true')
  await expect(page.getByTestId('join-error')).toBeVisible()
  expect(sent.filter(x=>JSON.parse(x).type==='JOIN_ROOM').map(x=>JSON.parse(x).data.roomId)).toEqual(['0000'])
  expect(received.some(x=>{const m=JSON.parse(x);return m.type==='ERROR'&&m.data.code==='ROOM_NOT_FOUND'})).toBeTruthy()
  await page.emulateMedia({reducedMotion:'reduce'})
  await select(page)
  await page.getByTestId('confirm-character').click()
  await expect(page.getByTestId('portal-in')).toHaveCount(0)
})

test('rejoin link: missing room goes home, existing room stays on join', async ({browser})=>{
  const hc=await browser.newContext(), pc=await browser.newContext({viewport:{width:390,height:844}})
  const host=await hc.newPage(), phone=await pc.newPage()
  try {
    await phone.goto('/join/0000')
    await expect(phone).toHaveURL(/\/$/)
    await expect(phone.getByTestId('home-panel')).toBeVisible()
    await phone.goto('/play/0000')
    await expect(phone).toHaveURL(/\/$/)
    await host.goto('/');await host.getByTestId('create-room').click()
    const room=(await host.getByTestId('room-id').innerText()).trim()
    await phone.goto(`/join/${room}`)
    await expect(phone.getByTestId('join-room-ok')).toBeVisible()
    await expect(phone).toHaveURL(new RegExp(`/join/${room}$`))
    await phone.goto(`/play/${room}`)
    await expect(phone).toHaveURL(new RegExp(`/join/${room}$`))
    await expect(phone.getByTestId('join-room-ok')).toBeVisible()
  } finally { await pc.close(); await hc.close() }
})

test('real touch queues one JOIN during absorption',async ({browser})=>{
 const hc=await browser.newContext(), pc=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const host=await hc.newPage(), phone=await pc.newPage(); const joins:any[]=[];
 phone.on('websocket',ws=>ws.on('framesent',f=>{const m=JSON.parse(String(f.payload));if(m.type==='JOIN_ROOM')joins.push(m.data)}));
 try {
  await host.goto('/');await host.getByTestId('create-room').click();const room=(await host.getByTestId('room-id').innerText()).trim();
  await phone.goto('/join/'+room);await phone.getByTestId('join-name').fill('Queued QA');await expect(phone.getByTestId('join-btn')).toBeEnabled();
  const id=await select(phone);await phone.getByTestId('confirm-character').tap();
  const queue=phone.getByTestId('portal-queue-join');
  await expect(queue).toBeDisabled();expect(joins).toHaveLength(0);
  const box=await queue.boundingBox();if(!box)throw Error('queue button missing');await phone.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
  await expect(phone.getByTestId('portal-in')).toHaveCount(0);await expect(phone).toHaveURL(url => url.pathname.startsWith('/play/'));
  expect(joins).toHaveLength(1);expect(joins[0].character).toBe(id);
  await expect(host.locator('[data-testid^="lobby-pose-"]')).toHaveCount(1);
 }finally{await pc.close();await hc.close()}
})

test('no WebGL uses exact portrait and still joins host',async ({browser},info)=>{
 const hc=await browser.newContext({recordVideo:{dir:info.outputPath('host-video')}}),pc=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,recordVideo:{dir:info.outputPath('phone-video')}});
 await pc.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,type:string,...args:unknown[]){if(type.startsWith('webgl'))return null;return Reflect.apply(original,this,[type,...args])} as typeof original});
 const host=await hc.newPage(),phone=await pc.newPage();
 try{
  await host.goto('/');await host.getByTestId('create-room').click();const room=(await host.getByTestId('room-id').innerText()).trim();
  await phone.goto('/join/'+room);await phone.getByTestId('join-character-search').fill('pikachu');const id=await select(phone);
  await expect(phone.getByTestId('preview-fallback')).toBeVisible();await phone.getByTestId('confirm-character').tap();
  const image=phone.getByTestId('portal-character-image');await expect(image).toHaveAttribute('data-source','portrait');await expect(image).toHaveAttribute('data-character',id);
  await expect(phone.getByTestId('portal-in').locator('canvas')).toHaveCount(0);await phone.screenshot({path:info.outputPath('portrait-fallback.png')});
  await expect(phone.getByTestId('portal-in')).toHaveCount(0);
  await expect(host.locator('[data-testid^="lobby-pose-"]')).toHaveAttribute('data-character',id);await expect(phone).toHaveURL(url=>url.pathname.startsWith('/play/'));
 }finally{await pc.close();await hc.close()}
})

// Hold the actual video request to simulate a cold, slow iPhone connection.
test('slow video keeps the picker visible until a decoded frame, no CSS flash', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route('**/portal/portal-in-bg.mp4', async route => { await gate; await route.continue() })
  try {
    await page.goto('/join')
    await page.getByTestId('join-code').fill('0000')
    await page.getByTestId('join-character-search').fill('pikachu')
    await select(page)
    await page.getByTestId('confirm-character').click()
    await expect(page.getByTestId('confirm-character')).toHaveText('影片載入中…')
    await expect(page.getByTestId('portal-in')).toHaveCount(0)
    await expect(page.locator('.portal-css')).toHaveCount(0)
    release()
    await expect(page.getByTestId('portal-in')).toBeVisible()
    await expect(page.getByTestId('portal-video')).toHaveCSS('opacity','1')
    expect(await page.getByTestId('portal-video').evaluate(v => (v as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2)
    await expect(page.getByTestId('portal-in')).toHaveCount(0)
  } finally { release() }
})
