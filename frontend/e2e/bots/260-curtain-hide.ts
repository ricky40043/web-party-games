import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.out||d.settled||(p.last>0&&p.last>=d.now-d.phase))await stick.release();else if((p.id===d.solo&&d.phase>=5&&d.phase<12)||(p.id!==d.solo&&d.phase<4.5)){const target=d.remaining[(i+d.round)%d.remaining.length];if(p.cursor===target){await stick.release();await action()}else await stick.move(1,0)}else await stick.release()}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
