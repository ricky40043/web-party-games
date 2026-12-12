import {test,expect} from '@playwright/test'
test.describe.configure({mode:'serial'})
for (const [id,code] of [['296-laundry-rhythm','296'],['297-star-voyage','297']]) {
 for(const count of [2,8]){
  test(code+' '+count+' player gameplay capture',async({browser},info)=>{
   const page=await browser.newPage({viewport:count===2?{width:393,height:852}:{width:1280,height:800},hasTouch:count===2,isMobile:count===2})
   try{
    await page.goto('/practice')
    await page.getByTestId('practice-search').fill(code)
    await page.getByTestId('practice-pick-'+id).click()
    await page.getByTestId('practice-count-'+count).click()
    await page.getByTestId('practice-start').click()
    const controller=page.getByTestId(code==='296'?'laundry-phone':'voyage-phone')
    await expect(controller).toBeVisible({timeout:30000})
    const unlock=page.getByTestId('rhythm-unlock')
    if(await unlock.isVisible())await unlock.click()
    const stage=page.getByTestId('practice-stage')
    await expect(stage.locator('canvas').first()).toBeVisible({timeout:30000})
    await page.waitForTimeout(3500)
    if(await unlock.isVisible()){await unlock.click();await page.waitForTimeout(3500)}
    await page.screenshot({path:info.outputPath(code+'-'+count+'-full.png')})
    await stage.screenshot({path:info.outputPath(code+'-'+count+'-host.png')})
    await controller.screenshot({path:info.outputPath(code+'-'+count+'-controller.png')})
    console.log(JSON.stringify(await stage.locator('canvas').evaluateAll(xs=>xs.map(x=>({...x.dataset})))))
    await page.waitForTimeout(3200)
    await page.screenshot({path:info.outputPath(code+'-'+count+'-later.png')})
   }finally{await page.close()}
  })
 }
}
