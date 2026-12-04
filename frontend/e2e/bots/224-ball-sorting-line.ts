import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const b=d.balls.find((q:any)=>q.station===p.cursor);if(!b){if(d.stations[p.id].length>1)await stick.move(0,-1);else await stick.release()}else{await stick.move(b.kind===p.cursor?0:Math.sign(b.kind-p.cursor),b.kind===p.cursor?1:0);await sleep(90);await action()}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
