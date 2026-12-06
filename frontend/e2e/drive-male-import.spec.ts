import {expect,test} from '@playwright/test'
import {createParty,startWithPlaylist} from './helpers'
const id='vroid-savi'
const audit=(host:import('@playwright/test').Page)=>host.getByTestId('game-layer').locator('canvas[data-render-engine="webgl"][data-party-character-audit]').first()
const read=async(c:ReturnType<typeof audit>)=>JSON.parse(await c.getAttribute('data-party-character-audit')??'[]') as {character:string;quality:string;animation:string}[]
for(const gameId of ['001-mash-sprint','005-hammer-nails']){
 test('Savi loaded in actual game '+gameId,async({browser},info)=>{
  const party=await createParty(browser,2,{width:1280,height:720},host=>host.addInitScript(()=>{(globalThis as typeof globalThis & {__partyCharacterAudit?:boolean}).__partyCharacterAudit=true}),[id,'vroid-vivi'])
  try{
   const {host}=party;await expect(host.getByTestId('lobby-scene')).toHaveAttribute('data-renderer','webgl')
   await startWithPlaylist(party,[gameId]);await host.getByTestId('begin-round').click()
   await expect(host.getByTestId('countdown')).toBeHidden({timeout:25000})
   const c=audit(host);await expect(c).toBeVisible()
   await expect.poll(async()=>(await read(c)).some(x=>x.character===id&&x.quality==='glb'&&Boolean(x.animation)),{timeout:30000}).toBe(true)
   await host.screenshot({path:info.outputPath('gameplay.png')})
  }finally{await Promise.allSettled(party.contexts.map(c=>c.close()))}
 })
}
