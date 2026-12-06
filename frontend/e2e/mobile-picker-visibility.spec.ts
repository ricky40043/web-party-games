import { expect, test } from '@playwright/test'

for(const viewport of [{width:390,height:660},{width:375,height:550}]){
 test('mobile picker has direct visible 3D entry and unclipped preview '+viewport.width+'x'+viewport.height,async({browser},info)=>{
  const host=await browser.newPage()
  const context=await browser.newContext({viewport,isMobile:true,hasTouch:true,recordVideo:{dir:info.outputPath('phone-video')}})
  const phone=await context.newPage()
  try{
   await host.goto('/');await host.getByTestId('create-room').click()
   const room=(await host.getByTestId('room-id').innerText()).trim()
   await phone.goto('/join/'+room)
   const open=phone.getByTestId('join-character-open-3d')
   await expect(open).toBeInViewport({ratio:1})
   const series=phone.getByTestId('join-character-series-list')
   expect(await series.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(2)
   await phone.screenshot({path:info.outputPath('join.png')})
   await open.tap()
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
   await open.tap()
   await phone.getByTestId('confirm-character').tap()
   await expect(phone.getByTestId('portal-in')).toHaveAttribute('data-duration-ms','2000')
   await expect(phone).toHaveURL(url=>url.pathname.startsWith('/play/'))
   await expect(host.getByTestId(/^lobby-pose-/)).toHaveCount(1)
  }finally{await context.close();await host.close()}
 })
}
