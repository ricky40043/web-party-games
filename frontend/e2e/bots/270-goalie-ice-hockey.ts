import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const s=d.teamOf[p.id];if(d.owner===p.id){await move({x:p.x,z:s===0?-6:6},p);if(Math.abs(p.z)<5){await sleep(60);await action()}}else{const q=d.owner?d.players.find(v=>v.id===d.owner):d.puck;if(q){await move(q,p);if(d.owner&&d.teamOf[d.owner]!==s&&dist(q,p)<.9)await action()}}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
