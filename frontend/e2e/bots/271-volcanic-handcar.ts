import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const q=d.cars[d.teamOf[p.id]];if(q.out)await stick.release();else{const curve=Math.sin(q.distance*.11)*.85+Math.sin(q.distance*.23)*.2;await stick.move(Math.max(-1,Math.min(1,-curve*Math.pow(q.speed/8,2)-q.lean*.7)),Math.abs(q.lean)>.72?.9:0);if(Math.abs(q.lean)<.65)await action()}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
