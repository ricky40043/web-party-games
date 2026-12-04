import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(d.now>=d.coolUntil&&!d.pending.includes(p.id)&&(d.pending.length>0||d.fish.filter(q=>Math.abs(q.x)<2.4&&Math.abs(q.z)<1.6).length>=1))await action()}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
