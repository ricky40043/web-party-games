import {test,expect} from '@playwright/test'
test('299 co-op stage: hold to charge, pull to aim, release to throw',async({page},info)=>{
 test.setTimeout(300000)
 await page.goto('/practice')
 await page.getByTestId('practice-search').fill('299')
 await page.getByTestId('practice-pick-299-snowcraft').click()
 await page.getByTestId('practice-count-8').click()
 await page.getByTestId('practice-start').click({noWaitAfter:true,timeout:60000})
 const stage=page.getByTestId('practice-stage')
 const canvas=stage.locator('canvas[data-snow-counts]')
 await expect(canvas).toHaveAttribute('data-render-engine','webgl',{timeout:90000})
 // 慢機器第一次載入時遊戲時間已經在跑；暖機後重來一次，從第 1 關開頭測
 await page.getByTestId('practice-restart').click({noWaitAfter:true,timeout:60000})
 await expect(canvas).toHaveAttribute('data-render-engine','webgl',{timeout:90000})
 const sling=page.getByTestId('snow-sling')
 await expect(sling).toBeVisible()
 await expect(sling).not.toHaveClass(/unready/,{timeout:30000})
 const box=(await sling.boundingBox())!
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
 await page.mouse.down()
 await page.mouse.move(box.x+box.width/2-50,box.y+box.height/2+10,{steps:5})
 // 按住蓄力時，電視上的這位紅隊要進入蓄力狀態（畫瞄準線）
 await expect.poll(async()=>{const s=JSON.parse(await canvas.getAttribute('data-snow-state')||'{}');return (s.fighters||[]).some((f:any)=>f.t==='r'&&f.c===1)},{timeout:5000}).toBe(true)
 await page.waitForTimeout(700)
 await stage.screenshot({path:info.outputPath('299-host-aim.png')})
 await page.screenshot({path:info.outputPath('299-controller-aim.png')})
 await page.mouse.up()
 // 放開之後就不再蓄力
 await expect.poll(async()=>{const s=JSON.parse(await canvas.getAttribute('data-snow-state')||'{}');return (s.fighters||[]).some((f:any)=>f.id==='local-1'&&f.c===1)},{timeout:5000}).toBe(false)
 const st=JSON.parse(await canvas.getAttribute('data-snow-state')||'{}')
 expect(st.level).toBeGreaterThanOrEqual(1)
 await expect(canvas).toHaveAttribute('data-snow-assets',/loaded|partial/,{timeout:120000})
 await stage.screenshot({path:info.outputPath('299-host-battle.png')})
})
