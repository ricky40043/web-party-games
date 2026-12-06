import { expect,test } from '@playwright/test'
import {createParty,startWithPlaylist} from './helpers'
import {CHARACTERS} from '../src/players'
const ids=Object.keys(CHARACTERS).slice(0,2)
for(const gameId of ['001-mash-sprint','295-waterway-scooters']){
 test('candidate actual gameplay '+gameId,async({browser},info)=>{
  expect(Object.keys(CHARACTERS)).toHaveLength(150)
  const party=await createParty(browser,2,{width:1280,height:720},async host=>{await host.addInitScript(()=>{(globalThis as typeof globalThis & {__partyCharacterAudit?:boolean}).__partyCharacterAudit=true})},ids)
  try{
   const {host}=party;await startWithPlaylist(party,[gameId]);await host.getByTestId('begin-round').click()
   await expect(host.getByTestId('countdown')).toBeHidden({timeout:25000})
   const canvas=host.getByTestId('game-layer').locator('canvas[data-render-engine="webgl"][data-party-character-audit]').first()
   await expect.poll(async()=>JSON.parse(await canvas.getAttribute('data-party-character-audit')??'[]').filter((a:{quality:string})=>a.quality==='glb').map((a:{character:string})=>a.character).sort(),{timeout:30000}).toEqual([...ids].sort())
   await host.screenshot({path:info.outputPath('gameplay.png')})
  }finally{await Promise.allSettled(party.contexts.map(c=>c.close()))}
 })
}
