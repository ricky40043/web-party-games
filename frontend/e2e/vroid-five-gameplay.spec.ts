import {expect,test} from '@playwright/test'
import {createParty,startWithPlaylist} from './helpers'
import {DOWNLOADED_VROID} from '../src/downloaded-vroid'
const ids=DOWNLOADED_VROID.map(c=>c.id)
for(const [gameId,pair] of [['001-mash-sprint',ids.slice(0,2)],['295-waterway-scooters',ids.slice(2,4)],['005-hammer-nails',[ids[4],ids[0]]]] as const){
 test('real new VRoid models in '+gameId,async({browser},info)=>{
  const party=await createParty(browser,2,{width:1280,height:720},async host=>{
   await host.addInitScript(()=>{(globalThis as typeof globalThis & {__partyCharacterAudit?:boolean}).__partyCharacterAudit=true})
  },pair)
  try{
   const {host}=party;await startWithPlaylist(party,[gameId]);await host.getByTestId('begin-round').click()
   await expect(host.getByTestId('countdown')).toBeHidden({timeout:25000})
   const canvas=host.getByTestId('game-layer').locator('canvas[data-render-engine="webgl"][data-party-character-audit]').first()
   await expect(canvas).toBeVisible()
   await expect.poll(async()=>JSON.parse(await canvas.getAttribute('data-party-character-audit')??'[]').filter((a:{quality:string})=>a.quality==='glb').map((a:{character:string})=>a.character).sort(),{timeout:30000}).toEqual([...pair].sort())
   await host.screenshot({path:info.outputPath('gameplay.png')})
   await info.attach('actor-audit',{body:await canvas.getAttribute('data-party-character-audit')??'[]',contentType:'application/json'})
  }finally{await Promise.allSettled(party.contexts.map(c=>c.close()))}
 })
}
