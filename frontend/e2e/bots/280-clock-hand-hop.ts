import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(!p.out){const diff=Math.atan2(Math.sin(d.minute-d.hour),Math.cos(d.minute-d.hour));if(Math.abs(diff)<.7&&d.now-d.jump[p.id]>.82)await action()}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
