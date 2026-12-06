import {roundOver,sleep,tap,type Bot} from '../helpers'
// Movement and action use the real controller; alternating retreat and approach.
const bot:Bot=async(page,i)=>{
 const pad=page.getByTestId('joystick')
 const opts={timeout:1000}
 let step=0
 while(!(await roundOver(page))){
  const b=await pad.boundingBox(opts).catch(()=>null);if(!b){await sleep(200);continue}
  const x=b.x+b.width/2,y=b.y+b.height/2
  const direction=step%12<4?[i%2?.45:-.45,-.85]:step%12<8?[0,-1]:[i%2?1:-1,.25]
  const e={clientX:x+direction[0]*b.width*.42,clientY:y+direction[1]*b.height*.42,pointerId:1,pointerType:'touch',isPrimary:true,button:0}
  await pad.dispatchEvent('pointerdown',e,opts).catch(()=>{})
  await sleep(550)
  await pad.dispatchEvent('pointerup',{...e,clientX:x,clientY:y},opts).catch(()=>{})
  await tap(page,'btn-action').catch(()=>{});await sleep(400);step++
 }
}
export default bot
