import { expect, test, type Page } from '@playwright/test'

test.use({ video: 'on' })
const ids=['vroid-vivi','vroid-vita','vroid-victoria']
async function open(page:Page){
  await page.goto('/join/0000')
  await page.getByTestId('join-character-group-女生・百變造型').click()
  await page.getByTestId('join-character-'+ids[0]).click()
  return page.getByTestId('preview-scene')
}
test('delayed and out-of-order GLBs never expose a placeholder or stale canvas',async ({browser},info)=>{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 const page=await context.newPage()
 const gates=ids.map(()=>{let release!:()=>void;const wait=new Promise<void>(r=>{release=r});return {release,wait}})
 const requested=new Set<string>()
 try{
  for(const [i,id] of ids.entries())await page.route('**/character-models/'+id+'.glb',async route=>{requested.add(id);await gates[i].wait;try{await route.continue()}catch{/* page may close */}})
  const stage=await open(page),canvas=stage.locator('canvas')
  const loading=async(id:string)=>{
   await expect(stage).toHaveAttribute('data-preview-id',id)
   await expect(stage).toHaveAttribute('data-preview-state','loading')
   await expect(stage.getByTestId('preview-loading')).toBeVisible()
   await expect(canvas).toBeHidden()
   await expect(stage.getByTestId('preview-fallback')).toHaveCount(0)
   await expect.poll(()=>requested.has(id)).toBe(true)
  }
  await loading(ids[0]);await page.screenshot({path:info.outputPath('first-loading.png')})
  gates[0].release();await expect(stage).toHaveAttribute('data-preview-state','ready',{timeout:20000})
  await expect(canvas).toBeVisible();await expect(stage.getByTestId('character-model-quality')).toHaveText('高品質模型')
  await canvas.evaluate(el=>{(el as HTMLElement).dataset.reused='yes'})
  await page.getByTestId('preview-next').tap();await loading(ids[1])
  await page.screenshot({path:info.outputPath('switch-loading.png')})
  await page.getByTestId('preview-next').tap();await loading(ids[2])
  gates[1].release()
  await expect(stage.getByTestId('preview-loading')).toBeVisible();await expect(canvas).toBeHidden()
  gates[2].release()
  await expect(stage).toHaveAttribute('data-preview-state','ready',{timeout:20000})
  await expect(stage).toHaveAttribute('data-rendered-preview-id',ids[2]);await expect(canvas).toHaveAttribute('data-reused','yes')
  await expect(canvas).toBeVisible();await page.screenshot({path:info.outputPath('correct-model.png')})
 }finally{gates.forEach(g=>g.release());await context.close()}
})
test('missing GLB shows only the exact character portrait',async ({browser},info)=>{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 const page=await context.newPage()
 try{
  await page.route('**/character-models/vroid-vivi.glb',route=>route.fulfill({status:404,body:''}))
  const stage=await open(page)
  await expect(stage).toHaveAttribute('data-preview-state','portrait')
  await expect(stage.locator('canvas')).toBeHidden()
  const portrait=stage.getByTestId('preview-fallback').getByTestId('character-portrait')
  await expect(portrait).toHaveAttribute('data-character',ids[0])
  await expect(portrait).toHaveAttribute('data-source','model')
  await page.screenshot({path:info.outputPath('exact-fallback.png')})
  await page.getByTestId('confirm-character').click()
  await expect(page.getByTestId('portal-character-image')).toHaveAttribute('data-source','portrait')
  await expect(page.getByTestId('portal-character-image')).toHaveAttribute('data-character',ids[0])
 }finally{await context.close()}
})
