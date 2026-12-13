import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{
  if(await page.getByTestId('btn-swing').isVisible())return tap(page,'btn-swing').catch(()=>{})
  await page.evaluate(()=>{
   const thrust=(z:number)=>window.dispatchEvent(new DeviceMotionEvent('devicemotion',{acceleration:{x:0,y:0,z}}))
   thrust(0);setTimeout(()=>thrust(0),48);setTimeout(()=>thrust(-8),65);setTimeout(()=>thrust(-12),83)
  }).catch(()=>{})
 }
 while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(!d.used[p.id].includes(d.beatIndex)&&Math.abs(d.now-d.beat)<.14)await action()}}await sleep(115+i*7)}
}
export default bot
