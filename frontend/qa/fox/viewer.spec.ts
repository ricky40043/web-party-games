import {test,expect} from '@playwright/test'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
test('local rig preview, wave and fall hold, idle transitions',async({page},info)=>{
 const dir=mkdtempSync(join(tmpdir(),'fox-qa-'))
 try{
  const model=process.env.FOX_GLB?resolve(process.env.FOX_GLB):join(dir,'fixture.glb')
  if(!process.env.FOX_GLB)execFileSync(process.execPath,['qa/fox/make-fixture.mjs',model])
  console.log('asset mode:',process.env.FOX_GLB?'private candidate':'synthetic fixture — NOT fox')
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/qa/fox/index.html')
  await page.locator('#model').setInputFiles(model)
  await expect(page.locator('#status')).toHaveText('Loaded — 10 animations',{timeout:30000})
  await expect(page.locator('canvas')).toBeVisible()
  const qa=(method:string,arg?:string|number)=>page.evaluate(({method,arg})=>(window as any).foxQA[method](arg),{method,arg})
  await qa('setManual')
  const canvas=page.locator('canvas')
  await canvas.screenshot({path:info.outputPath('preview.png')})
  for(const name of ['wave','fall']){
   await qa('play',name)
   const d=(await qa('state')).duration
   if(name==='wave')expect(d).toBeCloseTo(1,5)
   for(let i=1;i<=4;i++){await qa('step',d/4);await canvas.screenshot({path:info.outputPath(name+'-'+i+'.png')})}
   await qa('step',.2)
   const a=await qa('state'), pixels=await canvas.screenshot()
   await qa('step',.6)
   const b=await qa('state')
   expect(a.finished).toBe(true);expect(a.paused).toBe(true);expect(a.finishCount).toBe(1)
   expect(a.time).toBeCloseTo(d,5);expect(b.time).toBe(a.time);expect(b.finishCount).toBe(1)
   expect(await canvas.screenshot()).toEqual(pixels)
   await canvas.screenshot({path:info.outputPath(name+'-held.png')})
   await qa('play','idle');await qa('step',.06)
   await canvas.screenshot({path:info.outputPath(name+'-idle-transition.png')})
   await qa('step',.12);expect((await qa('state')).name).toBe('idle')
   console.log(name,JSON.stringify({end:a,held:b}))
  }
  expect(errors).toEqual([])
 }finally{rmSync(dir,{recursive:true,force:true})}
})
