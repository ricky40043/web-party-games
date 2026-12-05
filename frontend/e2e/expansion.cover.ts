import { expect,test } from '@playwright/test'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync,writeFileSync } from 'node:fs'
import { join,resolve } from 'node:path'
type Frame={id:string;n:number;theme:string;pass:string;width:number;height:number;colorBins:number;nonDarkRatio:number;seconds:number;renderer:string;environment:string;instances:number;cameraZoom:number;medianActorHeight:number|null;scenicPropRatio:number}
type Harness=Window & {sceneryGames:string[];renderSceneryGame:(id:string,n:number,cover:boolean)=>Promise<Frame>}
test('recapture all 183 expansion covers from real rendered rounds',async({page})=>{
  const out=resolve(process.env.EXPANSION_COVER_DIR??'test-results/expansion-cover-media')
  const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
  mkdirSync(join(out,'covers'),{recursive:true})
  mkdirSync(join(out,'recordings'),{recursive:true})
  await page.goto('/e2e/scenery-harness.html')
  await page.waitForFunction(()=>Array.isArray((window as unknown as Harness).sceneryGames))
  const ids=await page.evaluate(()=>(window as unknown as Harness).sceneryGames)
  expect(ids.map(id=>Number(id.split('-')[0]))).toEqual(Array.from({length:183},(_,i)=>113+i))
  const results:Frame[]=[]
  const failures:string[]=[]
  const compositionFlags:{id:string;reason:string}[]=[]
  for(const id of ids){
    await test.step(id,async()=>{
      try{
        const r=await page.evaluate(id=>(window as unknown as Harness).renderSceneryGame(id,4,true),id)
        expect(r.id).toBe(id)
        expect(r.pass).toBe('rendered')
        expect(r.theme).toBeTruthy()
        expect(r.width).toBe(960);expect(r.height).toBe(540)
        expect(r.colorBins,'blank or nearly uniform framebuffer').toBeGreaterThan(12)
        expect(r.nonDarkRatio,'mostly black framebuffer').toBeGreaterThan(.15)
        const bytes=await page.locator('#stage').screenshot({type:'jpeg',quality:92,animations:'disabled'})
        expect(bytes.length).toBeGreaterThan(3000)
        expect(bytes.subarray(0,2).toString('hex')).toBe('ffd8')
        expect(bytes.subarray(-2).toString('hex')).toBe('ffd9')
        writeFileSync(join(out,'covers',id+'.jpg'),bytes)
        writeFileSync(join(out,'recordings',id+'.cover.json'),JSON.stringify({
          version:2,gameId:id,renderer:r.renderer,sourceRevision:revision,capturedAt:new Date().toISOString(),
          width:960,height:540,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),
          captureMode:'playwright-real-game-frame',players:r.n,gameSeconds:r.seconds,
        },null,2)+'\n')
        expect(r.environment).toBeTruthy()
        expect(r.instances).toBeGreaterThan(60)
        expect(Number.isFinite(r.scenicPropRatio)).toBe(true)
        expect(Number.isFinite(r.cameraZoom)).toBe(true)
        if(r.scenicPropRatio<.02)compositionFlags.push({id,reason:'real scenic structures occupy less than 2% of the framebuffer (terrain excluded)'})
        if(r.medianActorHeight!==null&&r.medianActorHeight<28)compositionFlags.push({id,reason:'median actor projected height below 28px at 960x540'})
        results.push(r)
      }catch(error){failures.push(id+': '+String(error));console.error(failures.at(-1))}
    })
  }
  writeFileSync(join(out,'capture-report.json'),JSON.stringify({revision,expected:ids.length,captured:results.length,failures,compositionFlags,results},null,2)+'\n')
  expect(failures).toEqual([])
  expect(results).toHaveLength(183)
  // Keep the screenshots and report even when the composition needs further work.
  expect(compositionFlags,'manual visual review required; do not publish these covers').toEqual([])
})
