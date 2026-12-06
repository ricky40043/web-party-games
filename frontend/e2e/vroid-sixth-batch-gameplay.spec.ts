import {expect,test} from '@playwright/test'
import {createParty,startWithPlaylist} from './helpers'
import {DOWNLOADED_VROID} from '../src/downloaded-vroid'
const ids=DOWNLOADED_VROID.slice(55).map(c=>c.id)
const games=['001-mash-sprint','005-hammer-nails','295-waterway-scooters']
for(const i of Array.from({length:Math.max(3,Math.ceil(ids.length/2))},(_,i)=>i)){
 const gameId=games[i%games.length]
 test('new downloaded characters pair '+(i+1)+' in '+gameId,async({browser},info)=>{
  expect(ids.length).toBeGreaterThan(0)
  const pair=[ids[i*2%ids.length],ids.length>1?ids[(i*2+1)%ids.length]:DOWNLOADED_VROID[0].id]
  const party=await createParty(browser,2,{width:1280,height:720},host=>host.addInitScript(()=>{(globalThis as typeof globalThis & {__partyCharacterAudit?:boolean}).__partyCharacterAudit=true}),pair)
  try{
   const {host}=party;await startWithPlaylist(party,[gameId]);await host.getByTestId('begin-round').click()
   await expect(host.getByTestId('countdown')).toBeHidden({timeout:25000})
   const canvas=host.getByTestId('game-layer').locator('canvas[data-render-engine="webgl"][data-party-character-audit]').first()
   await expect(canvas).toBeVisible()
   await expect.poll(async()=>JSON.parse(await canvas.getAttribute('data-party-character-audit')??'[]').filter((x:{quality:string})=>x.quality==='glb').map((x:{character:string})=>x.character).sort(),{timeout:30000}).toEqual([...pair].sort())
   await host.screenshot({path:info.outputPath('gameplay.png')})
  }finally{await Promise.allSettled(party.contexts.map(c=>c.close()))}
 })
}
