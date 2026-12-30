import { expect, test } from '@playwright/test'

for(const viewport of [{width:390,height:660},{width:375,height:550}]){
 test('mobile picker shows a 3D character at once and an unclipped preview '+viewport.width+'x'+viewport.height,async({browser},info)=>{
  const host=await browser.newPage()
  const context=await browser.newContext({viewport,isMobile:true,hasTouch:true,recordVideo:{dir:info.outputPath('phone-video')}})
  const phone=await context.newPage()
  try{
   await host.goto('/');await host.getByTestId('create-room').click()
   const room=(await host.getByTestId('room-id').innerText()).trim()
   await phone.goto('/join/'+room)
   // 第一次進加入頁會先問觸控或體感；小螢幕上整個對話框也要看得到、按得到
   const setup=phone.getByTestId('phone-controller-setup')
   const touch=setup.getByRole('button',{name:'先用觸控'})
   await expect(setup).toBeInViewport({ratio:1})
   await expect(touch).toBeInViewport({ratio:1})
   await touch.tap()
   await expect(setup).toBeHidden()
   // the join page opens on a random character already shown in 3D; a series card unfolds its characters, a character opens the full preview
   await expect(phone.getByTestId('join-hero')).toBeInViewport({ratio:0.6})
   const series=phone.getByTestId('join-character-series-list')
   const open=series.locator('button').first()
   await open.scrollIntoViewIfNeeded()
   expect(await series.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(2)
   await phone.screenshot({path:info.outputPath('join.png')})
   await open.tap()
   await phone.getByTestId('join-character-character-list').locator('button').first().tap()
   const dialog=phone.getByTestId('character-preview')
   await expect(dialog).toBeVisible()
   const stage=phone.getByTestId('preview-scene')
   await expect(stage).toBeInViewport({ratio:0.95})
   const name=await phone.getByTestId('preview-character-name').innerText()
   await expect(phone.getByTestId('confirm-character')).toBeInViewport({ratio:1})
   await expect(phone.getByTestId('cancel-character')).toBeInViewport({ratio:1})
   await phone.getByTestId('preview-next').tap()
   await expect(phone.getByTestId('preview-character-name')).not.toHaveText(name)
   await phone.screenshot({path:info.outputPath('preview.png')})
   await phone.getByTestId('cancel-character').tap()
   await expect(dialog).toHaveCount(0)
   await expect(host.getByTestId(/^lobby-pose-/)).toHaveCount(0)
   await phone.getByTestId('join-character-character-list').locator('button').first().tap()
   await phone.getByTestId('confirm-character').tap()
   await expect(phone.getByTestId('portal-in')).toHaveAttribute('data-duration-ms','2000')
   await expect(phone).toHaveURL(url=>url.pathname.startsWith('/play/'))
   await expect(host.getByTestId(/^lobby-pose-/)).toHaveCount(1)
  }finally{await context.close();await host.close()}
 })
}
