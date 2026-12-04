import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(d.owner===p.id){const q={x:0,z:d.teamOf[p.id]===0?-6:6};await move(q,p);if(dist(q,p)<6){await sleep(70);await action()}}else if(d.owner){const q=d.players.find(v=>v.id===d.owner);if(d.teamOf[q.id]!==d.teamOf[p.id]){await move(q,p);if(dist(q,p)<.9)await action()}else await move({x:q.x+(i%2?2:-2),z:q.z+(d.teamOf[p.id]===0?-1:1)},p)}else await move(d.ball,p)}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
