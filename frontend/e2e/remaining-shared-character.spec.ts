import { expect, test } from '@playwright/test'
import { createParty, startWithPlaylist } from './helpers'

const ids=['luffy','goku']
for(const gameId of ['085-two-axis-taxi','108-bingo-cannon','111-pinball-arcade']){
 test('custom scene uses selected shared models: '+gameId,async({browser},info)=>{
  const party=await createParty(browser,2,{width:1280,height:720},async host=>{
   await host.addInitScript(()=>{(globalThis as typeof globalThis & {__partyCharacterAudit?:boolean}).__partyCharacterAudit=true})
  },ids)
  try{
   const {host}=party
   await startWithPlaylist(party,[gameId])
   await host.getByTestId('begin-round').click()
   await expect(host.getByTestId('countdown')).toBeHidden({timeout:25000})
   const canvas=host.getByTestId('game-layer').locator('canvas[data-render-engine="webgl"][data-party-character-audit]').first()
   await expect(canvas).toBeVisible()
   await expect.poll(async()=>{
    const a=JSON.parse(await canvas.getAttribute('data-party-character-audit')??'[]') as {character:string;quality:string}[]
    return [...new Set(a.filter(x=>x.quality==='glb').map(x=>x.character))].sort()
   },{timeout:25000}).toEqual([...ids].sort())
   await host.screenshot({path:info.outputPath('gameplay.png')})
   await info.attach('actors',{body:await canvas.getAttribute('data-party-character-audit')??'[]',contentType:'application/json'})
  }finally{await Promise.allSettled(party.contexts.map(c=>c.close()))}
 })
}
