import {expect,test} from '@playwright/test'
import {createParty,startWithPlaylist} from './helpers'
test('laundry real room host and independent portrait phone',async({browser},info)=>{
 const party=await createParty(browser,2,{width:1600,height:900})
 try{
  await startWithPlaylist(party,['296-laundry-rhythm'])
  const {host,players}=party
  await host.getByTestId('begin-round').click()
  const canvas=host.getByTestId('laundry-host-3d')
  await expect(canvas).toHaveAttribute('data-render-engine','webgl',{timeout:45000})
  await expect(canvas).toHaveAttribute('data-asset-status','loaded',{timeout:45000})
  for(const id of ['laundry.room','laundry.hero-washer','laundry.photo'])await expect(canvas).toHaveAttribute('data-asset-ids',new RegExp(id.replace(/\./g,'\\.')))
  const phone=players[0],ring=phone.getByTestId('laundry-ring'),shake=phone.getByTestId('laundry-shake')
  await expect(shake).toBeEnabled({timeout:45000})
  await expect(ring).toBeVisible()
  const a=await ring.boundingBox(),b=await shake.boundingBox()
  expect(a!.y+a!.height).toBeLessThanOrEqual(b!.y+1)
  expect(a!.width).toBeGreaterThanOrEqual(280)
  await host.screenshot({path:info.outputPath('296-real-host.png')})
  await phone.screenshot({path:info.outputPath('296-real-phone.png')})
  await expect(host.getByTestId('round-results')).toBeVisible({timeout:65000})
 }finally{await Promise.allSettled(party.contexts.map(c=>c.close()))}
})
