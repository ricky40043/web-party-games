import { expect,test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync,writeFileSync,readFileSync } from 'node:fs'
import { resolve,join } from 'node:path'
type Frame={id:string;n:number;pass:string;width:number;height:number;environment:string;cameraZoom:number;medianActorHeight:number|null;scenicPropRatio:number;nonDarkRatio:number;colorBins:number;actorCount:number|null;visibleActorCount:number;clippedActors:number;overlapPairs:number}
type Harness=Window & {sceneryGames:string[];renderSceneryGame:(id:string,n:number,cover:boolean)=>Promise<Frame>}
test('capture every expansion game with exactly eight players',async({page})=>{
 const out=resolve('test-results/expansion-eight-media')
 mkdirSync(join(out,'covers'),{recursive:true})
 const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
 const catalog=JSON.parse(readFileSync('../backend/internal/catalog/games.json','utf8')).games as {number:number;gameId:string;maxPlayers:number}[]
 const games=catalog.filter(g=>g.number>=113&&g.number<=295).sort((a,b)=>a.number-b.number)
 expect(games.map(g=>g.number)).toEqual(Array.from({length:183},(_,i)=>113+i))
 await page.goto('/e2e/scenery-harness.html')
 await page.waitForFunction(()=>Array.isArray((window as unknown as Harness).sceneryGames))
 const ids=await page.evaluate(()=>(window as unknown as Harness).sceneryGames)
 expect(ids).toEqual(games.map(g=>g.gameId))
 const results:Frame[]=[],failures:string[]=[],review:string[]=[]
 for(const g of games)await test.step(g.gameId,async()=>{
  try{
   expect(g.maxPlayers,'catalog must support eight players').toBeGreaterThanOrEqual(8)
   const r=await page.evaluate(id=>(window as unknown as Harness).renderSceneryGame(id,8,true),g.gameId)
   expect(r.n,'actual round roster must have eight players').toBe(8)
   expect(r.id).toBe(g.gameId)
   expect(r.pass).toBe('rendered')
   expect([r.width,r.height]).toEqual([960,540])
   expect(r.colorBins).toBeGreaterThan(12)
   expect(r.nonDarkRatio).toBeGreaterThan(.15)
   const bytes=await page.locator('#stage').screenshot({type:'jpeg',quality:92,animations:'disabled'})
   expect(bytes.length).toBeGreaterThan(3000)
   writeFileSync(join(out,'covers',g.gameId+'-8.jpg'),bytes)
   results.push(r)
   if(r.actorCount!==8)review.push(g.gameId+': actor map count '+r.actorCount+' (inspect game-specific representation)')
   if(r.visibleActorCount!==8)review.push(g.gameId+': projected visible actor count '+r.visibleActorCount+' (may be intentional for this phase)')
   if(r.clippedActors>0)review.push(g.gameId+': '+r.clippedActors+' projected actor bounds outside viewport')
   if(r.overlapPairs>0)review.push(g.gameId+': '+r.overlapPairs+' potentially overlapping actor pairs (bounding-box estimate)')
   if(r.medianActorHeight!==null&&r.medianActorHeight<28)review.push(g.gameId+': small median character projection')
   if(r.scenicPropRatio<.02)review.push(g.gameId+': sparse visible scenic props')
  }catch(e){failures.push(g.gameId+': '+String(e));console.error(failures.at(-1))}
 })
 writeFileSync(join(out,'capture-report.json'),JSON.stringify({revision,requestedPlayers:8,expected:183,captured:results.length,failures,review,results},null,2)+'\n')
 expect(failures).toEqual([])
 expect(results).toHaveLength(183)
})
