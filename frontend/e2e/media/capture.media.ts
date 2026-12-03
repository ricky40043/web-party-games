import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { createParty, startWithPlaylist, stopBots, sleep, type Bot } from '../helpers'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../../..')
const mediaJson = JSON.parse(readFileSync(join(root, 'frontend/src/gameMedia.json'), 'utf8')) as Record<string, {
  is3D: boolean; cover: boolean; preview: boolean; preview3D?: boolean
}>
const output = process.env.MEDIA_OUTPUT_DIR ? resolve(process.env.MEDIA_OUTPUT_DIR) : join(root, 'frontend/public/media')
for (const folder of ['covers','previews','recordings']) mkdirSync(join(output,folder), { recursive: true })

const requested = process.env.GAMES?.split(',').map(s=>s.trim()).filter(Boolean)
const range = process.env.MEDIA_RANGE?.split('-').map(Number)
if (range && (range.length !== 2 || range.some(n=>!Number.isInteger(n)) || range[0]>range[1])) throw new Error('Invalid MEDIA_RANGE')
for (const id of requested ?? []) if (!mediaJson[id]?.is3D) throw new Error(`Not a 3D game: ${id}`)
const games = Object.entries(mediaJson).filter(([id,m])=>
  m.is3D && (!requested || requested.includes(id)) &&
  (!range || (Number(id.slice(0,3))>=range[0] && Number(id.slice(0,3))<=range[1])) &&
  (requested || process.env.FORCE || !m.cover || !m.preview3D)
).map(([id])=>id)

const PLAYERS = Number(process.env.PLAYERS ?? 4)
const FPS = 20
const CLIP_MS = 10_000
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
const sourceRevision = process.env.GITHUB_SHA || execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()
const stagesOf = (id:string) => id.startsWith('047-') ? [1,2] : /^(105|109)-/.test(id) ? [1,2,3] : []
const webglSelector = '[data-testid="game-layer"] canvas[data-render-engine="webgl"]'
type Frame = {t:number; data:Buffer}

/** Record only while the actual playing layer contains a visible WebGL canvas.
 *  Isolated rooms prevent a failed game or bot leaking into the next capture. */
async function capture(host:Page, duration:number, expectedStage?:number):Promise<Buffer[]>{
  const selector=webglSelector+(expectedStage ? `[data-preview-stage="${expectedStage}"]` : '')
  await expect(host.locator(selector).first()).toBeVisible({timeout:25_000})
  const cdp=await host.context().newCDPSession(host)
  const frames:Frame[]=[]
  const onFrame=(f:{data:string;metadata:{timestamp?:number};sessionId:number})=>{
    frames.push({t:(f.metadata.timestamp??Date.now()/1000)*1000,data:Buffer.from(f.data,'base64')})
    void cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId}).catch(()=>{})
  }
  cdp.on('Page.screencastFrame',onFrame)
  try{
    await cdp.send('Page.startScreencast',{format:'jpeg',quality:80,maxWidth:1280,maxHeight:720,everyNthFrame:1})
    const started=Date.now()
    while(Date.now()-started<duration){
      await sleep(200)
      if(!(await host.locator(selector).first().isVisible()) || await host.getByTestId('next-round').isVisible()) break
    }
  }finally{
    await cdp.send('Page.stopScreencast').catch(()=>{})
    cdp.off('Page.screencastFrame',onFrame)
    await cdp.detach().catch(()=>{})
  }
  if(frames.length<6 || new Set(frames.map(f=>f.data.toString('base64'))).size<4) throw new Error('Too few distinct gameplay frames')
  const elapsed=frames.at(-1)!.t-frames[0].t
  if(elapsed<1000) throw new Error('Gameplay clip shorter than 1 second')
  const count=Math.floor(Math.min(duration,elapsed)*FPS/1000)
  const result:Buffer[]=[]
  for(let k=0,j=0;k<count;k++){
    const time=frames[0].t+k*1000/FPS
    while(j+1<frames.length&&frames[j+1].t<=time)j++
    result.push(frames[j].data)
  }
  return result
}

