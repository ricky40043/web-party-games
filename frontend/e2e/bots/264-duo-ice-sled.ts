import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const q=d.sleds[d.teamOf[p.id]];if(q.out)await stick.release();else if(d.now<3)await action();else{const curve=v=>Math.sin(v*.075)*1.7+Math.sin(v*.15)*.55;const delta=curve(q.distance+q.speed*.35)-curve(q.distance);await stick.move(Math.max(-1,Math.min(1,(delta-q.x)*1.7)),-.85)}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
