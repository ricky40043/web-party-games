import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(!d.locked.includes(p.id)){const valid=d.options.map((v,k)=>({v,k})).filter(q=>q.v.from===d.edge[p.id]);const t=valid[(i+d.round)%valid.length]?.k??0;if(p.cursor===t){await stick.release();await action()}else await stick.move(1,0)}else await stick.release()}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
