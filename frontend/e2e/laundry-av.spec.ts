import {test,expect} from '@playwright/test'
import {spawn,execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync} from 'node:fs'
import {once} from 'node:events'
import {resolve} from 'node:path'
test('296 live gameplay with actual browser audio',async({page})=>{
 const out=resolve('test-results/laundry-av');mkdirSync(out,{recursive:true})
 await page.addInitScript(()=>{
  localStorage.setItem('wpg_volume','0.85');localStorage.setItem('wpg_muted','0')
  // Audit only: observe real decoded buffer playback without modifying the audio graph.
  const rows:{duration:number;state:string;at:number}[]=[]
  Object.assign(window,{__laundryAudioStarts:rows})
  const orig=AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start=function(...args:Parameters<AudioBufferSourceNode['start']>){
   if(this.buffer&&this.buffer.duration>35)rows.push({duration:this.buffer.duration,state:this.context.state,at:performance.now()})
   return orig.apply(this,args)
  }
 })
 const music:string[]=[]
 page.on('response',r=>{if(r.ok()&&/\/media\/music\/[A-D]0[1-5]\.mp3(?:\?|$)/.test(r.url()))music.push(r.url())})
 await page.goto('/practice')
 await page.getByTestId('practice-search').fill('296')
 await page.getByTestId('practice-pick-296-laundry-rhythm').click()
 await page.getByTestId('practice-count-8').click()
 await page.bringToFront()
 const ff=spawn('ffmpeg',['-hide_banner','-loglevel','warning','-y','-thread_queue_size','1024','-f','x11grab','-framerate','24','-video_size','1600x900','-draw_mouse','0','-i',process.env.DISPLAY+'+0,0','-thread_queue_size','1024','-f','pulse','-i','wpg_record.monitor','-c:v','libx264','-preset','ultrafast','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart',resolve(out,'296-live-music.mp4')],{stdio:['pipe','inherit','inherit']})
 const exited=once(ff,'exit')
 try{
  await page.getByTestId('practice-start').click()
  const shake=page.getByTestId('laundry-shake'),unlock=page.getByTestId('rhythm-unlock')
  await expect.poll(async()=>await shake.isEnabled()||await unlock.isVisible(),{timeout:45000}).toBe(true)
  if(await unlock.isVisible())await unlock.click()
  await expect(shake).toBeEnabled({timeout:45000})
  const host=page.getByTestId('laundry-host-3d')
  await expect(host).toHaveAttribute('data-asset-status','loaded',{timeout:30000})
  await expect(host).toHaveAttribute('data-visible-actors','8',{timeout:30000})
  await expect.poll(()=>music.length).toBeGreaterThan(0)
  await expect.poll(()=>page.evaluate(()=>((window as unknown as {__laundryAudioStarts:{duration:number;state:string}[]}).__laundryAudioStarts).some(x=>x.state==='running'&&x.duration>39)),{timeout:15000}).toBe(true)
  await page.screenshot({path:resolve(out,'296-live.png')})
  // Actual browser gameplay, no post-dubbed soundtrack. Tap moving notes as they approach.
  const ring=page.getByTestId('laundry-ring')
  const until=Date.now()+40000
  while(Date.now()<until&&await shake.isEnabled().catch(()=>false)){
   const target=await ring.evaluate(svg=>{
    const groups=Array.from(svg.querySelectorAll('g'))
    for(const g of groups){
     const circle=g.querySelector(':scope > circle[fill-opacity=".27"]')
     if(!circle)continue
     const x=Number(circle.getAttribute('cx')),y=Number(circle.getAttribute('cy'))
     if(Math.hypot(x-50,y-50)<37)continue
     const p=new DOMPoint(x,y).matrixTransform((svg as SVGSVGElement).getScreenCTM()!)
     return {x:p.x,y:p.y}
    }
    return null
   }).catch(()=>null)
   if(target)await page.mouse.click(target.x,target.y).catch(()=>{})
   await page.waitForTimeout(120)
  }
  writeFileSync(resolve(out,'audio-evidence.json'),JSON.stringify({music,starts:await page.evaluate(()=> (window as unknown as {__laundryAudioStarts:unknown[]}).__laundryAudioStarts),sourceRevision:process.env.GITHUB_SHA},null,2))
 }finally{
  ff.stdin?.write('q\n');await exited
 }
 const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',resolve(out,'296-live-music.mp4')],{encoding:'utf8'}))
 writeFileSync(resolve(out,'ffprobe.json'),JSON.stringify(probe,null,2))
 expect(probe.streams.some((s:{codec_type:string})=>s.codec_type==='video')).toBe(true)
 expect(probe.streams.some((s:{codec_type:string})=>s.codec_type==='audio')).toBe(true)
})
