import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 const grid=async(target:number,cursor:number,cols:number)=>{if(target===cursor){await stick.release();await action()}else{const x=target%cols-cursor%cols,z=Math.floor(target/cols)-Math.floor(cursor/cols);await stick.move(x?Math.sign(x):0,x?0:Math.sign(z))}}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const s=d.teamOf[p.id],t=d.teams[s];if(!d.settled&&d.active[s]===p.id){const target=d.pattern[t.path.length];if(target!==undefined)await grid(target,p.cursor,3)}else await stick.release()}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
