import { expect, test } from '@playwright/test'
import { createParty, startWithPlaylist } from './helpers'

// The overlay maps all IDs to one real Vivi model. This is not a new 148-character library.
const ids = ['luffy','goku']
for (const gameId of ['001-mash-sprint','295-waterway-scooters']) {
 test('Vivi pilot on actual gameplay canvas: '+gameId, async ({browser},info) => {
  test.skip(process.env.PARTY_VROID_OVERLAY!=='yes','requires isolated overlay build')
  const requests: string[]=[]
  const party=await createParty(browser,2,{width:1280,height:720},async host=>{
   await host.addInitScript(()=>{(globalThis as typeof globalThis & {__partyCharacterAudit?:boolean}).__partyCharacterAudit=true})
   host.on('response',response=>{
    if(response.ok()&&new URL(response.url()).pathname.endsWith('/qa-vroid-vivi.glb'))requests.push(response.url())
   })
  },ids)
  try{
   const {host}=party
   await startWithPlaylist(party,[gameId])
   await host.getByTestId('begin-round').click()
   await expect(host.getByTestId('countdown')).toBeHidden({timeout:25000})
   const canvas=host.getByTestId('game-layer').locator('canvas[data-render-engine="webgl"][data-party-character-audit]').first()
   await expect(canvas).toBeVisible()
   await expect.poll(async()=>{
    const actors=JSON.parse(await canvas.getAttribute('data-party-character-audit')??'[]') as {character:string;quality:string}[]
    return actors.filter(a=>a.quality==='glb').map(a=>a.character).sort()
   },{timeout:25000}).toEqual([...ids].sort())
   expect(requests.length).toBeGreaterThan(0)
   await host.screenshot({path:info.outputPath('vivi-gameplay.png')})
   await info.attach('evidence',{body:JSON.stringify({gameId,requests,actors:JSON.parse(await canvas.getAttribute('data-party-character-audit')??'[]')}),contentType:'application/json'})
  }finally{await Promise.allSettled(party.contexts.map(c=>c.close()))}
 })
}