async function encode(frames:Buffer[],out:string){
  await new Promise<void>((resolve,reject)=>{
    const p=spawn(ffmpeg,['-y','-loglevel','error','-f','image2pipe','-framerate',String(FPS),'-c:v','mjpeg','-i','pipe:0',
      '-vf','scale=960:540','-pix_fmt','yuv420p','-an','-c:v','libvpx-vp9','-b:v','0','-crf','36','-deadline','realtime','-cpu-used','5',out])
    let err=''
    p.stderr.on('data',d=>err+=d)
    p.on('error',reject);p.stdin.on('error',reject)
    p.on('close',code=>code===0?resolve():reject(new Error(`ffmpeg ${code}: ${err}`)))
    for(const frame of frames)p.stdin.write(frame)
    p.stdin.end()
  })
}

for(const gameId of games){
  test(`3D preview: ${gameId}`,async({browser})=>{
    test.setTimeout(240_000)
    if(!existsSync(join(here,'../bots',gameId+'.ts')))throw new Error('Missing bot: '+gameId)
    const party=await createParty(browser,PLAYERS),{host,players}=party
    const video=join(output,'previews',gameId+'.webm'),cover=join(output,'covers',gameId+'.jpg'),proof=join(output,'recordings',gameId+'.json')
    const tempVideo=video+'.tmp.webm',tempCover=cover+'.tmp.jpg'
    try{
      await host.addStyleTag({content:'html.capturing [data-testid=host-topbar]{visibility:hidden!important}'})
      await startWithPlaylist(party,[gameId])
      await host.bringToFront()
      await host.getByTestId('begin-round').click()
      await expect(host.getByTestId('countdown')).toBeHidden({timeout:15_000})
      await expect(host.locator(webglSelector).first()).toBeVisible({timeout:15_000})
      const bot=(await import(`../bots/${gameId}.ts`)).default as Bot
      const bots=Promise.all(players.map((p,i)=>bot(p,i,host).catch(e=>console.warn('bot',i,String(e)))))
      void bots
      await host.evaluate(()=>document.documentElement.classList.add('capturing'))
      await sleep(600)
      // 封面與影片獨立：即使長影片或後續關卡錄製失敗，仍保留實際 WebGL 遊戲截圖。
      await host.bringToFront()
      await expect(host.locator(webglSelector).first()).toBeVisible({timeout:15_000})
      const layer=host.getByTestId('game-layer')
      await expect(layer).toBeVisible()
      await layer.screenshot({path:tempCover,type:'jpeg',quality:88,timeout:15_000})
      renameSync(tempCover,cover)
      console.log(`[cover] ${gameId}: 實際 WebGL 遊戲畫面`)
      if(process.env.COVER_ONLY==='1') return
      const stages=stagesOf(gameId)
      const frames:Buffer[]=[]
      for(const stage of stages.length?stages:[undefined]){
        if(stage!==undefined) await expect(host.locator(webglSelector+`[data-preview-stage="${stage}"]`).first()).toBeVisible({timeout:100_000})
        frames.push(...await capture(host,stages.length?Math.floor(12_000/stages.length):CLIP_MS,stage))
      }
      if(frames.length<FPS*3)throw new Error('Preview too short')
      await encode(frames,tempVideo)
      renameSync(tempVideo,video)
      writeFileSync(proof,JSON.stringify({gameId,renderer:'webgl',complete:true,stages,sourceRevision,seconds:frames.length/FPS},null,2)+'\n')
      console.log(`[verified] ${gameId}: ${frames.length/FPS}s, stages ${stages.join(',')||'single'}`)
    }finally{
      stopBots(players)
      rmSync(tempVideo,{force:true});rmSync(tempCover,{force:true})
      await Promise.all(party.contexts.map(c=>c.close().catch(()=>{})))
      if(!process.env.MEDIA_OUTPUT_DIR)execFileSync('node',[join(root,'scripts/gen-game-media.mjs')],{stdio:'inherit'})
    }
  })
}
if(!games.length)test('No 3D games selected',()=>{console.log('No pending 3D games selected')})
