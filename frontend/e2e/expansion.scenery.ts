import { expect,test } from '@playwright/test'
type Result={id:string;n:number;theme:string;pass:string;changed:number;ratio:number}
type Harness=Window & {sceneryGames:string[];renderSceneryGame:(id:string,n:number)=>Promise<Result>}
test('real game framebuffer contains themed 3D geometry for 113–295',async({page},info)=>{
  const fromNum=process.env.SCENERY_FROM?Number(process.env.SCENERY_FROM):113
  const toNum=process.env.SCENERY_TO?Number(process.env.SCENERY_TO):295
  expect(Number.isInteger(fromNum)&&Number.isInteger(toNum)&&fromNum>=113&&toNum<=295&&fromNum<=toNum).toBe(true)
  await page.goto('/e2e/scenery-harness.html')
  await page.waitForFunction(()=>Array.isArray((window as unknown as Harness).sceneryGames))
  const ids=await page.evaluate(()=>(window as unknown as Harness).sceneryGames)
  expect(ids.map(id=>Number(id.split('-')[0]))).toEqual(Array.from({length:183},(_,i)=>113+i))
  const shardIds=ids.filter(id=>{
    const n=Number(id.split('-')[0])
    return n>=fromNum&&n<=toNum
  })
  expect(shardIds.length).toBe(toNum-fromNum+1)
  const repaired=new Set([118,119,126,140,144,167,178,185,255,261,274,290])
  const samples=new Set([113,114,148,176,183,201,235,264,286,295,...repaired])
  const results:Result[]=[]
  for(const id of shardIds){
    const num=Number(id.split('-')[0])
    for(const n of repaired.has(num)?[2,3,8]:samples.has(num)?[2,8]:[2]){
      await test.step(id+' / '+n+' players',async()=>{
        try{
          const r=await page.evaluate(({id,n})=>(window as unknown as Harness).renderSceneryGame(id,n),{id,n})
          results.push(r)
          expect.soft(r.pass,id).toBe('rendered')
          expect.soft(r.theme,id).toBeTruthy()
          // Measure visible geometry only; both frames use the same gradient and gameplay.
          expect.soft(r.ratio,id+' / '+n+' geometry visible').toBeGreaterThan(.005)
          if(samples.has(num)||r.ratio<=.005)await page.screenshot({path:info.outputPath(id+'-'+n+'.png')})
        }catch(e){
          expect.soft(false,id+' / '+n+': '+String(e)).toBe(true)
        }
      })
    }
  }
  await info.attach('scenery-pixel-results',{body:JSON.stringify(results,null,2),contentType:'application/json'})
})
