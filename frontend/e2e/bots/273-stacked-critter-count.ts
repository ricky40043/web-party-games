import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 const seen=new Set<number>();let pending=0
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){for(const q of d.stacks){if(seen.has(q.i))continue;seen.add(q.i);pending+=q.kinds.filter(v=>v===1).length}if(pending>0){await action();pending--}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
